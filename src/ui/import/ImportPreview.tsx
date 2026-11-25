import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { ImportEntry } from '../../core/import/import-entry.ts';
import { Notice } from '../components/Notice.tsx';
import { accountLabel } from '../popup/code-display.ts';
import { TEXT } from '../text/fr.ts';
import { rejectionText } from '../text/import-text.ts';
import { defaultSelection } from './import-session.ts';

interface ImportPreviewProps {
  readonly entries: readonly ImportEntry[];
  /** Envoie les comptes cochés ; renvoie le message d'erreur, ou `undefined` en cas de succès. */
  readonly onSend: (selection: ReadonlySet<number>) => Promise<string | undefined>;
  readonly onRestart: () => void;
}

/** Aperçu avant import (plan initial, § 5) : comptes prêts, cochés par défaut, et comptes refusés avec leur motif. */
export function ImportPreview({ entries, onSend, onRestart }: ImportPreviewProps): JSX.Element {
  const [selection, setSelection] = useState(() => defaultSelection(entries));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const indexed = entries.map((entry, index) => ({ entry, index }));
  const refused = indexed.filter(({ entry }) => entry.status === 'refuse');

  async function send(): Promise<void> {
    setBusy(true);
    setError(undefined);
    const failure = await onSend(selection);
    setBusy(false);
    setError(failure);
  }

  function toggle(index: number, checked: boolean): void {
    const next = new Set(selection);
    if (checked) {
      next.add(index);
    } else {
      next.delete(index);
    }
    setSelection(next);
  }

  return (
    <section class="section" aria-labelledby="apercu-titre">
      <h2 id="apercu-titre">{TEXT.import.previewTitle}</h2>
      <p class="callout">{TEXT.import.previewReminder}</p>
      <table class="table">
        <thead>
          <tr>
            <th scope="col">{TEXT.import.columnImport}</th>
            <th scope="col">{TEXT.import.columnIssuer}</th>
            <th scope="col">{TEXT.import.columnAccount}</th>
            <th scope="col">{TEXT.import.columnAlgorithm}</th>
            <th scope="col">{TEXT.import.columnDigits}</th>
            <th scope="col">{TEXT.import.columnPeriod}</th>
          </tr>
        </thead>
        <tbody>
          {indexed.map(({ entry, index }) =>
            entry.status === 'pret' ? (
              <tr key={index} data-entry={index}>
                <td>
                  <input
                    type="checkbox"
                    checked={selection.has(index)}
                    disabled={busy}
                    aria-label={TEXT.import.selectLabel(accountLabel(entry))}
                    onChange={(event) => {
                      toggle(index, event.currentTarget.checked);
                    }}
                  />
                </td>
                <td>{entry.issuer}</td>
                <td>{entry.account}</td>
                <td>{entry.parameters.algorithm}</td>
                <td>{entry.parameters.digits}</td>
                <td>{TEXT.import.period(entry.parameters.periodSeconds)}</td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
      {refused.length > 0 && (
        <>
          <h3>{TEXT.import.refusedTitle}</h3>
          <table class="table table--refused">
            <thead>
              <tr>
                <th scope="col">{TEXT.import.columnIssuer}</th>
                <th scope="col">{TEXT.import.columnAccount}</th>
                <th scope="col">{TEXT.import.columnReason}</th>
              </tr>
            </thead>
            <tbody>
              {refused.map(({ entry, index }) => (
                <tr key={index}>
                  <td>{entry.issuer}</td>
                  <td>{entry.account}</td>
                  <td>{entry.status === 'refuse' ? rejectionText(entry.reason) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {error !== undefined && <Notice tone="erreur">{error}</Notice>}
      <div class="row">
        <button
          type="button"
          class="button button--primary"
          disabled={selection.size === 0 || busy}
          onClick={() => {
            void send();
          }}
        >
          {busy ? TEXT.import.submitting : error === undefined ? TEXT.import.submit(selection.size) : TEXT.import.retry}
        </button>
        <button type="button" class="button" disabled={busy} onClick={onRestart}>
          {TEXT.import.restart}
        </button>
      </div>
    </section>
  );
}
