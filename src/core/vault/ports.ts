/**
 * Ports du coffre (ADR-0009) : le domaine décrit ce dont il a besoin, la phase 5 le branche sur chrome.storage.
 * Toute valeur lue est `unknown` : elle vient d'un stockage que le domaine revalide à chaque fois.
 */
import type { StoredEnvelope } from '../crypto/vault-envelope.ts';
import type { ThrottleState } from './unlock-throttle.ts';

/** Coffre chiffré, durable (chrome.storage.local) : `undefined` à la lecture s'il n'existe pas. */
export interface VaultRepository {
  load(): Promise<unknown>;
  /** Une seule écriture, qui remplace l'enveloppe entière. */
  save(envelope: StoredEnvelope): Promise<void>;
  remove(): Promise<void>;
}

/** Clé de données du coffre déverrouillé, en base64, en mémoire vive seulement (chrome.storage.session). */
export interface SessionKeyStore {
  load(): Promise<unknown>;
  save(encodedKey: string): Promise<void>;
  clear(): Promise<void>;
}

/** Échecs de déverrouillage, durables : un redémarrage ne doit pas les effacer (chrome.storage.local). */
export interface ThrottleRepository {
  load(): Promise<unknown>;
  save(state: ThrottleState): Promise<void>;
}

/** Horloge : le domaine ne la lit jamais lui-même (ADR-0007). */
export interface Clock {
  now(): number;
}
