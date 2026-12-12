import type { JSX, RefObject, TargetedInputEvent } from 'preact';
import { useState } from 'preact/hooks';
import { TEXT } from '../text/fr.ts';
import { IconButton } from './IconButton.tsx';

interface PassphraseFieldProps {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onInput: (value: string) => void;
  readonly disabled?: boolean;
  /** Identifiant du texte d'aide ou de retour lié au champ. */
  readonly describedBy?: string;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
}

/**
 * Saisie d'une phrase de passe (ADR-0011) : masquée par défaut, affichable à la demande par l'œil du champ (ADR-0017),
 * sans saisie automatique ni correcteur orthographique, qui pourraient la mémoriser ou l'envoyer ailleurs.
 */
export function PassphraseField({ id, label, value, onInput, disabled = false, describedBy, inputRef }: PassphraseFieldProps): JSX.Element {
  const [visible, setVisible] = useState(false);
  const inputProps = {
    id,
    ref: inputRef ?? null,
    value,
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: false,
    disabled,
    'aria-describedby': describedBy,
    onInput: (event: TargetedInputEvent<HTMLInputElement>) => {
      onInput(event.currentTarget.value);
    },
  } as const;
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <div class="field__control">
        {/* Même élément dans les deux cas : changer de type garde le focus et la saisie. */}
        {visible ? <input type="text" {...inputProps} /> : <input type="password" {...inputProps} />}
        <IconButton
          icon={visible ? 'eyeOff' : 'eye'}
          label={visible ? TEXT.common.hide : TEXT.common.show}
          pressed={visible}
          controls={id}
          disabled={disabled}
          onClick={() => {
            setVisible(!visible);
          }}
        />
      </div>
    </div>
  );
}
