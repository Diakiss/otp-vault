import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  defaultSelection,
  EMPTY_SESSION,
  isReadyForPreview,
  previewEntries,
  readText,
  selectedAccounts,
  sessionAccounts,
  sessionProgress,
  wipeImport,
  type ImportSession,
} from '../../../src/ui/import/import-session.ts';
import { encodeMigrationPayload, toMigrationUri, toOtpauthUri, type FixtureAccount } from '../../fixtures/migration-encoder.ts';

function account(index: number, overrides: Partial<FixtureAccount> = {}): FixtureAccount {
  return {
    secret: Uint8Array.from({ length: 20 }, (_, position) => (index * 37 + position * 11) & 0xff),
    name: `compte${String(index)}`,
    issuer: `Émetteur ${String(index)}`,
    algorithm: 'SHA1',
    digits: 6,
    type: 'TOTP',
    counter: 0,
    ...overrides,
  };
}

function part(id: number, size: number, index: number, accounts: readonly FixtureAccount[]): string {
  return toMigrationUri(encodeMigrationPayload({ accounts, size, index, id }));
}

function readAll(texts: readonly string[], session: ImportSession = EMPTY_SESSION): ImportSession {
  return texts.reduce((current, text) => readText(current, text).session, session);
}

const OTPAUTH = toOtpauthUri(account(1), 30);
const PARTS = [part(7, 3, 0, [account(10)]), part(7, 3, 1, [account(11), account(12)]), part(7, 3, 2, [account(13)])];

describe('readText', () => {
  it('ajoute un compte otpauth://, puis ignore le même lien relu', () => {
    const first = readText(EMPTY_SESSION, OTPAUTH);
    assert.deepEqual(first.outcome, { kind: 'compte-ajoute' });
    assert.equal(sessionAccounts(first.session).length, 1);
    assert.equal(isReadyForPreview(first.session), true);
    const again = readText(first.session, `  ${OTPAUTH}\n`);
    assert.deepEqual(again.outcome, { kind: 'deja-lu' });
    assert.equal(again.session, first.session);
  });

  it('refuse un texte illisible sans changer la session', () => {
    const step = readText(EMPTY_SESSION, 'n\'importe quoi');
    assert.deepEqual(step.outcome, { kind: 'refuse', error: 'lien-non-reconnu' });
    assert.equal(step.session, EMPTY_SESSION);
  });

  it('suit la progression d\'un export en plusieurs QR, et attend qu\'il soit complet', () => {
    const first = readText(EMPTY_SESSION, PARTS[1] ?? '');
    assert.deepEqual(first.outcome, { kind: 'qr-ajoute', progress: { received: 1, total: 3 } });
    assert.equal(sessionProgress(first.session), '1/3');
    assert.equal(isReadyForPreview(first.session), false);
    const complete = readAll([PARTS[0] ?? '', PARTS[2] ?? ''], first.session);
    assert.equal(sessionProgress(complete), '3/3');
    assert.equal(isReadyForPreview(complete), true);
    assert.deepEqual(
      sessionAccounts(complete).map(({ name }) => name),
      ['compte10', 'compte11', 'compte12', 'compte13'],
    );
  });

  it('refuse un QR d\'un autre export pendant la lecture d\'un export', () => {
    const started = readText(EMPTY_SESSION, PARTS[0] ?? '').session;
    const other = readText(started, part(8, 1, 0, [account(20)]));
    assert.deepEqual(other.outcome, { kind: 'refuse', error: 'lot-different' });
    assert.equal(other.session, started);
  });

  it('reconnaît un QR déjà lu, même encodé autrement', () => {
    const link = PARTS[0] ?? '';
    const variant = link.replace(/%[0-9A-F]{2}/u, (escape) => escape.toLowerCase());
    assert.notEqual(variant, link);
    const started = readText(EMPTY_SESSION, link).session;
    const again = readText(started, variant);
    assert.deepEqual(again.outcome, { kind: 'deja-lu' });
    assert.equal(again.session.batch, started.batch);
  });

  it('garde les comptes de l\'export, dans l\'ordre de ses QR, puis ceux des liens (propriété)', () => {
    fc.assert(
      fc.property(fc.shuffledSubarray([...PARTS, OTPAUTH], { minLength: 4, maxLength: 4 }), (texts) => {
        const session = readAll(texts);
        assert.equal(isReadyForPreview(session), true);
        assert.deepEqual(
          previewEntries(session).map(({ issuer, account }) => `${issuer}/${account}`),
          ['Émetteur 10/compte10', 'Émetteur 11/compte11', 'Émetteur 12/compte12', 'Émetteur 13/compte13', 'Émetteur 1/compte1'],
        );
        assert.equal(readAll(texts, session), session, 'Tout relire ne change rien.');
      }),
      { numRuns: 50 },
    );
  });
});

describe('aperçu et envoi', () => {
  it('coche les seuls comptes prêts, et n\'envoie que ceux qui restent cochés', () => {
    const session = readAll([part(9, 1, 0, [account(30), account(31, { type: 'HOTP', counter: 2 }), account(32, { algorithm: 'MD5' })]), OTPAUTH]);
    const entries = previewEntries(session);
    assert.deepEqual(
      entries.map((entry) => entry.status),
      ['pret', 'refuse', 'refuse', 'pret'],
    );
    const selection = defaultSelection(entries);
    assert.deepEqual([...selection], [0, 3]);
    assert.deepEqual(
      selectedAccounts(entries, selection).map(({ issuer }) => issuer),
      ['Émetteur 30', 'Émetteur 1'],
    );
    assert.deepEqual(
      selectedAccounts(entries, new Set([1, 3])).map(({ issuer }) => issuer),
      ['Émetteur 1'],
    );
    const [first] = selectedAccounts(entries, new Set([0]));
    assert.equal(first?.secret, Buffer.from(account(30).secret).toString('base64'));
  });

  it('efface les secrets de la session et de l\'aperçu, comptes refusés compris', () => {
    const session = readAll([OTPAUTH, part(11, 1, 0, [account(40), account(41, { type: 'HOTP', counter: 1 })])]);
    const entries = previewEntries(session);
    assert.deepEqual(
      entries.map((entry) => entry.status),
      ['pret', 'refuse', 'pret'],
    );
    wipeImport(session, entries);
    for (const raw of sessionAccounts(session)) {
      assert.ok(raw.secret.every((byte) => byte === 0));
    }
    for (const entry of entries) {
      assert.ok(entry.status === 'refuse' || entry.parameters.secret.every((byte) => byte === 0));
    }
  });

  it('n\'affiche aucune progression sans export en cours, et rien n\'est prêt dans une session vide', () => {
    assert.equal(sessionProgress(EMPTY_SESSION), undefined);
    assert.equal(sessionProgress(readText(EMPTY_SESSION, OTPAUTH).session), undefined);
    assert.equal(isReadyForPreview(EMPTY_SESSION), false);
  });
});
