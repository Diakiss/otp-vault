/**
 * Comptes échangés entre la page d'import et le service worker (plan initial, § 4 ; ADR-0010). La page convertit ses
 * lignes prêtes ; le service worker revalide chaque compte avec les règles du domaine, sans jamais faire confiance à
 * ce qu'une page a préparé.
 */
import type { ImportEntry } from '../core/import/import-entry.ts';
import { createTotpParameters } from '../core/otp/otp-parameters.ts';
import type { NewAccount } from '../core/vault/vault-service.ts';
import { decodeBase64, encodeBase64 } from '../shared/base64.ts';
import { wipe } from '../shared/bytes.ts';
import { err, ok, type Result } from '../shared/result.ts';
import type { ImportedAccountDto } from './protocol.ts';

export type ReadyEntry = Extract<ImportEntry, { readonly status: 'pret' }>;

/** Côté page : une ligne prête de l'aperçu devient un compte à envoyer. */
export function toImportedAccountDto(entry: ReadyEntry): ImportedAccountDto {
  const { issuer, account, parameters } = entry;
  return {
    issuer,
    account,
    secret: encodeBase64(parameters.secret),
    algorithm: parameters.algorithm,
    digits: parameters.digits,
    periodSeconds: parameters.periodSeconds,
  };
}

/** Côté service worker : chaque compte repasse les règles du domaine ; un seul compte invalide refuse tout le message. */
export function toNewAccounts(accounts: readonly ImportedAccountDto[]): Result<readonly NewAccount[], 'message-invalide'> {
  const converted: NewAccount[] = [];
  for (const { issuer, account, secret, algorithm, digits, periodSeconds } of accounts) {
    const secretBytes = decodeBase64(secret);
    if (!secretBytes.ok) {
      return err('message-invalide');
    }
    const parameters = createTotpParameters({ secret: secretBytes.value, algorithm, digits, periodSeconds });
    // createTotpParameters garde sa propre copie du secret.
    wipe(secretBytes.value);
    if (!parameters.ok) {
      return err('message-invalide');
    }
    converted.push({ issuer, account, parameters: parameters.value });
  }
  return ok(converted);
}
