import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FINGERPRINT_FORMAT,
  FINGERPRINT_VERSION,
  FingerprintUnlock,
  MAX_CREDENTIAL_ID_BYTES,
  PASSPHRASE_INTERVAL_MS,
  PRF_SALT_BYTES,
  type StoredFingerprint,
} from '../../../../src/core/vault/fingerprint-unlock.ts';
import { decodeBase64, encodeBase64 } from '../../../../src/shared/base64.ts';
import { ascii } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { counterRandom, FakeClock } from './fakes.ts';
import { enrolmentOf, MemoryFingerprintRepository, prfSecret } from './fingerprint-fakes.ts';

const VAULT_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER_VAULT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const DATA_KEY = Uint8Array.from({ length: 32 }, (_, index) => 0xa0 ^ index);
const ENROLMENT = enrolmentOf(1);
const INACTIVE = { ok: false, error: 'empreinte-inactive' } as const;
const REFUSED = { ok: false, error: 'empreinte-refusee' } as const;
const PASSPHRASE_REQUIRED = { ok: false, error: 'phrase-de-passe-requise' } as const;

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };

interface Fixture {
  readonly repository: MemoryFingerprintRepository;
  readonly clock: FakeClock;
  readonly fingerprint: FingerprintUnlock;
}

function fixture(): Fixture {
  const repository = new MemoryFingerprintRepository();
  const clock = new FakeClock();
  return { repository, clock, fingerprint: new FingerprintUnlock({ repository, clock, random: counterRandom() }) };
}

async function enabled(): Promise<Fixture> {
  const current = fixture();
  expectOk(await current.fingerprint.enable(VAULT_ID, DATA_KEY.slice(), ENROLMENT));
  return current;
}

/** Enregistrement stocké, modifiable en place, comme pourrait le modifier un logiciel malveillant. */
function stored(current: Fixture): Mutable<StoredFingerprint> {
  return current.repository.stored as Mutable<StoredFingerprint>;
}

function flipFirstBit(base64: string): string {
  const bytes = expectOk(decodeBase64(base64));
  bytes[0] = (bytes[0] ?? 0) ^ 1;
  return encodeBase64(bytes);
}

function bytesOf(length: number): string {
  return encodeBase64(new Uint8Array(length).fill(9));
}

describe('FingerprintUnlock : activation (ADR-0015)', () => {
  it('reste inactive tant qu\'elle n\'est pas activée, avec un identifiant d\'utilisateur tiré du coffre', async () => {
    const { fingerprint } = fixture();
    assert.deepEqual(await fingerprint.status(VAULT_ID), { state: 'inactive', userHandle: encodeBase64(ascii(VAULT_ID)) });
    assert.deepEqual(await fingerprint.open(VAULT_ID, prfSecret(1)), INACTIVE);
  });

  it('enregistre une seconde copie chiffrée de la DEK, sans la DEK ni le secret en clair', async () => {
    const current = await enabled();
    const record = stored(current);
    assert.deepEqual(Object.keys(record).sort(), ['credentialId', 'format', 'passphraseCheckedAtMs', 'prfSalt', 'vaultId', 'version', 'wrappedDek']);
    assert.equal(record.format, FINGERPRINT_FORMAT);
    assert.equal(record.version, FINGERPRINT_VERSION);
    assert.equal(record.vaultId, VAULT_ID);
    assert.equal(record.credentialId, ENROLMENT.credentialId);
    assert.equal(record.prfSalt, ENROLMENT.prfSalt);
    assert.equal(record.passphraseCheckedAtMs, current.clock.now());
    assert.equal(expectOk(decodeBase64(record.wrappedDek.ciphertext)).length, DATA_KEY.length + 16);
    const json = JSON.stringify(record);
    assert.ok(!json.includes(encodeBase64(DATA_KEY)), 'DEK en clair');
    assert.ok(!json.includes(ENROLMENT.prfSecret), 'secret PRF en clair');
  });

  it('donne l\'état actif : identifiant de la clé d\'accès et sel PRF, phrase de passe pas encore redemandée', async () => {
    const { fingerprint } = await enabled();
    assert.deepEqual(await fingerprint.status(VAULT_ID), {
      state: 'active',
      credentialId: ENROLMENT.credentialId,
      prfSalt: ENROLMENT.prfSalt,
      passphraseDue: false,
    });
  });

  it('refuse une activation mal formée, sans rien enregistrer', async () => {
    const cases: readonly [string, Partial<typeof ENROLMENT>][] = [
      ['identifiant vide', { credentialId: '' }],
      ['identifiant trop long', { credentialId: bytesOf(MAX_CREDENTIAL_ID_BYTES + 1) }],
      ['identifiant hors base64', { credentialId: 'pas du base64 !' }],
      ['sel trop court', { prfSalt: bytesOf(PRF_SALT_BYTES - 1) }],
      ['sel trop long', { prfSalt: bytesOf(PRF_SALT_BYTES + 1) }],
      ['secret trop court', { prfSecret: bytesOf(31) }],
      ['secret trop long', { prfSecret: bytesOf(33) }],
      ['secret hors base64', { prfSecret: '***' }],
    ];
    for (const [label, change] of cases) {
      const current = fixture();
      assert.deepEqual(await current.fingerprint.enable(VAULT_ID, DATA_KEY.slice(), { ...ENROLMENT, ...change }), REFUSED, label);
      assert.equal(current.repository.stored, undefined, label);
    }
  });

  it('accepte un identifiant de clé d\'accès de la taille maximale de WebAuthn', async () => {
    const current = fixture();
    expectOk(await current.fingerprint.enable(VAULT_ID, DATA_KEY.slice(), { ...ENROLMENT, credentialId: bytesOf(MAX_CREDENTIAL_ID_BYTES) }));
    assert.deepEqual(expectOk(await current.fingerprint.open(VAULT_ID, ENROLMENT.prfSecret)), DATA_KEY);
  });

  it('se désactive', async () => {
    const { fingerprint } = await enabled();
    await fingerprint.remove();
    assert.equal((await fingerprint.status(VAULT_ID)).state, 'inactive');
    assert.deepEqual(await fingerprint.open(VAULT_ID, ENROLMENT.prfSecret), INACTIVE);
  });
});

