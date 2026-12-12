import type { ComponentChildren, JSX } from 'preact';
import { Brand } from '../components/Brand.tsx';
import { TEXT } from '../text/fr.ts';

/** En-tête de la popup : la marque et le nom de l'extension, puis les actions de l'écran affiché, en icônes (ADR-0017). */
export function PopupHeader({ children }: { readonly children?: ComponentChildren }): JSX.Element {
  return (
    <header class="popup__header">
      <Brand />
      <h1>{TEXT.product}</h1>
      {children !== undefined && <div class="popup__actions">{children}</div>}
    </header>
  );
}
