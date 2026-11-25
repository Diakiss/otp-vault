import type { JSX } from 'preact';
import { TEXT } from '../text/fr.ts';
import { Notice } from './Notice.tsx';
import { PassphraseField } from './PassphraseField.tsx';
import { feedbackNotice, passphraseFeedback } from './passphrase-feedback.ts';

interface NewPassphraseFieldsProps {
  /** Préfixe des identifiants des champs, unique dans la page. */
  readonly idPrefix: string;
  readonly label: string;
  readonly passphrase: string;
  readonly confirmation: string;
  readonly onPassphrase: (value: string) => void;
  readonly onConfirmation: (value: string) => void;
  readonly disabled?: boolean;
}

/** Nouvelle phrase de passe, saisie deux fois, avec un retour immédiat (création du coffre, changement de phrase). */
export function NewPassphraseFields(props: NewPassphraseFieldsProps): JSX.Element {
  const { idPrefix, label, passphrase, confirmation, onPassphrase, onConfirmation, disabled = false } = props;
  const notice = feedbackNotice(passphraseFeedback(passphrase, confirmation));
  const feedbackId = `${idPrefix}-retour`;
  return (
    <>
      <PassphraseField
        id={`${idPrefix}-phrase`}
        label={label}
        value={passphrase}
        onInput={onPassphrase}
        disabled={disabled}
        describedBy={feedbackId}
      />
      <PassphraseField
        id={`${idPrefix}-confirmation`}
        label={TEXT.passphrase.confirmationLabel}
        value={confirmation}
        onInput={onConfirmation}
        disabled={disabled}
        describedBy={feedbackId}
      />
      {notice !== undefined && (
        <Notice id={feedbackId} tone={notice.tone} live={false}>
          {notice.text}
        </Notice>
      )}
    </>
  );
}
