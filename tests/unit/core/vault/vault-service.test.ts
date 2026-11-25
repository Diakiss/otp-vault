import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { argon2idKdf } from '../../../../src/core/crypto/argon2id-kdf.ts';
import { CURRENT_KDF_PARAMETERS, KDF_LIMITS, type KdfParameters, type KeyDerivation } from '../../../../src/core/crypto/kdf.ts';
import { openPayload, sealPayload } from '../../../../src/core/crypto/vault-cipher.ts';
import { parseEnvelope, serializeEnvelope, type StoredEnvelope } from '../../../../src/core/crypto/vault-envelope.ts';
import { createTotpParameters } from '../../../../src/core/otp/otp-parameters.ts';
import { generateTotp } from '../../../../src/core/otp/totp.ts';
import { FIRST_DELAY_MS, NO_FAILURE, parseThrottle } from '../../../../src/core/vault/unlock-throttle.ts';
import { decodePayload } from '../../../../src/core/vault/vault-payload.ts';
import { VaultService, type NewAccount } from '../../../../src/core/vault/vault-service.ts';
import { decodeBase64, encodeBase64 } from '../../../../src/shared/base64.ts';
import { ascii } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { fastKdf, vaultFixture, type VaultFixture } from './fakes.ts';

const PASSPHRASE = 'cheval correct pile agrafe';
const NEW_PASSPHRASE = 'une toute nouvelle phrase de passe';
const FLOOR_PARAMETERS: KdfParameters = { memoryKiB: KDF_LIMITS.memoryKiB.min, iterations: KDF_LIMITS.iterations.min, parallelism: 1 };

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
type ByteField = 'sel' | 'IV de la DEK' | 'DEK chiffrée' | 'IV du contenu' | 'contenu chiffré';

/** Compte fictif ; les 4 premiers octets du secret portent le numéro, pour que chaque compte soit unique. */
function newAccount(index: number): NewAccount {
  const secret = Uint8Array.from({ length: 20 }, (_, position) => (position < 4 ? (index >>> (8 * (3 - position))) & 0xff : position));
  return {
    issuer: `Émetteur ${index}`,
    account: `compte${index}@example.com`,
    parameters: expectOk(createTotpParameters({ secret, algorithm: 'SHA-1', digits: 6, periodSeconds: 30 })),
  };
}

async function createdVault(overrides: Parameters<typeof vaultFixture>[0] = {}): Promise<VaultFixture> {
  const fixture = vaultFixture(overrides);
  expectOk(await fixture.service.create(PASSPHRASE));
  return fixture;
}

/** Enveloppe stockée, modifiable en place, comme pourrait la modifier un logiciel malveillant. */
function stored(fixture: VaultFixture): Mutable<StoredEnvelope> {
  return fixture.vaults.stored as Mutable<StoredEnvelope>;
}

function sessionKey(fixture: VaultFixture): Uint8Array<ArrayBuffer> {
  const value = fixture.session.stored;
  if (typeof value !== 'string') {
    assert.fail('Aucune clé de session');
  }
  return expectOk(decodeBase64(value));
}

function flipBit(base64: string, bit = 0): string {
  const bytes = expectOk(decodeBase64(base64));
  const index = Math.floor(bit / 8) % bytes.length;
  bytes[index] = (bytes[index] ?? 0) ^ (1 << (bit % 8));
  return encodeBase64(bytes);
}

function flipByteField(envelope: Mutable<StoredEnvelope>, field: ByteField, bit: number): void {
  switch (field) {
    case 'sel':
      envelope.kdf.salt = flipBit(envelope.kdf.salt, bit);
      break;
    case 'IV de la DEK':
      envelope.wrappedDek.iv = flipBit(envelope.wrappedDek.iv, bit);
      break;
    case 'DEK chiffrée':
      envelope.wrappedDek.ciphertext = flipBit(envelope.wrappedDek.ciphertext, bit);
      break;
    case 'IV du contenu':
      envelope.payload.iv = flipBit(envelope.payload.iv, bit);
      break;
    case 'contenu chiffré':
      envelope.payload.ciphertext = flipBit(envelope.payload.ciphertext, bit);
      break;
  }
}

