/**
 * Point d'entrée de l'import (ADR-0008) : texte d'un QR code ou lien collé. Reconnaît les deux formats de
 * Google Authenticator et ne lève jamais d'exception, quel que soit le texte reçu.
 */
import { err, ok, type Result } from '../../shared/result.ts';
import type { RawAccount } from './import-entry.ts';
import type { ImportError } from './import-error.ts';
import type { MigrationPayload } from './migration-payload.ts';
import { MIGRATION_PREFIX, parseMigrationUri } from './migration-uri.ts';
import { OTPAUTH_PREFIX, parseOtpauthUri } from './otpauth-uri.ts';
import { MAX_LINK_LENGTH } from './uri-query.ts';

export type ImportLink =
  | { readonly format: 'migration'; readonly payload: MigrationPayload }
  | { readonly format: 'otpauth'; readonly account: RawAccount };

export function parseImportLink(text: string): Result<ImportLink, ImportError> {
  if (text.length > MAX_LINK_LENGTH) {
    return err('lien-trop-long');
  }
  // Un lien collé arrive souvent entouré d'espaces ou de retours à la ligne.
  const link = text.trim();
  if (link.startsWith(MIGRATION_PREFIX)) {
    const payload = parseMigrationUri(link);
    return payload.ok ? ok({ format: 'migration', payload: payload.value }) : payload;
  }
  if (link.startsWith(OTPAUTH_PREFIX)) {
    const account = parseOtpauthUri(link);
    return account.ok ? ok({ format: 'otpauth', account: account.value }) : account;
  }
  return err('lien-non-reconnu');
}
