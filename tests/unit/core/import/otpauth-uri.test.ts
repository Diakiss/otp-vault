import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { parseOtpauthUri } from '../../../../src/core/import/otpauth-uri.ts';
import { MAX_LINK_LENGTH } from '../../../../src/core/import/uri-query.ts';
import { toOtpauthUri } from '../../../fixtures/migration-encoder.ts';
import { ascii } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { fixtureAccountArbitrary } from './arbitraries.ts';

/** Exemple de la documentation « Key Uri Format » de Google Authenticator : clé « Hello! » suivie de 0xDEADBEEF. */
const GOOGLE_EXAMPLE = 'otpauth://totp/Example:alice@google.com?secret=JBSWY3DPEHPK3PXP&issuer=Example';
const GOOGLE_EXAMPLE_KEY = Uint8Array.from([...ascii('Hello!'), 0xde, 0xad, 0xbe, 0xef]);
const ALGORITHM_NAMES = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512', MD5: 'MD5' } as const;
const NEAR_OTPAUTH_CHARS = Array.from('totp/?=&%secrtisu:AZ27a');

function link(query: string, type = 'totp', label = 'Acme:alice'): string {
  return `otpauth://${type}/${label}?${query}`;
}

describe('parseOtpauthUri', () => {
  it('lit l\'exemple de la documentation de Google, avec les valeurs par défaut', () => {
    assert.deepEqual(expectOk(parseOtpauthUri(GOOGLE_EXAMPLE)), {
      kind: 'totp',
      secret: GOOGLE_EXAMPLE_KEY,
      name: 'Example:alice@google.com',
      issuer: 'Example',
      algorithm: 'SHA-1',
      digits: 6,
      periodSeconds: 30,
    });
  });

  it('lit l\'algorithme sans tenir compte de la casse ASCII, le nombre de chiffres et la période', () => {
    const account = expectOk(parseOtpauthUri(link('secret=JBSWY3DP&algorithm=sha256&digits=8&period=60')));
    assert.deepEqual([account.algorithm, account.digits, account.periodSeconds], ['SHA-256', 8, 60]);
    assert.equal(expectOk(parseOtpauthUri(link('secret=JBSWY3DP&algorithm=Sha512'))).algorithm, 'SHA-512');
  });

  it('transmet tels quels un algorithme inconnu et des nombres mal formés, que les règles du compte refuseront', () => {
    const account = expectOk(parseOtpauthUri(link('secret=JBSWY3DP&algorithm=MD5&digits=six&period=-30')));
    assert.equal(account.algorithm, 'MD5');
    assert.ok(Number.isNaN(account.digits));
    assert.ok(Number.isNaN(account.periodSeconds));
  });

  it('reconnaît le type en minuscules comme en majuscules ASCII', () => {
    assert.equal(expectOk(parseOtpauthUri(link('secret=JBSWY3DP', 'TOTP'))).kind, 'totp');
    assert.equal(expectOk(parseOtpauthUri(link('secret=JBSWY3DP&counter=4', 'hotp'))).kind, 'hotp');
    assert.equal(expectOk(parseOtpauthUri(link('secret=JBSWY3DP', 'motp'))).kind, 'inconnu');
  });

  it('ne convertit pas la casse hors ASCII : « ſha1 » n\'est pas SHA-1, « ＴＯＴＰ » n\'est pas TOTP', () => {
    assert.equal(expectOk(parseOtpauthUri(link('secret=JBSWY3DP&algorithm=%C5%BFha1'))).algorithm, 'ſha1');
    assert.equal(expectOk(parseOtpauthUri(link('secret=JBSWY3DP', 'ＴＯＴＰ'))).kind, 'inconnu');
  });

  it('décode le libellé et l\'émetteur, sans changer + en espace', () => {
    const account = expectOk(parseOtpauthUri(link('secret=JBSWY3DP&issuer=Acme%20%26%20Co+', 'totp', 'Acme%20%26%20Co%3Aalice+bob%40exemple.fr')));
    assert.deepEqual([account.name, account.issuer], ['Acme & Co:alice+bob@exemple.fr', 'Acme & Co+']);
    assert.equal(expectOk(parseOtpauthUri(link('secret=JBSWY3DP', 'totp', ''))).name, '');
  });

  it('accepte un secret en minuscules, ou complété par =', () => {
    assert.deepEqual(expectOk(parseOtpauthUri(link('secret=jbswy3dpehpk3pxp'))).secret, GOOGLE_EXAMPLE_KEY);
    assert.deepEqual(expectOk(parseOtpauthUri(link('secret=MZXW6%3D%3D%3D'))).secret, ascii('foo'));
  });

  it('refuse un lien mal formé', () => {
    const links = [
      'otpauth://totp?secret=JBSWY3DP',
      'otpauth://totp/alice',
      'otpauth://totp?x/y=1',
      'otpauth:/totp/alice?secret=JBSWY3DP',
      'http://totp/alice?secret=JBSWY3DP',
    ];
    for (const text of links) {
      assert.deepEqual(parseOtpauthUri(text), { ok: false, error: 'lien-non-reconnu' }, text);
    }
  });

  it('refuse un lien trop long, sans secret, avec un paramètre en double ou mal encodé', () => {
    assert.deepEqual(parseOtpauthUri(link(`secret=${'A'.repeat(MAX_LINK_LENGTH)}`)), { ok: false, error: 'lien-trop-long' });
    assert.deepEqual(parseOtpauthUri(link('issuer=Acme')), { ok: false, error: 'parametre-absent' });
    assert.deepEqual(parseOtpauthUri(link('secret=JBSWY3DP&secret=MZXW6YTB')), { ok: false, error: 'parametre-en-double' });
    assert.deepEqual(parseOtpauthUri(link('secret=JBSWY3DP', 'totp', '%ZZ')), { ok: false, error: 'encodage-url-invalide' });
    assert.deepEqual(parseOtpauthUri(link('secret=JBSWY3DP&issuer=%ZZ')), { ok: false, error: 'encodage-url-invalide' });
  });

  it('refuse un secret qui n\'est pas du base32', () => {
    for (const secret of ['JBSWY3D1', 'JBSW%20Y3DP', 'J', 'JBSWY3DP%3D']) {
      assert.deepEqual(parseOtpauthUri(link(`secret=${secret}`)), { ok: false, error: 'secret-illisible' }, secret);
    }
  });

  it('redonne le compte encodé dans un lien (aller-retour)', () => {
    fc.assert(
      fc.property(fixtureAccountArbitrary, fc.integer({ min: 1, max: 300 }), (fixture, periodSeconds) => {
        assert.deepEqual(expectOk(parseOtpauthUri(toOtpauthUri(fixture, periodSeconds))), {
          kind: fixture.type === 'TOTP' ? 'totp' : 'hotp',
          secret: Uint8Array.from(fixture.secret),
          name: `${fixture.issuer}:${fixture.name}`,
          issuer: fixture.issuer,
          algorithm: ALGORITHM_NAMES[fixture.algorithm],
          digits: fixture.digits,
          periodSeconds,
        });
      }),
    );
  });

  it('ne lève jamais d\'exception, quel que soit le texte qui suit otpauth://', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.string({ unit: 'binary', maxLength: 200 }), fc.string({ unit: fc.constantFrom(...NEAR_OTPAUTH_CHARS), maxLength: 60 })),
        (rest) => {
          assert.equal(typeof parseOtpauthUri(`otpauth://${rest}`).ok, 'boolean');
        },
      ),
      { numRuns: 500 },
    );
  });
});
