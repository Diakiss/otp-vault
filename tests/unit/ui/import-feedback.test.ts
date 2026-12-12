import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cameraError } from '../../../src/ui/import/camera-error.ts';
import { EMPTY_SESSION, readText } from '../../../src/ui/import/import-session.ts';
import { readFeedback } from '../../../src/ui/import/read-feedback.ts';
import { TEXT } from '../../../src/ui/text/fr.ts';
import {
  cameraErrorText,
  KNOWN_CAMERA_ERRORS,
  KNOWN_READ_ERRORS,
  KNOWN_REJECTIONS,
  readErrorText,
  rejectionText,
} from '../../../src/ui/text/import-text.ts';
import { encodeMigrationPayload, toMigrationUri, type FixtureAccount } from '../../fixtures/migration-encoder.ts';

const ACCOUNT: FixtureAccount = {
  secret: Uint8Array.from({ length: 20 }, (_, position) => position),
  name: 'alice',
  issuer: 'Exemple',
  algorithm: 'SHA1',
  digits: 6,
  type: 'TOTP',
  counter: 0,
};

function part(size: number, index: number): string {
  return toMigrationUri(encodeMigrationPayload({ accounts: [ACCOUNT], size, index, id: 5 }));
}

describe('readFeedback', () => {
  it('annonce chaque lecture et n\'éteint la caméra qu\'une fois l\'export complet', () => {
    const first = readText(EMPTY_SESSION, part(2, 0));
    assert.deepEqual(readFeedback(first.session, first.outcome), {
      message: { tone: 'succes', text: 'QR codes de l\'export lus : 1/2.' },
      stop: false,
    });
    const second = readText(first.session, part(2, 1));
    assert.deepEqual(readFeedback(second.session, second.outcome).stop, true);
    const again = readText(second.session, part(2, 1));
    assert.deepEqual(readFeedback(again.session, again.outcome), { message: { tone: 'info', text: TEXT.import.alreadyRead }, stop: false });
    const refused = readText(EMPTY_SESSION, 'texte');
    assert.deepEqual(readFeedback(refused.session, refused.outcome), {
      message: { tone: 'erreur', text: readErrorText('lien-non-reconnu') },
      stop: false,
    });
    assert.deepEqual(readFeedback(EMPTY_SESSION, { kind: 'compte-ajoute' }), { message: { tone: 'succes', text: TEXT.import.accountRead }, stop: true });
  });
});

describe('messages de l\'import', () => {
  it('donne un message à chaque code, et un message générique à un code inconnu', () => {
    const tables = [
      [KNOWN_READ_ERRORS, readErrorText, 19],
      [KNOWN_REJECTIONS, rejectionText, 7],
      [KNOWN_CAMERA_ERRORS, cameraErrorText, 3],
    ] as const;
    for (const [codes, text, count] of tables) {
      assert.equal(codes.length, count);
      for (const code of codes) {
        const message = text(code);
        assert.ok(message.trim() !== '' && message !== TEXT.errors.unknown, code);
        assert.equal(message.includes(code), false, code);
      }
      for (const unknown of ['inconnu', 'toString', '__proto__']) {
        assert.equal(text(unknown), TEXT.errors.unknown, unknown);
      }
    }
  });

  it('donne un message propre à chaque motif de refus et à chaque échec de la caméra', () => {
    // Les erreurs de lecture, elles, partagent volontairement un message pour les défauts de structure de l'export.
    for (const [codes, text] of [
      [KNOWN_REJECTIONS, rejectionText],
      [KNOWN_CAMERA_ERRORS, cameraErrorText],
    ] as const) {
      assert.equal(new Set(codes.map(text)).size, codes.length);
    }
  });

  it('rappelle de garder les comptes quand la version de l\'export est refusée', () => {
    assert.match(readErrorText('version-non-prise-en-charge'), /gardez vos comptes dans Google Authenticator, sans les supprimer/u);
  });
});

describe('cameraError', () => {
  it('distingue l\'accès refusé, l\'absence de caméra et tout autre échec', () => {
    assert.equal(cameraError(new DOMException('refus', 'NotAllowedError')), 'camera-refusee');
    assert.equal(cameraError(new DOMException('contexte', 'SecurityError')), 'camera-refusee');
    assert.equal(cameraError(new DOMException('aucune', 'NotFoundError')), 'camera-absente');
    assert.equal(cameraError(new DOMException('contraintes', 'OverconstrainedError')), 'camera-absente');
    assert.equal(cameraError(new DOMException('occupée', 'NotReadableError')), 'camera-indisponible');
    assert.equal(cameraError(new Error('autre')), 'camera-indisponible');
    // Seule une vraie DOMException, celle de getUserMedia, est interprétée par son nom.
    assert.equal(cameraError(Object.assign(new Error('imitation'), { name: 'NotAllowedError' })), 'camera-indisponible');
  });
});
