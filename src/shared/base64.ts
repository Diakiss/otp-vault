/**
 * Décodage base64 strict (RFC 4648, § 4) : alphabet standard, remplissage `=` facultatif mais complet s'il est
 * présent. Il reçoit des données non fiables (exports Google Authenticator) : il renvoie toujours un `Result`.
 */
import { err, ok, type Result } from './result.ts';

/** Blocs de 4 caractères, puis un reste éventuel de 2 ou 3 caractères, complété ou non par `=`. */
const STRICT_BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}(?:==)?|[A-Za-z0-9+/]{3}=?)?$/;

export type Base64Error = 'base64-invalide';

export function decodeBase64(text: string): Result<Uint8Array<ArrayBuffer>, Base64Error> {
  if (!STRICT_BASE64.test(text)) {
    return err('base64-invalide');
  }
  // `atob` ne peut plus échouer : l'expression ci-dessus n'a laissé passer que du base64 bien formé.
  return ok(Uint8Array.from(atob(text), (char) => char.charCodeAt(0)));
}
