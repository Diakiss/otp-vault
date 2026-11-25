import type { JSX } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { openInNewTab } from '../components/navigation.ts';
import { Notice } from '../components/Notice.tsx';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { TEXT } from '../text/fr.ts';
import { AccountsView } from './AccountsView.tsx';
import { PopupHeader } from './PopupHeader.tsx';
import { viewOfStatus, type PopupView } from './popup-view.ts';
import { UnlockView } from './UnlockView.tsx';

/** Popup (ADR-0011) : suit l'état du coffre, et le relit dès qu'une action le change. */
export function App(): JSX.Element {
  const [view, setView] = useState<PopupView>({ kind: 'chargement' });
  const refresh = useCallback(() => {
    void vaultClient({ kind: 'vault/status' }).then((reply) => {
      setView(reply.ok ? viewOfStatus(reply.value) : { kind: 'erreur', message: responseErrorText(reply.error) });
    });
  }, []);
  useEffect(refresh, [refresh]);
  return <main class="popup">{content(view, refresh)}</main>;
}

function content(view: PopupView, refresh: () => void): JSX.Element {
  switch (view.kind) {
    case 'chargement':
      return (
        <>
          <PopupHeader />
          <p class="muted">{TEXT.common.loading}</p>
        </>
      );
    case 'erreur':
      return (
        <>
          <PopupHeader />
          <Notice tone="erreur">{view.message}</Notice>
        </>
      );
    case 'absent':
      return <AbsentView />;
    case 'verrouille':
      return <UnlockView nextAttemptAtMs={view.nextAttemptAtMs} onUnlocked={refresh} />;
    case 'deverrouille':
      return <AccountsView onLocked={refresh} />;
  }
}

function AbsentView(): JSX.Element {
  return (
    <>
      <PopupHeader />
      <p class="muted">{TEXT.popup.absent}</p>
      <div class="row">
        <button
          type="button"
          class="button button--primary"
          onClick={() => {
            void openInNewTab('onboarding').then(() => {
              window.close();
            });
          }}
        >
          {TEXT.popup.createAction}
        </button>
      </div>
    </>
  );
}
