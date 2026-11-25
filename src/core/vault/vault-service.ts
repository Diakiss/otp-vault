/**
 * Le coffre chiffré (plan initial, § 3 ; ADR-0001, ADR-0009). Seul le service worker l'utilise : la clé de données
 * (DEK) du coffre déverrouillé reste dans la session, jamais sur disque. Toute opération qui peut changer l'état, y
 * compris la lecture des codes (qui reverrouille si la clé de session ne convient plus), passe en file : deux
 * opérations simultanées ne peuvent pas s'écraser, et un verrouillage demandé pendant un déverrouillage prend effet
 * après lui. Seul `status()`, en lecture pure, n'attend pas.
 */
import { decodeBase64, encodeBase64 } from '../../shared/base64.ts';
import { equalBytes, wipe } from '../../shared/bytes.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { SealedBox } from '../crypto/aead.ts';
import { CURRENT_KDF_PARAMETERS, isWeakerThan, KEY_BYTES, type KdfParameters, type KeyDerivation } from '../crypto/kdf.ts';
import type { RandomSource } from '../crypto/random.ts';
import { deriveKeyEncryptionKey, newDataKey, newHeader, openPayload, sealPayload, unwrapDataKey, wrapDataKey } from '../crypto/vault-cipher.ts';
import { parseEnvelope, serializeEnvelope, type EnvelopeError, type VaultEnvelope, type VaultHeader } from '../crypto/vault-envelope.ts';
import { sanitizeLabel } from '../import/label-sanitizer.ts';
import type { TotpParameters } from '../otp/otp-parameters.ts';
import { generateTotp, type TotpCode } from '../otp/totp.ts';
import { encodePassphrase, type PassphraseError } from './passphrase.ts';
import type { Clock, SessionKeyStore, ThrottleRepository, VaultRepository } from './ports.ts';
import { nextAttemptAt, NO_FAILURE, parseThrottle, recordFailure } from './unlock-throttle.ts';
import { decodePayload, EMPTY_PAYLOAD, encodePayload, MAX_ACCOUNTS, newAccountId, type VaultAccount, type VaultPayload } from './vault-payload.ts';

export interface VaultDependencies {
  readonly vaults: VaultRepository;
  readonly session: SessionKeyStore;
  readonly throttle: ThrottleRepository;
  readonly kdf: KeyDerivation;
  readonly random: RandomSource;
  readonly clock: Clock;
  /** Paramètres de dérivation des nouveaux coffres : ceux de l'ADR-0002 par défaut. */
  readonly kdfParameters?: KdfParameters;
}

export type VaultStatus =
  | { readonly state: 'absent' }
  | { readonly state: 'verrouille'; readonly nextAttemptAtMs: number }
  | { readonly state: 'deverrouille' };

export type VaultError =
  | EnvelopeError
  | PassphraseError
  | 'coffre-absent'
  | 'coffre-existant'
  | 'coffre-verrouille'
  | 'coffre-corrompu'
  | 'phrase-incorrecte'
  | 'trop-de-tentatives'
  | 'compte-introuvable'
  | 'trop-de-comptes';

/** Ce que reçoit l'interface pour un compte (ADR-0001) : jamais son secret. */
export interface AccountCode extends TotpCode {
  readonly id: string;
  readonly issuer: string;
  readonly account: string;
}

/** Compte à ajouter, issu d'un import (phase 3). */
export interface NewAccount {
  readonly issuer: string;
  readonly account: string;
  readonly parameters: TotpParameters;
}

export interface ImportSummary {
  readonly added: number;
  readonly duplicates: number;
}

/** Coffre ouvert : l'appelant efface la DEK après usage. */
interface OpenVault {
  readonly envelope: VaultEnvelope;
  readonly dataKey: Uint8Array<ArrayBuffer>;
  readonly payload: VaultPayload;
}

