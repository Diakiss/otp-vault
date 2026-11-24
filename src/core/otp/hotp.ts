/**
 * HOTP (RFC 4226), brique de calcul de TOTP. La v1 ne gère pas de compte HOTP (ADR-0007).
 */
import type { HotpParameters, OtpDigits } from './otp-parameters.ts';

const COUNTER_BYTES = 8;
const MAX_COUNTER = 2n ** 64n - 1n;
/** La RFC définit la troncature sur une empreinte HMAC-SHA-1, soit 20 octets ; SHA-256 et SHA-512 en donnent plus. */
const MIN_HMAC_BYTES = 20;
const OFFSET_MASK = 0x0f;
const SIGN_BIT_MASK = 0x7fffffff;
const DECIMAL_BASE = 10;

/** Compteur sur 8 octets, poids fort en premier (RFC 4226, § 5.2). */
export function encodeCounter(counter: bigint): Uint8Array<ArrayBuffer> {
  if (counter < 0n || counter > MAX_COUNTER) {
    throw new RangeError(`Compteur HOTP hors de l'intervalle [0, 2^64 − 1] : ${counter.toString()}`);
  }
  const bytes = new Uint8Array(COUNTER_BYTES);
  new DataView(bytes.buffer).setBigUint64(0, counter);
  return bytes;
}

/**
 * Troncature dynamique (RFC 4226, § 5.3) : les 4 bits de poids faible du dernier octet désignent la position
 * de 4 octets, lus poids fort en premier, dont on garde les 31 bits de poids faible.
 */
export function dynamicTruncate(hmac: Uint8Array): number {
  if (hmac.byteLength < MIN_HMAC_BYTES) {
    throw new RangeError(`Empreinte HMAC de ${hmac.byteLength} octets : ${MIN_HMAC_BYTES} au minimum`);
  }
  const view = new DataView(hmac.buffer, hmac.byteOffset, hmac.byteLength);
  const offset = view.getUint8(hmac.byteLength - 1) & OFFSET_MASK;
  return view.getUint32(offset) & SIGN_BIT_MASK;
}

/**
 * Code HOTP : HMAC du compteur, troncature, puis les `digits` derniers chiffres décimaux.
 * La clé WebCrypto est importée non extractible, le temps d'un calcul, puis oubliée (ADR-0001).
 */
export async function generateHotp(parameters: HotpParameters, counter: bigint): Promise<string> {
  const message = encodeCounter(counter);
  const key = await crypto.subtle.importKey(
    'raw',
    parameters.secret,
    { name: 'HMAC', hash: parameters.algorithm },
    false,
    ['sign'],
  );
  const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', key, message));
  return formatCode(dynamicTruncate(hmac), parameters.digits);
}

function formatCode(value: number, digits: OtpDigits): string {
  return (value % DECIMAL_BASE ** digits).toString().padStart(digits, '0');
}
