import { isEnvelope, type RequestOf, type SpikeKind, type SpikeResponses } from './protocol.ts';

/** Appel typé au service worker ; l'enveloppe est validée avant usage. */
export async function callServiceWorker<K extends SpikeKind>(request: RequestOf<K>): Promise<SpikeResponses[K]> {
  const reply: unknown = await chrome.runtime.sendMessage(request);
  if (!isEnvelope(reply)) {
    throw new Error('Réponse du service worker mal formée');
  }
  if (!reply.ok) {
    throw new Error(reply.error);
  }
  // Seul notre service worker répond (expéditeur vérifié côté SW) avec le type associé à `kind`.
  return reply.value as SpikeResponses[K];
}
