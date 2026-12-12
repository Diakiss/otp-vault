import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { offerAfterFailure, popupOffer, type FingerprintOffer } from '../components/fingerprint-view.ts';
import { Icon } from '../components/Icon.tsx';
import { Notice } from '../components/Notice.tsx';
import { vaultClient } from '../components/vault-client.ts';
import { browserWebAuthn, hasPlatformAuthenticator, platformProbe, readPrfSecret } from '../components/webauthn-prf.ts';
import { fingerprintErrorText } from '../text/fingerprint-text.ts';
import { TEXT } from '../text/fr.ts';

interface FingerprintButtonProps {
  /** Attente imposée par la limitation des tentatives, partagée avec la phrase de passe (ADR-0009). */
  readonly waiting: boolean;
  readonly onUnlocked: () => void;
  /** Échec à afficher ; la popup relit alors l'attente imposée. */
  readonly onFailed: (message: string) => void;
}

/**
 * Déverrouillage par empreinte (ADR-0015), proposé sous le bouton de la phrase de passe quand il est possible (ADR-0017).
 * Le secret PRF ne fait que passer : la page l'envoie au service worker sans le garder.
 */
export function FingerprintButton({ waiting, onUnlocked, onFailed }: FingerprintButtonProps): JSX.Element | null {
  const [offer, setOffer] = useState<FingerprintOffer>({ kind: 'aucune' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void Promise.all([vaultClient({ kind: 'fingerprint/status' }), hasPlatformAuthenticator(platformProbe())]).then(([status, platform]) => {
      setOffer(popupOffer(status, platform));
    });
  }, []);

  if (offer.kind === 'aucune') {
    return null;
  }
  if (offer.kind === 'phrase-requise') {
    return <Notice tone="info">{fingerprintErrorText('phrase-de-passe-requise')}</Notice>;
  }
  const { fingerprint } = offer;

  async function unlock(): Promise<void> {
    setBusy(true);
    const secret = await readPrfSecret(browserWebAuthn(), fingerprint);
    const reply = secret.ok ? await vaultClient({ kind: 'vault/unlock-fingerprint', prfSecret: secret.value }) : secret;
    setBusy(false);
    if (reply.ok) {
      onUnlocked();
      return;
    }
    setOffer((current) => offerAfterFailure(current, reply.error));
    onFailed(fingerprintErrorText(reply.error));
  }

  return (
    <button
      type="button"
      class="button button--block"
      disabled={busy || waiting}
      onClick={() => {
        void unlock();
      }}
    >
      <Icon name="fingerprint" />
      {busy ? TEXT.fingerprint.unlocking : TEXT.fingerprint.unlock}
    </button>
  );
}
