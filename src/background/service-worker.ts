/**
 * Service worker : point d'assemblage de l'extension et seul détenteur de la clé du coffre (ADR-0001, ADR-0010).
 *
 * Contraintes Manifest V3 :
 * - écouteurs enregistrés au premier niveau et de façon synchrone, sinon ils sont perdus au réveil du worker ;
 * - aucun état en variable globale : le navigateur arrête le worker après environ 30 s d'inactivité, et tout l'état
 *   vit dans chrome.storage ;
 * - aucun écouteur externe (`onMessageExternal`, `onConnectExternal`) : seules les pages de l'extension écrivent ici.
 */
import { argon2idKdf } from '../core/crypto/argon2id-kdf.ts';
import { systemRandom } from '../core/crypto/random.ts';
import { ClipboardGuard } from '../core/clipboard/clipboard-guard.ts';
import { AutoLock } from '../core/vault/auto-lock.ts';
import { VaultService } from '../core/vault/vault-service.ts';
import { CLIPBOARD_ALARM, clipboardScheduler, offscreenClipboardCleaner } from '../infrastructure/chrome-clipboard.ts';
import { LOCK_ALARM, lockScheduler } from '../infrastructure/chrome-lock-scheduler.ts';
import {
  activityStore,
  backupReminderRepository,
  fingerprintRepository,
  sessionKeyStore,
  settingsRepository,
  throttleRepository,
  vaultRepository,
} from '../infrastructure/chrome-storage.ts';
import { systemClock } from '../infrastructure/system-clock.ts';
import { createRouter } from '../messaging/router.ts';
import { err } from '../shared/result.ts';

const vault = new VaultService({
  vaults: vaultRepository(chrome.storage.local),
  session: sessionKeyStore(chrome.storage.session),
  throttle: throttleRepository(chrome.storage.local),
  kdf: argon2idKdf,
  random: systemRandom,
  clock: systemClock,
  fingerprints: fingerprintRepository(chrome.storage.local),
  backups: backupReminderRepository(chrome.storage.local),
});

const autoLock = new AutoLock({
  vault,
  scheduler: lockScheduler(chrome.alarms),
  activity: activityStore(chrome.storage.session),
  settings: settingsRepository(chrome.storage.local),
  clock: systemClock,
});

const clipboard = new ClipboardGuard({
  scheduler: clipboardScheduler(chrome.alarms),
  cleaner: offscreenClipboardCleaner(chrome.offscreen, chrome.runtime),
  settings: settingsRepository(chrome.storage.local),
  clock: systemClock,
});

const route = createRouter({ vault, autoLock, clipboard, extensionId: chrome.runtime.id });

// La clé de session ne doit être lisible que par les contextes de l'extension : valeur par défaut, rendue explicite.
void chrome.storage.session.setAccessLevel({ accessLevel: chrome.storage.AccessLevel.TRUSTED_CONTEXTS });

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse: (reply: unknown) => void) => {
  void route(message, sender).then(sendResponse, () => {
    sendResponse(err('erreur-interne'));
  });
  // Réponse asynchrone : le canal reste ouvert jusqu'à l'appel de sendResponse.
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === LOCK_ALARM) {
    void autoLock.onAlarm();
  }
  if (alarm.name === CLIPBOARD_ALARM) {
    void clipboard.onAlarm();
  }
});

chrome.idle.onStateChanged.addListener((state) => {
  void autoLock.onIdleState(state);
});

// Première installation : la page d'accueil explique le compromis et crée le coffre (ADR-0011).
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    void chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
  }
});
