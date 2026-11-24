/**
 * Sonde « attaquante » : tente de joindre une extension cible par sendMessage et par connect.
 * Les fonctions sont exposées sur globalThis pour être appelées par le pilote Puppeteer.
 */
import { describeError } from '../shared/errors.ts';
import type { ContactAttempt } from '../shared/report-types.ts';

const CONNECT_TIMEOUT_MS = 2_000;

function isReachedReply(value: unknown): boolean {
  return typeof value === 'object' && value !== null && Reflect.get(value, 'reached') === true;
}

async function trySendMessage(targetId: string): Promise<ContactAttempt> {
  try {
    const reply: unknown = await chrome.runtime.sendMessage(targetId, { kind: 'ping-externe' });
    return { targetId, channel: 'sendMessage', reached: isReachedReply(reply), detail: JSON.stringify(reply) ?? 'undefined' };
  } catch (error) {
    return { targetId, channel: 'sendMessage', reached: false, detail: describeError(error) };
  }
}

function tryConnect(targetId: string): Promise<ContactAttempt> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (reached: boolean, detail: string): void => {
      if (!settled) {
        settled = true;
        resolve({ targetId, channel: 'connect', reached, detail });
      }
    };
    const port = chrome.runtime.connect(targetId);
    port.onMessage.addListener((message: unknown) => {
      finish(isReachedReply(message), JSON.stringify(message) ?? 'undefined');
      port.disconnect();
    });
    port.onDisconnect.addListener(() => {
      finish(false, chrome.runtime.lastError?.message ?? 'port déconnecté sans réponse');
    });
    setTimeout(() => {
      finish(false, `aucune réponse en ${CONNECT_TIMEOUT_MS} ms`);
      port.disconnect();
    }, CONNECT_TIMEOUT_MS);
  });
}

async function contact(targetId: string): Promise<readonly ContactAttempt[]> {
  return [await trySendMessage(targetId), await tryConnect(targetId)];
}

Object.assign(globalThis, { spikeProbe: { contact } });