describe('VaultService : création', () => {
  it('crée un coffre déverrouillé et vide, en une seule écriture, aux paramètres de l\'ADR-0002', async () => {
    const fixture = await createdVault();
    assert.deepEqual(await fixture.service.status(), { state: 'deverrouille' });
    assert.equal(fixture.vaults.saves, 1);
    assert.deepEqual(expectOk(await fixture.service.codes()), []);
    assert.deepEqual(expectOk(parseEnvelope(fixture.vaults.stored)).header.kdf, CURRENT_KDF_PARAMETERS);
  });

  it('refuse de créer un second coffre', async () => {
    const fixture = await createdVault();
    assert.deepEqual(await fixture.service.create(NEW_PASSPHRASE), { ok: false, error: 'coffre-existant' });
  });

  it('refuse une phrase de passe trop courte, trop longue ou invalide, sans rien écrire', async () => {
    const fixture = vaultFixture();
    assert.deepEqual(await fixture.service.create('trop courte'), { ok: false, error: 'phrase-trop-courte' });
    assert.deepEqual(await fixture.service.create('a'.repeat(1025)), { ok: false, error: 'phrase-trop-longue' });
    assert.deepEqual(await fixture.service.create(`phrase de passe ${String.fromCodePoint(0xd800)}`), { ok: false, error: 'phrase-invalide' });
    assert.equal(fixture.vaults.stored, undefined);
    assert.deepEqual(await fixture.service.status(), { state: 'absent' });
  });
});

describe('VaultService : déverrouillage et verrouillage', () => {
  it('verrouille, puis déverrouille avec la bonne phrase', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.status(), { state: 'verrouille', nextAttemptAtMs: 0 });
    assert.deepEqual(await fixture.service.codes(), { ok: false, error: 'coffre-verrouille' });
    expectOk(await fixture.service.unlock(PASSPHRASE));
    assert.deepEqual(await fixture.service.status(), { state: 'deverrouille' });
  });

  it('refuse une phrase incorrecte', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.unlock(NEW_PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    assert.equal((await fixture.service.status()).state, 'verrouille');
  });

  it('refuse une phrase trop courte sans la dériver ni la compter', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.unlock('courte'), { ok: false, error: 'phrase-incorrecte' });
    assert.equal(fixture.throttle.stored, undefined);
  });

  it('signale un coffre absent', async () => {
    const fixture = vaultFixture();
    assert.deepEqual(await fixture.service.status(), { state: 'absent' });
    assert.deepEqual(await fixture.service.unlock(PASSPHRASE), { ok: false, error: 'coffre-absent' });
    assert.deepEqual(await fixture.service.codes(), { ok: false, error: 'coffre-absent' });
  });

  it('impose 30 s d\'attente au 5e échec, et remet le compteur à zéro après un succès', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      assert.deepEqual(await fixture.service.unlock(NEW_PASSPHRASE), { ok: false, error: 'phrase-incorrecte' }, `essai ${attempt}`);
    }
    assert.deepEqual(await fixture.service.unlock(PASSPHRASE), { ok: false, error: 'trop-de-tentatives' });
    assert.deepEqual(await fixture.service.status(), { state: 'verrouille', nextAttemptAtMs: fixture.clock.nowMs + FIRST_DELAY_MS });
    fixture.clock.advance(FIRST_DELAY_MS);
    expectOk(await fixture.service.unlock(PASSPHRASE));
    assert.deepEqual(parseThrottle(fixture.throttle.stored), NO_FAILURE);
  });

  it('conserve la limitation après un redémarrage du service worker', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await fixture.service.unlock(NEW_PASSPHRASE);
    }
    const restarted = new VaultService(fixture.dependencies);
    assert.deepEqual(await restarted.unlock(PASSPHRASE), { ok: false, error: 'trop-de-tentatives' });
  });

  it('considère une clé de session illisible comme un coffre verrouillé', async () => {
    const fixture = await createdVault();
    for (const value of ['pas du base64 !', 42, encodeBase64(new Uint8Array(16))]) {
      fixture.session.stored = value;
      assert.equal((await fixture.service.status()).state, 'verrouille', String(value));
      assert.deepEqual(await fixture.service.codes(), { ok: false, error: 'coffre-verrouille' });
    }
  });
});

