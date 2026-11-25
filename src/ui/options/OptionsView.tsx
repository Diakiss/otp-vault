import type { JSX } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { VaultSettings, VaultStatus } from '../../messaging/protocol.ts';
import { goTo } from '../components/navigation.ts';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { TEXT } from '../text/fr.ts';
import { ChangePassphraseForm } from './ChangePassphraseForm.tsx';
import { ClipboardSettings } from './ClipboardSettings.tsx';
import { DisplaySettings } from './DisplaySettings.tsx';
import { EraseVault } from './EraseVault.tsx';
import { LockSettings } from './LockSettings.tsx';
import type { SaveSettings } from './save-settings.ts';

interface Loaded {
  readonly status: VaultStatus;
  readonly settings: VaultSettings;
}

/** État du coffre et réglages ; en cas d'échec, le message d'erreur. */
async function loadOptions(): Promise<Loaded | string> {
  const status = await vaultClient({ kind: 'vault/status' });
  if (!status.ok) {
    return responseErrorText(status.error);
  }
  const settings = await vaultClient({ kind: 'settings/get' });
  if (!settings.ok) {
    return responseErrorText(settings.error);
  }
  return { status: status.value, settings: settings.value };
}

/** Page d'options (ADR-0011) : verrouillage, affichage, phrase de passe, effacement. */
export function OptionsView(): JSX.Element {
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState<string>();
  const [flash, setFlash] = useState<NoticeMessage>();

  const reload = useCallback(() => {
    void loadOptions().then((result) => {
      if (typeof result === 'string') {
        setError(result);
        return;
      }
      setError(undefined);
      setLoaded(result);
    });
  }, []);
  useEffect(reload, [reload]);

  const saveSettings: SaveSettings = async (next) => {
    const reply = await vaultClient({ kind: 'settings/update', settings: next });
    if (!reply.ok) {
      return responseErrorText(reply.error);
    }
    setLoaded((current) => (current === undefined ? current : { ...current, settings: reply.value }));
    return undefined;
  };

  return (
    <main class="page">
      <h1>{TEXT.options.title}</h1>
      {flash !== undefined && <Notice tone={flash.tone}>{flash.text}</Notice>}
      {error !== undefined && <Notice tone="erreur">{error}</Notice>}
      {loaded === undefined ? (
        <p class="muted">{TEXT.common.loading}</p>
      ) : (
        <>
          <VaultSection status={loaded.status} onLocked={reload} />
          <LockSettings settings={loaded.settings} onSave={saveSettings} />
          <DisplaySettings settings={loaded.settings} onSave={saveSettings} />
          <ClipboardSettings settings={loaded.settings} onSave={saveSettings} />
          {loaded.status.state !== 'absent' && <ChangePassphraseForm onChanged={reload} />}
          {loaded.status.state !== 'absent' && (
            <EraseVault
              onErased={() => {
                setFlash({ tone: 'succes', text: TEXT.options.erased });
                reload();
              }}
            />
          )}
        </>
      )}
    </main>
  );
}

function VaultSection({ status, onLocked }: { readonly status: VaultStatus; readonly onLocked: () => void }): JSX.Element {
  switch (status.state) {
    case 'absent':
      return (
        <section class="section">
          <p>{TEXT.options.absent}</p>
          <div class="row">
            <button
              type="button"
              class="button button--primary"
              onClick={() => {
                goTo('onboarding');
              }}
            >
              {TEXT.options.createAction}
            </button>
          </div>
        </section>
      );
    case 'verrouille':
      return <Notice tone="info">{TEXT.options.locked}</Notice>;
    case 'deverrouille':
      return (
        <div class="row">
          <button
            type="button"
            class="button"
            onClick={() => {
              void vaultClient({ kind: 'vault/lock' }).then(onLocked);
            }}
          >
            {TEXT.options.lockNow}
          </button>
        </div>
      );
  }
}
