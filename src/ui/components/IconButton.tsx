import type { JSX } from 'preact';
import { Icon } from './Icon.tsx';
import type { IconName } from './icon-paths.ts';

interface IconButtonProps {
  readonly icon: IconName;
  /** Libellé du bouton : lu par les lecteurs d'écran et montré en infobulle, mais pas affiché. */
  readonly label: string;
  /** Nom plus précis que le libellé, quand celui-ci serait ambigu, par exemple dans une liste de comptes. */
  readonly accessibleName?: string | undefined;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  /** Bouton bascule : son état, et le champ qu'il commande. */
  readonly pressed?: boolean | undefined;
  readonly controls?: string | undefined;
  readonly onClick: () => void;
}

/**
 * Bouton réduit à son icône (ADR-0017), pour les actions récurrentes. Son libellé reste dans le DOM, en texte réservé
 * aux lecteurs d'écran : c'est son nom, et l'infobulle le répète pour la souris.
 */
export function IconButton({ icon, label, accessibleName, danger = false, disabled = false, pressed, controls, onClick }: IconButtonProps): JSX.Element {
  return (
    <button
      type="button"
      class={danger ? 'icon-button button--danger' : 'icon-button'}
      title={accessibleName ?? label}
      aria-label={accessibleName}
      aria-pressed={pressed}
      aria-controls={controls}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
      <span class="sr-only">{label}</span>
    </button>
  );
}
