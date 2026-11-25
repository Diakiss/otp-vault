import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { NewPassphraseFields } from '../components/NewPassphraseFields.tsx';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { PassphraseField } from '../components/PassphraseField.tsx';
import { passphraseFeedback } from '../components/passphrase-feedback.ts';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { TEXT } from '../text/fr.ts';

/** Changement de phrase de passe : l'actuelle est exigée, sous la limitation des tentatives (ADR-0009). */
export function ChangePassphraseForm({ onChanged }: { readonly onChanged: () => void }): JSX.Element {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NoticeMessage>();
  const ready = current !== '' && passphraseFeedback(next, confirmation).state === 'prete';

  async function change(): Promise<void> {
    setBusy(true);
    setResult(undefined);
    const reply = await vaultClient({ kind: 'vault/change-passphrase', current, next });
    setBusy(false);
    setCurrent('');
    if (!reply.ok) {
      setResult({ tone: 'erreur', text: responseErrorText(reply.error) });
      return;
    }
    setNext('');
    setConfirmation('');
    setResult({ tone: 'succes', text: TEXT.options.passphraseChanged });
    onChanged();
  }

  return (
    <form
      class="section"
      aria-labelledby="phrase-titre"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !busy) {
          void change();
        }
      }}
    >
      <h2 id="phrase-titre">{TEXT.options.passphraseTitle}</h2>
      <PassphraseField id="phrase-actuelle" label={TEXT.passphrase.currentLabel} value={current} onInput={setCurrent} disabled={busy} />
      <NewPassphraseFields
        idPrefix="nouvelle"
        label={TEXT.passphrase.newLabel}
        passphrase={next}
        confirmation={confirmation}
        onPassphrase={setNext}
        onConfirmation={setConfirmation}
        disabled={busy}
      />
      {result !== undefined && <Notice tone={result.tone}>{result.text}</Notice>}
      <div class="row">
        <button type="submit" class="button button--primary" disabled={!ready || busy}>
          {busy ? TEXT.options.passphraseChanging : TEXT.options.passphraseSubmit}
        </button>
      </div>
    </form>
  );
}
