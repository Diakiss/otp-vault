/** Mise en forme Markdown des résultats automatisés (docs/phase-0/resultats-automatises.md). */
import type { DiagnosticsReport, KdfRunResult, QrImageResult } from '../../src/shared/report-types.ts';
import type { BrowserRunReport, ScanRun } from './run-types.ts';

type Cell = string | number | boolean | null;

export interface NodeBaseline {
  readonly node: string;
  readonly kdf: Readonly<Record<string, number>>;
}

export interface MachineInfo {
  readonly cpu: string;
  readonly memoryGb: number;
  readonly os: string;
}

const MAX_DETAIL = 90;

function cell(value: Cell): string {
  if (value === null) {
    return '—';
  }
  const text = typeof value === 'boolean' ? (value ? 'oui' : 'non') : String(value);
  return text.replaceAll('|', '\\|').replaceAll('\n', ' ');
}

function truncate(text: string): string {
  return text.length > MAX_DETAIL ? `${text.slice(0, MAX_DETAIL - 1)}…` : text;
}

function table(headers: readonly string[], rows: readonly (readonly Cell[])[]): string {
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
  ].join('\n');
}

const mark = (pass: boolean): string => (pass ? '✅' : '❌');

function cspSection(report: DiagnosticsReport): string {
  const probes = [...report.csp.page, ...report.csp.serviceWorker];
  const rows = probes.map((probe) => [probe.id, probe.context, probe.expected, probe.observed, mark(probe.pass), truncate(probe.detail)]);
  const violations = report.csp.violations.map((violation) => `\`${violation.directive} → ${violation.blockedUri || 'inline'}\``);
  return [
    '#### CSP',
    table(['Sonde', 'Contexte', 'Attendu', 'Observé', '', 'Détail'], rows),
    `Violations remontées par la page : ${violations.length === 0 ? 'aucune' : violations.join(', ')}`,
  ].join('\n\n');
}

function formatDecode(item: QrImageResult | undefined): string {
  if (item === undefined) {
    return '—';
  }
  if (item.matchesExpected) {
    return `✅ ${item.ms} ms`;
  }
  return item.error === null ? `❌ (${item.ms} ms)` : `❌ ${truncate(item.error)}`;
}

function qrSection(report: DiagnosticsReport): string {
  const byImage = new Map<string, QrImageResult[]>();
  for (const item of report.qr) {
    byImage.set(item.file, [...(byImage.get(item.file) ?? []), item]);
  }
  const rows = [...byImage.entries()].map(([file, items]): Cell[] => [
    file,
    items[0]?.pixelsPerModule ?? null,
    formatDecode(items.find((item) => item.decoder === 'natif')),
    formatDecode(items.find((item) => item.decoder === 'zxing')),
  ]);
  return [
    '#### Décodage des images synthétiques',
    `BarcodeDetector natif : ${report.barcodeDetector.available ? 'disponible' : 'absent'}. Premier décodage zxing-wasm (chargement du .wasm inclus) : ${report.zxingWarmupMs ?? '?'} ms.`,
    table(['Image', 'px/module', 'Natif', 'zxing-wasm'], rows),
  ].join('\n\n');
}

function scanSection(scans: readonly ScanRun[]): string {
  const rows = scans.map(({ video, decoder, report }): Cell[] => [
    video,
    decoder,
    report?.decoderUsed ?? null,
    report === null ? '❌ erreur' : report.success ? `✅ ${report.matchedFixtureId ?? 'QR inconnu'}` : `❌ ${report.error ?? ''}`,
    report?.timeToDecodeMs ?? null,
    report?.framesAnalyzed ?? null,
    report?.averageDecodeMs ?? null,
    report?.video === null || report?.video === undefined ? null : `${report.video.width}×${report.video.height}`,
  ]);
  return [
    '#### Caméra simulée (getUserMedia dans un onglet d\'extension)',
    table(['Vidéo', 'Demandé', 'Utilisé', 'Résultat', 'Délai (ms)', 'Images', 'ms/image', 'Résolution'], rows),
  ].join('\n\n');
}

function kdfSection(runs: readonly KdfRunResult[]): string {
  const rows = runs.map((run): Cell[] => [run.label, run.warmupMs, run.medianMs, run.samplesMs.join(' / '), run.error]);
  return ['#### Dérivation de clé dans le service worker', table(['Configuration', 'Chauffe (ms)', 'Médiane (ms)', 'Échantillons (ms)', 'Erreur'], rows)].join('\n\n');
}

