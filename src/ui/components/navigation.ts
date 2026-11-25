/**
 * Ouverture des pages de l'extension (ADR-0011). L'accueil, l'import et les options s'ouvrent dans un onglet : la
 * popup se ferme dès qu'elle perd le focus. `chrome.tabs.create` ne demande aucune permission.
 */
export type TabPage = 'onboarding' | 'import';

function pageUrl(page: TabPage): string {
  return chrome.runtime.getURL(`${page}.html`);
}

/** Depuis la popup : ouvre la page dans un nouvel onglet. */
export async function openInNewTab(page: TabPage): Promise<void> {
  await chrome.tabs.create({ url: pageUrl(page) });
}

/** Depuis une page déjà ouverte dans un onglet : y affiche une autre page de l'extension. */
export function goTo(page: TabPage): void {
  window.location.assign(pageUrl(page));
}

export function openOptions(): Promise<void> {
  return chrome.runtime.openOptionsPage();
}

/** Ferme l'onglet de la page : `chrome.tabs.remove` ne demande aucune permission. */
export async function closeCurrentTab(): Promise<void> {
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id !== undefined) {
    await chrome.tabs.remove(tab.id);
  }
}
