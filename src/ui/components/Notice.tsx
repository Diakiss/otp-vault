import type { ComponentChildren, JSX } from 'preact';
import type { NoticeTone } from './notice-tone.ts';

interface NoticeProps {
  readonly tone: NoticeTone;
  readonly children: ComponentChildren;
  readonly id?: string;
  /**
   * Annoncé par les lecteurs d'écran dès qu'il change ; à désactiver pour un retour de saisie, qui change à chaque
   * touche et reste lié au champ par `aria-describedby`.
   */
  readonly live?: boolean;
}

export function Notice({ tone, children, id, live = true }: NoticeProps): JSX.Element {
  const role = tone === 'erreur' ? 'alert' : 'status';
  return (
    <p id={id} class={`notice notice--${tone}`} role={live ? role : undefined}>
      {children}
    </p>
  );
}
