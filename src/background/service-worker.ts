/**
 * Service worker : racine de composition de l'extension (squelette de la phase 1).
 *
 * Contraintes Manifest V3 appliquées dès maintenant (ADR-0001) :
 * - écouteurs enregistrés au premier niveau et de façon synchrone, sinon ils sont perdus au réveil du worker ;
 * - aucun état en variable globale : le navigateur arrête le worker après ~30 s d'inactivité ;
 * - aucun écouteur externe (`onMessageExternal`, `onConnectExternal`).
 */
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    // Phase 6 : ouvrir la page d'accueil qui crée le coffre.
  }
});
