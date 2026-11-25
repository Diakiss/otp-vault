import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { AccountCode } from '../../messaging/protocol.ts';
import { ConfirmAction } from '../components/ConfirmAction.tsx';
import { TEXT } from '../text/fr.ts';
import { accountLabel, accountLines, displayedCode } from './code-display.ts';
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

/** Une ligne de la liste : un clic copie le code ; compte à rebours, affichage d'un code masqué, suppression. */
export function AccountItem({ account, nowMs, selected, masked, onCopy, onReveal, onDelete }: AccountItemProps): JSX.Element {
  const itemRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) {
      itemRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);

  const label = accountLabel(account);
  const [primary, secondary] = accountLines(account);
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
        <span class="account__issuer">{primary}</span>
        {secondary !== '' && <span class="account__name">{secondary}</span>}
        <span class="account__code" data-masked={masked ? 'oui' : 'non'}>
          {displayedCode(account.code, masked)}
        </span>
      </button>
      <div class="account__footer">
        <span class="account__timer" title={TEXT.popup.remaining(seconds)}>
          <progress max={1} value={remainingFraction(account, nowMs)} aria-hidden="true" />
          <span aria-label={TEXT.popup.remaining(seconds)}>{seconds} s</span>
        </span>
        {masked && (
          <button
            type="button"
            class="button button--quiet"
            aria-label={TEXT.popup.revealLabel(label)}
            onClick={() => {
              onReveal(account);
            }}
          >
            {TEXT.popup.reveal}
          </button>
        )}
        <ConfirmAction
          label={TEXT.popup.deleteAction}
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
