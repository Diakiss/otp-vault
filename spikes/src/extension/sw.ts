/**
 * Service worker du banc d'essai. Tous les écouteurs sont enregistrés au premier niveau
 * (exigence MV3 : ils doivent exister dès le réveil du worker).
 */
import { describeError } from '../shared/errors.ts';
import { runCoreCspProbes } from './csp-probes-core.ts';
import { runKdfBench } from './kdf-bench.ts';
import {
  isSpikeRequest,
  type BootInfo,
  type Envelope,
  type IdleEventRecord,
  type RequestMap,
  type SpikeKind,
  type SpikeResponses,
} from './protocol.ts';

const BOOT: BootInfo = { bootId: crypto.randomUUID(), bootedAt: Date.now() };
const EXTENSION_ORIGIN = `chrome-extension://${chrome.runtime.id}`;
const IDLE_DETECTION_SECONDS = 15;
const ALARM_NAME = 'spike-30s';
const MAX_IDLE_EVENTS = 50;
const KEYS = {
  sessionToken: 'spikeToken',
  idleEvents: 'idleEvents',
  alarmArmedAt: 'alarmArmedAt',
  alarmFiredAt: 'alarmFiredAt',
  alarmFiredBootId: 'alarmFiredBootId',
  externalReceived: 'externalReceived',
} as const;

// Observabilité pour le pilote automatisé (Puppeteer évalue ce worker).
Object.assign(globalThis, { spikeBoot: BOOT });

chrome.idle.setDetectionInterval(IDLE_DETECTION_SECONDS);

function isIdleEventRecord(value: unknown): value is IdleEventRecord {
  return typeof value === 'object' && value !== null
    && typeof Reflect.get(value, 'state') === 'string'
    && typeof Reflect.get(value, 'at') === 'number';
}

async function readNumber(key: string): Promise<number | null> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(key);
  const value = stored[key];
  return typeof value === 'number' ? value : null;
}

async function readString(key: string): Promise<string | null> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(key);
  const value = stored[key];
  return typeof value === 'string' ? value : null;
}

async function readIdleEvents(): Promise<IdleEventRecord[]> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(KEYS.idleEvents);
  const value = stored[KEYS.idleEvents];
  return Array.isArray(value) ? value.filter(isIdleEventRecord) : [];
}

type HandlerMap = { readonly [K in SpikeKind]: (request: RequestMap[K]) => Promise<SpikeResponses[K]> };

const HANDLERS: HandlerMap = {
  'ping': async () => BOOT,
  'session/write': async (request) => {
    await chrome.storage.session.set({ [KEYS.sessionToken]: request.token });
    return BOOT;
  },
  'session/read': async () => {
    const stored: Record<string, unknown> = await chrome.storage.session.get(KEYS.sessionToken);
    const token = stored[KEYS.sessionToken];
    return { ...BOOT, token: typeof token === 'string' ? token : null };
  },
  'kdf/bench': async (request) => ({ results: await runKdfBench(request.runs, request.samples) }),
  'csp/probe': async () => ({ probes: await runCoreCspProbes('service-worker') }),
  'idle/report': async () => ({
    state: await chrome.idle.queryState(IDLE_DETECTION_SECONDS),
    detectionIntervalSeconds: IDLE_DETECTION_SECONDS,
    events: await readIdleEvents(),
  }),
  'alarm/arm': async () => {
    const armedAt = Date.now();
    await chrome.storage.local.remove([KEYS.alarmFiredAt, KEYS.alarmFiredBootId]);
    await chrome.storage.local.set({ [KEYS.alarmArmedAt]: armedAt });
    await chrome.alarms.create(ALARM_NAME, { delayInMinutes: 0.5 });
    return { armedAt, bootId: BOOT.bootId };
  },
  'alarm/report': async () => ({
    armedAt: await readNumber(KEYS.alarmArmedAt),
    firedAt: await readNumber(KEYS.alarmFiredAt),
    firedBootId: await readString(KEYS.alarmFiredBootId),
  }),
  'external/report': async () => ({ received: (await readNumber(KEYS.externalReceived)) ?? 0 }),
};

function dispatch<K extends SpikeKind>(kind: K, request: RequestMap[K]): Promise<SpikeResponses[K]> {
  return HANDLERS[kind](request);
}

/** Seules les pages de CETTE extension sont acceptées (aucun content script n'existe). */
function isTrustedSender(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id
    && sender.origin === EXTENSION_ORIGIN
    && sender.url?.startsWith(`${EXTENSION_ORIGIN}/`) === true;
}

function reject(error: string): Envelope<never> {
  return { ok: false, error };
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse: (reply: Envelope<unknown>) => void) => {
  if (!isTrustedSender(sender)) {
    sendResponse(reject('expéditeur refusé'));
    return false;
  }
  if (!isSpikeRequest(message)) {
    sendResponse(reject('message invalide'));
    return false;
  }
  dispatch(message.kind, message).then(
    (value) => sendResponse({ ok: true, value }),
    (error: unknown) => sendResponse(reject(describeError(error))),
  );
  return true;
});

/**
 * SPIKE UNIQUEMENT : écouteurs externes volontairement présents pour vérifier que
 * `externally_connectable: { ids: [] }` bloque à lui seul. Le produit n'en déclarera aucun.
 */
async function recordExternalContact(): Promise<void> {
  const received = (await readNumber(KEYS.externalReceived)) ?? 0;
  await chrome.storage.local.set({ [KEYS.externalReceived]: received + 1 });
}

chrome.runtime.onMessageExternal.addListener((_message: unknown, _sender, sendResponse) => {
  void recordExternalContact();
  sendResponse({ reached: true });
  return false;
});

chrome.runtime.onConnectExternal.addListener((port) => {
  void recordExternalContact();
  port.postMessage({ reached: true });
});

chrome.idle.onStateChanged.addListener((state) => {
  void readIdleEvents().then((events) => chrome.storage.local.set({
    [KEYS.idleEvents]: [...events.slice(-(MAX_IDLE_EVENTS - 1)), { state, at: Date.now() }],
  }));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    void chrome.storage.local.set({ [KEYS.alarmFiredAt]: Date.now(), [KEYS.alarmFiredBootId]: BOOT.bootId });
  }
});

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('diagnostics.html') });
});
