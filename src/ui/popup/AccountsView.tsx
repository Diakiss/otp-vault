import type { JSX, TargetedKeyboardEvent } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AccountCode } from '../../messaging/protocol.ts';
import { Icon } from '../components/Icon.tsx';
import { IconButton } from '../components/IconButton.tsx';
import { openInNewTab, openOptions } from '../components/navigation.ts';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { useFocusOnMount } from '../components/use-focus.ts';
import { useNow } from '../components/use-now.ts';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { TEXT } from '../text/fr.ts';
import { filterAccounts } from './account-filter.ts';
import { AccountItem } from './AccountItem.tsx';
import { BackupReminder } from './BackupReminder.tsx';
import { accountLabel } from './code-display.ts';
import { clampSelection, moveSelection } from './list-navigation.ts';
import { PopupHeader } from './PopupHeader.tsx';
import { requiresStatusRefresh } from './popup-view.ts';
import { useAccountCodes, useHideCodes } from './use-account-codes.ts';

/** Durée d'affichage d'un message de confirmation (« Code copié »). */
const MESSAGE_DURATION_MS = 3_000;

/**
 * Coffre déverrouillé : recherche, liste des codes, copie au clic ou au clavier (ADR-0011). Les actions de l'en-tête sont
 * des icônes ; les messages passagers flottent en bas, sans décaler la liste (ADR-0017).
 */
export function AccountsView({ onLocked }: { readonly onLocked: () => void }): JSX.Element {
  const { codes, error, forget } = useAccountCodes(onLocked);
  const hideCodes = useHideCodes();
  const now = useNow();
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState(0);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<NoticeMessage>();
  const searchRef = useFocusOnMount<HTMLInputElement>();
  const visible = useMemo(() => filterAccounts(codes ?? [], query), [codes, query]);
  const selected = clampSelection(selection, visible.length);

  // Un code affiché à la demande redevient masqué à l'actualisation suivante.
  useEffect(() => {
    setRevealed(new Set());
  }, [codes]);

  useEffect(() => {
    if (message === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setMessage(undefined);
    }, MESSAGE_DURATION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [message]);

  function copy(account: AccountCode): void {
    navigator.clipboard.writeText(account.code).then(
      () => {
        setMessage({ tone: 'succes', text: TEXT.popup.copied(accountLabel(account)) });
        // Le service worker programme l'effacement du presse-papiers ; le code ne lui est jamais transmis (ADR-0013).
        void vaultClient({ kind: 'clipboard/copied' });
      },
      () => {
        setMessage({ tone: 'erreur', text: TEXT.popup.copyFailed });
      },
    );
  }

  function remove(account: AccountCode): void {
    void vaultClient({ kind: 'accounts/delete', id: account.id }).then((reply) => {
      searchRef.current?.focus();
      if (reply.ok) {
        forget(account.id);
        setMessage({ tone: 'succes', text: TEXT.popup.deleted(accountLabel(account)) });
        return;
      }
      if (requiresStatusRefresh(reply.error)) {
        onLocked();
        return;
      }
      setMessage({ tone: 'erreur', text: responseErrorText(reply.error) });
    });
  }

  function onSearchKeyDown(event: TargetedKeyboardEvent<HTMLInputElement>): void {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        setSelection(moveSelection(selected, event.key === 'ArrowDown' ? 1 : -1, visible.length));
        return;
      case 'Enter': {
        event.preventDefault();
        const account = visible[selected];
        if (account !== undefined) {
          copy(account);
        }
        return;
      }
      case 'Escape':
        if (query !== '') {
          event.preventDefault();
          setQuery('');
          setSelection(0);
        }
        return;
      default:
        return;
    }
  }

  return (
    <>
      <PopupHeader>
        <IconButton
          icon="plus"
          label={TEXT.popup.importAction}
          onClick={() => {
            void openInNewTab('import').then(() => {
              window.close();
            });
          }}
        />
        <IconButton
          icon="settings"
          label={TEXT.popup.optionsAction}
          onClick={() => {
            void openOptions().then(() => {
              window.close();
            });
          }}
        />
        <IconButton
          icon="lock"
          label={TEXT.popup.lockAction}
          onClick={() => {
            void vaultClient({ kind: 'vault/lock' }).then(onLocked);
          }}
        />
      </PopupHeader>
      <div class="search">
        <Icon name="search" />
        <input
          id="recherche"
          ref={searchRef}
          type="search"
          placeholder={TEXT.popup.searchLabel}
          aria-label={TEXT.popup.searchLabel}
          aria-describedby="recherche-aide"
          autocomplete="off"
          spellcheck={false}
          value={query}
          onInput={(event) => {
            setQuery(event.currentTarget.value);
            setSelection(0);
          }}
          onKeyDown={onSearchKeyDown}
        />
        <span class="search__keys" aria-hidden="true">
          <kbd>{TEXT.popup.searchKeyMove}</kbd>
          <kbd>{TEXT.popup.searchKeyCopy}</kbd>
        </span>
      </div>
      <p id="recherche-aide" class="sr-only">
        {TEXT.popup.searchHint}
      </p>
      {error !== undefined && <Notice tone="erreur">{error}</Notice>}
      {codes === undefined || hideCodes === undefined ? (
        <p class="muted">{TEXT.common.loading}</p>
      ) : (
        <AccountList
          total={codes.length}
          visible={visible}
          selected={selected}
          nowMs={now}
          isMasked={(account) => hideCodes && !revealed.has(account.id)}
          onCopy={(account) => {
            setSelection(visible.indexOf(account));
            copy(account);
          }}
          onReveal={(account) => {
            setRevealed((current) => new Set(current).add(account.id));
          }}
          onDelete={remove}
        />
      )}
      {/* En dernier : le rappel arrive après la liste, et ne doit décaler aucun bouton déjà affiché. */}
      {codes !== undefined && <BackupReminder accountCount={codes.length} />}
      {message !== undefined && (
        <div class="popup__toast">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
    </>
  );
}

interface AccountListProps {
  readonly total: number;
  readonly visible: readonly AccountCode[];
  readonly selected: number;
  readonly nowMs: number;
  readonly isMasked: (account: AccountCode) => boolean;
  readonly onCopy: (account: AccountCode) => void;
  readonly onReveal: (account: AccountCode) => void;
  readonly onDelete: (account: AccountCode) => void;
}

function AccountList({ total, visible, selected, nowMs, isMasked, onCopy, onReveal, onDelete }: AccountListProps): JSX.Element {
  if (total === 0) {
    return <p class="muted">{TEXT.popup.noAccounts}</p>;
  }
  if (visible.length === 0) {
    return <p class="muted">{TEXT.popup.noMatch}</p>;
  }
  return (
    <ul class="accounts" aria-label={TEXT.popup.searchLabel}>
      {visible.map((account, index) => (
        <AccountItem
          key={account.id}
          account={account}
          nowMs={nowMs}
          selected={index === selected}
          masked={isMasked(account)}
          onCopy={onCopy}
          onReveal={onReveal}
          onDelete={onDelete}
        />
      ))}
    </ul>
  );
}
