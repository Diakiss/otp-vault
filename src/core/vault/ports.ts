/**
 * Ports du coffre (ADR-0009) : le domaine décrit ce dont il a besoin, la phase 5 le branche sur chrome.storage.
 * Toute valeur lue est `unknown` : elle vient d'un stockage que le domaine revalide à chaque fois.
 */
import type { StoredEnvelope } from '../crypto/vault-envelope.ts';
import type { StoredBackupReminder } from './backup-reminder.ts';
import type { StoredFingerprint } from './fingerprint-unlock.ts';
import type { VaultSettings } from './settings.ts';
import type { ThrottleState } from './unlock-throttle.ts';

/** Coffre chiffré, durable (chrome.storage.local) : `undefined` à la lecture s'il n'existe pas. */
export interface VaultRepository {
  load(): Promise<unknown>;
  /** Une seule écriture, qui remplace l'enveloppe entière. */
  save(envelope: StoredEnvelope): Promise<void>;
  remove(): Promise<void>;
}

/** Fiche durable rangée à part du coffre (chrome.storage.local) : `undefined` à la lecture si elle n'existe pas. */
export interface RecordRepository<T> {
  load(): Promise<unknown>;
  save(record: T): Promise<void>;
  remove(): Promise<void>;
}

/** Copie de la DEK protégée par l'empreinte (ADR-0015) : absente tant que l'empreinte n'a pas été activée. */
export type FingerprintRepository = RecordRepository<StoredFingerprint>;

/** Fiche de la dernière sauvegarde exportée (ADR-0016) : absente tant qu'aucune sauvegarde n'a été exportée. */
export type BackupReminderRepository = RecordRepository<StoredBackupReminder>;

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

/** Alarme unique du verrouillage automatique (chrome.alarms). */
export interface LockScheduler {
  schedule(atMs: number): Promise<void>;
  cancel(): Promise<void>;
}

/** Instant de la dernière action de l'utilisateur, en mémoire vive seulement (chrome.storage.session). */
export interface ActivityStore {
  load(): Promise<unknown>;
  save(atMs: number): Promise<void>;
}

/** Réglages, durables (chrome.storage.local). */
export interface SettingsRepository {
  load(): Promise<unknown>;
  save(settings: VaultSettings): Promise<void>;
}