describe('FingerprintUnlock : ouverture (ADR-0015)', () => {
  it('rend la DEK avec le bon secret, et la refuse avec un autre', async () => {
    const { fingerprint } = await enabled();
    assert.deepEqual(expectOk(await fingerprint.open(VAULT_ID, ENROLMENT.prfSecret)), DATA_KEY);
    assert.deepEqual(await fingerprint.open(VAULT_ID, prfSecret(2)), REFUSED);
  });

  it('refuse un secret mal formé', async () => {
    const { fingerprint } = await enabled();
    for (const secret of ['', 'pas du base64 !', bytesOf(31), bytesOf(33), `${ENROLMENT.prfSecret}AAAA`]) {
      assert.deepEqual(await fingerprint.open(VAULT_ID, secret), REFUSED, secret);
    }
  });

  it('refuse une copie modifiée : IV, chiffré, identifiant de clé d\'accès, sel ou coffre', async () => {
    const changes: readonly [string, (record: Mutable<StoredFingerprint>) => void, string][] = [
      ['IV', (record) => (record.wrappedDek.iv = flipFirstBit(record.wrappedDek.iv)), VAULT_ID],
      ['chiffré', (record) => (record.wrappedDek.ciphertext = flipFirstBit(record.wrappedDek.ciphertext)), VAULT_ID],
      ['identifiant de clé d\'accès', (record) => (record.credentialId = flipFirstBit(record.credentialId)), VAULT_ID],
      ['sel PRF', (record) => (record.prfSalt = flipFirstBit(record.prfSalt)), VAULT_ID],
      ['copie reprise pour un autre coffre', (record) => (record.vaultId = OTHER_VAULT_ID), OTHER_VAULT_ID],
    ];
    for (const [label, change, vaultId] of changes) {
      const current = await enabled();
      change(stored(current));
      assert.deepEqual(await current.fingerprint.open(vaultId, ENROLMENT.prfSecret), REFUSED, label);
    }
  });

  it('traite comme inactive l\'empreinte d\'un autre coffre, et l\'efface au premier essai', async () => {
    const current = await enabled();
    assert.equal((await current.fingerprint.status(OTHER_VAULT_ID)).state, 'inactive');
    assert.deepEqual(await current.fingerprint.open(OTHER_VAULT_ID, ENROLMENT.prfSecret), INACTIVE);
    assert.equal(current.repository.stored, undefined);
  });

  it('traite comme inactive une valeur illisible, et l\'efface au premier essai', async () => {
    // Valeurs que le type stocké interdit : l'enregistrement est vu comme un objet JSON quelconque.
    const changes: readonly [string, (record: Record<string, unknown>, box: Record<string, unknown>) => void][] = [
      ['clé en trop', (record) => (record['extra'] = 1)],
      ['autre format', (record) => (record['format'] = 'otp-vault')],
      ['autre version', (record) => (record['version'] = 2)],
      ['coffre trop long', (record) => (record['vaultId'] = `${VAULT_ID}-`)],
      ['date illisible', (record) => (record['passphraseCheckedAtMs'] = '2026-12-12')],
      ['date absente', (record) => (record['passphraseCheckedAtMs'] = null)],
      // NaN échapperait à la règle des 14 jours : toute comparaison avec lui est fausse.
      ['date non numérique', (record) => (record['passphraseCheckedAtMs'] = Number.NaN)],
      ['date infinie', (record) => (record['passphraseCheckedAtMs'] = Number.POSITIVE_INFINITY)],
      ['identifiant vide', (record) => (record['credentialId'] = '')],
      ['sel trop court', (record) => (record['prfSalt'] = bytesOf(PRF_SALT_BYTES - 1))],
      ['copie tronquée', (_record, box) => (box['ciphertext'] = bytesOf(47))],
      ['copie sans IV', (_record, box) => delete box['iv']],
    ];
    for (const [label, change] of changes) {
      const current = await enabled();
      const record = current.repository.stored as Record<string, unknown>;
      change(record, record['wrappedDek'] as Record<string, unknown>);
      assert.equal((await current.fingerprint.status(VAULT_ID)).state, 'inactive', label);
      assert.deepEqual(await current.fingerprint.open(VAULT_ID, ENROLMENT.prfSecret), INACTIVE, label);
      assert.equal(current.repository.stored, undefined, label);
    }
    const unreadable = fixture();
    unreadable.repository.stored = 'pas un enregistrement';
    assert.deepEqual(await unreadable.fingerprint.open(VAULT_ID, ENROLMENT.prfSecret), INACTIVE);
    assert.equal(unreadable.repository.stored, undefined);
  });

  it('ne relit qu\'un identifiant de coffre de la forme d\'un UUID, même s\'il est celui demandé', async () => {
    for (const vaultId of ['court', `${VAULT_ID}0`]) {
      const current = fixture();
      expectOk(await current.fingerprint.enable(vaultId, DATA_KEY.slice(), ENROLMENT));
      assert.equal((await current.fingerprint.status(vaultId)).state, 'inactive', vaultId);
      assert.deepEqual(await current.fingerprint.open(vaultId, ENROLMENT.prfSecret), INACTIVE, vaultId);
    }
  });
});

