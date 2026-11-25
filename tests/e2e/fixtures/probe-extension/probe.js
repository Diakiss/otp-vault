/**
 * Extension « attaquante » des tests de bout en bout (ADR-0010). Depuis sa propre page, elle tente de joindre une
 * autre extension par chrome.runtime.sendMessage, puis par chrome.runtime.connect. Le pilote Puppeteer appelle
 * `window.probe.contact(identifiant, message)` et lit, pour chaque canal, si la cible a répondu `{ reached: true }`.
 */
const CONNECT_TIMEOUT_MS = 2000;

function isReached(value) {
  return typeof value === 'object' && value !== null && value.reached === true;
}

async function trySendMessage(targetId, message) {
  try {
    const reply = await chrome.runtime.sendMessage(targetId, message);
    return { channel: 'sendMessage', reached: isReached(reply), detail: JSON.stringify(reply) ?? 'undefined' };
  } catch (error) {
    return { channel: 'sendMessage', reached: false, detail: String(error) };
  }
}

function tryConnect(targetId) {
  return new Promise((resolve) => {
    let settled = false;
    let timer;
    const finish = (reached, detail) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ channel: 'connect', reached, detail });
      }
    };
    const port = chrome.runtime.connect(targetId);
    port.onMessage.addListener((message) => {
      finish(isReached(message), JSON.stringify(message));
      port.disconnect();
    });
    port.onDisconnect.addListener(() => {
      finish(false, chrome.runtime.lastError?.message ?? 'port fermé sans réponse');
    });
    timer = setTimeout(() => {
      finish(false, `aucune réponse en ${CONNECT_TIMEOUT_MS} ms`);
      port.disconnect();
    }, CONNECT_TIMEOUT_MS);
  });
}

window.probe = {
  async contact(targetId, message) {
    return [await trySendMessage(targetId, message), await tryConnect(targetId)];
  },
};
