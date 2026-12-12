import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ImportEntry } from '../../core/import/import-entry.ts';
import type { ImportSummary, VaultStatus } from '../../messaging/protocol.ts';
import { goTo } from '../components/navigation.ts';
import { Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { TEXT } from '../text/fr.ts';
import { ImportDone } from './ImportDone.tsx';
import { ImportPreview } from './ImportPreview.tsx';
import { EMPTY_SESSION, previewEntries, readText, selectedAccounts, wipeImport, type ImportSession } from './import-session.ts';
import { ReadingStep } from './ReadingStep.tsx';
import { readFeedback, type ReadFeedback } from './read-feedback.ts';

type Step =
  | { readonly kind: 'consignes' }
  | { readonly kind: 'lecture' }
  | { readonly kind: 'apercu'; readonly entries: readonly ImportEntry[] }
  | { readonly kind: 'termine'; readonly summary: ImportSummary };

/**
 * Assistant d'import (plan initial, § 5 ; ADR-0012) : consignes, lecture des QR, aperçu, puis envoi au service
 * worker. Les secrets lus restent dans la page le temps de l'import, puis sont effacés.
 */
export function ImportWizard(): JSX.Element {
  const [status, setStatus] = useState<VaultStatus>();
  const [statusError, setStatusError] = useState<string>();
  const [step, setStep] = useState<Step>({ kind: 'consignes' });
  const [session, setSession] = useState<ImportSession>(EMPTY_SESSION);
  // Source de vérité des lectures : plusieurs textes peuvent arriver avant le rendu suivant (liens collés, images).
  const sessionRef = useRef<ImportSession>(EMPTY_SESSION);

  useEffect(() => {
    void vaultClient({ kind: 'vault/status' }).then((reply) => {
      if (reply.ok) {
        setStatus(reply.value);
      } else {
        setStatusError(responseErrorText(reply.error));
      }
    });
  }, []);

  function replaceSession(next: ImportSession): void {
    sessionRef.current = next;
    setSession(next);
  }

  function read(text: string): ReadFeedback {
    const result = readText(sessionRef.current, text);
    replaceSession(result.session);
    return readFeedback(result.session, result.outcome);
  }

  function restart(entries: readonly ImportEntry[] = []): void {
    wipeImport(sessionRef.current, entries);
    replaceSession(EMPTY_SESSION);
    setStep({ kind: 'lecture' });
  }

  async function send(entries: readonly ImportEntry[], selection: ReadonlySet<number>): Promise<string | undefined> {
    const reply = await vaultClient({ kind: 'accounts/import', accounts: selectedAccounts(entries, selection) });
    if (!reply.ok) {
      // Les comptes lus sont gardés : l'utilisateur déverrouille le coffre, puis réessaie.
      return reply.error === 'coffre-verrouille' ? TEXT.import.locked : responseErrorText(reply.error);
    }
    wipeImport(sessionRef.current, entries);
    replaceSession(EMPTY_SESSION);
    setStep({ kind: 'termine', summary: reply.value });
    return undefined;
  }

  return (
    <main class="page">
      <PageHeader title={TEXT.import.title} />
      {statusError !== undefined && <Notice tone="erreur">{statusError}</Notice>}
      {status?.state === 'absent' ? (
        <section class="section">
          <p>{TEXT.import.absent}</p>
          <div class="row">
            <button
              type="button"
              class="button button--primary"
              onClick={() => {
                goTo('onboarding');
              }}
            >
              {TEXT.import.createAction}
            </button>
          </div>
        </section>
      ) : (
        <>
          {status?.state === 'verrouille' && <Notice tone="attention">{TEXT.import.lockedNow}</Notice>}
          <StepContent
            step={step}
            session={session}
            onStart={() => {
              setStep({ kind: 'lecture' });
            }}
            onRead={read}
            onPreview={() => {
              setStep({ kind: 'apercu', entries: previewEntries(sessionRef.current) });
            }}
            onRestart={restart}
            onSend={send}
          />
        </>
      )}
    </main>
  );
}

interface StepContentProps {
  readonly step: Step;
  readonly session: ImportSession;
  readonly onStart: () => void;
  readonly onRead: (text: string) => ReadFeedback;
  readonly onPreview: () => void;
  readonly onRestart: (entries?: readonly ImportEntry[]) => void;
  readonly onSend: (entries: readonly ImportEntry[], selection: ReadonlySet<number>) => Promise<string | undefined>;
}

function StepContent({ step, session, onStart, onRead, onPreview, onRestart, onSend }: StepContentProps): JSX.Element {
  switch (step.kind) {
    case 'consignes':
      return (
        <>
          <p>{TEXT.import.intro}</p>
          <section class="callout" aria-labelledby="regards">
            <h2 id="regards">{TEXT.import.privacyTitle}</h2>
            <p>{TEXT.import.privacy}</p>
            <p>{TEXT.import.keepOnPhone}</p>
          </section>
          <section class="callout" aria-labelledby="garder">
            <h2 id="garder">{TEXT.import.keepTitle}</h2>
            <p>{TEXT.import.keepAfterExport}</p>
          </section>
          <div class="row">
            <button type="button" class="button button--primary" onClick={onStart}>
              {TEXT.import.start}
            </button>
          </div>
        </>
      );
    case 'lecture':
      return (
        <ReadingStep
          session={session}
          onRead={onRead}
          onPreview={onPreview}
          onRestart={() => {
            onRestart();
          }}
        />
      );
    case 'apercu':
      return (
        <ImportPreview
          entries={step.entries}
          onSend={(selection) => onSend(step.entries, selection)}
          onRestart={() => {
            onRestart(step.entries);
          }}
        />
      );
    case 'termine':
      return (
        <ImportDone
          summary={step.summary}
          onAgain={() => {
            onRestart();
          }}
        />
      );
  }
}
