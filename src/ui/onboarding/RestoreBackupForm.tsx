import type { JSX } from 'preact';
import type { ImportSummary } from '../../messaging/protocol.ts';
import { BackupImportForm } from '../components/BackupImportForm.tsx';
import { closeCurrentTab } from '../components/navigation.ts';
import { Notice } from '../components/Notice.tsx';
import { backupSummaryText } from '../text/backup-text.ts';
import { TEXT } from '../text/fr.ts';

/** Sur un navigateur neuf, à côté de la création du coffre : retrouver ses comptes sans le téléphone. */
export function RestoreOffer({ onRestore }: { readonly onRestore: () => void }): JSX.Element {
  return (
    <section class="section" aria-labelledby="sauvegarde-titre">
      <h2 id="sauvegarde-titre">{TEXT.backup.restoreOfferTitle}</h2>
      <p>{TEXT.backup.restoreOffer}</p>
      <div class="row">
        <button type="button" class="button" onClick={onRestore}>
          {TEXT.backup.restoreAction}
        </button>
      </div>
    </section>
  );
}

interface RestoreBackupFormProps {
  readonly onRestored: (summary: ImportSummary) => void;
  readonly onBack: () => void;
}

/**
 * Restauration (ADR-0014) : le service worker crée le coffre avec la phrase de passe de la sauvegarde, avec un sel
 * et une DEK neufs, et y range ses comptes en une seule écriture.
 */
export function RestoreBackupForm({ onRestored, onBack }: RestoreBackupFormProps): JSX.Element {
  return (
    <BackupImportForm
      idPrefix="restauration"
      title={TEXT.backup.restoreTitle}
      intro={TEXT.backup.restoreIntro}
      submitLabel={TEXT.backup.restoreSubmit}
      busyLabel={TEXT.backup.restoring}
      onImported={onRestored}
      secondary={{ label: TEXT.common.back, onClick: onBack }}
    />
  );
}

/** Fin de la restauration : le coffre est déjà déverrouillé, les codes sont dans la popup. */
export function RestoredBackup({ summary }: { readonly summary: ImportSummary }): JSX.Element {
  return (
    <section class="section" aria-labelledby="coffre-restaure">
      <h2 id="coffre-restaure">{TEXT.backup.restoredTitle}</h2>
      <Notice tone="succes">{TEXT.backup.restored}</Notice>
      <p>{backupSummaryText(summary)}</p>
      <p>{TEXT.backup.restoredNext}</p>
      <div class="row">
        <button
          type="button"
          class="button button--primary"
          onClick={() => {
            void closeCurrentTab();
          }}
        >
          {TEXT.common.closeTab}
        </button>
      </div>
    </section>
  );
}
