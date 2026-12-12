import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { TEXT } from '../text/fr.ts';
import { IconButton } from './IconButton.tsx';
import type { IconName } from './icon-paths.ts';
import { useFocusOnMount } from './use-focus.ts';

interface ConfirmActionProps {
  readonly label: string;
  /** Premier temps réduit à cette icône (ADR-0017), le libellé restant son nom. */
  readonly icon?: IconName;
  /** Nom plus précis que le libellé, par exemple avec le compte visé. */
  readonly accessibleName?: string;
  readonly question: string;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
  readonly disabled?: boolean;
}

/** Action destructive en deux temps : le premier clic pose la question, le second confirme (ADR-0011). */
export function ConfirmAction({ label, icon, accessibleName, question, confirmLabel, onConfirm, disabled = false }: ConfirmActionProps): JSX.Element {
  const [asking, setAsking] = useState(false);
  if (!asking && icon !== undefined) {
    return (
      <IconButton
        icon={icon}
        label={label}
        accessibleName={accessibleName}
        danger
        disabled={disabled}
        onClick={() => {
          setAsking(true);
        }}
      />
    );
  }
  if (!asking) {
    return (
      <button
        type="button"
        class="button button--quiet button--danger"
        disabled={disabled}
        onClick={() => {
          setAsking(true);
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <ConfirmQuestion
      question={question}
      confirmLabel={confirmLabel}
      onConfirm={() => {
        setAsking(false);
        onConfirm();
      }}
      onCancel={() => {
        setAsking(false);
      }}
    />
  );
}

interface ConfirmQuestionProps {
  readonly question: string;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

function ConfirmQuestion({ question, confirmLabel, onConfirm, onCancel }: ConfirmQuestionProps): JSX.Element {
  // Le focus va sur « Annuler » : une touche Entrée de trop ne supprime rien.
  const cancelRef = useFocusOnMount<HTMLButtonElement>();
  return (
    <span class="confirm" role="group" aria-label={question}>
      <span>{question}</span>
      <button type="button" class="button button--primary button--danger" onClick={onConfirm}>
        {confirmLabel}
      </button>
      <button ref={cancelRef} type="button" class="button" onClick={onCancel}>
        {TEXT.common.cancel}
      </button>
    </span>
  );
}
