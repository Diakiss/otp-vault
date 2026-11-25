/**
 * Lien `otpauth-migration://offline?data=…` d'un QR « Transférer des comptes » (ADR-0008) : paramètre `data`
 * extrait à la main, puis base64 strict, puis format interne de l'export.
 */
import { decodeBase64 } from '../../shared/base64.ts';
import { err, type Result } from '../../shared/result.ts';
import type { ImportError } from './import-error.ts';
import { decodeMigrationPayload, type MigrationPayload } from './migration-payload.ts';
import { MAX_LINK_LENGTH, parseQuery } from './uri-query.ts';

export const MIGRATION_PREFIX = 'otpauth-migration://offline?';

export function parseMigrationUri(link: string): Result<MigrationPayload, ImportError> {
  if (link.length > MAX_LINK_LENGTH) {
    return err('lien-trop-long');
  }
  if (!link.startsWith(MIGRATION_PREFIX)) {
    return err('lien-non-reconnu');
  }
  const parameters = parseQuery(link.slice(MIGRATION_PREFIX.length));
  if (!parameters.ok) {
    return parameters;
  }
  const data = parameters.value.get('data');
  if (data === undefined) {
    return err('parametre-absent');
  }
  const bytes = decodeBase64(data);
  return bytes.ok ? decodeMigrationPayload(bytes.value) : bytes;
}
