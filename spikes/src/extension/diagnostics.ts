/** Page de diagnostic : interface (manuelle) et point d'entrée du mode automatisé (?auto=1). */
import { describeError } from '../shared/errors.ts';
import type { DiagnosticsReport } from '../shared/report-types.ts';
import { runDiagnostics, watchCspViolations } from './diagnostics-report.ts';
import { byId, h, publishReport, queryParam } from './dom.ts';
import { callServiceWorker } from './messaging-client.ts';

const SESSION_WAIT_SECONDS = 45;

const runButton = byId('run-all', HTMLButtonElement);
const copyButton = byId('copy', HTMLButtonElement);
const runStatus = byId('run-status', HTMLParagraphElement);
const summary = byId('summary', HTMLUListElement);
const reportOutput = byId('report', HTMLPreElement);
const sessionStatus = byId('session-status', HTMLParagraphElement);
const idleList = byId('idle-events', HTMLUListElement);

let lastReport: DiagnosticsReport | null = null;
let sessionWritten: { readonly token: string; readonly bootId: string; readonly at: number } | null = null;

function summarize(report: DiagnosticsReport): string[] {
  const cspAll = [...report.csp.page, ...report.csp.serviceWorker];
  const cspFailures = cspAll.filter((probe) => !probe.pass).map((probe) => `${probe.context}/${probe.id}`);
  const decodedOk = report.qr.filter((item) => item.matchesExpected).length;
  const kdfLines = report.kdf.map((run) => `${run.label} : ${run.medianMs ?? 'échec'} ms`);
  return [
    `Navigateur : ${report.environment?.fullVersionList.join(', ') || report.environment?.userAgent || 'inconnu'}`,
    `CSP : ${cspAll.length - cspFailures.length}/${cspAll.length} conformes${cspFailures.length > 0 ? ` (écarts : ${cspFailures.join(', ')})` : ''}`,
    `BarcodeDetector natif : ${report.barcodeDetector.available ? 'disponible' : 'absent'}`,
    `QR décodés correctement : ${decodedOk}/${report.qr.length} (chargement zxing : ${report.zxingWarmupMs ?? '?'} ms)`,
    ...kdfLines,
    `Erreurs : ${report.errors.length === 0 ? 'aucune' : report.errors.join(' | ')}`,
  ];
}

async function runAll(): Promise<void> {
  runButton.disabled = true;
  copyButton.disabled = true;
  summary.replaceChildren();
  try {
    const report = await runDiagnostics((step) => {
      runStatus.textContent = `En cours : ${step}…`;
    });
    lastReport = report;
    summary.replaceChildren(...summarize(report).map((line) => h('li', { text: line })));
    runStatus.textContent = 'Terminé. Copiez le rapport et collez-le dans la conversation.';
    copyButton.disabled = false;
    publishReport(reportOutput, report);
  } catch (error) {
    runStatus.textContent = `Échec : ${describeError(error)}`;
  } finally {
    runButton.disabled = false;
  }
}

async function copyReport(): Promise<void> {
  if (lastReport === null) {
    return;
  }
  await navigator.clipboard.writeText(JSON.stringify(lastReport, null, 2));
  runStatus.textContent = 'Rapport copié dans le presse-papiers.';
}

async function writeSessionToken(): Promise<void> {
  const token = crypto.randomUUID();
  const boot = await callServiceWorker({ kind: 'session/write', token });
  sessionWritten = { token, bootId: boot.bootId, at: Date.now() };
  sessionStatus.textContent = `Jeton écrit. Attendez au moins ${SESSION_WAIT_SECONDS} s sans interagir avec l'extension, puis cliquez sur « Vérifier ».`;
}

async function checkSessionToken(): Promise<void> {
  if (sessionWritten === null) {
    sessionStatus.textContent = 'Écrivez d\'abord un jeton.';
    return;
  }
  const elapsed = Math.round((Date.now() - sessionWritten.at) / 1000);
  const read = await callServiceWorker({ kind: 'session/read' });
  const restarted = read.bootId !== sessionWritten.bootId;
  const kept = read.token === sessionWritten.token;
  if (!restarted) {
    sessionStatus.textContent = `Le service worker n'a pas encore été arrêté (${elapsed} s écoulées). Réessayez plus tard sans interagir.`;
    return;
  }
  sessionStatus.textContent = kept
    ? `✅ Service worker redémarré après ${elapsed} s et jeton conservé : storage.session survit à l'arrêt du worker.`
    : `❌ Service worker redémarré après ${elapsed} s mais jeton perdu.`;
}

async function refreshIdleEvents(): Promise<void> {
  const report = await callServiceWorker({ kind: 'idle/report' });
  const lines = report.events.map((event) => `${new Date(event.at).toLocaleTimeString('fr-FR')} → ${event.state}`);
  idleList.replaceChildren(
    h('li', { text: `État actuel : ${report.state} (détection d'inactivité : ${report.detectionIntervalSeconds} s)` }),
    ...lines.map((line) => h('li', { text: line })),
  );
}

function guarded(action: () => Promise<void>, output: HTMLElement): () => void {
  return () => {
    action().catch((error: unknown) => {
      output.textContent = `Erreur : ${describeError(error)}`;
    });
  };
}

watchCspViolations();
runButton.addEventListener('click', guarded(runAll, runStatus));
copyButton.addEventListener('click', guarded(copyReport, runStatus));
byId('session-write', HTMLButtonElement).addEventListener('click', guarded(writeSessionToken, sessionStatus));
byId('session-check', HTMLButtonElement).addEventListener('click', guarded(checkSessionToken, sessionStatus));
byId('idle-refresh', HTMLButtonElement).addEventListener('click', guarded(refreshIdleEvents, idleList));

if (queryParam('auto') === '1') {
  void runAll();
}
