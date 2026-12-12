import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { TAG_BYTES } from '../../../src/core/crypto/aead.ts';
import { MAX_PAYLOAD_BYTES } from '../../../src/core/crypto/vault-envelope.ts';
import { parseBackup } from '../../../src/core/vault/backup.ts';
import { createVaultClient } from '../../../src/messaging/client.ts';
import { MAX_BACKUP_FILE_BYTES } from '../../../src/messaging/page-rules.ts';
import {
  BACKUP_FILE_ACCEPT,
  BACKUP_MIME_TYPE,
  backupFileName,
  readBackupFile,
  sendBackupFile,
  serializeBackup,
  type BackupSource,
} from '../../../src/ui/components/backup-file.ts';
import { expectOk } from '../support/result.ts';
import { vaultFixture } from '../core/vault/fakes.ts';

const PASSPHRASE = 'cheval correct pile agrafe';
const UNREADABLE = { ok: false, error: 'fichier-illisible' } as const;

function file(text: string | Uint8Array<ArrayBuffer>): Blob {
  return new Blob([text], { type: BACKUP_MIME_TYPE });
}

/** Fichier qui annonce une taille, et compte les tentatives de lecture de son contenu. */
function sizedFile(size: number, text = '{}'): BackupSource & { readonly reads: () => number } {
  let reads = 0;
  return {
    size,
    text: () => {
      reads += 1;
      return Promise.resolve(text);
    },
    reads: () => reads,
  };
}

/** Client factice : retient chaque demande et répond toujours la même chose. */
function recordingClient(reply: unknown): { readonly client: ReturnType<typeof createVaultClient>; readonly sent: unknown[] } {
  const sent: unknown[] = [];
  const client = createVaultClient((message) => {
    sent.push(message);
    return Promise.resolve(reply);
  });
  return { client, sent };
}

describe('backupFileName', () => {
  it('date le fichier du jour local, même tard le soir, avec des zéros de tête', () => {
    assert.equal(backupFileName(new Date(2026, 10, 25, 23, 59, 59)), 'otp-vault-sauvegarde-2026-11-25.json');
    assert.equal(backupFileName(new Date(2026, 0, 5, 0, 0, 0)), 'otp-vault-sauvegarde-2026-01-05.json');
    const ancient = new Date(2026, 6, 14);
    ancient.setFullYear(987);
    assert.equal(backupFileName(ancient), 'otp-vault-sauvegarde-0987-07-14.json');
  });

  it('donne toujours un nom triable, qui redonne la date (propriété)', () => {
    fc.assert(
      fc.property(fc.date({ min: new Date(1970, 0, 1), max: new Date(2199, 11, 31), noInvalidDate: true }), (date) => {
        const match = /^otp-vault-sauvegarde-(\d{4})-(\d{2})-(\d{2})\.json$/u.exec(backupFileName(date));
        assert.ok(match);
        assert.deepEqual(match.slice(1).map(Number), [date.getFullYear(), date.getMonth() + 1, date.getDate()]);
      }),
    );
  });
});

describe('serializeBackup', () => {
  it('écrit un JSON indenté, terminé par un saut de ligne, que le coffre relit tel quel', async () => {
    const { service } = vaultFixture();
    expectOk(await service.create(PASSPHRASE));
    const backup = expectOk(await service.exportBackup());
    const text = serializeBackup(backup);
    assert.ok(text.startsWith('{\n  "format": "otp-vault-backup",\n  "version": 1,\n'));
    assert.ok(text.endsWith('}\n'));
    assert.deepEqual(JSON.parse(text), backup);
    expectOk(parseBackup(JSON.parse(text)));
  });
});

describe('readBackupFile', () => {
  it('rend le contenu JSON du fichier, même précédé d\'une marque d\'ordre des octets', async () => {
    assert.deepEqual(await readBackupFile(file('{"format":"otp-vault-backup"}')), { ok: true, value: { format: 'otp-vault-backup' } });
    assert.deepEqual(await readBackupFile(file(Uint8Array.of(0xef, 0xbb, 0xbf, 0x5b, 0x5d))), { ok: true, value: [] });
  });

  it('refuse un fichier qui n\'est pas du JSON', async () => {
    for (const text of ['', '{', 'pas du JSON', '{"a":1} et la suite', 'otpauth://totp/x?secret=GEZDGNBV']) {
      assert.deepEqual(await readBackupFile(file(text)), UNREADABLE, text);
    }
  });

  it('refuse un fichier trop gros sans même le lire, et lit un fichier à la taille limite', async () => {
    const tooBig = sizedFile(MAX_BACKUP_FILE_BYTES + 1);
    assert.deepEqual(await readBackupFile(tooBig), { ok: false, error: 'fichier-trop-gros' });
    assert.equal(tooBig.reads(), 0);
    const largest = sizedFile(MAX_BACKUP_FILE_BYTES);
    assert.deepEqual(await readBackupFile(largest), { ok: true, value: {} });
    assert.equal(largest.reads(), 1);
  });

  it('refuse un fichier devenu illisible depuis son choix', async () => {
    const vanished: BackupSource = { size: 10, text: () => Promise.reject(new DOMException('Fichier introuvable', 'NotFoundError')) };
    assert.deepEqual(await readBackupFile(vanished), UNREADABLE);
  });

  it('accepte toute sauvegarde valable : la limite dépasse le plus long coffre admis, encodé en base64', () => {
    const longestPayloadBase64 = Math.ceil((MAX_PAYLOAD_BYTES + TAG_BYTES) / 3) * 4;
    assert.ok(longestPayloadBase64 + 64 * 1024 < MAX_BACKUP_FILE_BYTES);
  });

  it('propose au sélecteur les fichiers JSON', () => {
    assert.deepEqual(BACKUP_FILE_ACCEPT.split(','), ['.json', 'application/json']);
  });
});

describe('sendBackupFile', () => {
  it('envoie le contenu du fichier et la phrase de passe, puis rend la réponse du service worker', async () => {
    const { client, sent } = recordingClient({ ok: true, value: { added: 2, duplicates: 1 } });
    assert.deepEqual(await sendBackupFile(client, file('{"format":"otp-vault-backup"}'), PASSPHRASE), { ok: true, value: { added: 2, duplicates: 1 } });
    assert.deepEqual(sent, [{ kind: 'backup/import', backup: { format: 'otp-vault-backup' }, passphrase: PASSPHRASE }]);
  });

  it('rend le refus du service worker', async () => {
    const { client } = recordingClient({ ok: false, error: 'phrase-incorrecte' });
    assert.deepEqual(await sendBackupFile(client, file('{}'), PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
  });

  it('n\'envoie rien quand le fichier est refusé par la page', async () => {
    const { client, sent } = recordingClient({ ok: true, value: { added: 0, duplicates: 0 } });
    assert.deepEqual(await sendBackupFile(client, file('pas du JSON'), PASSPHRASE), UNREADABLE);
    assert.deepEqual(await sendBackupFile(client, sizedFile(MAX_BACKUP_FILE_BYTES + 1), PASSPHRASE), { ok: false, error: 'fichier-trop-gros' });
    assert.deepEqual(sent, []);
  });
});
