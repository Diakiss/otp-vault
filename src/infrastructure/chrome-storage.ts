/**
 * Adaptateurs des ports du coffre sur chrome.storage (ADR-0009, ADR-0010, ADR-0015, ADR-0016). `local` est durable ;
 * `session` reste en mémoire vive, se vide au redémarrage du navigateur et n'est lisible que par les contextes de
 * l'extension. Chaque port occupe une clé ; une valeur absente se lit `undefined`.
 */
import type { StoredEnvelope } from '../core/crypto/vault-envelope.ts';
import type { StoredBackupReminder } from '../core/vault/backup-reminder.ts';
import type { StoredFingerprint } from '../core/vault/fingerprint-unlock.ts';
import type {
  ActivityStore,
  BackupReminderRepository,
  FingerprintRepository,
  RecordRepository,
  SessionKeyStore,
  SettingsRepository,
  ThrottleRepository,
  VaultRepository,
} from '../core/vault/ports.ts';
import type { VaultSettings } from '../core/vault/settings.ts';
import type { ThrottleState } from '../core/vault/unlock-throttle.ts';

/** Ce que les adaptateurs utilisent de chrome.storage.StorageArea : de quoi le remplacer dans les tests. */
export interface StorageAreaLike {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

export const STORAGE_KEYS = {
  vault: 'vault',
  throttle: 'unlockThrottle',
  settings: 'settings',
  dataKey: 'dataKey',
  lastActivity: 'lastActivity',
  fingerprint: 'fingerprintUnlock',
  backupReminder: 'backupReminder',
} as const;

/** Une clé d'une zone de stockage. */
class StorageSlot {
  readonly #area: StorageAreaLike;
  readonly #key: string;

  constructor(area: StorageAreaLike, key: string) {
    this.#area = area;
    this.#key = key;
  }

  async load(): Promise<unknown> {
    const items = await this.#area.get(this.#key);
    return items[this.#key];
  }

  save(value: unknown): Promise<void> {
    return this.#area.set({ [this.#key]: value });
  }

  remove(): Promise<void> {
    return this.#area.remove(this.#key);
  }
}

export function vaultRepository(local: StorageAreaLike): VaultRepository {
  const slot = new StorageSlot(local, STORAGE_KEYS.vault);
  const repository: VaultRepository = {
    load: () => slot.load(),
    save: (envelope: StoredEnvelope) => slot.save(envelope),
    remove: () => slot.remove(),
  };
  return repository;
}

/** Copie de la DEK protégée par l'empreinte (ADR-0015) : à part du coffre, donc hors des sauvegardes. */
/** Fiche rangée à part du coffre, sous sa propre clé. */
function recordRepository<T>(local: StorageAreaLike, key: string): RecordRepository<T> {
  const slot = new StorageSlot(local, key);
  return {
    load: () => slot.load(),
    save: (record: T) => slot.save(record),
    remove: () => slot.remove(),
  };
}

export function fingerprintRepository(local: StorageAreaLike): FingerprintRepository {
  return recordRepository<StoredFingerprint>(local, STORAGE_KEYS.fingerprint);
}

export function backupReminderRepository(local: StorageAreaLike): BackupReminderRepository {
  return recordRepository<StoredBackupReminder>(local, STORAGE_KEYS.backupReminder);
}

export function throttleRepository(local: StorageAreaLike): ThrottleRepository {
  const slot = new StorageSlot(local, STORAGE_KEYS.throttle);
  const repository: ThrottleRepository = { load: () => slot.load(), save: (state: ThrottleState) => slot.save(state) };
  return repository;
}

export function settingsRepository(local: StorageAreaLike): SettingsRepository {
  const slot = new StorageSlot(local, STORAGE_KEYS.settings);
  const repository: SettingsRepository = { load: () => slot.load(), save: (settings: VaultSettings) => slot.save(settings) };
  return repository;
}

export function sessionKeyStore(session: StorageAreaLike): SessionKeyStore {
  const slot = new StorageSlot(session, STORAGE_KEYS.dataKey);
  const store: SessionKeyStore = { load: () => slot.load(), save: (encodedKey: string) => slot.save(encodedKey), clear: () => slot.remove() };
  return store;
}

export function activityStore(session: StorageAreaLike): ActivityStore {
  const slot = new StorageSlot(session, STORAGE_KEYS.lastActivity);
  const store: ActivityStore = { load: () => slot.load(), save: (atMs: number) => slot.save(atMs) };
  return store;
}
