import type { JSX } from 'preact';

/** Page provisoire : elle existe pour que ses droits soient testés dès la phase 5, la phase 6 lui donnera son interface. */
export function PendingPage({ title }: { readonly title: string }): JSX.Element {
  return (
    <main class="page">
      <h1>{title}</h1>
      <p>Cette page arrive avec la phase 6.</p>
    </main>
  );
}
