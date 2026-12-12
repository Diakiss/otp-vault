/**
 * Le coffre chiffré (plan initial, § 3 ; ADR-0001, ADR-0009). Seul le service worker l'utilise : la clé de données
 * (DEK) du coffre déverrouillé reste dans la session, jamais sur disque. Toute opération qui peut changer l'état, y
 * compris la lecture des codes (qui reverrouille si la clé de session ne convient plus), passe en file : deux
 * opérations simultanées ne peuvent pas s'écraser, et un verrouillage demandé pendant un déverrouillage prend effet
 * après lui. Seul `status()`, en lecture pure, n'attend pas.
 */
import { decodeBase64, encodeBase64 } from '../../shared/base64.ts';
import { wipe } from '../../shared/bytes.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { SealedBox } from '../crypto/aead.ts';
import { CURRENT_KDF_PARAMETERS, isWeakerThan, KEY_BYTES, type KdfParameters, type KeyDerivation } from '../crypto/kdf.ts';
import type { RandomSource } from '../crypto/random.ts';
import { deriveKeyEncryptionKey, newDataKey, newHeader, openPayload, sealPayload, unwrapDataKey, wrapDataKey } from '../crypto/vault-cipher.ts';
import {
  parseEnvelope,
  serializeEnvelope,
  type EnvelopeError,
  type StoredEnvelope,
  type VaultEnvelope,
  type VaultHeader,
} from '../crypto/vault-envelope.ts';
import { generateTotp, type TotpCode } from '../otp/totp.ts';
import { mergeAccounts, type ImportSummary, type NewAccount } from './account-merge.ts';
import { BackupReminder, type BackupStatus } from './backup-reminder.ts';
import { createBackup, openBackup, parseBackup, type BackupFile } from './backup.ts';
import { FingerprintUnlock, type FingerprintEnrolment, type FingerprintError, type FingerprintStatus } from './fingerprint-unlock.ts';
import { encodePassphrase, type PassphraseError } from './passphrase.ts';
import type { BackupReminderRepository, Clock, FingerprintRepository, SessionKeyStore, ThrottleRepository, VaultRepository } from './ports.ts';
import { nextAttemptAt, NO_FAILURE, parseThrottle, recordFailure, type ThrottleState } from './unlock-throttle.ts';
import { decodePayload, EMPTY_PAYLOAD, encodePayload, type VaultPayload } from './vault-payload.ts';

export type { ImportSummary, NewAccount } from './account-merge.ts';

export interface VaultDependencies {
  readonly vaults: VaultRepository;
  readonly session: SessionKeyStore;
  readonly throttle: ThrottleRepository;
  readonly kdf: KeyDerivation;
  readonly random: RandomSource;
  readonly clock: Clock;
  /** Paramètres de dérivation des nouveaux coffres : ceux de l'ADR-0002 par défaut. */
  readonly kdfParameters?: KdfParameters;
  /** Copie de la DEK protégée par l'empreinte (ADR-0015) ; sans elle, l'empreinte reste inactive. */
  readonly fingerprints?: FingerprintRepository | undefined;
  /** Fiche de la dernière sauvegarde exportée (ADR-0016) ; sans elle, aucune sauvegarde n'est jamais connue. */
  readonly backups?: BackupReminderRepository | undefined;
}

export type VaultStatus =
  | { readonly state: 'absent' }
  | { readonly state: 'verrouille'; readonly nextAttemptAtMs: number }
  | { readonly state: 'deverrouille' };

export type VaultError =
  | EnvelopeError
  | PassphraseError
  | FingerprintError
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

/** Coffre ouvert : l'appelant efface la DEK après usage. */
interface OpenVault {
  readonly envelope: VaultEnvelope;
  readonly dataKey: Uint8Array<ArrayBuffer>;
  readonly payload: VaultPayload;
}

/** Coffre ouvert par la phrase de passe, avec la phrase encodée. */
type AuthenticatedVault = OpenVault & { readonly passphrase: Uint8Array<ArrayBuffer> };

