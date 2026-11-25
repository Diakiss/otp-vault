/**
 * Appel du service worker depuis une page de l'extension (ADR-0010). La réponse est vérifiée avant usage : une
 * réponse absente ou mal formée devient une erreur, jamais une valeur supposée.
 */
import { isRecordWithKeys } from '../shared/guards.ts';
import { err, type Result } from '../shared/result.ts';
import type { Reply, RequestKind, RequestOf, ResponseError, ResponseValues } from './protocol.ts';

/** Envoi d'un message : chrome.runtime.sendMessage dans les pages, une version factice dans les tests. */
export type SendMessage = (message: unknown) => Promise<unknown>;

export type VaultClient = <K extends RequestKind>(request: RequestOf<K>) => Promise<Reply<ResponseValues[K]>>;

export function createVaultClient(send: SendMessage): VaultClient {
  return async <K extends RequestKind>(request: RequestOf<K>): Promise<Reply<ResponseValues[K]>> => {
    let reply: unknown;
    try {
      reply = await send(request);
    } catch {
      return err('service-injoignable');
    }
    return toReply<ResponseValues[K]>(reply);
  };
}

/**
 * Seul le service worker de l'extension répond aux pages, et son routeur associe à chaque message le type de sa
 * réponse : la forme de l'enveloppe est vérifiée, son contenu suit ce contrat.
 */
function toReply<T>(reply: unknown): Result<T, ResponseError> {
  if (isRecordWithKeys(reply, ['ok', 'value']) && reply['ok'] === true) {
    return { ok: true, value: reply['value'] as T };
  }
  if (isRecordWithKeys(reply, ['error', 'ok']) && reply['ok'] === false && typeof reply['error'] === 'string') {
    return { ok: false, error: reply['error'] as ResponseError };
  }
  return err('reponse-invalide');
}
