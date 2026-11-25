/** Données de la liste des comptes (ADR-0011) : codes du coffre et réglage de masquage. */
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { AccountCode, CodesTrigger } from '../../messaging/protocol.ts';
import { vaultClient } from '../components/vault-client.ts';
import { responseErrorText } from '../text/error-text.ts';
import { requiresStatusRefresh } from './popup-view.ts';
import { refreshDelay } from './refresh-schedule.ts';

export interface AccountCodes {
  /** `undefined` tant que la première liste n'est pas arrivée. */
  readonly codes: readonly AccountCode[] | undefined;
  readonly error: string | undefined;
  /** Retire un compte de la liste affichée, une fois supprimé du coffre. */
  readonly forget: (id: string) => void;
}

/**
 * Codes du coffre : demandés à l'ouverture, ce qui compte comme une action de l'utilisateur, puis actualisés à
 * chaque échéance sans repousser le verrouillage (`trigger: 'tick'`). Un coffre verrouillé entre-temps appelle
 * `onLocked`.
 */
export function useAccountCodes(onLocked: () => void): AccountCodes {
  const [codes, setCodes] = useState<readonly AccountCode[]>();
  const [error, setError] = useState<string>();

  const load = useCallback(
    (trigger: CodesTrigger) => {
      void vaultClient({ kind: 'codes/list', trigger }).then((reply) => {
        if (reply.ok) {
          setCodes(reply.value);
          setError(undefined);
          return;
        }
        if (requiresStatusRefresh(reply.error)) {
          onLocked();
          return;
        }
        setError(responseErrorText(reply.error));
      });
    },
    [onLocked],
  );

  useEffect(() => {
    load('user');
  }, [load]);

  useEffect(() => {
    const delay = codes === undefined ? undefined : refreshDelay(codes, Date.now());
    if (delay === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => {
      load('tick');
    }, delay);
    return () => {
      clearTimeout(timer);
    };
  }, [codes, load]);

  const forget = useCallback((id: string) => {
    setCodes((current) => current?.filter((code) => code.id !== id));
  }, []);

  return { codes, error, forget };
}

/**
 * Réglage de masquage des codes : `undefined` tant qu'il n'est pas connu, pour ne jamais afficher un code, même un
 * instant, quand il doit être masqué. Faute de pouvoir le lire, les codes sont masqués.
 */
export function useHideCodes(): boolean | undefined {
  const [hideCodes, setHideCodes] = useState<boolean>();
  useEffect(() => {
    void vaultClient({ kind: 'settings/get' }).then((reply) => {
      setHideCodes(reply.ok ? reply.value.hideCodes === true : true);
    });
  }, []);
  return hideCodes;
}
