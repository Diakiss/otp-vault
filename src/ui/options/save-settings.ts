/** Enregistrement des réglages depuis la page d'options (ADR-0011). */
import type { VaultSettings } from '../../messaging/protocol.ts';

/** Enregistre des réglages complets ; renvoie le message d'erreur, ou `undefined` en cas de succès. */
export type SaveSettings = (next: VaultSettings) => Promise<string | undefined>;
