import type { JSX } from 'preact';
import type { ImportSummary } from '../../messaging/protocol.ts';
import { closeCurrentTab } from '../components/navigation.ts';
import { Notice } from '../components/Notice.tsx';
import { TEXT } from '../text/fr.ts';

/** Fin de l'import : comptes ajoutés, doublons ignorés (même secret, ADR-0009), puis fermeture de l'onglet. */
export function ImportDone({ summary, onAgain }: { readonly summary: ImportSummary; readonly onAgain: () => void }): JSX.Element {
  return (
    <section class="section" aria-labelledby="fin-titre">
      <h2 id="fin-titre">{TEXT.import.doneTitle}</h2>
      <Notice tone="succes">{TEXT.import.added(summary.added)}</Notice>
      {summary.duplicates > 0 && <p>{TEXT.import.duplicates(summary.duplicates)}</p>}
      <div class="row">
        <button
          type="button"
          class="button button--primary"
          onClick={() => {
            void closeCurrentTab();
          }}
        >
          {TEXT.import.close}
        </button>
        <button type="button" class="button" onClick={onAgain}>
          {TEXT.import.again}
        </button>
      </div>
    </section>
  );
}