export class VaultService {
  readonly #deps: VaultDependencies;
  readonly #kdfParameters: KdfParameters;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(dependencies: VaultDependencies) {
    this.#deps = dependencies;
    this.#kdfParameters = dependencies.kdfParameters ?? CURRENT_KDF_PARAMETERS;
  }

  async status(): Promise<VaultStatus> {
    if ((await this.#deps.vaults.load()) === undefined) {
      return { state: 'absent' };
    }
    const dataKey = await this.#sessionKey();
    if (dataKey !== undefined) {
      wipe(dataKey);
      return { state: 'deverrouille' };
    }
    const throttle = parseThrottle(await this.#deps.throttle.load());
    return { state: 'verrouille', nextAttemptAtMs: nextAttemptAt(throttle, this.#deps.clock.now()) };
  }

  create(passphrase: string): Promise<Result<void, VaultError>> {
    return this.#exclusive(() => this.#create(passphrase));
  }

  unlock(passphrase: string): Promise<Result<void, VaultError>> {
    return this.#exclusive(() => this.#unlock(passphrase));
  }

  lock(): Promise<void> {
    return this.#exclusive(() => this.#deps.session.clear());
  }

  /** Codes de tous les comptes, avec leur échéance, sans jamais leur secret. */
  codes(): Promise<Result<readonly AccountCode[], VaultError>> {
    return this.#exclusive(() => this.#codes());
  }

  /** Ajoute des comptes en une seule écriture ; un secret déjà présent est compté comme doublon. */
  importAccounts(accounts: readonly NewAccount[]): Promise<Result<ImportSummary, VaultError>> {
    return this.#exclusive(() => this.#import(accounts));
  }

  removeAccount(id: string): Promise<Result<void, VaultError>> {
    return this.#exclusive(() => this.#remove(id));
  }

  /** Nouvelle phrase de passe : nouveau sel et nouvelle DEK, puis tout le coffre est rechiffré. */
  changePassphrase(current: string, next: string): Promise<Result<void, VaultError>> {
    return this.#exclusive(() => this.#changePassphrase(current, next));
  }

  /** Efface le coffre, la clé de session et les échecs de déverrouillage. */
  erase(): Promise<void> {
    return this.#exclusive(async () => {
      await this.#deps.session.clear();
      await this.#deps.vaults.remove();
      await this.#deps.throttle.save(NO_FAILURE);
    });
  }

  async #codes(): Promise<Result<readonly AccountCode[], VaultError>> {
    const opened = await this.#openUnlocked();
    if (!opened.ok) {
      return opened;
    }
    wipe(opened.value.dataKey);
    const now = this.#deps.clock.now();
    const codes = await Promise.all(
      opened.value.payload.accounts.map(async ({ id, issuer, account, parameters }) => ({
        id,
        issuer,
        account,
        ...(await generateTotp(parameters, now)),
      })),
    );
    return ok(codes);
  }

  async #create(passphrase: string): Promise<Result<void, VaultError>> {
    if ((await this.#deps.vaults.load()) !== undefined) {
      return err('coffre-existant');
    }
    const encoded = encodePassphrase(passphrase);
    if (!encoded.ok) {
      return encoded;
    }
    const dataKey = newDataKey(this.#deps.random);
    try {
      await this.#writeVault(newHeader(this.#deps.random, this.#kdfParameters), encoded.value, dataKey, EMPTY_PAYLOAD);
      await this.#deps.session.save(encodeBase64(dataKey));
      return ok(undefined);
    } finally {
      wipe(encoded.value, dataKey);
    }
  }

  async #unlock(passphrase: string): Promise<Result<void, VaultError>> {
    const encoded = encodePassphrase(passphrase);
    try {
      const opened = await this.#authenticate(encoded);
      if (!opened.ok) {
        return opened;
      }
      const { envelope, dataKey, payload, passphrase: passphraseBytes } = opened.value;
      try {
        if (isWeakerThan(envelope.header.kdf, this.#kdfParameters)) {
          // Mise à niveau (ADR-0002) : même DEK, nouvel en-tête aux paramètres courants.
          const header = newHeader(this.#deps.random, this.#kdfParameters, envelope.header.vaultId);
          await this.#writeVault(header, passphraseBytes, dataKey, payload);
        }
        await this.#deps.session.save(encodeBase64(dataKey));
        return ok(undefined);
      } finally {
        wipe(dataKey);
      }
    } finally {
      if (encoded.ok) {
        wipe(encoded.value);
      }
    }
  }

  async #import(accounts: readonly NewAccount[]): Promise<Result<ImportSummary, VaultError>> {
    const opened = await this.#openUnlocked();
    if (!opened.ok) {
      return opened;
    }
    const { payload } = opened.value;
    try {
      const merged: VaultAccount[] = [...payload.accounts];
      const ids = new Set(merged.map((account) => account.id));
      let duplicates = 0;
      for (const { issuer, account, parameters } of accounts) {
        if (merged.some((existing) => equalBytes(existing.parameters.secret, parameters.secret))) {
          duplicates += 1;
        } else {
          const id = newAccountId(this.#deps.random, ids);
          ids.add(id);
          merged.push({ id, issuer: sanitizeLabel(issuer), account: sanitizeLabel(account), parameters });
        }
      }
      if (merged.length > MAX_ACCOUNTS) {
        return err('trop-de-comptes');
      }
      const added = merged.length - payload.accounts.length;
      if (added > 0) {
        await this.#savePayload(opened.value, { revision: payload.revision + 1, accounts: merged });
      }
      return ok({ added, duplicates });
    } finally {
      wipe(opened.value.dataKey);
    }
  }

  async #remove(id: string): Promise<Result<void, VaultError>> {
    const opened = await this.#openUnlocked();
    if (!opened.ok) {
      return opened;
    }
    const { payload } = opened.value;
    try {
      const accounts = payload.accounts.filter((account) => account.id !== id);
      if (accounts.length === payload.accounts.length) {
        return err('compte-introuvable');
      }
      await this.#savePayload(opened.value, { revision: payload.revision + 1, accounts });
      return ok(undefined);
    } finally {
      wipe(opened.value.dataKey);
    }
  }

  async #changePassphrase(current: string, next: string): Promise<Result<void, VaultError>> {
    const nextEncoded = encodePassphrase(next);
    if (!nextEncoded.ok) {
      return nextEncoded;
    }
    const currentEncoded = encodePassphrase(current);
    const dataKey = newDataKey(this.#deps.random);
    try {
      const opened = await this.#authenticate(currentEncoded);
      if (!opened.ok) {
        return opened;
      }
      wipe(opened.value.dataKey);
      const { envelope, payload } = opened.value;
      const header = newHeader(this.#deps.random, this.#kdfParameters, envelope.header.vaultId);
      await this.#writeVault(header, nextEncoded.value, dataKey, { revision: payload.revision + 1, accounts: payload.accounts });
      await this.#deps.session.save(encodeBase64(dataKey));
      return ok(undefined);
    } finally {
      wipe(nextEncoded.value, dataKey);
      if (currentEncoded.ok) {
        wipe(currentEncoded.value);
      }
    }
  }

  /**
   * Vérifie la phrase de passe, sous la limitation des tentatives, et ouvre le coffre. L'appelant efface la DEK ;
   * la phrase reste à la charge de celui qui l'a encodée.
   */
  async #authenticate(
    encoded: Result<Uint8Array<ArrayBuffer>, PassphraseError>,
  ): Promise<Result<OpenVault & { readonly passphrase: Uint8Array<ArrayBuffer> }, VaultError>> {
    const now = this.#deps.clock.now();
    const throttle = parseThrottle(await this.#deps.throttle.load());
    if (nextAttemptAt(throttle, now) > now) {
      return err('trop-de-tentatives');
    }
    const envelope = await this.#loadEnvelope();
    if (!envelope.ok) {
      return envelope;
    }
    if (!encoded.ok) {
      // Trop courte, trop longue ou invalide : elle ne peut pas être la bonne, inutile de dériver.
      return err('phrase-incorrecte');
    }
    const kek = await deriveKeyEncryptionKey(this.#deps.kdf, encoded.value, envelope.value.header);
    const dataKey = await unwrapDataKey(kek, envelope.value);
    if (!dataKey.ok) {
      await this.#deps.throttle.save(recordFailure(throttle, now));
      return dataKey;
    }
    if (throttle.failures > 0) {
      await this.#deps.throttle.save(NO_FAILURE);
    }
    const plaintext = await openPayload(dataKey.value, envelope.value);
    const payload = plaintext.ok ? this.#decodeAndWipe(plaintext.value) : plaintext;
    if (!payload.ok) {
      wipe(dataKey.value);
      return payload;
    }
    return ok({ envelope: envelope.value, dataKey: dataKey.value, payload: payload.value, passphrase: encoded.value });
  }

  /**
   * Coffre déverrouillé : DEK de la session, enveloppe et contenu. Si la DEK de la session ne déchiffre pas le
   * contenu (enveloppe remplacée entre deux écritures, par exemple), le coffre est reverrouillé par prudence.
   */
  async #openUnlocked(): Promise<Result<OpenVault, VaultError>> {
    const envelope = await this.#loadEnvelope();
    if (!envelope.ok) {
      return envelope;
    }
    const dataKey = await this.#sessionKey();
    if (dataKey === undefined) {
      return err('coffre-verrouille');
    }
    const plaintext = await openPayload(dataKey, envelope.value);
    if (!plaintext.ok) {
      wipe(dataKey);
      await this.#deps.session.clear();
      return err('coffre-verrouille');
    }
    const payload = this.#decodeAndWipe(plaintext.value);
    if (!payload.ok) {
      wipe(dataKey);
      return payload;
    }
    return ok({ envelope: envelope.value, dataKey, payload: payload.value });
  }

  async #loadEnvelope(): Promise<Result<VaultEnvelope, VaultError>> {
    const stored = await this.#deps.vaults.load();
    return stored === undefined ? err('coffre-absent') : parseEnvelope(stored);
  }

  /** DEK de la session ; une valeur illisible vaut un coffre verrouillé. L'appelant l'efface. */
  async #sessionKey(): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const stored = await this.#deps.session.load();
    if (typeof stored !== 'string') {
      return undefined;
    }
    const bytes = decodeBase64(stored);
    return bytes.ok && bytes.value.length === KEY_BYTES ? bytes.value : undefined;
  }

  /** Écrit un coffre complet : KEK dérivée de la phrase, DEK chiffrée par la KEK, contenu chiffré par la DEK. */
  async #writeVault(header: VaultHeader, passphrase: Uint8Array, dataKey: Uint8Array<ArrayBuffer>, payload: VaultPayload): Promise<void> {
    const kek = await deriveKeyEncryptionKey(this.#deps.kdf, passphrase, header);
    const wrappedDek = await wrapDataKey(kek, header, dataKey, this.#deps.random);
    const sealed = await this.#encryptPayload(dataKey, header, payload);
    await this.#deps.vaults.save(serializeEnvelope({ header, wrappedDek, payload: sealed }));
  }

  /** Rechiffre le contenu avec la même DEK et un IV neuf ; la DEK chiffrée ne change pas. */
  async #savePayload(opened: OpenVault, payload: VaultPayload): Promise<void> {
    const sealed = await this.#encryptPayload(opened.dataKey, opened.envelope.header, payload);
    await this.#deps.vaults.save(serializeEnvelope({ ...opened.envelope, payload: sealed }));
  }

  async #encryptPayload(dataKey: Uint8Array<ArrayBuffer>, header: VaultHeader, payload: VaultPayload): Promise<SealedBox> {
    const plaintext = encodePayload(payload);
    try {
      return await sealPayload(dataKey, header, plaintext, this.#deps.random);
    } finally {
      wipe(plaintext);
    }
  }

  #decodeAndWipe(plaintext: Uint8Array<ArrayBuffer>): Result<VaultPayload, VaultError> {
    try {
      return decodePayload(plaintext);
    } finally {
      wipe(plaintext);
    }
  }

  #exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task);
    this.#queue = run.catch(() => undefined);
    return run;
  }
}
