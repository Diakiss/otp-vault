import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { BackupStatus, Reply } from '../../../src/messaging/protocol.ts';
import { exportDate, optionsStatusLine, popupReminder } from '../../../src/ui/components/backup-reminder-view.ts';
import { TEXT } from '../../../src/ui/text/fr.ts';

/** Midi UTC : le même jour dans tous les fuseaux de UTC−11 à UTC+11. */
const EXPORTED_AT_MS = Date.UTC(2026, 11, 12, 12);
const DAY = '12 décembre 2026';
const NONE: Reply<BackupStatus> = { ok: true, value: { state: 'aucune' } };
const UP_TO_DATE: Reply<BackupStatus> = { ok: true, value: { state: 'a-jour', exportedAtMs: EXPORTED_AT_MS } };
const OUTDATED: Reply<BackupStatus> = { ok: true, value: { state: 'perimee', exportedAtMs: EXPORTED_AT_MS } };
const FAILED: Reply<BackupStatus> = { ok: false, error: 'service-injoignable' };

describe('exportDate', () => {
  it('écrit le jour de l\'export en toutes lettres, sans l\'heure', () => {
    assert.equal(exportDate(EXPORTED_AT_MS), DAY);
    assert.equal(exportDate(Date.UTC(2027, 0, 5, 12)), '5 janvier 2027');
  });
});

describe('optionsStatusLine', () => {
  it('signale une sauvegarde absente ou périmée, et montre discrètement celle qui est à jour, avec sa date', () => {
    assert.deepEqual(optionsStatusLine(NONE), { attention: true, text: TEXT.backupReminder.none });
    assert.deepEqual(optionsStatusLine(UP_TO_DATE), { attention: false, text: `Dernière sauvegarde exportée le ${DAY} : elle est à jour.` });
    assert.deepEqual(optionsStatusLine(OUTDATED), {
      attention: true,
      text: `Le coffre a changé depuis la dernière sauvegarde, exportée le ${DAY} : exportez-en une nouvelle.`,
    });
  });

  it('ne montre rien avant la réponse ni après une erreur : l\'export reste possible', () => {
    assert.equal(optionsStatusLine(undefined), undefined);
    assert.equal(optionsStatusLine(FAILED), undefined);
  });
});

describe('popupReminder', () => {
  it('rappelle d\'exporter quand des comptes manquent à toute sauvegarde, avec un message propre à chaque cas', () => {
    assert.equal(popupReminder(NONE, 1), 'Aucune sauvegarde de vos comptes.');
    assert.equal(popupReminder(OUTDATED, 3), 'Comptes modifiés depuis la dernière sauvegarde.');
  });

  it('se tait quand la sauvegarde est à jour, sans compte à perdre, avant la réponse ou après une erreur', () => {
    assert.equal(popupReminder(UP_TO_DATE, 3), undefined);
    assert.equal(popupReminder(NONE, 0), undefined);
    assert.equal(popupReminder(OUTDATED, 0), undefined);
    assert.equal(popupReminder(undefined, 3), undefined);
    assert.equal(popupReminder(FAILED, 3), undefined);
  });
});
