/** Témoin positif : accepte les messages des autres extensions (comportement par défaut de Chrome). */
chrome.runtime.onMessageExternal.addListener((_message: unknown, sender, sendResponse) => {
  sendResponse({ reached: true, from: sender.id ?? null });
  return false;
});

chrome.runtime.onConnectExternal.addListener((port) => {
  port.postMessage({ reached: true });
});
