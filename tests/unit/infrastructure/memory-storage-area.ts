import type { StorageAreaLike } from '../../../src/infrastructure/chrome-storage.ts';

/** Zone de stockage factice : comme chrome.storage, une clé absente donne un objet vide, et tout passe par JSON. */
export class MemoryStorageArea implements StorageAreaLike {
  readonly items = new Map<string, unknown>();

  get(key: string): Promise<Record<string, unknown>> {
    return Promise.resolve(this.items.has(key) ? { [key]: this.items.get(key) } : {});
  }

  set(items: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(items)) {
      this.items.set(key, JSON.parse(JSON.stringify(value)) as unknown);
    }
    return Promise.resolve();
  }

  remove(key: string): Promise<void> {
    this.items.delete(key);
    return Promise.resolve();
  }
}
