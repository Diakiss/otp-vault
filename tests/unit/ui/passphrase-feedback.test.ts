import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { MIN_PASSPHRASE_LENGTH } from '../../../src/messaging/page-rules.ts';
import { feedbackNotice, passphraseFeedback } from '../../../src/ui/components/passphrase-feedback.ts';

const VALID = 'cheval correct pile agrafe';

describe('passphraseFeedback', () => {
  it('ne dit rien tant que rien n\'est saisi, puis compte les caractères manquants', () => {
    assert.deepEqual(passphraseFeedback('', ''), { state: 'vide' });
    assert.deepEqual(passphraseFeedback('abc', ''), { state: 'trop-courte', missing: MIN_PASSPHRASE_LENGTH - 3 });
    assert.deepEqual(passphraseFeedback('🔐'.repeat(13), ''), { state: 'trop-courte', missing: 1 });
  });

  it('signale une phrase trop longue ou invalide avant toute confirmation', () => {
    assert.deepEqual(passphraseFeedback('a'.repeat(1025), 'a'.repeat(1025)), { state: 'trop-longue' });
    assert.deepEqual(passphraseFeedback(`${VALID}${String.fromCodePoint(0xd800)}`, ''), { state: 'invalide' });
  });

  it('attend la confirmation, puis la compare en forme NFC', () => {
    assert.deepEqual(passphraseFeedback(VALID, ''), { state: 'a-confirmer' });
    assert.deepEqual(passphraseFeedback(VALID, `${VALID} `), { state: 'confirmation-differente' });
    assert.deepEqual(passphraseFeedback(VALID, VALID), { state: 'prete' });
    const composed = `phrase d${String.fromCodePoint(0xe9)}j${String.fromCodePoint(0xe0)} saisie`;
    const decomposed = `phrase de${String.fromCodePoint(0x301)}ja${String.fromCodePoint(0x300)} saisie`;
    assert.deepEqual(passphraseFeedback(composed, decomposed), { state: 'prete' });
  });

  it('juge prête toute phrase valable confirmée à l\'identique, et seulement elle (propriété)', () => {
    fc.assert(
      fc.property(fc.string({ minLength: MIN_PASSPHRASE_LENGTH, maxLength: 60 }), fc.string({ maxLength: 60 }), (passphrase, other) => {
        assert.equal(passphraseFeedback(passphrase, passphrase).state, 'prete');
        fc.pre(other.normalize('NFC') !== passphrase.normalize('NFC') && other !== '');
        assert.equal(passphraseFeedback(passphrase, other).state, 'confirmation-differente');
      }),
      { numRuns: 300 },
    );
  });
});

describe('feedbackNotice', () => {
  it('donne un message pour chaque état utile, en succès seulement quand la phrase est prête', () => {
    assert.equal(feedbackNotice({ state: 'vide' }), undefined);
    assert.equal(feedbackNotice({ state: 'a-confirmer' }), undefined);
    assert.deepEqual(feedbackNotice({ state: 'trop-courte', missing: 1 }), { tone: 'attention', text: 'Encore 1 caractère au minimum.' });
    assert.deepEqual(feedbackNotice({ state: 'trop-courte', missing: 4 }), { tone: 'attention', text: 'Encore 4 caractères au minimum.' });
    assert.deepEqual(feedbackNotice({ state: 'trop-longue' }), { tone: 'attention', text: '1024 caractères au plus.' });
    assert.deepEqual(feedbackNotice({ state: 'invalide' }), { tone: 'attention', text: 'Cette phrase contient un caractère invalide.' });
    assert.deepEqual(feedbackNotice({ state: 'confirmation-differente' }), { tone: 'attention', text: 'Les deux saisies ne correspondent pas.' });
    assert.deepEqual(feedbackNotice({ state: 'prete' }), { tone: 'succes', text: 'Phrase de passe valable.' });
  });
});
