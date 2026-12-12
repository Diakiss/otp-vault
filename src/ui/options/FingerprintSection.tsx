import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { FINGERPRINT_PASSPHRASE_DAYS } from '../../messaging/page-rules.ts';
import { sectionState, type FingerprintSectionState } from '../components/fingerprint-view.ts';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { PassphraseField } from '../components/PassphraseField.tsx';
import { vaultClient } from '../components/vault-client.ts';
import { browserWebAuthn, enrolFingerprint, hasPlatformAuthenticator, platformProbe } from '../components/webauthn-prf.ts';
import { fingerprintErrorText } from '../text/fingerprint-text.ts';
import { TEXT } from '../text/fr.ts';

/** État de la section, lu par la page des options avant son premier affichage. */
export async function loadFingerprintSection(): Promise<FingerprintSectionState> {
  const [status, platform] = await Promise.all([vaultClient({ kind: 'fingerprint/status' }), hasPlatformAuthenticator(platformProbe())]);
  return sectionState(status, platform);
}

/** Crée la clé d'accès (une ou deux empreintes), puis confie la copie de la DEK au service worker, sous la phrase de passe. */
async function enable(userHandle: string, passphrase: string): Promise<NoticeMessage> {
  const enrolment = await enrolFingerprint(browserWebAuthn(), userHandle);
  if (!enrolment.ok) {
    return { tone: 'erreur', text: fingerprintErrorText(enrolment.error) };
  }
  const reply = await vaultClient({ kind: 'fingerprint/enable', passphrase, ...enrolment.value });
  return reply.ok ? { tone: 'succes', text: TEXT.fingerprint.enabled } : { tone: 'erreur', text: fingerprintErrorText(reply.error) };
}

async function disable(passphrase: string): Promise<NoticeMessage> {
  const reply = await vaultClient({ kind: 'fingerprint/disable', passphrase });
  return reply.ok ? { tone: 'succes', text: TEXT.fingerprint.disabled } : { tone: 'erreur', text: fingerprintErrorText(reply.error) };
}

/**
 * Déverrouillage par empreinte (ADR-0015) : activation et désactivation, chacune sous la phrase de passe. Son état vient
 * de la page, lu avant le premier affichage : la section a d'emblée sa taille, sans décaler les formulaires qui la
 * suivent (constat de la phase 11, ADR-0017). Après une activation ou une désactivation, `onChanged` le fait relire.
 */
export function FingerprintSection({
  state,
  onChanged,
}: {
  readonly state: FingerprintSectionState;
  readonly onChanged: () => void;
}): JSX.Element {
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NoticeMessage>();

  async function submit(current: FingerprintSectionState): Promise<void> {
    setBusy(true);
    setResult(undefined);
    const outcome = current.kind === 'inactive' ? await enable(current.userHandle, passphrase) : await disable(passphrase);
    // La phrase ne reste pas en mémoire de la page, qu'elle soit juste ou fausse.
    setPassphrase('');
    setBusy(false);
    setResult(outcome);
    onChanged();
  }

  const actionable = state.kind === 'inactive' || state.kind === 'active';
  return (
    <form
      class="section"
      aria-labelledby="empreinte-titre"
      onSubmit={(event) => {
        event.preventDefault();
        if (actionable && passphrase !== '' && !busy) {
          void submit(state);
        }
      }}
    >
      <h2 id="empreinte-titre">{TEXT.fingerprint.title}</h2>
      <p>{TEXT.fingerprint.intro}</p>
      <SectionBody state={state} />
      {actionable && (
        <>
          <PassphraseField id="empreinte-phrase" label={TEXT.fingerprint.passphraseLabel} value={passphrase} onInput={setPassphrase} disabled={busy} />
          {result !== undefined && <Notice tone={result.tone}>{result.text}</Notice>}
          <div class="row">
            <button type="submit" class={state.kind === 'inactive' ? 'button button--primary' : 'button'} disabled={passphrase === '' || busy}>
              {submitLabel(state.kind, busy)}
            </button>
          </div>
          {state.kind === 'active' && <p class="muted">{TEXT.fingerprint.keychainHint}</p>}
        </>
      )}
      {!actionable && result !== undefined && <Notice tone={result.tone}>{result.text}</Notice>}
    </form>
  );
}

function SectionBody({ state }: { readonly state: FingerprintSectionState }): JSX.Element {
  switch (state.kind) {
    case 'erreur':
      return <Notice tone="erreur">{fingerprintErrorText(state.code)}</Notice>;
    case 'indisponible':
      return <p class="muted">{TEXT.fingerprint.unavailable}</p>;
    case 'inactive':
      return <p>{TEXT.fingerprint.inactive}</p>;
    case 'active':
      return (
        <>
          <p>{TEXT.fingerprint.active}</p>
          {state.passphraseDue && <Notice tone="attention">{TEXT.fingerprint.passphraseDue(FINGERPRINT_PASSPHRASE_DAYS)}</Notice>}
          <p class="muted">{TEXT.fingerprint.resetHint}</p>
        </>
      );
  }
}

function submitLabel(kind: 'inactive' | 'active', busy: boolean): string {
  if (kind === 'inactive') {
    return busy ? TEXT.fingerprint.enabling : TEXT.fingerprint.enable;
  }
  return busy ? TEXT.fingerprint.disabling : TEXT.fingerprint.disable;
}
