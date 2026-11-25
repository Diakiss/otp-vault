import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { accountLabel, accountLines, displayedCode, groupDigits, MASK } from '../../../src/ui/popup/code-display.ts';

describe('groupDigits et displayedCode', () => {
  it('groupe 6 chiffres par trois et 8 par quatre, et laisse un code court tel quel', () => {
    assert.equal(groupDigits('123456'), '123 456');
    assert.equal(groupDigits('12345678'), '1234 5678');
    assert.equal(groupDigits('12345'), '12345');
  });

  it('masque chaque chiffre en gardant la longueur et le groupement', () => {
    assert.equal(displayedCode('123456', true), `${MASK.repeat(3)} ${MASK.repeat(3)}`);
    assert.equal(displayedCode('12345678', false), '1234 5678');
  });

  it('n\'affiche jamais un chiffre d\'un code masqué (propriété)', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[0-9]{6,8}$/), (code) => {
        const shown = displayedCode(code, true);
        assert.equal(/[0-9]/.test(shown), false);
        assert.equal(shown.replaceAll(' ', '').length, code.length);
        assert.equal(displayedCode(code, false).replaceAll(' ', ''), code);
      }),
    );
  });
});

describe('accountLines et accountLabel', () => {
  it('montre l\'émetteur puis le compte, ou le compte seul, ou un nom par défaut', () => {
    assert.deepEqual(accountLines({ issuer: 'Exemple', account: 'alice' }), ['Exemple', 'alice']);
    assert.deepEqual(accountLines({ issuer: 'Exemple', account: '' }), ['Exemple', '']);
    assert.deepEqual(accountLines({ issuer: '', account: 'alice' }), ['alice', '']);
    assert.deepEqual(accountLines({ issuer: '', account: '' }), ['Compte sans nom', '']);
  });

  it('nomme un compte dans une phrase', () => {
    assert.equal(accountLabel({ issuer: 'Exemple', account: 'alice' }), 'Exemple (alice)');
    assert.equal(accountLabel({ issuer: 'Exemple', account: '' }), 'Exemple');
    assert.equal(accountLabel({ issuer: '', account: 'alice' }), 'alice');
  });
});
