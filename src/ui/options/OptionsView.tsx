import type { JSX } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { BackupStatus, Reply, VaultSettings, VaultStatus } from '../../messaging/protocol.ts';
import type { FingerprintSectionState } from '../components/fingerprint-view.ts';
import { goTo } from '../components/navigation.ts';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { PageHeader } from '../components/PageHeader.tsx';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { TEXT } from '../text/fr.ts';
import { BackupSection } from './BackupSection.tsx';
import { ChangePassphraseForm } from './ChangePassphraseForm.tsx';
import { ClipboardSettings } from './ClipboardSettings.tsx';
import { DisplaySettings } from './DisplaySettings.tsx';
import { EraseVault } from './EraseVault.tsx';
import { FingerprintSection, loadFingerprintSection } from './FingerprintSection.tsx';
import { LockSettings } from './LockSettings.tsx';
import type { SaveSettings } from './save-settings.ts';

interface Loaded {
  readonly status: VaultStatus;
  readonly settings: VaultSettings;
  /**
   * État de la sauvegarde (ADR-0016), lu avec le reste : sa ligne s'affiche en même temps que la page, au lieu de
   * décaler ensuite les formulaires qui la suivent. Une erreur ne bloque pas la page : la ligne est seulement omise.
   */
  readonly backup: Reply<BackupStatus>;
  /** État de l'empreinte (ADR-0015), lu avec le reste pour la même raison (constat de la phase 11, ADR-0017). */
  readonly fingerprint: FingerprintSectionState;
}

/** État du coffre, réglages, états de la sauvegarde et de l'empreinte ; en cas d'échec, le message d'erreur. */
async function loadOptions(): Promise<Loaded | string> {
  const status = await vaultClient({ kind: 'vault/status' });
  if (!status.ok) {
    return responseErrorText(status.error);
  }
  const settings = await vaultClient({ kind: 'settings/get' });
  if (!settings.ok) {
    return responseErrorText(settings.error);
  }
  const [backup, fingerprint] = await Promise.all([vaultClient({ kind: 'backup/status' }), loadFingerprintSection()]);
  return { status: status.value, settings: settings.value, backup, fingerprint };
}

/**
 * Page d'options (ADR-0011) : verrouillage, affichage, presse-papiers, sauvegarde (ADR-0014), empreinte (ADR-0015),
 * phrase de passe, effacement.
 */
export function OptionsView(): JSX.Element {
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState<string>();
  const [flash, setFlash] = useState<NoticeMessage>();
  const [fingerprintRevision, setFingerprintRevision] = useState(0);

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

  /** Après un export ou un import d'une sauvegarde : seul l'état de la sauvegarde change. */
  const reloadBackup = (): void => {
    void vaultClient({ kind: 'backup/status' }).then((backup) => {
      setLoaded((current) => (current === undefined ? current : { ...current, backup }));
    });
  };

  /** Après une activation ou une désactivation de l'empreinte : seul son état change. */
  const reloadFingerprint = (): void => {
    void loadFingerprintSection().then((fingerprint) => {
      setLoaded((current) => (current === undefined ? current : { ...current, fingerprint }));
    });
  };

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
      <PageHeader title={TEXT.options.title} />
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
          {loaded.status.state !== 'absent' && (
            <>
              <BackupSection status={loaded.backup} onChanged={reloadBackup} />
              <FingerprintSection key={fingerprintRevision} state={loaded.fingerprint} onChanged={reloadFingerprint} />
              <ChangePassphraseForm
                onChanged={() => {
                  // Le changement de phrase de passe désactive l'empreinte (ADR-0015) : sa section est relue.
                  setFingerprintRevision((revision) => revision + 1);
                  reload();
                }}
              />
              <EraseVault
                onErased={() => {
                  setFlash({ tone: 'succes', text: TEXT.options.erased });
                  reload();
                }}
              />
            </>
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