describe('VaultService : intégrité de l\'enveloppe (critère du plan initial)', () => {
  const headerChanges: readonly (readonly [string, (envelope: Mutable<StoredEnvelope>) => void])[] = [
    ['identifiant du coffre', (envelope) => { envelope.vaultId = '6f0c2a4e-3b1d-4c5e-9f7a-0123456789ab'; }],
    ['mémoire de dérivation', (envelope) => { envelope.kdf.memoryKiB = 131_072; }],
    ['itérations', (envelope) => { envelope.kdf.iterations = 4; }],
    ['parallélisme', (envelope) => { envelope.kdf.parallelism = 2; }],
  ];
  for (const [field, change] of headerChanges) {
    it(`détecte la modification de l'en-tête : ${field}`, async () => {
      const fixture = await createdVault();
      await fixture.service.lock();
      change(stored(fixture));
      assert.deepEqual(await fixture.service.unlock(PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    });
  }

  const byteFields: readonly (readonly [ByteField, string])[] = [
    ['sel', 'phrase-incorrecte'],
    ['IV de la DEK', 'phrase-incorrecte'],
    ['DEK chiffrée', 'phrase-incorrecte'],
    ['IV du contenu', 'coffre-corrompu'],
    ['contenu chiffré', 'coffre-corrompu'],
  ];
  for (const [field, error] of byteFields) {
    it(`détecte la modification d'un bit : ${field}`, async () => {
      const fixture = await createdVault();
      await fixture.service.lock();
      flipByteField(stored(fixture), field, 0);
      assert.deepEqual(await fixture.service.unlock(PASSPHRASE), { ok: false, error });
      assert.equal((await fixture.service.status()).state, 'verrouille');
    });
  }

  it('détecte la modification de n\'importe quel bit chiffré ou du sel', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...byteFields.map(([field]) => field)), fc.nat(), async (field, bit) => {
        const fixture = await createdVault();
        await fixture.service.lock();
        flipByteField(stored(fixture), field, bit);
        assert.equal((await fixture.service.unlock(PASSPHRASE)).ok, false);
      }),
      { numRuns: 60 },
    );
  });

  it('refuse un format, une version ou des paramètres hors limites', async () => {
    const cases: readonly (readonly [readonly string[], unknown, string])[] = [
      [['format'], 'autre', 'coffre-illisible'],
      [['version'], 2, 'version-non-prise-en-charge'],
      [['kdf', 'memoryKiB'], 1024, 'parametres-de-derivation-refuses'],
    ];
    for (const [path, value, error] of cases) {
      const fixture = await createdVault();
      await fixture.service.lock();
      const target = path.length === 1 ? stored(fixture) : stored(fixture).kdf;
      Reflect.set(target, path.at(-1) ?? '', value);
      assert.deepEqual(await fixture.service.unlock(PASSPHRASE), { ok: false, error }, path.join('.'));
    }
  });

  it('reverrouille le coffre si la clé de session ne déchiffre plus le contenu', async () => {
    const fixture = await createdVault();
    flipByteField(stored(fixture), 'contenu chiffré', 3);
    assert.deepEqual(await fixture.service.codes(), { ok: false, error: 'coffre-verrouille' });
    assert.equal(fixture.session.stored, undefined);
  });

  it('refuse un contenu authentique mais invalide', async () => {
    const fixture = await createdVault();
    const envelope = expectOk(parseEnvelope(fixture.vaults.stored));
    const forged = await sealPayload(sessionKey(fixture), envelope.header, ascii('{"version":1}'), { bytes: (length) => new Uint8Array(length).fill(0x42) });
    fixture.vaults.stored = JSON.parse(JSON.stringify(serializeEnvelope({ ...envelope, payload: forged }))) as unknown;
    assert.deepEqual(await fixture.service.codes(), { ok: false, error: 'coffre-corrompu' });
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.unlock(PASSPHRASE), { ok: false, error: 'coffre-corrompu' });
  });
});

