/**
 * Routeur du service worker (plan initial, § 4 ; ADR-0001, ADR-0010). Contrôles dans l'ordre : expéditeur, forme du
 * message, droits de la page, puis appel du coffre. Une erreur inattendue devient `erreur-interne`, sans détail.
 */
import type { ClipboardGuard } from '../core/clipboard/clipboard-guard.ts';
import type { AutoLock } from '../core/vault/auto-lock.ts';
import type { VaultError, VaultService } from '../core/vault/vault-service.ts';
import { err, ok, type Result } from '../shared/result.ts';
import { toNewAccounts } from './account-dto.ts';
import { parseRequest } from './guards.ts';
import type { Reply, RequestKind, RequestOf, ResponseValues, VaultRequest } from './protocol.ts';
import { isAllowed, isFromExtension, pageOf, type SenderLike } from './sender-policy.ts';

/** Ce que le routeur utilise du coffre et du verrouillage automatique. */
export type VaultApi = Pick<
  VaultService,
  | 'status'
  | 'create'
  | 'unlock'
  | 'codes'
  | 'importAccounts'
  | 'removeAccount'
  | 'changePassphrase'
  | 'erase'
  | 'exportBackup'
  | 'importBackup'
  | 'backupStatus'
  | 'fingerprintStatus'
  | 'enableFingerprint'
  | 'disableFingerprint'
  | 'unlockWithFingerprint'
>;
export type AutoLockApi = Pick<AutoLock, 'recordActivity' | 'lockNow' | 'settings' | 'updateSettings'>;
export type ClipboardApi = Pick<ClipboardGuard, 'onCopied'>;

export interface RouterDependencies {
  readonly vault: VaultApi;
  readonly autoLock: AutoLockApi;
  /** Effacement du presse-papiers après une copie (ADR-0013). */
  readonly clipboard: ClipboardApi;
  readonly extensionId: string;
}

export type Router = (message: unknown, sender: SenderLike) => Promise<Reply<unknown>>;

/** Un gestionnaire par message, typé pour ce message et sa réponse. */
type Handlers = {
  readonly [K in RequestKind]: (request: RequestOf<K>, deps: RouterDependencies) => Promise<Reply<ResponseValues[K]>>;
};

const HANDLERS: Handlers = {
  'vault/status': async (_request, { vault }) => ok(await vault.status()),
  'vault/lock': async (_request, { autoLock }) => {
    await autoLock.lockNow();
    return ok(null);
  },
  'vault/erase': async (_request, { vault, autoLock }) => {
    await vault.erase();
    await autoLock.lockNow();
    return ok(null);
  },
  'settings/get': async (_request, { autoLock }) => ok(await autoLock.settings()),
  // Copier un code reste dans la page : cela ne repousse pas le verrouillage (ADR-0011), seul l'effacement est programmé.
  'clipboard/copied': async (_request, { clipboard }) => {
    await clipboard.onCopied();
    return ok(null);
  },
  'codes/list': async ({ trigger }, deps) => {
    const codes = await deps.vault.codes();
    return trigger === 'user' ? afterUserAction(deps, codes) : codes;
  },
  'vault/create': async ({ passphrase }, deps) => afterUserAction(deps, done(await deps.vault.create(passphrase))),
  'vault/unlock': async ({ passphrase }, deps) => afterUserAction(deps, done(await deps.vault.unlock(passphrase))),
  'vault/change-passphrase': async ({ current, next }, deps) =>
    afterUserAction(deps, done(await deps.vault.changePassphrase(current, next))),
  'accounts/import': async ({ accounts }, deps) => {
    const converted = toNewAccounts(accounts);
    return converted.ok ? afterUserAction(deps, await deps.vault.importAccounts(converted.value)) : converted;
  },
  'accounts/delete': async ({ id }, deps) => afterUserAction(deps, done(await deps.vault.removeAccount(id))),
  'backup/export': async (_request, deps) => afterUserAction(deps, await deps.vault.exportBackup()),
  'backup/status': async (_request, { vault }) => vault.backupStatus(),
  'backup/import': async ({ backup, passphrase }, deps) => afterUserAction(deps, await deps.vault.importBackup(backup, passphrase)),
  'settings/update': async ({ settings }, deps) => afterUserAction(deps, await deps.autoLock.updateSettings(settings)),
  'fingerprint/status': async (_request, { vault }) => vault.fingerprintStatus(),
  // Comme la phrase de passe, l'empreinte repousse le verrouillage automatique : il est programmé dès le déverrouillage.
  'vault/unlock-fingerprint': async ({ prfSecret }, deps) => afterUserAction(deps, done(await deps.vault.unlockWithFingerprint(prfSecret))),
  'fingerprint/enable': async ({ passphrase, credentialId, prfSalt, prfSecret }, deps) =>
    afterUserAction(deps, done(await deps.vault.enableFingerprint(passphrase, { credentialId, prfSalt, prfSecret }))),
  'fingerprint/disable': async ({ passphrase }, deps) => afterUserAction(deps, done(await deps.vault.disableFingerprint(passphrase))),
};

export function createRouter(deps: RouterDependencies): Router {
  return async (message, sender) => {
    if (!isFromExtension(sender, deps.extensionId)) {
      return err('expediteur-refuse');
    }
    const request = parseRequest(message);
    if (!request.ok) {
      return request;
    }
    const page = pageOf(sender, deps.extensionId);
    if (page === undefined || !isAllowed(page, request.value.kind)) {
      return err('page-non-autorisee');
    }
    try {
      return await dispatch(request.value, deps);
    } catch {
      // Défaut inattendu (stockage indisponible, par exemple) : aucune information ne sort du service worker.
      return err('erreur-interne');
    }
  };
}

function dispatch(request: VaultRequest, deps: RouterDependencies): Promise<Reply<unknown>> {
  // La table associe à chaque message son gestionnaire : la conversion ne fait que l'exprimer.
  const handler = HANDLERS[request.kind] as (request: VaultRequest, deps: RouterDependencies) => Promise<Reply<unknown>>;
  return handler(request, deps);
}

/** Une action réussie de l'utilisateur repousse le verrouillage automatique. */
async function afterUserAction<T>(deps: RouterDependencies, reply: Reply<T>): Promise<Reply<T>> {
  if (reply.ok) {
    await deps.autoLock.recordActivity();
  }
  return reply;
}

/** Opération sans valeur de retour : `null`, car `undefined` disparaît en JSON. */
function done(result: Result<void, VaultError>): Reply<null> {
  return result.ok ? ok(null) : result;
}