describe('FingerprintUnlock : phrase de passe redemandée (ADR-0015)', () => {
  it('redemande la phrase de passe au bout de 14 jours', async () => {
    const { fingerprint, clock } = await enabled();
    clock.advance(PASSPHRASE_INTERVAL_MS - 1);
    assert.deepEqual(expectOk(await fingerprint.open(VAULT_ID, ENROLMENT.prfSecret)), DATA_KEY);
    clock.advance(1);
    assert.deepEqual(await fingerprint.status(VAULT_ID), {
      state: 'active',
      credentialId: ENROLMENT.credentialId,
      prfSalt: ENROLMENT.prfSalt,
      passphraseDue: true,
    });
    assert.deepEqual(await fingerprint.open(VAULT_ID, ENROLMENT.prfSecret), PASSPHRASE_REQUIRED);
  });

  it('redemande la phrase de passe si l\'horloge recule', async () => {
    const { fingerprint, clock } = await enabled();
    clock.advance(-1);
    assert.deepEqual(await fingerprint.open(VAULT_ID, ENROLMENT.prfSecret), PASSPHRASE_REQUIRED);
  });

  it('repart pour 14 jours quand la phrase de passe ouvre le coffre', async () => {
    const current = await enabled();
    current.clock.advance(PASSPHRASE_INTERVAL_MS);
    await current.fingerprint.passphraseVerified(VAULT_ID);
    assert.equal(stored(current).passphraseCheckedAtMs, current.clock.now());
    assert.deepEqual(expectOk(await current.fingerprint.open(VAULT_ID, ENROLMENT.prfSecret)), DATA_KEY);
  });

  it('ignore la phrase de passe d\'un autre coffre, et n\'écrit rien sans empreinte', async () => {
    const empty = fixture();
    await empty.fingerprint.passphraseVerified(VAULT_ID);
    assert.equal(empty.repository.saves, 0);
    const current = await enabled();
    current.clock.advance(PASSPHRASE_INTERVAL_MS);
    await current.fingerprint.passphraseVerified(OTHER_VAULT_ID);
    assert.deepEqual(await current.fingerprint.open(VAULT_ID, ENROLMENT.prfSecret), PASSPHRASE_REQUIRED);
  });
});
