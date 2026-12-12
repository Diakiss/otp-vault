import type { JSX } from 'preact';
import { Brand } from './Brand.tsx';

/** En-tête des pages ouvertes dans un onglet (accueil, import, options) : la marque, puis le titre de la page. */
export function PageHeader({ title }: { readonly title: string }): JSX.Element {
  return (
    <header class="page__header">
      <Brand />
      <h1>{title}</h1>
    </header>
  );
}
