/** Témoin silencieux : seul un écouteur INTERNE existe, aucun onMessageExternal / onConnectExternal. */
chrome.runtime.onMessage.addListener((_message: unknown, _sender, sendResponse) => {
  sendResponse({ internal: true });
  return false;
});
