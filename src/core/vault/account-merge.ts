/**
 * Fusion de comptes dans le contenu du coffre (ADR-0009, ADR-0014), sans effet de bord : import depuis Google
 * Authenticator, fusion ou restauration d'une sauvegarde. Le service du coffre l'applique dans sa file d'attente.
 */
import { equalBytes } from '../../shared/bytes.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { RandomSource } from '../crypto/random.ts';
import { sanitizeLabel } from '../import/label-sanitizer.ts';
import type { TotpParameters } from '../otp/otp-parameters.ts';
import { MAX_ACCOUNTS, newAccountId, type VaultAccount, type VaultPayload } from './vault-payload.ts';

/** Compte à ajouter, issu d'un import (phase 3) ou d'une sauvegarde. */
export interface NewAccount {
  readonly issuer: string;
  readonly account: string;
  readonly parameters: TotpParameters;
}

export interface ImportSummary {
  readonly added: number;
  readonly duplicates: number;
}

/** Contenu après une fusion de comptes, et son bilan. */
export interface MergedPayload {
  readonly payload: VaultPayload;
  readonly summary: ImportSummary;
}

/**
 * Contenu augmenté des comptes dont le secret n'y est pas encore (ADR-0009) : libellés nettoyés, identifiants
 * neufs. Un secret déjà présent, y compris plus tôt dans la même liste, compte comme doublon.
 */
export function mergeAccounts(
  payload: VaultPayload,
  accounts: readonly NewAccount[],
  random: RandomSource,
): Result<MergedPayload, 'trop-de-comptes'> {
  const merged: VaultAccount[] = [...payload.accounts];
  const ids = new Set(merged.map((account) => account.id));
  let duplicates = 0;
  for (const { issuer, account, parameters } of accounts) {
    if (merged.some((existing) => equalBytes(existing.parameters.secret, parameters.secret))) {
      duplicates += 1;
    } else {
      const id = newAccountId(random, ids);
      ids.add(id);
      merged.push({ id, issuer: sanitizeLabel(issuer), account: sanitizeLabel(account), parameters });
    }
  }
  if (merged.length > MAX_ACCOUNTS) {
    return err('trop-de-comptes');
  }
  return ok({
    payload: { revision: payload.revision + 1, accounts: merged },
    summary: { added: merged.length - payload.accounts.length, duplicates },
  });
}
