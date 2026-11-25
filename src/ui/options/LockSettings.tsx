import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { MAX_INACTIVITY_MINUTES, MIN_INACTIVITY_MINUTES } from '../../messaging/page-rules.ts';
import type { VaultSettings } from '../../messaging/protocol.ts';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { TEXT } from '../text/fr.ts';
import type { SaveSettings } from './save-settings.ts';

/** Délai d'inactivité avant le verrouillage automatique ; le service worker reprogramme aussitôt l'échéance. */
export function LockSettings({ settings, onSave }: { readonly settings: VaultSettings; readonly onSave: SaveSettings }): JSX.Element {
  const [minutes, setMinutes] = useState(String(settings.inactivityMinutes));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NoticeMessage>();

  async function save(): Promise<void> {
    setBusy(true);
    setResult(undefined);
    const error = await onSave({ ...settings, inactivityMinutes: Number(minutes) });
    setBusy(false);
    setResult(error === undefined ? { tone: 'succes', text: TEXT.options.saved } : { tone: 'erreur', text: error });
  }

  return (
    <form
      class="section"
      aria-labelledby="verrouillage-titre"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h2 id="verrouillage-titre">{TEXT.options.lockTitle}</h2>
      <div class="field">
        <label for="delai">{TEXT.options.lockLabel}</label>
        <div class="field__row">
          <input
            id="delai"
            type="number"
            inputMode="numeric"
            min={MIN_INACTIVITY_MINUTES}
            max={MAX_INACTIVITY_MINUTES}
            step={1}
            required
            value={minutes}
            disabled={busy}
            aria-describedby="delai-aide"
            onInput={(event) => {
              setMinutes(event.currentTarget.value);
            }}
          />
          <button type="submit" class="button button--primary" disabled={busy}>
            {TEXT.options.save}
          </button>
        </div>
        <p id="delai-aide" class="field__hint">
          {TEXT.options.lockHint}
        </p>
      </div>
      {result !== undefined && <Notice tone={result.tone}>{result.text}</Notice>}
    </form>
  );
}
