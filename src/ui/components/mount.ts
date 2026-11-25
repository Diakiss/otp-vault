import { render, type VNode } from 'preact';

/** Affiche le composant racine d'une page dans son élément #app. */
export function mount(root: VNode, page: string): void {
  const container = document.getElementById('app');
  if (container === null) {
    throw new Error(`Élément #app introuvable dans ${page}`);
  }
  render(root, container);
}
