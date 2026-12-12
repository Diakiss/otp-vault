import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_ACCOUNTS } from '../../../src/messaging/page-rules.ts';
import { backupImportErrorText, backupSummaryText, REFORMULATED_BACKUP_ERRORS } from '../../../src/ui/text/backup-text.ts';
import { KNOWN_RESPONSE_ERRORS, responseErrorText } from '../../../src/ui/text/error-text.ts';
import { TEXT } from '../../../src/ui/text/fr.ts';

describe('backupImportErrorText', () => {
  it('reformule pour un fichier les codes qui le concernent, et les refus de la page', () => {
    assert.deepEqual(
      [...REFORMULATED_BACKUP_ERRORS].sort(),
      [
        'coffre-corrompu',
        'coffre-illisible',
        'coffre-verrouille',
        'fichier-illisible',
        'fichier-trop-gros',
        'parametres-de-derivation-refuses',
        'phrase-incorrecte',
        'trop-de-comptes',
        'version-non-prise-en-charge',
      ],
    );
    for (const code of REFORMULATED_BACKUP_ERRORS) {
      const message = backupImportErrorText(code);
      assert.notEqual(message, TEXT.errors.unknown, code);
      assert.notEqual(message, responseErrorText(code), `${code} : un message propre à une sauvegarde est attendu`);
      assert.equal(message.includes(code), false, `${code} : le code ne doit pas apparaître dans le message`);
    }
  });

  it('confond seulement le fichier qui n\'est pas du JSON et le JSON qui n\'est pas une sauvegarde', () => {
    assert.equal(backupImportErrorText('fichier-illisible'), backupImportErrorText('coffre-illisible'));
    const messages = REFORMULATED_BACKUP_ERRORS.map(backupImportErrorText);
    assert.equal(new Set(messages).size, messages.length - 1);
  });

  it('garde le message habituel des autres codes, et un message générique pour un code inconnu', () => {
    const others = KNOWN_RESPONSE_ERRORS.filter((code) => !REFORMULATED_BACKUP_ERRORS.includes(code));
    assert.equal(others.length, KNOWN_RESPONSE_ERRORS.length - 7);
    for (const code of others) {
      assert.equal(backupImportErrorText(code), responseErrorText(code), code);
    }
    for (const code of ['inconnu', '', 'toString', '__proto__', 'constructor']) {
      assert.equal(backupImportErrorText(code), TEXT.errors.unknown, code);
    }
  });

  it('cite le nombre maximal de comptes', () => {
    assert.ok(backupImportErrorText('trop-de-comptes').includes(String(MAX_ACCOUNTS)));
  });
});

describe('backupSummaryText', () => {
  it('donne les comptes ajoutés, puis les doublons ignorés s\'il y en a', () => {
    assert.equal(backupSummaryText({ added: 2, duplicates: 0 }), '2 comptes ajoutés.');
    assert.equal(backupSummaryText({ added: 1, duplicates: 1 }), '1 compte ajouté. 1 compte déjà présent, ignoré.');
    assert.equal(backupSummaryText({ added: 0, duplicates: 3 }), '0 compte ajouté. 3 comptes déjà présents, ignorés.');
  });
});