describe('VaultService : comptes', () => {
  it('chiffre puis déchiffre les comptes à l\'identique, et ne livre que leurs codes', async () => {
    const fixture = await createdVault();
    const accounts = [newAccount(1), newAccount(2), newAccount(3)];
    assert.deepEqual(expectOk(await fixture.service.importAccounts(accounts)), { added: 3, duplicates: 0 });
    await fixture.service.lock();
    expectOk(await fixture.service.unlock(PASSPHRASE));
    const codes = expectOk(await fixture.service.codes());
    assert.deepEqual(codes.map(({ issuer, account }) => [issuer, account]), accounts.map(({ issuer, account }) => [issuer, account]));
    const expected = await Promise.all(accounts.map((account) => generateTotp(account.parameters, fixture.clock.nowMs)));
    assert.deepEqual(codes.map(({ code, validFromMs, expiresAtMs }) => ({ code, validFromMs, expiresAtMs })), expected);
    for (const code of codes) {
      assert.match(code.id, /^[0-9a-f]{32}$/);
      assert.deepEqual(Object.keys(code).sort(), ['account', 'code', 'expiresAtMs', 'id', 'issuer', 'validFromMs']);
    }
  });

  it('ajoute en une seule écriture, et compte les doublons sans rien réécrire', async () => {
    const fixture = await createdVault();
    const savesBefore = fixture.vaults.saves;
    assert.deepEqual(expectOk(await fixture.service.importAccounts([newAccount(1), newAccount(2), newAccount(1)])), { added: 2, duplicates: 1 });
    assert.equal(fixture.vaults.saves, savesBefore + 1);
    assert.deepEqual(expectOk(await fixture.service.importAccounts([newAccount(2)])), { added: 0, duplicates: 1 });
    assert.equal(fixture.vaults.saves, savesBefore + 1);
  });

  it('refuse un import qui dépasserait 1 000 comptes', async () => {
    const fixture = await createdVault();
    const accounts = Array.from({ length: 1001 }, (_, index) => newAccount(index));
    assert.deepEqual(await fixture.service.importAccounts(accounts), { ok: false, error: 'trop-de-comptes' });
    assert.deepEqual(expectOk(await fixture.service.codes()), []);
  });

  it('supprime un compte, et signale un identifiant inconnu', async () => {
    const fixture = await createdVault();
    expectOk(await fixture.service.importAccounts([newAccount(1), newAccount(2)]));
    const [first, second] = expectOk(await fixture.service.codes());
    assert.ok(first !== undefined && second !== undefined);
    expectOk(await fixture.service.removeAccount(first.id));
    assert.deepEqual(expectOk(await fixture.service.codes()).map((code) => code.id), [second.id]);
    assert.deepEqual(await fixture.service.removeAccount(first.id), { ok: false, error: 'compte-introuvable' });
  });

  it('refuse d\'ajouter ou de supprimer un compte dans un coffre verrouillé', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.importAccounts([newAccount(1)]), { ok: false, error: 'coffre-verrouille' });
    assert.deepEqual(await fixture.service.removeAccount('0'.repeat(32)), { ok: false, error: 'coffre-verrouille' });
  });

  it('augmente la révision du contenu à chaque modification', async () => {
    const fixture = await createdVault();
    const revision = async (): Promise<number> => {
      const envelope = expectOk(parseEnvelope(fixture.vaults.stored));
      return expectOk(decodePayload(expectOk(await openPayload(sessionKey(fixture), envelope)))).revision;
    };
    assert.equal(await revision(), 0);
    expectOk(await fixture.service.importAccounts([newAccount(1)]));
    assert.equal(await revision(), 1);
    const [code] = expectOk(await fixture.service.codes());
    assert.ok(code !== undefined);
    expectOk(await fixture.service.removeAccount(code.id));
    assert.equal(await revision(), 2);
    expectOk(await fixture.service.changePassphrase(PASSPHRASE, NEW_PASSPHRASE));
    assert.equal(await revision(), 3);
  });
});

