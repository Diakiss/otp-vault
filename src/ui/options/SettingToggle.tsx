import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { TEXT } from '../text/fr.ts';

interface SettingToggleProps {
  /** Identifiant de la case ; ceux du titre et de l'aide en dérivent. */
  readonly id: string;
  readonly title: string;
  readonly label: string;
  readonly hint: string;
  readonly checked: boolean;
  /** Enregistre le nouvel état ; renvoie le message d'erreur, ou `undefined` en cas de succès. */
  readonly onSave: (checked: boolean) => Promise<string | undefined>;
}

/** Réglage en une case à cocher, enregistré dès qu'elle change (ADR-0011). */
export function SettingToggle({ id, title, label, hint, checked, onSave }: SettingToggleProps): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NoticeMessage>();

  async function save(next: boolean): Promise<void> {
    setBusy(true);
    setResult(undefined);
    const error = await onSave(next);
    setBusy(false);
    setResult(error === undefined ? { tone: 'succes', text: TEXT.options.saved } : { tone: 'erreur', text: error });
  }

  return (
    <section class="section" aria-labelledby={`${id}-titre`}>
      <h2 id={`${id}-titre`}>{title}</h2>
      <label class="checkbox" for={id}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={busy}
          aria-describedby={`${id}-aide`}
          onChange={(event) => {
            void save(event.currentTarget.checked);
          }}
        />
        <span>{label}</span>
      </label>
      <p id={`${id}-aide`} class="field__hint">
        {hint}
      </p>
      {result !== undefined && <Notice tone={result.tone}>{result.text}</Notice>}
    </section>
  );
}
