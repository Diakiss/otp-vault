import type { JSX } from 'preact';
import { popupReminder } from '../components/backup-reminder-view.ts';
import { Icon } from '../components/Icon.tsx';
import { openOptions } from '../components/navigation.ts';
import { Notice } from '../components/Notice.tsx';
import { useBackupStatus } from '../components/use-backup-status.ts';
import { TEXT } from '../text/fr.ts';

/**
 * Rappel de sauvegarde (ADR-0016), en bas de la popup : tant que des comptes ne sont dans aucune sauvegarde exportée.
 * L'état est relu quand le nombre de comptes change, par exemple après une suppression. Il arrive après la liste :
 * placé en dernier, il ne décale aucun bouton.
 */
export function BackupReminder({ accountCount }: { readonly accountCount: number }): JSX.Element | null {
  const status = useBackupStatus(accountCount);
  const text = popupReminder(status, accountCount);
  if (text === undefined) {
    return null;
  }
  return (
    <div class="popup__reminder">
      <Notice tone="attention" live={false}>
        {text}
      </Notice>
      <button
        type="button"
        class="button"
        onClick={() => {
          void openOptions().then(() => {
            window.close();
          });
        }}
      >
        <Icon name="download" />
        {TEXT.backupReminder.popupAction}
      </button>
    </div>
  );
}
