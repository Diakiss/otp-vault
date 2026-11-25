import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { toImportEntry } from '../../../../src/core/import/import-entry.ts';
import { parseMigrationUri } from '../../../../src/core/import/migration-uri.ts';
import { MAX_LINK_LENGTH } from '../../../../src/core/import/uri-query.ts';
import { encodeMigrationPayload, toMigrationUri } from '../../../fixtures/migration-encoder.ts';
import { fromHex } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { batchIdArbitrary, fixtureAccountArbitrary } from './arbitraries.ts';
import { DEMO_KEY_HEX, REAL_EXPORTS } from './real-exports.ts';

const PREFIX = 'otpauth-migration://offline?data=';

function realLink(index: number): string {
  const realExport = REAL_EXPORTS[index];
  assert.ok(realExport, `export réel n° ${index}`);
  return realExport.link;
}

describe('parseMigrationUri : exports réels de Google Authenticator', () => {
  for (const realExport of REAL_EXPORTS) {
    it(`lit l'export « ${realExport.description} »`, () => {
      const payload = expectOk(parseMigrationUri(realExport.link));
      assert.deepEqual(payload.batch, { size: 1, index: 0, id: realExport.batchId });
      assert.deepEqual(
        payload.accounts.map(({ kind, name, issuer }) => ({ kind, name, issuer })),
        realExport.accounts,
      );
      for (const account of payload.accounts) {
        assert.deepEqual(account.secret, fromHex(DEMO_KEY_HEX));
        assert.deepEqual([account.algorithm, account.digits, account.periodSeconds], ['SHA-1', 6, 30]);
      }
    });
  }

  it('donne l\'aperçu attendu : comptes prêts, compte HOTP signalé, émetteur déduit du nom', () => {
    const entries = REAL_EXPORTS.flatMap((realExport) => expectOk(parseMigrationUri(realExport.link)).accounts.map(toImportEntry));
    assert.deepEqual(
      entries.map((entry) => [entry.status, entry.issuer, entry.account, entry.status === 'refuse' ? entry.reason : '']),
      [
        ['pret', 'raspberrypi', 'pi@raspberrypi', ''],
        ['pret', '', 'pi@raspberrypi', ''],
        ['pret', '', 'pi@raspberrypi', ''],
        ['pret', 'raspberrypi', 'pi@raspberrypi', ''],
        ['refuse', '', 'hotp demo', 'hotp-non-pris-en-charge'],
        ['pret', 'encoding', '¿äÄéÉ? (demo)', ''],
      ],
    );
  });
});

describe('parseMigrationUri', () => {
  it('redonne les comptes encodés dans un lien (aller-retour)', () => {
    fc.assert(
      fc.property(fc.array(fixtureAccountArbitrary, { minLength: 1, maxLength: 4 }), batchIdArbitrary, (accounts, id) => {
        const payload = expectOk(parseMigrationUri(toMigrationUri(encodeMigrationPayload({ accounts, size: 1, index: 0, id }))));
        assert.equal(payload.batch.id, id);
        assert.deepEqual(
          payload.accounts.map((account) => [account.name, account.issuer, Array.from(account.secret)]),
          accounts.map((account) => [account.name, account.issuer, Array.from(account.secret)]),
        );
      }),
    );
  });

  it('accepte un lien dont les + et les / ne sont pas encodés', () => {
    const decoded = realLink(0).replaceAll('%2B', '+').replaceAll('%2F', '/');
    assert.notEqual(decoded, realLink(0));
    assert.deepEqual(expectOk(parseMigrationUri(decoded)), expectOk(parseMigrationUri(realLink(0))));
  });

  it('refuse un lien trop long, avant toute analyse', () => {
    assert.deepEqual(parseMigrationUri(PREFIX + 'A'.repeat(MAX_LINK_LENGTH)), { ok: false, error: 'lien-trop-long' });
  });

  it('refuse un autre format ou une autre forme de lien', () => {
    const links = [
      'https://example.com/?data=AA',
      'otpauth-migration://online?data=AA',
      'OTPAUTH-MIGRATION://offline?data=AA',
      'otpauth-migration://offline',
      'otpauth://totp/alice?secret=JBSWY3DP',
    ];
    for (const link of links) {
      assert.deepEqual(parseMigrationUri(link), { ok: false, error: 'lien-non-reconnu' }, link);
    }
  });

  it('refuse un lien sans données, avec des données en double ou mal encodées', () => {
    assert.deepEqual(parseMigrationUri('otpauth-migration://offline?autre=1'), { ok: false, error: 'parametre-absent' });
    assert.deepEqual(parseMigrationUri(`${realLink(0)}&data=AA`), { ok: false, error: 'parametre-en-double' });
    assert.deepEqual(parseMigrationUri(`${PREFIX}%ZZ`), { ok: false, error: 'encodage-url-invalide' });
    assert.deepEqual(parseMigrationUri(`${PREFIX}@@@@`), { ok: false, error: 'base64-invalide' });
    assert.deepEqual(parseMigrationUri(`${PREFIX}gA%3D%3D`), { ok: false, error: 'message-tronque' });
  });

  it('ne lève jamais d\'exception sur un export altéré : bit inversé, troncature ou octet ajouté', () => {
    fc.assert(
      fc.property(
        fc.array(fixtureAccountArbitrary, { minLength: 1, maxLength: 3 }),
        fc.nat(),
        fc.nat({ max: 255 }),
        fc.constantFrom('bit', 'troncature', 'ajout'),
        (accounts, position, value, mutation) => {
          const bytes = Array.from(encodeMigrationPayload({ accounts, size: 1, index: 0, id: 7 }));
          const at = position % bytes.length;
          if (mutation === 'bit') {
            bytes[at] = (bytes[at] ?? 0) ^ (1 << (value % 8));
          } else if (mutation === 'troncature') {
            bytes.length = at;
          } else {
            bytes.splice(at, 0, value);
          }
          assert.equal(typeof parseMigrationUri(toMigrationUri(Uint8Array.from(bytes))).ok, 'boolean');
        },
      ),
      { numRuns: 500 },
    );
  });

  it('ne lève jamais d\'exception, quels que soient les octets ou le texte du paramètre data', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), fc.string({ unit: 'binary', maxLength: 200 }), (bytes, text) => {
        assert.equal(typeof parseMigrationUri(toMigrationUri(bytes)).ok, 'boolean');
        assert.equal(typeof parseMigrationUri(PREFIX + text).ok, 'boolean');
      }),
    );
  });
});
