import type { JSX } from 'preact';

/** Écran de la popup (phase 1 : aucun coffre n'existe encore). */
export function App(): JSX.Element {
  return (
    <main class="popup">
      <h1>OTP Vault</h1>
      <p>Aucun coffre configuré pour l'instant.</p>
    </main>
  );
}
