/**
 * Effacement du presse-papiers par un document hors écran (chrome.offscreen, ADR-0013). Le service worker ne peut
 * pas toucher au presse-papiers : il ouvre le document le temps de l'effacement, lui demande de vider le
 * presse-papiers, puis le referme.
 */
import type { ClipboardCleaner, ClipboardScheduler } from '../core/clipboard/ports.ts';
import { CLEAR_REQUEST, isClearedReply, OFFSCREEN_PAGE } from '../messaging/offscreen-protocol.ts';
import { alarmScheduler, type AlarmsLike } from './chrome-alarm-scheduler.ts';

export const CLIPBOARD_ALARM = 'effacement-presse-papiers';

/** Ce que l'adaptateur utilise de chrome.offscreen et de chrome.runtime : de quoi les remplacer dans les tests. */
export interface OffscreenLike {
  createDocument(parameters: chrome.offscreen.CreateParameters): Promise<void>;
  closeDocument(): Promise<void>;
}

export interface RuntimeLike {
  getURL(path: string): string;
  getContexts(filter: chrome.runtime.ContextFilter): Promise<readonly unknown[]>;
  sendMessage(message: unknown): Promise<unknown>;
}

export function clipboardScheduler(alarms: AlarmsLike): ClipboardScheduler {
  return alarmScheduler(alarms, CLIPBOARD_ALARM);
}

export function offscreenClipboardCleaner(offscreen: OffscreenLike, runtime: RuntimeLike): ClipboardCleaner {
  const cleaner: ClipboardCleaner = {
    clear: async () => {
      // Un seul document hors écran à la fois : celui qui serait resté ouvert est réutilisé.
      const open = await runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [runtime.getURL(OFFSCREEN_PAGE)] });
      if (open.length === 0) {
        await offscreen.createDocument({
          url: OFFSCREEN_PAGE,
          reasons: ['CLIPBOARD'],
          justification: 'Vider le presse-papiers 30 secondes après la copie d\'un code.',
        });
      }
      try {
        if (!isClearedReply(await runtime.sendMessage(CLEAR_REQUEST))) {
          throw new Error('Effacement du presse-papiers non confirmé');
        }
      } finally {
        await offscreen.closeDocument();
      }
    },
  };
  return cleaner;
}
