/**
 * Dépôt factice d'une fiche rangée à part du coffre : en mémoire, en passant par JSON comme chrome.storage. Le test
 * peut lire ou remplacer la valeur stockée, comme pourrait le faire un logiciel malveillant.
 */
import type { RecordRepository } from '../../../../src/core/vault/ports.ts';

export class MemoryRecordRepository<T> implements RecordRepository<T> {
  stored: unknown = undefined;
  saves = 0;

  load(): Promise<unknown> {
    return Promise.resolve(this.stored);
  }

  save(record: T): Promise<void> {
    this.stored = JSON.parse(JSON.stringify(record)) as unknown;
    this.saves += 1;
    return Promise.resolve();
  }

  remove(): Promise<void> {
    this.stored = undefined;
    return Promise.resolve();
  }
}
