/**
 * Document hors écran de l'effacement du presse-papiers (ADR-0013). Il n'obéit qu'au service worker de l'extension,
 * ne lit jamais le presse-papiers, et le remplace par un texte vide.
 */
import { CLEARED_REPLY, isClearRequest, isFromServiceWorker, NOT_CLEARED_REPLY } from '../messaging/offscreen-protocol.ts';

/**
 * Sans focus, seule la commande « copier » peut écrire dans le presse-papiers ; l'événement `copy` y place un texte
 * vide. Exige la permission clipboardWrite (vérifié : sans elle, Chrome refuse la commande).
 */
function clearClipboard(): boolean {
  let replaced = false;
  const replaceWithNothing = (event: ClipboardEvent): void => {
    event.clipboardData?.setData('text/plain', '');
    event.preventDefault();
    replaced = true;
  };
  document.addEventListener('copy', replaceWithNothing, { once: true });
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- seule écriture possible sans focus, dans un document hors écran (ADR-0013).
  const copied = document.execCommand('copy');
  document.removeEventListener('copy', replaceWithNothing);
  return copied && replaced;
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse: (reply: unknown) => void) => {
  if (!isFromServiceWorker(sender, chrome.runtime.id) || !isClearRequest(message)) {
    return false;
  }
  sendResponse(clearClipboard() ? CLEARED_REPLY : NOT_CLEARED_REPLY);
  return false;
});
