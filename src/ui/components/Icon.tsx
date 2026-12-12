import type { JSX } from 'preact';
import { ICON_PATHS, ICON_VIEWBOX, type IconName } from './icon-paths.ts';

/**
 * Icône décorative (ADR-0017) : masquée aux lecteurs d'écran, qui lisent le texte du bouton ou du message qui la porte.
 * Taille et couleur viennent de la feuille de style (`.icon`).
 */
export function Icon({ name }: { readonly name: IconName }): JSX.Element {
  return (
    <svg class="icon" viewBox={ICON_VIEWBOX} aria-hidden="true">
      {ICON_PATHS[name].map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}
