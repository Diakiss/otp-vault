const HEX_PATTERN = /^(?:[0-9a-f]{2})*$/i;

/** Octets ASCII d'un texte. */
export function ascii(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text);
}

/** Octets d'une chaîne hexadécimale ; refuse toute faute de frappe plutôt que de l'ignorer comme `Buffer.from`. */
export function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  if (!HEX_PATTERN.test(hex)) {
    throw new TypeError(`Hexadécimal invalide : ${hex}`);
  }
  return Uint8Array.from(Buffer.from(hex, 'hex'));
}
