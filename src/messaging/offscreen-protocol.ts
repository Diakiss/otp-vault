/**
 * Échange entre le service worker et le document hors écran qui vide le presse-papiers (ADR-0013). Le document
 * n'obéit qu'au service worker de l'extension, et ne fait rien d'autre que vider le presse-papiers.
 */
import { isRecordWithKeys } from '../shared/guards.ts';
import type { SenderLike } from './sender-policy.ts';

export const OFFSCREEN_PAGE = 'offscreen.html';
export const SERVICE_WORKER_SCRIPT = 'service-worker.js';

export const CLEAR_REQUEST = { kind: 'presse-papiers/effacer' } as const;
export const CLEARED_REPLY = { cleared: true } as const;
export const NOT_CLEARED_REPLY = { cleared: false } as const;

export function isClearRequest(message: unknown): boolean {
  return isRecordWithKeys(message, ['kind']) && message['kind'] === CLEAR_REQUEST.kind;
}

export function isClearedReply(reply: unknown): boolean {
  return isRecordWithKeys(reply, ['cleared']) && reply['cleared'] === true;
}

/** Vrai seulement pour le service worker de l'extension elle-même. */
export function isFromServiceWorker(sender: SenderLike, extensionId: string): boolean {
  return sender.id === extensionId && sender.url === `chrome-extension://${extensionId}/${SERVICE_WORKER_SCRIPT}`;
}
