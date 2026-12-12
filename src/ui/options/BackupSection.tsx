import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { BackupStatus, Reply } from '../../messaging/protocol.ts';
import { BACKUP_MIME_TYPE, backupFileName, serializeBackup } from '../components/backup-file.ts';
import { BackupImportForm } from '../components/BackupImportForm.tsx';
import { optionsStatusLine } from '../components/backup-reminder-view.ts';
import { downloadFile } from '../components/download.ts';
import { Icon } from '../components/Icon.tsx';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { TEXT } from '../text/fr.ts';

interface BackupSectionProps {
  /** État de la dernière sauvegarde (ADR-0016), lu par la page avant son premier affichage. */
  readonly status: Reply<BackupStatus>;
  /** Après un export ou un import réussi : la page relit l'état de la sauvegarde. */
  readonly onChanged: () => void;
}

/**
 * Sauvegarde chiffrée (ADR-0014) : export du coffre tel qu'il est stocké, import d'une sauvegarde dans le coffre ouvert,
 * et état de la dernière sauvegarde exportée (ADR-0016).
 */
export function BackupSection({ status, onChanged }: BackupSectionProps): JSX.Element {
  return (
    <>
      <ExportBackup status={status} onExported={onChanged} />
      <BackupImportForm
        idPrefix="import-sauvegarde"
        title={TEXT.backup.importTitle}
        intro={TEXT.backup.importIntro}
        submitLabel={TEXT.backup.importSubmit}
        busyLabel={TEXT.backup.importing}
        onImported={onChanged}
      />
    </>
  );
}

interface ExportBackupProps {
  readonly status: Reply<BackupStatus>;
  readonly onExported: () => void;
}

/** Export sans phrase de passe : le fichier est déjà chiffré, comme le coffre stocké dans le profil. */
function ExportBackup({ status, onExported }: ExportBackupProps): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NoticeMessage>();
  const statusLine = optionsStatusLine(status);

  async function exportBackup(): Promise<void> {
    setBusy(true);
    setResult(undefined);
    const reply = await vaultClient({ kind: 'backup/export' });
    setBusy(false);
    if (!reply.ok) {
      // Ces erreurs concernent le coffre stocké, pas un fichier : leur message habituel convient.
      setResult({ tone: 'erreur', text: responseErrorText(reply.error) });
      return;
    }
    const fileName = backupFileName(new Date());
    downloadFile(fileName, serializeBackup(reply.value), BACKUP_MIME_TYPE);
    setResult({ tone: 'succes', text: TEXT.backup.exported(fileName) });
    onExported();
  }

  return (
    <section class="section" aria-labelledby="export-titre">
      <h2 id="export-titre">{TEXT.backup.exportTitle}</h2>
      <p>{TEXT.backup.exportIntro}</p>
      <p class="field__hint">{TEXT.backup.exportHint}</p>
      {statusLine !== undefined &&
        (statusLine.attention ? (
          <Notice tone="attention" live={false}>
            {statusLine.text}
          </Notice>
        ) : (
          <p class="muted">{statusLine.text}</p>
        ))}
      {result !== undefined && <Notice tone={result.tone}>{result.text}</Notice>}
      <div class="row">
        <button
          type="button"
          class="button"
          disabled={busy}
          onClick={() => {
            void exportBackup();
          }}
        >
          <Icon name="download" />
          {busy ? TEXT.backup.exporting : TEXT.backup.exportAction}
        </button>
      </div>
    </section>
  );
}
