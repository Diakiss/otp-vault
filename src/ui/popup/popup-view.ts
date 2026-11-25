/** Écran de la popup selon l'état du coffre (ADR-0011). */
import type { VaultStatus } from '../../messaging/protocol.ts';

export type PopupView =
  | { readonly kind: 'chargement' }
  | { readonly kind: 'absent' }
  | { readonly kind: 'verrouille'; readonly nextAttemptAtMs: number }
  | { readonly kind: 'deverrouille' }
  | { readonly kind: 'erreur'; readonly message: string };

export function viewOfStatus(status: VaultStatus): PopupView {
  switch (status.state) {
    case 'absent':
      return { kind: 'absent' };
    case 'verrouille':
      return { kind: 'verrouille', nextAttemptAtMs: status.nextAttemptAtMs };
    case 'deverrouille':
      return { kind: 'deverrouille' };
  }
}

/** Erreurs qui signifient que le coffre a changé d'état (verrouillé entre-temps, ou effacé) : il faut le relire. */
export function requiresStatusRefresh(error: string): boolean {
  return error === 'coffre-verrouille' || error === 'coffre-absent';
}