function messagingSection(run: BrowserRunReport): string {
  if (run.messaging === null) {
    return '#### Messagerie externe\n\nNon exécuté.';
  }
  const { attempts, spikeExternalListenerCalls, hostilePage } = run.messaging;
  const rows = attempts.map((attempt): Cell[] => [
    attempt.target, attempt.channel, attempt.reached, attempt.expectedReached,
    mark(attempt.reached === attempt.expectedReached), truncate(attempt.detail),
  ]);
  return [
    '#### Messagerie externe (extension « attaquante »)',
    table(['Cible', 'Canal', 'Atteinte', 'Attendu', '', 'Détail'], rows),
    `Appels reçus par l'écouteur externe du banc : **${spikeExternalListenerCalls}** (attendu : 0).`,
    `Page web hostile : \`chrome.runtime\` exposé = ${cell(hostilePage.chromeRuntimeExposed)} ; lecture de \`manifest.json\` = ${hostilePage.fetchExtensionResource} ; image de l'extension = ${hostilePage.imageExtensionResource}.`,
  ].join('\n\n');
}

function lifecycleSection(run: BrowserRunReport): string {
  const lines: string[] = ['#### Cycle de vie MV3'];
  const { session, alarm, restart } = run;
  lines.push(session === null
    ? '- storage.session après arrêt du worker : non exécuté.'
    : `- storage.session après arrêt forcé du worker : worker redémarré = ${cell(session.workerRestarted)}, jeton conservé = ${cell(session.tokenPersisted)} ${mark(session.workerRestarted && session.tokenPersisted)}`);
  lines.push(alarm === null
    ? '- chrome.alarms (30 s) : non exécuté.'
    : `- chrome.alarms à 30 s, worker arrêté juste après l'armement : déclenchée après ${alarm.delaySeconds ?? '—'} s, traitée par une nouvelle instance = ${cell(alarm.wokeStoppedWorker)} ${mark(alarm.firedAt !== null && alarm.wokeStoppedWorker === true)}`);
  lines.push(restart === null
    ? '- Redémarrage du navigateur : non exécuté.'
    : `- Redémarrage du navigateur : même ID d'extension = ${cell(restart.sameExtensionId)}, storage.session vidé = ${cell(restart.sessionCleared)}, storage.local conservé = ${cell(restart.localPersisted)} ${mark(restart.sameExtensionId && restart.sessionCleared && restart.localPersisted)}`);
  return lines.join('\n');
}

function browserSection(run: BrowserRunReport): string {
  const parts = [
    `### ${run.label} — ${run.version ?? 'version inconnue'}`,
    `Exécuté le ${run.startedAt} en ${run.durationSeconds} s. Extensions chargées : ${run.extensionIds === null ? '❌' : '✅'}. Erreurs : ${run.errors.length === 0 ? 'aucune' : run.errors.map((error) => `\`${truncate(error)}\``).join(' ; ')}`,
  ];
  if (run.diagnostics !== null) {
    parts.push(cspSection(run.diagnostics), qrSection(run.diagnostics));
  }
  parts.push(scanSection(run.scans));
  if (run.diagnostics !== null) {
    parts.push(kdfSection(run.diagnostics.kdf));
  }
  parts.push(messagingSection(run), lifecycleSection(run));
  return parts.join('\n\n');
}

export function renderMarkdown(runs: readonly BrowserRunReport[], machine: MachineInfo, baseline: NodeBaseline | null, generatedAt: Date): string {
  const header = [
    '# Phase 0 — résultats automatisés',
    `> Fichier généré par \`spikes/scripts/run-automated.ts\` le ${generatedAt.toISOString()}. Ne pas éditer à la main.`,
    `Machine : ${machine.cpu}, ${machine.memoryGb} Go, ${machine.os}. Navigateurs pilotés en mode headless avec un profil temporaire isolé.`,
  ];
  if (baseline !== null) {
    header.push(
      `#### Référence hors navigateur (Node ${baseline.node})`,
      table(['Configuration', 'Médiane (ms)'], Object.entries(baseline.kdf).map(([label, ms]): Cell[] => [label, ms])),
    );
  }
  return `${[...header, '## Résultats par navigateur', ...runs.map(browserSection)].join('\n\n')}\n`;
}
