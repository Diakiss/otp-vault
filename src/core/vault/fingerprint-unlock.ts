/**
 * Déverrouillage par empreinte (ADR-0015) : une seconde copie de la DEK, chiffrée par une clé tirée du secret PRF
 * d'une clé d'accès WebAuthn, rangée à part du coffre et jamais sauvegardée. Le service du coffre l'utilise dans sa
 * file d'attente, après avoir vérifié la phrase de passe quand il le faut ; ce module ne touche ni à la session ni à
 * la limitation des tentatives.
 */
import { encodeBase64 } from '../../shared/base64.ts';
import { wipe } from '../../shared/bytes.ts';
import { isRecordWithKeys } from '../../shared/guards.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { openBox, sealBox, TAG_BYTES, type SealedBox } from '../crypto/aead.ts';
import { KEY_BYTES } from '../crypto/kdf.ts';
import { derivePrfKey, PRF_SECRET_BYTES } from '../crypto/prf-key.ts';
import type { RandomSource } from '../crypto/random.ts';
import { decodeBounded, readBox, storeBox, type StoredBox } from '../crypto/stored-box.ts';
import type { Clock, FingerprintRepository } from './ports.ts';

export const FINGERPRINT_FORMAT = 'otp-vault-empreinte';
export const FINGERPRINT_VERSION = 1;
/** Sel PRF tiré par la page à l'activation. */
export const PRF_SALT_BYTES = 32;
/** Plafond de WebAuthn pour l'identifiant d'une clé d'accès. */
export const MAX_CREDENTIAL_ID_BYTES = 1023;
/** Au-delà, l'empreinte est refusée jusqu'au prochain déverrouillage par la phrase de passe. */
export const PASSPHRASE_INTERVAL_MS = 14 * 24 * 60 * 60 * 1000;
/** Longueur d'un UUID : l'identifiant du coffre est ensuite comparé à celui de l'enveloppe. */
const VAULT_ID_CHARS = 36;
/** Clés attendues, triées (isRecordWithKeys). */
const RECORD_KEYS = ['credentialId', 'format', 'passphraseCheckedAtMs', 'prfSalt', 'vaultId', 'version', 'wrappedDek'];

export type FingerprintError = 'empreinte-inactive' | 'empreinte-refusee' | 'phrase-de-passe-requise';

/**
 * État vu par les pages : inactive, avec l'identifiant d'utilisateur de la future clé d'accès (celui du coffre, en
 * base64) ; ou active, avec ce qu'il faut pour demander le secret PRF, et la phrase de passe éventuellement redemandée.
 */
export type FingerprintStatus =
  | { readonly state: 'inactive'; readonly userHandle: string }
  | { readonly state: 'active'; readonly credentialId: string; readonly prfSalt: string; readonly passphraseDue: boolean };

/** Ce que la page envoie à l'activation, en base64 : identifiant de la clé d'accès, sel et secret PRF. */
export interface FingerprintEnrolment {
  readonly credentialId: string;
  readonly prfSalt: string;
  readonly prfSecret: string;
}

/** Forme stockée, sérialisable en JSON : les octets y sont en base64. */
export interface StoredFingerprint {
  readonly format: typeof FINGERPRINT_FORMAT;
  readonly version: typeof FINGERPRINT_VERSION;
  readonly vaultId: string;
  readonly credentialId: string;
  readonly prfSalt: string;
  readonly wrappedDek: StoredBox;
  readonly passphraseCheckedAtMs: number;
}

interface FingerprintRecord {
  readonly vaultId: string;
  readonly credentialId: Uint8Array<ArrayBuffer>;
  readonly prfSalt: Uint8Array<ArrayBuffer>;
  readonly wrappedDek: SealedBox;
  readonly passphraseCheckedAtMs: number;
}

export interface FingerprintDependencies {
  readonly repository: FingerprintRepository;
  readonly clock: Clock;
  readonly random: RandomSource;
}

export class FingerprintUnlock {
  readonly #deps: FingerprintDependencies;

  constructor(dependencies: FingerprintDependencies) {
    this.#deps = dependencies;
  }

