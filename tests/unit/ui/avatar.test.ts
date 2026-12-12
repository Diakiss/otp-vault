import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AVATAR_TONE_COUNT, avatarOf, avatarTone } from '../../../src/ui/components/avatar.ts';

describe('avatarOf', () => {
  it('prend la première lettre ou le premier chiffre du libellé, en majuscule, accents compris', () => {
    assert.equal(avatarOf('GitHub').initial, 'G');
    assert.equal(avatarOf('éric').initial, 'É');
    assert.equal(avatarOf(' 2fa').initial, '2');
    assert.equal(avatarOf('(proton) alice').initial, 'P');
  });

  it('montre un point d\'interrogation quand le libellé n\'a ni lettre ni chiffre', () => {
    assert.equal(avatarOf('@@').initial, '?');
    assert.equal(avatarOf('').initial, '?');
  });

  it('accompagne l\'initiale de la teinte du libellé', () => {
    assert.deepEqual(avatarOf('GitHub'), { initial: 'G', tone: avatarTone('GitHub') });
  });
});

describe('avatarTone', () => {
  it('donne toujours la même teinte au même service, sans tenir compte de la casse ni des espaces autour', () => {
    assert.equal(avatarTone('GitHub'), 5);
    assert.equal(avatarTone('  github '), 5);
    assert.equal(avatarTone('Proton'), 4);
    assert.equal(avatarTone('Banque'), 2);
    assert.equal(avatarTone('GOOGLE'), avatarTone('google'));
    assert.equal(avatarTone(''), avatarTone('   '));
  });

  it('tient compte de chaque caractère en entier, pas seulement de ses derniers bits', () => {
    // « a », « i », « q » et « y » ne diffèrent que par leurs bits de poids fort.
    assert.deepEqual(['a', 'i', 'q', 'y'].map(avatarTone), [3, 6, 2, 1]);
  });

  it('répartit les libellés sur les huit teintes', () => {
    const tones = new Set(Array.from({ length: 64 }, (_, index) => avatarTone(`Service ${String(index)}`)));
    assert.equal(AVATAR_TONE_COUNT, 8);
    assert.deepEqual([...tones].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  });
});
