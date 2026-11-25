/**
 * Lecture à la main des liens d'import (ADR-0008). `URLSearchParams` transforme `+` en espace, ce qui corromprait
 * le base64 des exports ; ici, `+` reste un `+`, comme le veut la RFC 3986.
 */
import { err, ok, type Result } from '../../shared/result.ts';
import type { ImportError } from './import-error.ts';

/** Plafond d'un lien : un QR code contient au plus 2 953 octets ; un lien collé n'a aucune raison d'être plus long. */
export const MAX_LINK_LENGTH = 8 * 1024;

export function percentDecode(text: string): Result<string, 'encodage-url-invalide'> {
  try {
    return ok(decodeURIComponent(text));
  } catch {
    // Seul échec possible : URIError, pour une séquence % mal formée ou un UTF-8 invalide.
    return err('encodage-url-invalide');
  }
}

/** Paramètres d'une chaîne de requête (`a=1&b=2`). Un nom répété est refusé, car ambigu. */
export function parseQuery(query: string): Result<ReadonlyMap<string, string>, ImportError> {
  const parameters = new Map<string, string>();
  for (const pair of query.split('&')) {
    if (pair === '') {
      continue;
    }
    const separator = pair.indexOf('=');
    const name = percentDecode(separator < 0 ? pair : pair.slice(0, separator));
    const value = percentDecode(separator < 0 ? '' : pair.slice(separator + 1));
    if (!name.ok) {
      return name;
    }
    if (!value.ok) {
      return value;
    }
    if (parameters.has(name.value)) {
      return err('parametre-en-double');
    }
    parameters.set(name.value, value.value);
  }
  return ok(parameters);
}
