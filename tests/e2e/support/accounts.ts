/** Comptes des tests de bout en bout : secrets des vecteurs de la RFC 6238, publics, jamais de vrais comptes. */
import type { ImportedAccountDto } from '../../../src/messaging/protocol.ts';

export const ALICE: ImportedAccountDto = {
  issuer: 'Exemple',
  account: 'alice@example.com',
  secret: Buffer.from('12345678901234567890').toString('base64'),
  algorithm: 'SHA-1',
  digits: 6,
  periodSeconds: 30,
};

export const BOB: ImportedAccountDto = {
  issuer: 'Banque',
  account: 'bob',
  secret: Buffer.from('12345678901234567890123456789012').toString('base64'),
  algorithm: 'SHA-256',
  digits: 8,
  periodSeconds: 60,
};

export const ACCOUNTS: readonly ImportedAccountDto[] = [ALICE, BOB];
