import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { AccountCode } from '../../messaging/protocol.ts';
import { avatarOf } from '../components/avatar.ts';
import { ConfirmAction } from '../components/ConfirmAction.tsx';
import { IconButton } from '../components/IconButton.tsx';
import { TEXT } from '../text/fr.ts';
import { accountLabel, accountLines, displayedCode } from './code-display.ts';
import { CountdownRing } from './CountdownRing.tsx';
import { isExpiringSoon, remainingFraction, remainingSeconds } from './refresh-schedule.ts';

interface AccountItemProps {
  readonly account: AccountCode;
  readonly nowMs: number;
  readonly selected: boolean;
  readonly masked: boolean;
  readonly onCopy: (account: AccountCode) => void;
  readonly onReveal: (account: AccountCode) => void;
  readonly onDelete: (account: AccountCode) => void;
}

/**
 * Une ligne de la liste (ADR-0017) : pastille, libellés et code, qu'un clic copie ; à droite, l'anneau du temps qui reste,
 * l'œil d'un code masqué et la corbeille.
 */
export function AccountItem({ account, nowMs, selected, masked, onCopy, onReveal, onDelete }: AccountItemProps): JSX.Element {
  const itemRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) {
      itemRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);

  const label = accountLabel(account);
  const [primary, secondary] = accountLines(account);
  const avatar = avatarOf(primary);
  const seconds = remainingSeconds(account, nowMs);
  const classes = ['account', selected ? 'account--selected' : '', isExpiringSoon(account, nowMs) ? 'account--expiring' : '']
    .filter((name) => name !== '')
    .join(' ');

  return (
    <li ref={itemRef} class={classes} data-account-id={account.id}>
      <button
        type="button"
        class="account__copy"
        aria-label={TEXT.popup.copyLabel(label)}
        aria-current={selected ? 'true' : undefined}
        onClick={() => {
          onCopy(account);
        }}
      >
        <span class={`avatar avatar--${String(avatar.tone)}`} aria-hidden="true">
          {avatar.initial}
        </span>
        <span class="account__labels">
          <span class="account__issuer">{primary}</span>
          {secondary !== '' && <span class="account__name">{secondary}</span>}
        </span>
        <span class="account__code" data-masked={masked ? 'oui' : 'non'}>
          {displayedCode(account.code, masked)}
        </span>
      </button>
      <div class="account__footer">
        <span class="account__timer" title={TEXT.popup.remaining(seconds)}>
          <CountdownRing remainingFraction={remainingFraction(account, nowMs)} />
          <span class="sr-only">{TEXT.popup.remaining(seconds)}</span>
        </span>
        {masked && (
          <IconButton
            icon="eye"
            label={TEXT.popup.reveal}
            accessibleName={TEXT.popup.revealLabel(label)}
            onClick={() => {
              onReveal(account);
            }}
          />
        )}
        <ConfirmAction
          icon="trash"
          label={TEXT.popup.deleteAction}
          accessibleName={TEXT.popup.deleteLabel(label)}
          question={TEXT.popup.deleteQuestion(label)}
          confirmLabel={TEXT.popup.deleteConfirm}
          onConfirm={() => {
            onDelete(account);
          }}
        />
      </div>
    </li>
  );
}
