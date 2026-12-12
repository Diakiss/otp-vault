/**
 * Politique des expéditeurs (plan initial, § 4 ; ADR-0001, ADR-0010) : seul un contexte de l'extension elle-même
 * peut écrire au service worker, et chaque page n'a droit qu'à certaines actions. Les adresses sont comparées comme
 * des chaînes : `new URL()` donne une origine opaque (« null ») au schéma chrome-extension hors du navigateur.
 */
import type { RequestKind } from './protocol.ts';

/** Ce que le routeur lit de chrome.runtime.MessageSender. */
export interface SenderLike {
  readonly id?: string | undefined;
  readonly origin?: string | undefined;
  readonly url?: string | undefined;
}

export type ExtensionPage = 'popup' | 'onboarding' | 'import' | 'options';

const PAGES: ReadonlyMap<string, ExtensionPage> = new Map([
  ['/popup.html', 'popup'],
  ['/onboarding.html', 'onboarding'],
  ['/import.html', 'import'],
  ['/options.html', 'options'],
]);

/**
 * Actions permises à chaque page (ADR-0010, revues par les ADR-0011, 0013, 0014, 0015 et 0016) : la popup lit les
 * réglages pour masquer les codes, supprime les comptes, seule page qui en connaît la liste, signale chaque copie,
 * déverrouille par empreinte et rappelle la sauvegarde ; l'accueil restaure une sauvegarde, les options l'exportent,
 * l'importent et en lisent l'état, et activent ou désactivent l'empreinte.
 */
export const PERMISSIONS: Readonly<Record<ExtensionPage, ReadonlySet<RequestKind>>> = {
  popup: new Set([
    'vault/status',
    'vault/unlock',
    'vault/lock',
    'codes/list',
    'accounts/delete',
    'settings/get',
    'clipboard/copied',
    'fingerprint/status',
    'vault/unlock-fingerprint',
    'backup/status',
  ]),
  onboarding: new Set(['vault/status', 'vault/create', 'backup/import']),
  import: new Set(['vault/status', 'accounts/import']),
  options: new Set([
    'vault/status',
    'vault/lock',
    'vault/change-passphrase',
    'vault/erase',
    'settings/get',
    'settings/update',
    'backup/export',
    'backup/import',
    'backup/status',
    'fingerprint/status',
    'fingerprint/enable',
    'fingerprint/disable',
  ]),
};

function extensionOrigin(extensionId: string): string {
  return `chrome-extension://${extensionId}`;
}

/** Vrai seulement pour un contexte de l'extension elle-même : même identifiant, même origine, page de l'extension. */
export function isFromExtension(sender: SenderLike, extensionId: string): boolean {
  const origin = extensionOrigin(extensionId);
  return sender.id === extensionId && sender.origin === origin && sender.url?.startsWith(`${origin}/`) === true;
}

/** Page de l'extension d'où vient le message ; requête et fragment de l'adresse sont ignorés. */
export function pageOf(sender: SenderLike, extensionId: string): ExtensionPage | undefined {
  const origin = extensionOrigin(extensionId);
  if (sender.url?.startsWith(`${origin}/`) !== true) {
    return undefined;
  }
  const rest = sender.url.slice(origin.length);
  const end = rest.search(/[?#]/);
  return PAGES.get(end < 0 ? rest : rest.slice(0, end));
}

export function isAllowed(page: ExtensionPage, kind: RequestKind): boolean {
  return PERMISSIONS[page].has(kind);
}
