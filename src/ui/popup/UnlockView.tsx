import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { Icon } from '../components/Icon.tsx';
import { Notice } from '../components/Notice.tsx';
import { PassphraseField } from '../components/PassphraseField.tsx';
import { secondsUntil } from '../components/time.ts';
import { useFocusOnMount } from '../components/use-focus.ts';
import { useNow } from '../components/use-now.ts';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { TEXT } from '../text/fr.ts';
import { FingerprintButton } from './FingerprintButton.tsx';
import { PopupHeader } from './PopupHeader.tsx';

interface UnlockViewProps {
  /** Instant à partir duquel un essai est permis (limitation des tentatives, ADR-0009). */
  readonly nextAttemptAtMs: number;
  readonly onUnlocked: () => void;
}

/**
 * Déverrouillage du coffre, par la phrase de passe ou, quand elle est active, par l'empreinte (ADR-0015) ; après trop
 * d'échecs, l'attente imposée est affichée seconde par seconde.
 */
export function UnlockView({ nextAttemptAtMs, onUnlocked }: UnlockViewProps): JSX.Element {
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [retryAtMs, setRetryAtMs] = useState(nextAttemptAtMs);
  // Nouvel affichage chaque seconde pendant une attente imposée. L'attente se calcule sur l'heure exacte : la dernière
  // seconde affichée peut dater de près d'une seconde, et bloquerait à tort un essai permis.
  useNow();
  const inputRef = useFocusOnMount<HTMLInputElement>();
  const wait = secondsUntil(retryAtMs, Date.now());
  const canSubmit = !busy && wait === 0 && passphrase !== '';

  async function unlock(): Promise<void> {
    setBusy(true);
    setError(undefined);
    const reply = await vaultClient({ kind: 'vault/unlock', passphrase });
    // La phrase ne reste pas en mémoire de la page, qu'elle soit juste ou fausse.
    setPassphrase('');
    setBusy(false);
    if (reply.ok) {
      onUnlocked();
      return;
    }
    setError(responseErrorText(reply.error));
    await refreshWait();
    inputRef.current?.focus();
  }

  /** Un échec, de la phrase de passe ou de l'empreinte, peut imposer une attente : elle est relue. */
  async function refreshWait(): Promise<void> {
    const status = await vaultClient({ kind: 'vault/status' });
    if (status.ok && status.value.state === 'verrouille') {
      setRetryAtMs(status.value.nextAttemptAtMs);
    }
  }

  return (
    <>
      <PopupHeader />
      <form
        class="stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) {
            void unlock();
          }
        }}
      >
        <div class="unlock__badge">
          <Icon name="lock" />
          <p>{TEXT.popup.lockedTitle}</p>
        </div>
        <PassphraseField id="phrase" label={TEXT.passphrase.label} value={passphrase} onInput={setPassphrase} disabled={busy} inputRef={inputRef} />
        {wait > 0 && <Notice tone="attention">{TEXT.popup.retryIn(wait)}</Notice>}
        {error !== undefined && <Notice tone="erreur">{error}</Notice>}
        <button type="submit" class="button button--primary button--block" disabled={!canSubmit}>
          {busy ? TEXT.popup.unlocking : TEXT.popup.unlock}
        </button>
        <FingerprintButton
          waiting={wait > 0}
          onUnlocked={onUnlocked}
          onFailed={(message) => {
            setError(message);
            void refreshWait();
          }}
        />
      </form>
    </>
  );
}
