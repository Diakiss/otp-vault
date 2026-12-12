/**
 * Ce que les pages montrent du rappel de sauvegarde (ADR-0016), selon l'état lu auprès du service worker : la ligne
 * de la section d'export des options, et le rappel de la popup.
 */
import type { BackupStatus, Reply } from '../../messaging/protocol.ts';
import { TEXT } from '../text/fr.ts';

/** Ligne des options : discrète quand la sauvegarde est à jour, à remarquer sinon. */
export interface BackupStatusLine {
  readonly attention: boolean;
  readonly text: string;
}

const DATE_FORMAT = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' });

/** Jour de l'export, dans le fuseau du navigateur : « 12 décembre 2026 ». */
export function exportDate(exportedAtMs: number): string {
  return DATE_FORMAT.format(new Date(exportedAtMs));
}

/** Section d'export des options ; rien tant que l'état n'est pas lu, ni s'il n'a pas pu l'être. */
export function optionsStatusLine(status: Reply<BackupStatus> | undefined): BackupStatusLine | undefined {
  if (status?.ok !== true) {
    return undefined;
  }
  const value = status.value;
  switch (value.state) {
    case 'aucune':
      return { attention: true, text: TEXT.backupReminder.none };
    case 'a-jour':
      return { attention: false, text: TEXT.backupReminder.upToDate(exportDate(value.exportedAtMs)) };
    case 'perimee':
      return { attention: true, text: TEXT.backupReminder.outdated(exportDate(value.exportedAtMs)) };
  }
}

/** Popup : un rappel seulement s'il y a des comptes à perdre et que la dernière sauvegarde ne les contient pas tous. */
export function popupReminder(status: Reply<BackupStatus> | undefined, accountCount: number): string | undefined {
  if (accountCount === 0 || status?.ok !== true) {
    return undefined;
  }
  switch (status.value.state) {
    case 'aucune':
      return TEXT.backupReminder.popupNone;
    case 'perimee':
      return TEXT.backupReminder.popupOutdated;
    case 'a-jour':
      return undefined;
  }
}
