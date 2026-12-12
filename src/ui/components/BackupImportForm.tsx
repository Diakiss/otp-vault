import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { ImportSummary } from '../../messaging/protocol.ts';
import { backupImportErrorText, backupSummaryText } from '../text/backup-text.ts';
import { TEXT } from '../text/fr.ts';
import { BACKUP_FILE_ACCEPT, sendBackupFile } from './backup-file.ts';
import { Icon } from './Icon.tsx';
import { Notice } from './Notice.tsx';
import type { NoticeMessage } from './notice-tone.ts';
import { PassphraseField } from './PassphraseField.tsx';
import { vaultClient } from './vault-client.ts';

interface SecondaryAction {
  readonly label: string;
  readonly onClick: () => void;
}

interface BackupImportFormProps {
  /** Préfixe des identifiants du formulaire. */
  readonly idPrefix: string;
  readonly title: string;
  readonly intro: string;
  readonly submitLabel: string;
  readonly busyLabel: string;
  /** Comptes importés ; le bilan s'affiche aussi sous le formulaire. */
  readonly onImported?: (summary: ImportSummary) => void;
  /** Bouton à côté de celui d'envoi, désactivé pendant l'import. */
  readonly secondary?: SecondaryAction;
}

/**
 * Import d'une sauvegarde (ADR-0014) : un fichier et sa phrase de passe, que seul le service worker déchiffre. La
 * phrase de passe est effacée après chaque essai (ADR-0011), et le choix du fichier après un import réussi.
 */
export function BackupImportForm({ idPrefix, title, intro, submitLabel, busyLabel, onImported, secondary }: BackupImportFormProps): JSX.Element {
  const [file, setFile] = useState<File>();
  // Changer la clé recrée le champ : c'est la seule façon de vider un champ de fichier.
  const [fileFieldKey, setFileFieldKey] = useState(0);
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NoticeMessage>();

  async function submit(chosen: File): Promise<void> {
    setBusy(true);
    setResult(undefined);
    const reply = await sendBackupFile(vaultClient, chosen, passphrase);
    setBusy(false);
    setPassphrase('');
    if (!reply.ok) {
      setResult({ tone: 'erreur', text: backupImportErrorText(reply.error) });
      return;
    }
    setFile(undefined);
    setFileFieldKey((key) => key + 1);
    setResult({ tone: 'succes', text: backupSummaryText(reply.value) });
    onImported?.(reply.value);
  }

  return (
    <form
      class="section"
      aria-labelledby={`${idPrefix}-titre`}
      onSubmit={(event) => {
        event.preventDefault();
        if (file !== undefined && passphrase !== '' && !busy) {
          void submit(file);
        }
      }}
    >
      <h2 id={`${idPrefix}-titre`}>{title}</h2>
      <p>{intro}</p>
      <div class="field">
        <label for={`${idPrefix}-fichier`}>{TEXT.backup.fileLabel}</label>
        <input
          key={fileFieldKey}
          id={`${idPrefix}-fichier`}
          type="file"
          accept={BACKUP_FILE_ACCEPT}
          disabled={busy}
          onChange={(event) => {
            setFile(event.currentTarget.files?.[0]);
          }}
        />
      </div>
      <PassphraseField id={`${idPrefix}-phrase`} label={TEXT.backup.passphraseLabel} value={passphrase} onInput={setPassphrase} disabled={busy} />
      {result !== undefined && <Notice tone={result.tone}>{result.text}</Notice>}
      <div class="row">
        <button type="submit" class="button button--primary" disabled={file === undefined || passphrase === '' || busy}>
          <Icon name="upload" />
          {busy ? busyLabel : submitLabel}
        </button>
        {secondary !== undefined && (
          <button type="button" class="button" disabled={busy} onClick={secondary.onClick}>
            {secondary.label}
          </button>
        )}
      </div>
    </form>
  );
}
