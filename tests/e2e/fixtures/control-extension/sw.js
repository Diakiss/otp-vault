/**
 * Témoin positif des tests de bout en bout (ADR-0010) : sans clé `externally_connectable`, toute extension peut le
 * joindre. Si la sonde l'atteint, son échec contre OTP Vault prouve un blocage réel, pas une sonde défaillante.
 */
chrome.runtime.onMessageExternal.addListener((_message, _sender, sendResponse) => {
  sendResponse({ reached: true });
  return false;
});

chrome.runtime.onConnectExternal.addListener((port) => {
  port.postMessage({ reached: true });
});
