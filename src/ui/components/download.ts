/**
 * Téléchargement d'un fichier produit par la page (ADR-0014), sans la permission `downloads` : un lien `download`
 * vers une URL `blob:` locale. Rien ne quitte l'ordinateur, et le navigateur range le fichier comme tout autre
 * téléchargement.
 */

/** Délai avant de libérer l'URL : la libérer dès le clic pourrait interrompre le téléchargement. */
const REVOKE_DELAY_MS = 60_000;

export function downloadFile(fileName: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOKE_DELAY_MS);
}