describe('VaultService : changement de phrase de passe (critère du plan initial)', () => {
  it('renouvelle le sel et la DEK : seule la nouvelle phrase ouvre le coffre, avec les mêmes comptes', async () => {
    const fixture = await createdVault();
    expectOk(await fixture.service.importAccounts([newAccount(1)]));
    const before = expectOk(parseEnvelope(fixture.vaults.stored));
    const oldDataKey = sessionKey(fixture);
    expectOk(await fixture.service.changePassphrase(PASSPHRASE, NEW_PASSPHRASE));
    const after = expectOk(parseEnvelope(fixture.vaults.stored));
    assert.equal(after.header.vaultId, before.header.vaultId);
    assert.notDeepEqual(after.header.salt, before.header.salt);
    assert.notDeepEqual(sessionKey(fixture), oldDataKey);
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.unlock(PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    expectOk(await fixture.service.unlock(NEW_PASSPHRASE));
    assert.equal(expectOk(await fixture.service.codes()).length, 1);
  });

  it('empêche une ancienne copie du coffre, même avec l\'ancienne phrase, de lire le nouveau contenu', async () => {
    const fixture = await createdVault();
    // Avec l'ancienne enveloppe et l'ancienne phrase, un attaquant retrouverait l'ancienne DEK : la voici.
    const oldDataKey = sessionKey(fixture);
    expectOk(await fixture.service.changePassphrase(PASSPHRASE, NEW_PASSPHRASE));
    assert.deepEqual(await openPayload(oldDataKey, expectOk(parseEnvelope(fixture.vaults.stored))), { ok: false, error: 'coffre-corrompu' });
  });

  it('exige la phrase actuelle, sous la limitation des tentatives, et une nouvelle phrase valable', async () => {
    const fixture = await createdVault();
    assert.deepEqual(await fixture.service.changePassphrase(NEW_PASSPHRASE, PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    assert.equal(parseThrottle(fixture.throttle.stored).failures, 1);
    assert.deepEqual(await fixture.service.changePassphrase(PASSPHRASE, 'trop courte'), { ok: false, error: 'phrase-trop-courte' });
    assert.equal(parseThrottle(fixture.throttle.stored).failures, 1);
  });
});

describe('VaultService : mise à niveau des paramètres (ADR-0002)', () => {
  it('rechiffre la DEK aux paramètres courants au déverrouillage, sans changer de DEK ni de comptes', async () => {
    const fixture = await createdVault({ kdfParameters: FLOOR_PARAMETERS });
    expectOk(await fixture.service.importAccounts([newAccount(1)]));
    const before = expectOk(parseEnvelope(fixture.vaults.stored));
    const dataKey = sessionKey(fixture);
    await fixture.service.lock();
    const upgraded = new VaultService({ ...fixture.dependencies, kdfParameters: CURRENT_KDF_PARAMETERS });
    expectOk(await upgraded.unlock(PASSPHRASE));
    const after = expectOk(parseEnvelope(fixture.vaults.stored));
    assert.deepEqual(before.header.kdf, FLOOR_PARAMETERS);
    assert.deepEqual(after.header.kdf, CURRENT_KDF_PARAMETERS);
    assert.equal(after.header.vaultId, before.header.vaultId);
    assert.notDeepEqual(after.header.salt, before.header.salt);
    assert.deepEqual(sessionKey(fixture), dataKey);
    assert.equal(expectOk(await upgraded.codes()).length, 1);
  });

  it('ne réécrit pas un coffre déjà aux paramètres courants', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    const saves = fixture.vaults.saves;
    expectOk(await fixture.service.unlock(PASSPHRASE));
    assert.equal(fixture.vaults.saves, saves);
  });
});

describe('VaultService : file des opérations', () => {
  it('applique deux imports simultanés sans en perdre aucun', async () => {
    const fixture = await createdVault();
    const results = await Promise.all([fixture.service.importAccounts([newAccount(1)]), fixture.service.importAccounts([newAccount(2)])]);
    results.forEach((result) => expectOk(result));
    assert.equal(expectOk(await fixture.service.codes()).length, 2);
  });

  it('applique un verrouillage demandé pendant un déverrouillage après celui-ci', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    const [unlocked] = await Promise.all([fixture.service.unlock(PASSPHRASE), fixture.service.lock()]);
    expectOk(unlocked);
    assert.equal((await fixture.service.status()).state, 'verrouille');
  });

  it('lit les codes après un changement de phrase en cours, sans reverrouiller le coffre', async () => {
    const fixture = await createdVault();
    expectOk(await fixture.service.importAccounts([newAccount(1)]));
    // L'écriture s'arrête entre la nouvelle enveloppe et la nouvelle clé de session : la lecture doit attendre.
    let reached: () => void = () => undefined;
    let release: () => void = () => undefined;
    const saveReached = new Promise<void>((resolve) => { reached = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const originalSave = fixture.vaults.save.bind(fixture.vaults);
    fixture.vaults.save = async (envelope): Promise<void> => {
      await originalSave(envelope);
      reached();
      await gate;
    };
    const changing = fixture.service.changePassphrase(PASSPHRASE, NEW_PASSPHRASE);
    await saveReached;
    const reading = fixture.service.codes();
    release();
    expectOk(await changing);
    assert.equal(expectOk(await reading).length, 1);
    assert.deepEqual(await fixture.service.status(), { state: 'deverrouille' });
  });

  it('continue après une opération qui a levé une exception', async () => {
    let calls = 0;
    const flakyKdf: KeyDerivation = {
      derive(passphrase, salt, parameters) {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error('panne simulée')) : fastKdf.derive(passphrase, salt, parameters);
      },
    };
    const fixture = vaultFixture({ kdf: flakyKdf });
    await assert.rejects(fixture.service.create(PASSPHRASE), /panne simulée/);
    expectOk(await fixture.service.create(PASSPHRASE));
  });
});

describe('VaultService : effacement', () => {
  it('efface le coffre, la clé de session et les échecs de déverrouillage', async () => {
    const fixture = await createdVault();
    await fixture.service.lock();
    await fixture.service.unlock(NEW_PASSPHRASE);
    await fixture.service.erase();
    assert.deepEqual(await fixture.service.status(), { state: 'absent' });
    assert.equal(fixture.session.stored, undefined);
    assert.deepEqual(fixture.throttle.stored, NO_FAILURE);
  });
});

describe('VaultService : avec le vrai Argon2id', () => {
  it('crée, refuse une mauvaise phrase, puis rouvre un coffre aux paramètres plancher', async () => {
    const fixture = await createdVault({ kdf: argon2idKdf, kdfParameters: FLOOR_PARAMETERS });
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.unlock(NEW_PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    expectOk(await fixture.service.unlock(PASSPHRASE));
    assert.deepEqual(expectOk(await fixture.service.codes()), []);
  });
});
