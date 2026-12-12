import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURRENT_KDF_PARAMETERS, KDF_LIMITS, type KdfParameters } from '../../../../src/core/crypto/kdf.ts';
import { sealPayload } from '../../../../src/core/crypto/vault-cipher.ts';
import { parseEnvelope, serializeEnvelope } from '../../../../src/core/crypto/vault-envelope.ts';
import { PASSPHRASE_INTERVAL_MS } from '../../../../src/core/vault/fingerprint-unlock.ts';
import { DELAY_FROM_FAILURE, NO_FAILURE, parseThrottle } from '../../../../src/core/vault/unlock-throttle.ts';
import { VaultService } from '../../../../src/core/vault/vault-service.ts';
import { decodeBase64, encodeBase64 } from '../../../../src/shared/base64.ts';
import { ascii } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { vaultFixture, type VaultFixture } from './fakes.ts';
import { enrolmentOf, MemoryFingerprintRepository, prfSecret } from './fingerprint-fakes.ts';

const PASSPHRASE = 'cheval correct pile agrafe';
const NEW_PASSPHRASE = 'une toute nouvelle phrase de passe';
const ENROLMENT = enrolmentOf(1);
const FLOOR_PARAMETERS: KdfParameters = { memoryKiB: KDF_LIMITS.memoryKiB.min, iterations: KDF_LIMITS.iterations.min, parallelism: 1 };

interface Fixture extends VaultFixture {
  readonly fingerprints: MemoryFingerprintRepository;
}

async function createdVault(): Promise<Fixture> {
  const fingerprints = new MemoryFingerprintRepository();
  const fixture = vaultFixture({ fingerprints });
  expectOk(await fixture.service.create(PASSPHRASE));
  return { ...fixture, fingerprints };
}

/** Coffre verrouillé, empreinte active. */
async function lockedWithFingerprint(): Promise<Fixture> {
  const fixture = await createdVault();
  expectOk(await fixture.service.enableFingerprint(PASSPHRASE, ENROLMENT));
  await fixture.service.lock();
  return fixture;
}

function vaultId(fixture: VaultFixture): string {
  return expectOk(parseEnvelope(fixture.vaults.stored)).header.vaultId;
}

function failures(fixture: VaultFixture): number {
  return parseThrottle(fixture.throttle.stored).failures;
}

describe('VaultService : activation de l\'empreinte (ADR-0015)', () => {
  it('n\'a rien à dire sans coffre', async () => {
    const { service } = vaultFixture({ fingerprints: new MemoryFingerprintRepository() });
    assert.deepEqual(await service.fingerprintStatus(), { ok: false, error: 'coffre-absent' });
    assert.deepEqual(await service.unlockWithFingerprint(prfSecret(1)), { ok: false, error: 'coffre-absent' });
  });

  it('reste inactive sans dépôt pour l\'empreinte', async () => {
    const fixture = vaultFixture();
    expectOk(await fixture.service.create(PASSPHRASE));
    const inactive = { ok: false, error: 'empreinte-inactive' };
    assert.deepEqual(await fixture.service.fingerprintStatus(), inactive);
    assert.deepEqual(await fixture.service.enableFingerprint(PASSPHRASE, ENROLMENT), inactive);
    assert.deepEqual(await fixture.service.disableFingerprint(PASSPHRASE), inactive);
    assert.deepEqual(await fixture.service.unlockWithFingerprint(prfSecret(1)), inactive);
  });

  it('est inactive après la création, avec l\'identifiant du coffre comme identifiant d\'utilisateur', async () => {
    const fixture = await createdVault();
    assert.deepEqual(expectOk(await fixture.service.fingerprintStatus()), {
      state: 'inactive',
      userHandle: encodeBase64(ascii(vaultId(fixture))),
    });
  });

  it('s\'active sous la phrase de passe, sans changer l\'état du coffre', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    expectOk(await fixture.service.enableFingerprint(PASSPHRASE, ENROLMENT));
    assert.deepEqual(expectOk(await fixture.service.fingerprintStatus()), {
      state: 'active',
      credentialId: ENROLMENT.credentialId,
      prfSalt: ENROLMENT.prfSalt,
      passphraseDue: false,
    });
    assert.equal((await fixture.service.status()).state, 'verrouille');
  });

  it('refuse l\'activation avec une mauvaise phrase de passe, et compte l\'échec', async () => {
    const fixture = await createdVault();
    assert.deepEqual(await fixture.service.enableFingerprint('pas la bonne phrase', ENROLMENT), { ok: false, error: 'phrase-incorrecte' });
    assert.equal(fixture.fingerprints.stored, undefined);
    assert.equal(failures(fixture), 1);
  });

  it('refuse une activation mal formée', async () => {
    const fixture = await createdVault();
    const refused = await fixture.service.enableFingerprint(PASSPHRASE, { ...ENROLMENT, prfSecret: encodeBase64(new Uint8Array(16)) });
    assert.deepEqual(refused, { ok: false, error: 'empreinte-refusee' });
    assert.equal(fixture.fingerprints.stored, undefined);
  });

  it('se désactive sous la phrase de passe seulement', async () => {
    const fixture = await lockedWithFingerprint();
    assert.deepEqual(await fixture.service.disableFingerprint('pas la bonne phrase'), { ok: false, error: 'phrase-incorrecte' });
    assert.notEqual(fixture.fingerprints.stored, undefined);
    expectOk(await fixture.service.disableFingerprint(PASSPHRASE));
    assert.equal(fixture.fingerprints.stored, undefined);
    assert.equal(expectOk(await fixture.service.fingerprintStatus()).state, 'inactive');
  });
});

