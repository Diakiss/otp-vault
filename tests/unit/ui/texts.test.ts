import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { KNOWN_RESPONSE_ERRORS, responseErrorText } from '../../../src/ui/text/error-text.ts';
import { ERASE_WORD, plural, TEXT } from '../../../src/ui/text/fr.ts';

/** Toutes les chaînes du catalogue, fonctions appelées avec des valeurs d'exemple. */
function allTexts(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  if (typeof value === 'function') {
    const call = value as (argument: number | string) => unknown;
    return [...allTexts(call(1)), ...allTexts(call(3)), ...allTexts(call('Exemple (alice)'))];
  }
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).flatMap(allTexts);
  }
  return [];
}

describe('catalogue des textes', () => {
  it('accorde au pluriel au-delà de un', () => {
    assert.equal(plural(0, 'seconde'), '0 seconde');
    assert.equal(plural(1, 'seconde'), '1 seconde');
    assert.equal(plural(2, 'seconde'), '2 secondes');
    assert.equal(plural(2, 'œil', 'yeux'), '2 yeux');
  });

  it('ne contient aucun texte vide, ni de valeur non remplacée', () => {
    const texts = allTexts(TEXT);
    assert.ok(texts.length > 60);
    for (const text of texts) {
      assert.ok(text.trim() !== '', 'texte vide');
      assert.equal(/undefined|NaN|\[object/u.test(text), false, text);
    }
    assert.ok(TEXT.options.eraseLabel.endsWith(ERASE_WORD));
  });
});

describe('responseErrorText', () => {
  it('donne un message propre à chaque code d\'erreur du protocole', () => {
    assert.equal(KNOWN_RESPONSE_ERRORS.length, 21);
    const messages = KNOWN_RESPONSE_ERRORS.map(responseErrorText);
    assert.equal(new Set(messages).size, messages.length);
    for (const [index, message] of messages.entries()) {
      const code = KNOWN_RESPONSE_ERRORS[index] ?? '';
      assert.notEqual(message, TEXT.errors.unknown, code);
      assert.equal(message.includes(code), false, `${code} : le code ne doit pas apparaître dans le message`);
    }
  });

  it('donne un message générique pour un code inconnu, y compris un nom de propriété d\'objet', () => {
    for (const code of ['inconnu', '', 'toString', '__proto__', 'constructor']) {
      assert.equal(responseErrorText(code), TEXT.errors.unknown, code);
    }
  });
});