  /** État pour ce coffre ; une valeur illisible, ou celle d'un autre coffre, vaut une empreinte inactive. */
  async status(vaultId: string): Promise<FingerprintStatus> {
    const record = await this.#load(vaultId);
    if (record === undefined) {
      return { state: 'inactive', userHandle: encodeBase64(new TextEncoder().encode(vaultId)) };
    }
    return {
      state: 'active',
      credentialId: encodeBase64(record.credentialId),
      prfSalt: encodeBase64(record.prfSalt),
      passphraseDue: isPassphraseDue(record, this.#deps.clock.now()),
    };
  }

  /** Chiffre la DEK par le secret PRF et l'enregistre ; l'appelant vient de vérifier la phrase de passe. */
  async enable(vaultId: string, dataKey: Uint8Array<ArrayBuffer>, enrolment: FingerprintEnrolment): Promise<Result<void, FingerprintError>> {
    const secret = decodeBounded(enrolment.prfSecret, PRF_SECRET_BYTES, PRF_SECRET_BYTES);
    const credentialId = decodeBounded(enrolment.credentialId, 1, MAX_CREDENTIAL_ID_BYTES);
    const prfSalt = decodeBounded(enrolment.prfSalt, PRF_SALT_BYTES, PRF_SALT_BYTES);
    if (secret === undefined || credentialId === undefined || prfSalt === undefined) {
      if (secret !== undefined) {
        wipe(secret);
      }
      return err('empreinte-refusee');
    }
    try {
      const key = await derivePrfKey(secret);
      const wrappedDek = await sealBox(key, dataKey, fingerprintAad(vaultId, credentialId, prfSalt), this.#deps.random);
      await this.#save({ vaultId, credentialId, prfSalt, wrappedDek, passphraseCheckedAtMs: this.#deps.clock.now() });
      return ok(undefined);
    } finally {
      wipe(secret);
    }
  }

  /**
   * DEK ouverte par le secret PRF ; l'appelant l'efface. Une valeur illisible, ou celle d'un autre coffre, est
   * effacée : l'empreinte est inactive. Passé le délai, la phrase de passe est redemandée avant tout déchiffrement.
   */
  async open(vaultId: string, prfSecret: string): Promise<Result<Uint8Array<ArrayBuffer>, FingerprintError>> {
    const stored = await this.#deps.repository.load();
    if (stored === undefined) {
      return err('empreinte-inactive');
    }
    const record = parseFingerprint(stored);
    if (record?.vaultId !== vaultId) {
      await this.#deps.repository.remove();
      return err('empreinte-inactive');
    }
    if (isPassphraseDue(record, this.#deps.clock.now())) {
      return err('phrase-de-passe-requise');
    }
    const secret = decodeBounded(prfSecret, PRF_SECRET_BYTES, PRF_SECRET_BYTES);
    if (secret === undefined) {
      return err('empreinte-refusee');
    }
    try {
      const aad = fingerprintAad(record.vaultId, record.credentialId, record.prfSalt);
      const dataKey = await openBox(await derivePrfKey(secret), record.wrappedDek, aad);
      return dataKey.ok ? dataKey : err('empreinte-refusee');
    } finally {
      wipe(secret);
    }
  }

  /** La phrase de passe vient d'ouvrir ce coffre : le délai repart. Sans empreinte pour ce coffre, rien ne change. */
  async passphraseVerified(vaultId: string): Promise<void> {
    const record = await this.#load(vaultId);
    if (record !== undefined) {
      await this.#save({ ...record, passphraseCheckedAtMs: this.#deps.clock.now() });
    }
  }

  remove(): Promise<void> {
    return this.#deps.repository.remove();
  }

  async #load(vaultId: string): Promise<FingerprintRecord | undefined> {
    const record = parseFingerprint(await this.#deps.repository.load());
    return record?.vaultId === vaultId ? record : undefined;
  }

  #save(record: FingerprintRecord): Promise<void> {
    return this.#deps.repository.save({
      format: FINGERPRINT_FORMAT,
      version: FINGERPRINT_VERSION,
      vaultId: record.vaultId,
      credentialId: encodeBase64(record.credentialId),
      prfSalt: encodeBase64(record.prfSalt),
      wrappedDek: storeBox(record.wrappedDek),
      passphraseCheckedAtMs: record.passphraseCheckedAtMs,
    });
  }
}

/** Phrase de passe à redemander : délai écoulé, ou horloge qui a reculé depuis la dernière vérification. */
function isPassphraseDue(record: FingerprintRecord, nowMs: number): boolean {
  return nowMs < record.passphraseCheckedAtMs || nowMs - record.passphraseCheckedAtMs >= PASSPHRASE_INTERVAL_MS;
}

/** Lecture stricte : clés exactes, format et version constants, longueurs bornées. */
function parseFingerprint(value: unknown): FingerprintRecord | undefined {
  if (!isRecordWithKeys(value, RECORD_KEYS) || value['format'] !== FINGERPRINT_FORMAT || value['version'] !== FINGERPRINT_VERSION) {
    return undefined;
  }
  const vaultId = value['vaultId'];
  const checkedAt = value['passphraseCheckedAtMs'];
  if (typeof vaultId !== 'string' || vaultId.length !== VAULT_ID_CHARS || typeof checkedAt !== 'number' || !Number.isFinite(checkedAt)) {
    return undefined;
  }
  const credentialId = decodeBounded(value['credentialId'], 1, MAX_CREDENTIAL_ID_BYTES);
  const prfSalt = decodeBounded(value['prfSalt'], PRF_SALT_BYTES, PRF_SALT_BYTES);
  const wrappedDek = readBox(value['wrappedDek'], KEY_BYTES + TAG_BYTES, KEY_BYTES + TAG_BYTES);
  if (credentialId === undefined || prfSalt === undefined || wrappedDek === undefined) {
    return undefined;
  }
  return { vaultId, credentialId, prfSalt, wrappedDek, passphraseCheckedAtMs: checkedAt };
}

/** Données associées de la copie : format, version, coffre, clé d'accès et sel, sous forme canonique. */
function fingerprintAad(vaultId: string, credentialId: Uint8Array, prfSalt: Uint8Array): Uint8Array<ArrayBuffer> {
  const fields = [FINGERPRINT_FORMAT, `v${FINGERPRINT_VERSION}`, vaultId, `cle=${encodeBase64(credentialId)}`, `sel=${encodeBase64(prfSalt)}`];
  return new TextEncoder().encode(fields.join('|'));
}
