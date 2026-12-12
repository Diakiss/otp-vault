/**
 * Règles que les pages appliquent pour un retour immédiat (ADR-0011) : bornes du délai de verrouillage, nombre
 * maximal de comptes et règles de la phrase de passe. Les pages n'importent jamais le domaine du coffre (frontière
 * de l'interface, ADR-0010) : ce module en expose la seule partie utile, et le service worker réapplique tout.
 */
import { MAX_PAYLOAD_BYTES } from '../core/crypto/vault-envelope.ts';
import { PASSPHRASE_INTERVAL_MS } from '../core/vault/fingerprint-unlock.ts';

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

/**
 * Taille au-delà de laquelle une page refuse de lire un fichier de sauvegarde (ADR-0014) : le double du plus long
 * contenu chiffré admis. Une sauvegarde valable, en base64, n'en atteint que les deux tiers environ ; le service
 * worker réapplique de toute façon les règles exactes du coffre.
 */
export const MAX_BACKUP_FILE_BYTES = 2 * MAX_PAYLOAD_BYTES;

/** Nombre de jours au bout duquel l'empreinte redemande la phrase de passe (ADR-0015). */
export const FINGERPRINT_PASSPHRASE_DAYS = PASSPHRASE_INTERVAL_MS / (24 * 60 * 60 * 1000);
