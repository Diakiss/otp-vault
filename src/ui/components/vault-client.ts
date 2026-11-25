/**
 * Client des pages de l'extension (ADR-0010, ADR-0011) : chaque demande part vers le service worker par
 * chrome.runtime, et chaque réponse est vérifiée avant usage.
 */
import { createVaultClient, type VaultClient } from '../../messaging/client.ts';

export const vaultClient: VaultClient = createVaultClient((message) => chrome.runtime.sendMessage<unknown, unknown>(message));
