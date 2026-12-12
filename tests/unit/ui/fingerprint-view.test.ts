import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FingerprintStatus, Reply } from '../../../src/messaging/protocol.ts';
import { offerAfterFailure, popupOffer, sectionState, type FingerprintOffer } from '../../../src/ui/components/fingerprint-view.ts';

const FINGERPRINT = { credentialId: 'AQIDBA==', prfSalt: 'BQUFBQ==' };
const ACTIVE: Reply<FingerprintStatus> = { ok: true, value: { state: 'active', ...FINGERPRINT, passphraseDue: false } };
const DUE: Reply<FingerprintStatus> = { ok: true, value: { state: 'active', ...FINGERPRINT, passphraseDue: true } };
const INACTIVE: Reply<FingerprintStatus> = { ok: true, value: { state: 'inactive', userHandle: 'dXRpbGlzYXRldXI=' } };
const FAILED: Reply<FingerprintStatus> = { ok: false, error: 'service-injoignable' };
const OFFERED: FingerprintOffer = { kind: 'empreinte', fingerprint: FINGERPRINT };

describe('popupOffer (ADR-0015)', () => {
  it('propose l\'empreinte quand elle est active, sur un appareil qui a un lecteur', () => {
    assert.deepEqual(popupOffer(ACTIVE, true), OFFERED);
  });

  it('annonce la phrase de passe redemandée au lieu du bouton', () => {
    assert.deepEqual(popupOffer(DUE, true), { kind: 'phrase-requise' });
  });

  it('ne propose rien sans empreinte active, sans lecteur, ou si l\'état est illisible', () => {
    for (const [status, platform] of [
      [INACTIVE, true],
      [FAILED, true],
      [ACTIVE, false],
      [DUE, false],
    ] as const) {
      assert.deepEqual(popupOffer(status, platform), { kind: 'aucune' });
    }
  });
});

describe('offerAfterFailure (ADR-0015)', () => {
  it('retire le bouton quand l\'empreinte n\'est plus active, et annonce la phrase de passe redemandée', () => {
    assert.deepEqual(offerAfterFailure(OFFERED, 'empreinte-inactive'), { kind: 'aucune' });
    assert.deepEqual(offerAfterFailure(OFFERED, 'phrase-de-passe-requise'), { kind: 'phrase-requise' });
  });

  it('garde le bouton après une annulation, un refus ou une panne passagère', () => {
    for (const error of ['empreinte-annulee', 'empreinte-refusee', 'empreinte-indisponible', 'trop-de-tentatives', 'service-injoignable']) {
      assert.deepEqual(offerAfterFailure(OFFERED, error), OFFERED, error);
    }
  });
});

describe('sectionState (ADR-0015)', () => {
  it('propose l\'activation sur un appareil qui a un lecteur, avec l\'identifiant d\'utilisateur du coffre', () => {
    assert.deepEqual(sectionState(INACTIVE, true), { kind: 'inactive', userHandle: 'dXRpbGlzYXRldXI=' });
    assert.deepEqual(sectionState(INACTIVE, false), { kind: 'indisponible' });
  });

  it('montre une empreinte active même sans lecteur, pour qu\'elle reste désactivable', () => {
    assert.deepEqual(sectionState(ACTIVE, true), { kind: 'active', passphraseDue: false });
    assert.deepEqual(sectionState(DUE, false), { kind: 'active', passphraseDue: true });
  });

  it('rend le code d\'un état illisible', () => {
    assert.deepEqual(sectionState(FAILED, true), { kind: 'erreur', code: 'service-injoignable' });
  });
});
