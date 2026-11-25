import type { ComponentChildren, JSX } from 'preact';
import { TEXT } from '../text/fr.ts';

/** En-tête de la popup : le nom de l'extension, puis les actions de l'écran affiché. */
export function PopupHeader({ children }: { readonly children?: ComponentChildren }): JSX.Element {
  return (
    <header class="popup__header">
      <h1>{TEXT.product}</h1>
      {children !== undefined && <div class="row">{children}</div>}
    </header>
  );
}