export class VaultService {
  readonly #deps: VaultDependencies;
  readonly #kdfParameters: KdfParameters;
  readonly #fingerprint: FingerprintUnlock | undefined;
  readonly #backupReminder: BackupReminder | undefined;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(dependencies: VaultDependencies) {
    this.#deps = dependencies;
    this.#kdfParameters = dependencies.kdfParameters ?? CURRENT_KDF_PARAMETERS;
    const { fingerprints, backups, clock, random } = dependencies;
    this.#fingerprint = fingerprints === undefined ? undefined : new FingerprintUnlock({ repository: fingerprints, clock, random });
    this.#backupReminder = backups === undefined ? undefined : new BackupReminder({ repository: backups, clock });
  }

  async status(): Promise<VaultStatus> {
    if ((await this.#deps.vaults.load()) === undefined) {
      return { state: 'absent' };
    }
    if (await this.#hasSessionKey()) {
      return { state: 'deverrouille' };
    }
    const throttle = parseThrottle(await this.#deps.throttle.load());
    return { state: 'verrouille', nextAttemptAtMs: nextAttemptAt(throttle, this.#deps.clock.now()) };
  }

  create(passphrase: string): Promise<Result<void, VaultError>> {
    return this.#exclusive(async () => {
      const created = await this.#create(passphrase);
      return created.ok ? ok(undefined) : created;
    });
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

  /**
   * Sauvegarde chiffrée (ADR-0014) : le coffre tel qu'il est stocké, relu strictement puis réécrit, qui s'ouvre avec
   * la phrase de passe actuelle. Le coffre peut être verrouillé : le fichier ne contient rien de déchiffré. Le fichier
   * remis à la page devient la sauvegarde de référence du rappel (ADR-0016).
   */
  exportBackup(): Promise<Result<BackupFile, VaultError>> {
    return this.#exclusive(async () => {
      const envelope = await this.#loadEnvelope();
      if (!envelope.ok) {
        return envelope;
      }
      const stored = serializeEnvelope(envelope.value);
      await this.#backupReminder?.recordExport(stored);
      return ok(createBackup(stored));
    });
  }

  /** État de la sauvegarde (ADR-0016), en lecture pure comme `status()` : rien n'est déchiffré. */
  async backupStatus(): Promise<Result<BackupStatus, VaultError>> {
    const envelope = await this.#loadEnvelope();
    if (!envelope.ok) {
      return envelope;
    }
    return ok(this.#backupReminder === undefined ? { state: 'aucune' } : await this.#backupReminder.status(serializeEnvelope(envelope.value)));
  }

  /**
   * Comptes d'une sauvegarde (ADR-0014) : fusionnés dans le coffre ouvert, un secret déjà présent étant compté comme
   * doublon. Sans coffre, la sauvegarde est restaurée : un coffre neuf est créé avec sa phrase de passe.
   */
  importBackup(backup: unknown, passphrase: string): Promise<Result<ImportSummary, VaultError>> {
    return this.#exclusive(async () => {
      const envelope = parseBackup(backup);
      if (!envelope.ok) {
        return envelope;
      }
      const restoring = (await this.#deps.vaults.load()) === undefined;
      if (!restoring && !(await this.#hasSessionKey())) {
        // Aucune fusion possible dans un coffre verrouillé : inutile de lancer Argon2id sur la sauvegarde.
        return err('coffre-verrouille');
      }
      const accounts = await openBackup(envelope.value, passphrase, this.#deps.kdf);
      if (!accounts.ok) {
        return accounts;
      }
      try {
        const incoming = accounts.value.map(({ issuer, account, parameters }) => ({ issuer, account, parameters }));
        return restoring ? await this.#restore(passphrase, incoming) : await this.#import(incoming);
      } finally {
        wipe(...accounts.value.map(({ parameters }) => parameters.secret));
      }
    });
  }

  /** Efface le coffre, la clé de session, l'empreinte, la fiche de sauvegarde et les échecs de déverrouillage. */
  erase(): Promise<void> {
    return this.#exclusive(async () => {
      await this.#deps.session.clear();
      await this.#fingerprint?.remove();
      await this.#backupReminder?.remove();
      await this.#deps.vaults.remove();
      await this.#deps.throttle.save(NO_FAILURE);
    });
  }

  /** État de l'empreinte pour ce coffre (ADR-0015), en lecture pure comme `status()`. */
  async fingerprintStatus(): Promise<Result<FingerprintStatus, VaultError>> {
    if (this.#fingerprint === undefined) {
      return err('empreinte-inactive');
    }
    const envelope = await this.#loadEnvelope();
    return envelope.ok ? ok(await this.#fingerprint.status(envelope.value.header.vaultId)) : envelope;
  }

  /** Active l'empreinte sous la phrase de passe : seconde copie de la DEK, chiffrée par le secret PRF. */
  enableFingerprint(passphrase: string, enrolment: FingerprintEnrolment): Promise<Result<void, VaultError>> {
    return this.#withFingerprint((fingerprint) =>
      this.#withPassphrase(passphrase, ({ envelope, dataKey }) => fingerprint.enable(envelope.header.vaultId, dataKey, enrolment)),
    );
  }

  disableFingerprint(passphrase: string): Promise<Result<void, VaultError>> {
    return this.#withFingerprint((fingerprint) =>
      this.#withPassphrase(passphrase, async () => {
        await fingerprint.remove();
        return ok(undefined);
      }),
    );
  }

  /** Déverrouille avec le secret PRF que la page a obtenu de la clé d'accès, après l'empreinte. */
  unlockWithFingerprint(prfSecret: string): Promise<Result<void, VaultError>> {
    return this.#withFingerprint((fingerprint) => this.#unlockWithFingerprint(fingerprint, prfSecret));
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

  /** Crée le coffre et rend sa forme stockée. */
  async #create(passphrase: string, payload: VaultPayload = EMPTY_PAYLOAD): Promise<Result<StoredEnvelope, VaultError>> {
    if ((await this.#deps.vaults.load()) !== undefined) {
      return err('coffre-existant');
    }
    const encoded = encodePassphrase(passphrase);
    if (!encoded.ok) {
      return encoded;
    }
    const dataKey = newDataKey(this.#deps.random);
    try {
      // Une copie laissée par un coffre effacé ne doit pas survivre au nouveau (ADR-0015).
      await this.#fingerprint?.remove();
      const stored = await this.#writeVault(newHeader(this.#deps.random, this.#kdfParameters), encoded.value, dataKey, payload);
      await this.#deps.session.save(encodeBase64(dataKey));
      return ok(stored);
    } finally {
      wipe(encoded.value, dataKey);
    }
  }

  #unlock(passphrase: string): Promise<Result<void, VaultError>> {
    return this.#withPassphrase(passphrase, async ({ envelope, dataKey, payload, passphrase: passphraseBytes }) => {
      if (isWeakerThan(envelope.header.kdf, this.#kdfParameters)) {
        // Mise à niveau (ADR-0002) : même DEK, nouvel en-tête aux paramètres courants.
        const header = newHeader(this.#deps.random, this.#kdfParameters, envelope.header.vaultId);
        await this.#writeVault(header, passphraseBytes, dataKey, payload);
      }
      await this.#deps.session.save(encodeBase64(dataKey));
      await this.#fingerprint?.passphraseVerified(envelope.header.vaultId);
      return ok(undefined);
    });
  }

  /**
   * Déverrouillage par empreinte (ADR-0015), sous la limitation des tentatives partagée avec la phrase de passe.
   * Une DEK qui n'ouvre pas le contenu vient d'une copie périmée : la copie est effacée, le coffre reste intact.
   */
  async #unlockWithFingerprint(fingerprint: FingerprintUnlock, prfSecret: string): Promise<Result<void, VaultError>> {
    const gate = await this.#attemptGate();
    if (!gate.ok) {
      return gate;
    }
    const envelope = await this.#loadEnvelope();
    if (!envelope.ok) {
      return envelope;
    }
    const dataKey = await fingerprint.open(envelope.value.header.vaultId, prfSecret);
    if (!dataKey.ok) {
      if (dataKey.error === 'empreinte-refusee') {
        await this.#deps.throttle.save(recordFailure(gate.value.throttle, gate.value.now));
      }
      return dataKey;
    }
    try {
      const plaintext = await openPayload(dataKey.value, envelope.value);
      if (!plaintext.ok) {
        await fingerprint.remove();
        return err('empreinte-inactive');
      }
      const payload = this.#decodeAndWipe(plaintext.value);
      if (!payload.ok) {
        return payload;
      }
      if (gate.value.throttle.failures > 0) {
        await this.#deps.throttle.save(NO_FAILURE);
      }
      await this.#deps.session.save(encodeBase64(dataKey.value));
      return ok(undefined);
    } finally {
      wipe(dataKey.value);
    }
  }

  async #import(accounts: readonly NewAccount[]): Promise<Result<ImportSummary, VaultError>> {
    const opened = await this.#openUnlocked();
    if (!opened.ok) {
      return opened;
    }
    try {
      const merged = mergeAccounts(opened.value.payload, accounts, this.#deps.random);
      if (!merged.ok) {
        return merged;
      }
      if (merged.value.summary.added > 0) {
        await this.#savePayload(opened.value, merged.value.payload);
      }
      return ok(merged.value.summary);
    } finally {
      wipe(opened.value.dataKey);
    }
  }

  /**
   * Restauration sur un navigateur neuf (ADR-0014) : le coffre est créé d'emblée avec les comptes, en une seule
   * écriture, avec un sel et une DEK neufs. Aucun coffre vide ne reste si l'écriture échoue.
   */
  async #restore(passphrase: string, accounts: readonly NewAccount[]): Promise<Result<ImportSummary, VaultError>> {
    const merged = mergeAccounts(EMPTY_PAYLOAD, accounts, this.#deps.random);
    if (!merged.ok) {
      return merged;
    }
    const created = await this.#create(passphrase, merged.value.payload);
    if (!created.ok) {
      return created;
    }
    // Le fichier restauré contient ces comptes, sous cette phrase de passe : il reste une sauvegarde à jour (ADR-0016).
    await this.#backupReminder?.recordExport(created.value);
    return ok(merged.value.summary);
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
    const dataKey = newDataKey(this.#deps.random);
    try {
      return await this.#withPassphrase(current, async ({ envelope, payload }) => {
        // La copie protégée par l'empreinte chiffre l'ancienne DEK : elle disparaît avant la réécriture (ADR-0015).
        await this.#fingerprint?.remove();
        const header = newHeader(this.#deps.random, this.#kdfParameters, envelope.header.vaultId);
        await this.#writeVault(header, nextEncoded.value, dataKey, { revision: payload.revision + 1, accounts: payload.accounts });
        await this.#deps.session.save(encodeBase64(dataKey));
        return ok(undefined);
      });
    } finally {
      wipe(nextEncoded.value, dataKey);
    }
  }

  /** Vérifie la phrase de passe et confie le coffre ouvert à `action` ; la DEK et la phrase sont effacées après. */
  async #withPassphrase<T>(
    passphrase: string,
    action: (opened: AuthenticatedVault) => Promise<Result<T, VaultError>>,
  ): Promise<Result<T, VaultError>> {
    const encoded = encodePassphrase(passphrase);
    try {
      const opened = await this.#authenticate(encoded);
      if (!opened.ok) {
        return opened;
      }
      try {
        return await action(opened.value);
      } finally {
        wipe(opened.value.dataKey);
      }
    } finally {
      if (encoded.ok) {
        wipe(encoded.value);
      }
    }
  }

  /** Opération d'empreinte, en file ; sans dépôt pour l'empreinte, elle reste inactive. */
  #withFingerprint<T>(action: (fingerprint: FingerprintUnlock) => Promise<Result<T, VaultError>>): Promise<Result<T, VaultError>> {
    const fingerprint = this.#fingerprint;
    return fingerprint === undefined ? Promise.resolve(err('empreinte-inactive')) : this.#exclusive(() => action(fingerprint));
  }

  /** Limitation des tentatives (ADR-0009) : son état et l'instant présent, ou le refus s'il faut attendre. */
  async #attemptGate(): Promise<Result<{ readonly throttle: ThrottleState; readonly now: number }, VaultError>> {
    const now = this.#deps.clock.now();
    const throttle = parseThrottle(await this.#deps.throttle.load());
    return nextAttemptAt(throttle, now) > now ? err('trop-de-tentatives') : ok({ throttle, now });
  }

  /**
   * Vérifie la phrase de passe, sous la limitation des tentatives, et ouvre le coffre. L'appelant efface la DEK ;
   * la phrase reste à la charge de celui qui l'a encodée.
   */
  async #authenticate(encoded: Result<Uint8Array<ArrayBuffer>, PassphraseError>): Promise<Result<AuthenticatedVault, VaultError>> {
    const gate = await this.#attemptGate();
    if (!gate.ok) {
      return gate;
    }
    const { throttle, now } = gate.value;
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

  /** Clé de session présente : le coffre est déverrouillé, si elle convient encore (vérifié par `#openUnlocked`). */
  async #hasSessionKey(): Promise<boolean> {
    const dataKey = await this.#sessionKey();
    if (dataKey === undefined) {
      return false;
    }
    wipe(dataKey);
    return true;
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
  /** Écrit le coffre et rend sa forme stockée. */
  async #writeVault(header: VaultHeader, passphrase: Uint8Array, dataKey: Uint8Array<ArrayBuffer>, payload: VaultPayload): Promise<StoredEnvelope> {
    const kek = await deriveKeyEncryptionKey(this.#deps.kdf, passphrase, header);
    const wrappedDek = await wrapDataKey(kek, header, dataKey, this.#deps.random);
    const sealed = await this.#encryptPayload(dataKey, header, payload);
    const stored = serializeEnvelope({ header, wrappedDek, payload: sealed });
    await this.#deps.vaults.save(stored);
    return stored;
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
