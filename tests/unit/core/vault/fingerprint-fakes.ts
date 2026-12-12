/**
 * Empreinte factice pour les tests (ADR-0015) : dépôt en mémoire de la copie de la DEK, qui passe par JSON comme
 * chrome.storage, et activations synthétiques (identifiant de clé d'accès, sel et secret PRF tirés d'un numéro).
 */
import type { FingerprintEnrolment, StoredFingerprint } from '../../../../src/core/vault/fingerprint-unlock.ts';
import type { FingerprintRepository } from '../../../../src/core/vault/ports.ts';
import { encodeBase64 } from '../../../../src/shared/base64.ts';

export class MemoryFingerprintRepository implements FingerprintRepository {
  stored: unknown = undefined;
  saves = 0;

  load(): Promise<unknown> {
    return Promise.resolve(this.stored);
  }

  save(record: StoredFingerprint): Promise<void> {
    this.stored = JSON.parse(JSON.stringify(record)) as unknown;
    this.saves += 1;
    return Promise.resolve();
  }

  remove(): Promise<void> {
    this.stored = undefined;
    return Promise.resolve();
  }
}

function pattern(length: number, seed: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.from({ length }, (_, index) => (seed * 31 + index * 7) & 0xff);
}

/** Secret PRF synthétique, en base64, tel que la page l'envoie. */
export function prfSecret(seed: number): string {
  return encodeBase64(pattern(32, seed));
}

/** Activation synthétique : identifiant de clé d'accès de 16 octets, sel et secret PRF de 32 octets. */
export function enrolmentOf(seed: number): FingerprintEnrolment {
  return { credentialId: encodeBase64(pattern(16, seed + 100)), prfSalt: encodeBase64(pattern(32, seed + 200)), prfSecret: prfSecret(seed) };
}
