/**
 * Règles que les pages appliquent pour un retour immédiat (ADR-0011) : bornes du délai de verrouillage, nombre
 * maximal de comptes et règles de la phrase de passe. Les pages n'importent jamais le domaine du coffre (frontière
 * de l'interface, ADR-0010) : ce module en expose la seule partie utile, et le service worker réapplique tout.
 */
export { MAX_INACTIVITY_MINUTES, MIN_INACTIVITY_MINUTES } from '../core/vault/lock-policy.ts';
export { MAX_ACCOUNTS } from '../core/vault/vault-payload.ts';
export { clearsClipboard } from '../core/vault/settings.ts';
export {
  checkPassphrase,
  MAX_PASSPHRASE_LENGTH,
  MIN_PASSPHRASE_LENGTH,
  passphraseLength,
  type PassphraseError,
} from '../core/vault/passphrase.ts';
