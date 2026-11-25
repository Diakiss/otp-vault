import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { VaultSettings } from '../../messaging/protocol.ts';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { TEXT } from '../text/fr.ts';
import type { SaveSettings } from './save-settings.ts';

/** Masquage des codes dans la popup, enregistré dès que la case change. */
export function DisplaySettings({ settings, onSave }: { readonly settings: VaultSettings; readonly onSave: SaveSettings }): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NoticeMessage>();

  async function save(hideCodes: boolean): Promise<void> {
    setBusy(true);
    setResult(undefined);
    const error = await onSave({ ...settings, hideCodes });
    setBusy(false);
    setResult(error === undefined ? { tone: 'succes', text: TEXT.options.saved } : { tone: 'erreur', text: error });
  }

  return (
    <section class="section" aria-labelledby="affichage-titre">
      <h2 id="affichage-titre">{TEXT.options.displayTitle}</h2>
      <label class="checkbox" for="masquage">
        <input
          id="masquage"
          type="checkbox"
          checked={settings.hideCodes === true}
          disabled={busy}
          aria-describedby="masquage-aide"
          onChange={(event) => {
            void save(event.currentTarget.checked);
          }}
        />
        <span>{TEXT.options.hideCodesLabel}</span>
      </label>
      <p id="masquage-aide" class="field__hint">
        {TEXT.options.hideCodesHint}
      </p>
      {result !== undefined && <Notice tone={result.tone}>{result.text}</Notice>}
    </section>
  );
}
