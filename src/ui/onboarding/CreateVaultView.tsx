import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { goTo, openOptions } from '../components/navigation.ts';
import { NewPassphraseFields } from '../components/NewPassphraseFields.tsx';
import { Notice } from '../components/Notice.tsx';
import { passphraseFeedback } from '../components/passphrase-feedback.ts';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { TEXT } from '../text/fr.ts';

type Step =
  | { readonly kind: 'chargement' }
  | { readonly kind: 'formulaire' }
  | { readonly kind: 'existe' }
  | { readonly kind: 'cree' }
  | { readonly kind: 'erreur'; readonly message: string };

/**
 * Page d'accueil, ouverte à l'installation (ADR-0011) : le compromis expliqué, les comptes à garder sur le
 * téléphone, puis la création du coffre.
 */
export function CreateVaultView(): JSX.Element {
  const [step, setStep] = useState<Step>({ kind: 'chargement' });
  useEffect(() => {
    void vaultClient({ kind: 'vault/status' }).then((reply) => {
      if (!reply.ok) {
        setStep({ kind: 'erreur', message: responseErrorText(reply.error) });
        return;
      }
      setStep(reply.value.state === 'absent' ? { kind: 'formulaire' } : { kind: 'existe' });
    });
  }, []);
  return (
    <main class="page">
      <h1>{TEXT.onboarding.title}</h1>
      <p>{TEXT.onboarding.intro}</p>
      <section class="callout" aria-labelledby="risques">
        <h2 id="risques">{TEXT.onboarding.riskTitle}</h2>
        <p>{TEXT.onboarding.risk}</p>
        <p>{TEXT.onboarding.keepOnPhone}</p>
      </section>
      <StepContent
        step={step}
        onCreated={() => {
          setStep({ kind: 'cree' });
        }}
        onExists={() => {
          setStep({ kind: 'existe' });
        }}
      />
    </main>
  );
}

interface StepContentProps {
  readonly step: Step;
  readonly onCreated: () => void;
  readonly onExists: () => void;
}

function StepContent({ step, onCreated, onExists }: StepContentProps): JSX.Element {
  switch (step.kind) {
    case 'chargement':
      return <p class="muted">{TEXT.common.loading}</p>;
    case 'erreur':
      return <Notice tone="erreur">{step.message}</Notice>;
    case 'formulaire':
      return <CreateVaultForm onCreated={onCreated} onExists={onExists} />;
    case 'cree':
      return (
        <section class="section" aria-labelledby="coffre-cree">
          <h2 id="coffre-cree">{TEXT.onboarding.createdTitle}</h2>
          <Notice tone="succes">{TEXT.onboarding.created}</Notice>
          <div class="row">
            <button
              type="button"
              class="button button--primary"
              onClick={() => {
                goTo('import');
              }}
            >
              {TEXT.onboarding.importAction}
            </button>
          </div>
        </section>
      );
    case 'existe':
      return (
        <section class="section" aria-labelledby="coffre-existant">
          <h2 id="coffre-existant">{TEXT.onboarding.existsTitle}</h2>
          <p>{TEXT.onboarding.exists}</p>
          <div class="row">
            <button
              type="button"
              class="button"
              onClick={() => {
                void openOptions();
              }}
            >
              {TEXT.onboarding.optionsAction}
            </button>
          </div>
        </section>
      );
  }
}

function CreateVaultForm({ onCreated, onExists }: Omit<StepContentProps, 'step'>): JSX.Element {
  const [passphrase, setPassphrase] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const ready = passphraseFeedback(passphrase, confirmation).state === 'prete';

  async function create(): Promise<void> {
    setBusy(true);
    setError(undefined);
    const reply = await vaultClient({ kind: 'vault/create', passphrase });
    setBusy(false);
    if (reply.ok) {
      setPassphrase('');
      setConfirmation('');
      onCreated();
      return;
    }
    if (reply.error === 'coffre-existant') {
      onExists();
      return;
    }
    setError(responseErrorText(reply.error));
  }

  return (
    <form
      class="section"
      aria-labelledby="phrase-titre"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !busy) {
          void create();
        }
      }}
    >
      <h2 id="phrase-titre">{TEXT.onboarding.adviceTitle}</h2>
      <ul class="list">
        {TEXT.onboarding.advice.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <NewPassphraseFields
        idPrefix="creation"
        label={TEXT.passphrase.label}
        passphrase={passphrase}
        confirmation={confirmation}
        onPassphrase={setPassphrase}
        onConfirmation={setConfirmation}
        disabled={busy}
      />
      {error !== undefined && <Notice tone="erreur">{error}</Notice>}
      <div class="row">
        <button type="submit" class="button button--primary" disabled={!ready || busy}>
          {busy ? TEXT.onboarding.creating : TEXT.onboarding.submit}
        </button>
      </div>
    </form>
  );
}
