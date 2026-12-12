/**
 * Messages entre les pages de l'extension et le service worker (plan initial, § 4 ; ADR-0010). Les réponses sont
 * des `Result` sérialisables en JSON ; leurs erreurs sont des codes opaques, sans aucun détail exploitable.
 */
import type { BackupStatus } from '../core/vault/backup-reminder.ts';
import type { BackupFile } from '../core/vault/backup.ts';
import type { FingerprintStatus } from '../core/vault/fingerprint-unlock.ts';
import type { SettingsError, VaultSettings } from '../core/vault/settings.ts';
import type { AccountCode, ImportSummary, VaultError, VaultStatus } from '../core/vault/vault-service.ts';
import type { Result } from '../shared/result.ts';

/** Types que les pages manipulent, sans importer le domaine du coffre (frontière de l'interface, ADR-0010). */
export type { AccountCode, ImportSummary, VaultStatus } from '../core/vault/vault-service.ts';
export type { VaultSettings } from '../core/vault/settings.ts';
export type { BackupStatus } from '../core/vault/backup-reminder.ts';
export type { BackupFile } from '../core/vault/backup.ts';
export type { FingerprintError, FingerprintStatus } from '../core/vault/fingerprint-unlock.ts';

/** Compte à importer, tel que la page d'import l'envoie ; le service worker le revalide entièrement. */
export interface ImportedAccountDto {
  readonly issuer: string;
  readonly account: string;
  /** Secret en base64. */
  readonly secret: string;
  readonly algorithm: string;
  readonly digits: number;
  readonly periodSeconds: number;
}

/**
 * Origine d'une demande de codes : `user` quand l'utilisateur ouvre ou demande la liste, ce qui repousse le
 * verrouillage automatique ; `tick` pour le rafraîchissement automatique, qui ne le repousse pas.
 */
export type CodesTrigger = 'user' | 'tick';

export type VaultRequest =
  | { readonly kind: 'vault/status' }
  | { readonly kind: 'vault/lock' }
  | { readonly kind: 'vault/erase' }
  | { readonly kind: 'settings/get' }
  | { readonly kind: 'clipboard/copied' }
  | { readonly kind: 'backup/export' }
  | { readonly kind: 'backup/status' }
  | { readonly kind: 'fingerprint/status' }
  | { readonly kind: 'backup/import'; readonly backup: unknown; readonly passphrase: string }
  | { readonly kind: 'codes/list'; readonly trigger: CodesTrigger }
  | { readonly kind: 'vault/create'; readonly passphrase: string }
  | { readonly kind: 'vault/unlock'; readonly passphrase: string }
  | { readonly kind: 'fingerprint/disable'; readonly passphrase: string }
  /** Secret PRF de la clé d'accès, en base64, obtenu par la page après l'empreinte (ADR-0015). */
  | { readonly kind: 'vault/unlock-fingerprint'; readonly prfSecret: string }
  /** Activation (ADR-0015) : identifiant de la clé d'accès, sel et secret PRF, en base64. */
  | {
      readonly kind: 'fingerprint/enable';
      readonly passphrase: string;
      readonly credentialId: string;
      readonly prfSalt: string;
      readonly prfSecret: string;
    }
  | { readonly kind: 'vault/change-passphrase'; readonly current: string; readonly next: string }
  | { readonly kind: 'accounts/import'; readonly accounts: readonly ImportedAccountDto[] }
  | { readonly kind: 'accounts/delete'; readonly id: string }
  | { readonly kind: 'settings/update'; readonly settings: VaultSettings };

export type RequestKind = VaultRequest['kind'];
export type RequestOf<K extends RequestKind> = Extract<VaultRequest, { readonly kind: K }>;

/** Valeur renvoyée en cas de succès ; `null` quand il n'y a rien à renvoyer, car `undefined` disparaît en JSON. */
export interface ResponseValues {
  readonly 'vault/status': VaultStatus;
  readonly 'vault/lock': null;
  readonly 'vault/erase': null;
  readonly 'settings/get': VaultSettings;
  readonly 'codes/list': readonly AccountCode[];
  readonly 'vault/create': null;
  readonly 'vault/unlock': null;
  readonly 'vault/change-passphrase': null;
  readonly 'accounts/import': ImportSummary;
  readonly 'accounts/delete': null;
  readonly 'settings/update': VaultSettings;
  readonly 'clipboard/copied': null;
  readonly 'backup/export': BackupFile;
  readonly 'backup/status': BackupStatus;
  readonly 'backup/import': ImportSummary;
  readonly 'fingerprint/status': FingerprintStatus;
  readonly 'fingerprint/enable': null;
  readonly 'fingerprint/disable': null;
  readonly 'vault/unlock-fingerprint': null;
}

/** Refus du routeur, avant tout appel du coffre. */
export type RequestRefusal = 'expediteur-refuse' | 'page-non-autorisee' | 'message-invalide';

/** Échecs vus par une page : refus du routeur, du coffre ou des réglages, défaut inattendu, ou transport. */
export type ResponseError =
  | RequestRefusal
  | VaultError
  | SettingsError
  | 'erreur-interne'
  | 'service-injoignable'
  | 'reponse-invalide';

export type Reply<T> = Result<T, ResponseError>;
