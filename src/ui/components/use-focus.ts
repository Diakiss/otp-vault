import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** Donne le focus à l'élément dès son affichage : l'attribut `autofocus` ne vaut qu'au chargement de la page. */
export function useFocusOnMount<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}
