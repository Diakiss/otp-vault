import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FINGERPRINT_PASSPHRASE_DAYS } from '../../../src/messaging/page-rules.ts';
import { KNOWN_RESPONSE_ERRORS, responseErrorText } from '../../../src/ui/text/error-text.ts';
import { fingerprintErrorText, KNOWN_FINGERPRINT_ERRORS } from '../../../src/ui/text/fingerprint-text.ts';
import { TEXT } from '../../../src/ui/text/fr.ts';

describe('fingerprintErrorText (ADR-0015)', () => {
  it('donne un message propre à chaque refus de l\'empreinte et à chaque échec de WebAuthn', () => {
    assert.deepEqual([...KNOWN_FINGERPRINT_ERRORS].sort(), [
      'empreinte-annulee',
      'empreinte-inactive',
      'empreinte-indisponible',
      'empreinte-non-prise-en-charge',
      'empreinte-refusee',
      'phrase-de-passe-requise',
    ]);
    const generic = new Set(KNOWN_RESPONSE_ERRORS.map(responseErrorText));
    const messages = KNOWN_FINGERPRINT_ERRORS.map(fingerprintErrorText);
    assert.equal(new Set(messages).size, messages.length);
    for (const [index, message] of messages.entries()) {
      const code = KNOWN_FINGERPRINT_ERRORS[index] ?? '';
      assert.ok(message.trim() !== '', code);
      assert.notEqual(message, TEXT.errors.unknown, code);
      assert.equal(generic.has(message), false, `${code} : message déjà pris par un autre code`);
      assert.equal(message.includes(code), false, `${code} : le code ne doit pas apparaître dans le message`);
    }
  });

  it('dit au bout de combien de jours la phrase de passe est redemandée', () => {
    assert.equal(FINGERPRINT_PASSPHRASE_DAYS, 14);
    assert.ok(fingerprintErrorText('phrase-de-passe-requise').includes('14 jours'));
    assert.ok(TEXT.fingerprint.passphraseDue(FINGERPRINT_PASSPHRASE_DAYS).includes('14 jours'));
  });

  it('garde le message habituel des autres codes, et le message générique d\'un code inconnu', () => {
    for (const code of ['phrase-incorrecte', 'trop-de-tentatives', 'coffre-absent', 'service-injoignable']) {
      assert.equal(fingerprintErrorText(code), responseErrorText(code), code);
    }
    for (const code of ['inconnu', '', 'toString', '__proto__']) {
      assert.equal(fingerprintErrorText(code), TEXT.errors.unknown, code);
    }
  });
});
