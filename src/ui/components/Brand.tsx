import type { JSX } from 'preact';
import { Icon } from './Icon.tsx';

/** Marque de l'extension (ADR-0017) : le cadenas de l'icône, sur la couleur d'accent ; décorative. */
export function Brand(): JSX.Element {
  return (
    <span class="brand" aria-hidden="true">
      <Icon name="lock" />
    </span>
  );
}