describe('VaultService : déverrouillage par empreinte (ADR-0015)', () => {
  it('déverrouille avec le bon secret, et remet à zéro les échecs', async () => {
    const fixture = await lockedWithFingerprint();
    assert.deepEqual(await fixture.service.unlock('pas la bonne phrase'), { ok: false, error: 'phrase-incorrecte' });
    expectOk(await fixture.service.unlockWithFingerprint(ENROLMENT.prfSecret));
    assert.equal((await fixture.service.status()).state, 'deverrouille');
    assert.deepEqual(expectOk(await fixture.service.codes()), []);
    assert.deepEqual(parseThrottle(fixture.throttle.stored), NO_FAILURE);
  });

  it('compte un mauvais secret comme un échec, partagé avec la phrase de passe', async () => {
    const fixture = await lockedWithFingerprint();
    for (let attempt = 1; attempt < DELAY_FROM_FAILURE; attempt += 1) {
      assert.deepEqual(await fixture.service.unlockWithFingerprint(prfSecret(2)), { ok: false, error: 'empreinte-refusee' });
      assert.equal(failures(fixture), attempt);
    }
    assert.deepEqual(await fixture.service.unlock('pas la bonne phrase'), { ok: false, error: 'phrase-incorrecte' });
    assert.deepEqual(await fixture.service.unlockWithFingerprint(ENROLMENT.prfSecret), { ok: false, error: 'trop-de-tentatives' });
    assert.equal((await fixture.service.status()).state, 'verrouille');
  });

  it('redemande la phrase de passe après 14 jours, puis accepte de nouveau l\'empreinte', async () => {
    const fixture = await lockedWithFingerprint();
    fixture.clock.advance(PASSPHRASE_INTERVAL_MS);
    assert.deepEqual(await fixture.service.unlockWithFingerprint(ENROLMENT.prfSecret), { ok: false, error: 'phrase-de-passe-requise' });
    assert.equal(failures(fixture), 0);
    expectOk(await fixture.service.unlock(PASSPHRASE));
    await fixture.service.lock();
    expectOk(await fixture.service.unlockWithFingerprint(ENROLMENT.prfSecret));
  });

  it('ignore et efface la copie d\'un autre coffre', async () => {
    const fixture = await lockedWithFingerprint();
    const previous = fixture.fingerprints.stored as { readonly vaultId: string };
    await fixture.service.erase();
    expectOk(await fixture.service.create(PASSPHRASE));
    await fixture.service.lock();
    fixture.fingerprints.stored = previous;
    assert.notEqual(vaultId(fixture), previous.vaultId);
    assert.equal(expectOk(await fixture.service.fingerprintStatus()).state, 'inactive');
    assert.deepEqual(await fixture.service.unlockWithFingerprint(ENROLMENT.prfSecret), { ok: false, error: 'empreinte-inactive' });
    assert.equal(fixture.fingerprints.stored, undefined);
    assert.equal(failures(fixture), 0);
  });

  it('déclare corrompu un contenu authentique mais invalide, sans effacer l\'empreinte', async () => {
    const fixture = await createdVault();
    const dataKey = expectOk(decodeBase64(String(fixture.session.stored)));
    expectOk(await fixture.service.enableFingerprint(PASSPHRASE, ENROLMENT));
    const envelope = expectOk(parseEnvelope(fixture.vaults.stored));
    const forged = await sealPayload(dataKey, envelope.header, ascii('{"version":1}'), { bytes: (length) => new Uint8Array(length).fill(0x42) });
    fixture.vaults.stored = JSON.parse(JSON.stringify(serializeEnvelope({ ...envelope, payload: forged }))) as unknown;
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.unlockWithFingerprint(ENROLMENT.prfSecret), { ok: false, error: 'coffre-corrompu' });
    assert.notEqual(fixture.fingerprints.stored, undefined);
    assert.equal((await fixture.service.status()).state, 'verrouille');
  });

  it('efface une copie périmée au lieu de déclarer le coffre corrompu', async () => {
    const fixture = await lockedWithFingerprint();
    // Phrase changée par un service sans dépôt pour l'empreinte : la copie chiffre encore l'ancienne DEK.
    const unaware = new VaultService({ ...fixture.dependencies, fingerprints: undefined });
    expectOk(await unaware.changePassphrase(PASSPHRASE, NEW_PASSPHRASE));
    await unaware.lock();
    assert.deepEqual(await fixture.service.unlockWithFingerprint(ENROLMENT.prfSecret), { ok: false, error: 'empreinte-inactive' });
    assert.equal(fixture.fingerprints.stored, undefined);
    assert.equal((await fixture.service.status()).state, 'verrouille');
    expectOk(await fixture.service.unlock(NEW_PASSPHRASE));
  });
});

