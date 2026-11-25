import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { Notice } from '../components/Notice.tsx';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { ERASE_WORD, TEXT } from '../text/fr.ts';

/** Effacement du coffre : sans phrase de passe (ADR-0010), mais confirmé en tapant un mot (ADR-0011). */
export function EraseVault({ onErased }: { readonly onErased: () => void }): JSX.Element {
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const confirmed = word === ERASE_WORD;

  async function erase(): Promise<void> {
    setBusy(true);
    setError(undefined);
    const reply = await vaultClient({ kind: 'vault/erase' });
    setBusy(false);
    if (!reply.ok) {
      setError(responseErrorText(reply.error));
      return;
    }
    setWord('');
    onErased();
  }

  return (
    <form
      class="section section--danger"
      aria-labelledby="effacement-titre"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed && !busy) {
          void erase();
        }
      }}
    >
      <h2 id="effacement-titre">{TEXT.options.eraseTitle}</h2>
      <p>{TEXT.options.eraseWarning}</p>
      <div class="field">
        <label for="effacement">{TEXT.options.eraseLabel}</label>
        <div class="field__row">
          <input
            id="effacement"
            value={word}
            autocomplete="off"
            spellcheck={false}
            disabled={busy}
            onInput={(event) => {
              setWord(event.currentTarget.value);
            }}
          />
        </div>
      </div>
      {error !== undefined && <Notice tone="erreur">{error}</Notice>}
      <div class="row">
        <button type="submit" class="button button--primary button--danger" disabled={!confirmed || busy}>
          {TEXT.options.eraseSubmit}
        </button>
      </div>
    </form>
  );
}