describe('VaultService : désactivation d\'office (ADR-0015)', () => {
  it('au changement de phrase de passe, qui change la DEK', async () => {
    const fixture = await lockedWithFingerprint();
    expectOk(await fixture.service.changePassphrase(PASSPHRASE, NEW_PASSPHRASE));
    assert.equal(fixture.fingerprints.stored, undefined);
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.unlockWithFingerprint(ENROLMENT.prfSecret), { ok: false, error: 'empreinte-inactive' });
  });

  it('pas quand le changement de phrase de passe échoue', async () => {
    const fixture = await lockedWithFingerprint();
    assert.deepEqual(await fixture.service.changePassphrase('pas la bonne phrase', NEW_PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    assert.notEqual(fixture.fingerprints.stored, undefined);
  });

  it('à l\'effacement du coffre', async () => {
    const fixture = await lockedWithFingerprint();
    await fixture.service.erase();
    assert.equal(fixture.fingerprints.stored, undefined);
  });

  it('à la création d\'un coffre, qui retire une copie laissée par un autre', async () => {
    const fingerprints = new MemoryFingerprintRepository();
    fingerprints.stored = { reste: 'd\'un ancien coffre' };
    const fixture = vaultFixture({ fingerprints });
    expectOk(await fixture.service.create(PASSPHRASE));
    assert.equal(fingerprints.stored, undefined);
  });

  it('pas à la mise à niveau des paramètres, qui garde la DEK (ADR-0002)', async () => {
    const fingerprints = new MemoryFingerprintRepository();
    const fixture = vaultFixture({ fingerprints, kdfParameters: FLOOR_PARAMETERS });
    expectOk(await fixture.service.create(PASSPHRASE));
    expectOk(await fixture.service.enableFingerprint(PASSPHRASE, ENROLMENT));
    await fixture.service.lock();
    const upgraded = new VaultService({ ...fixture.dependencies, kdfParameters: CURRENT_KDF_PARAMETERS });
    expectOk(await upgraded.unlock(PASSPHRASE));
    assert.deepEqual(expectOk(parseEnvelope(fixture.vaults.stored)).header.kdf, CURRENT_KDF_PARAMETERS);
    await upgraded.lock();
    expectOk(await upgraded.unlockWithFingerprint(ENROLMENT.prfSecret));
  });
});
