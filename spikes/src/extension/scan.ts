/**
 * Test caméra : getUserMedia dans un onglet d'extension, boucle de décodage, arrêt immédiat
 * du flux après lecture. Le texte lu n'est JAMAIS affiché ni conservé (empreinte et schéma seulement).
 */
import { sha256Hex } from '../shared/digest.ts';
import { describeError } from '../shared/errors.ts';
import type { DecoderChoice, ScanReport } from '../shared/report-types.ts';
import { byId, publishReport, queryParam } from './dom.ts';
import { classifyScheme, loadFixtureManifest, toImageData } from './fixtures-client.ts';
import { resolveDecoder } from './qr-decoders.ts';

const TIMEOUT_MS = 20_000;
const FRAME_FALLBACK_MS = 150;

const decoderSelect = byId('decoder', HTMLSelectElement);
const startButton = byId('start', HTMLButtonElement);
const stopButton = byId('stop', HTMLButtonElement);
const statusLine = byId('status', HTMLParagraphElement);
const video = byId('preview', HTMLVideoElement);
const reportOutput = byId('report', HTMLPreElement);

let abortRequested = false;

function parseChoice(value: string | null): DecoderChoice {
  return value === 'natif' || value === 'zxing' ? value : 'auto';
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, FRAME_FALLBACK_MS);
    video.requestVideoFrameCallback(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function emptyReport(choice: DecoderChoice, error: string): ScanReport {
  return {
    decoderRequested: choice, decoderUsed: null, success: false, timeToDecodeMs: null, framesAnalyzed: 0,
    averageDecodeMs: null, video: null, scheme: null, textLength: null, matchedFixtureId: null,
    cameraStoppedAfterScan: true, error,
  };
}

async function matchFixture(text: string): Promise<string | null> {
  const [hash, manifest] = await Promise.all([sha256Hex(text), loadFixtureManifest()]);
  return manifest.fixtures.find((fixture) => fixture.textSha256 === hash)?.id ?? null;
}

async function scan(choice: DecoderChoice): Promise<ScanReport> {
  const decoder = await resolveDecoder(choice);
  if (decoder === null) {
    return emptyReport(choice, `Décodeur « ${choice} » indisponible sur ce navigateur`);
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'environment' },
    audio: false,
  });
  const startedAt = performance.now();
  const [track] = stream.getVideoTracks();
  let frames = 0;
  let decodeTotalMs = 0;
  let decodedText: string | null = null;
  try {
    video.srcObject = stream;
    await video.play();
    const width = video.videoWidth;
    const height = video.videoHeight;
    while (decodedText === null && !abortRequested && performance.now() - startedAt < TIMEOUT_MS) {
      await nextFrame();
      const image = toImageData(video, width, height);
      frames++;
      const decodeStart = performance.now();
      decodedText = await decoder.decode(image);
      decodeTotalMs += performance.now() - decodeStart;
      statusLine.textContent = `Analyse en cours… ${frames} image(s)`;
    }
    const elapsed = Math.round(performance.now() - startedAt);
    const text = decodedText;
    return {
      decoderRequested: choice,
      decoderUsed: decoder.id,
      success: text !== null,
      timeToDecodeMs: text === null ? null : elapsed,
      framesAnalyzed: frames,
      averageDecodeMs: frames === 0 ? null : Math.round(decodeTotalMs / frames),
      video: { width, height, cameraLabel: track?.label ?? 'inconnue' },
      scheme: text === null ? null : classifyScheme(text),
      textLength: text === null ? null : text.length,
      matchedFixtureId: text === null ? null : await matchFixture(text),
      cameraStoppedAfterScan: true,
      error: text === null ? (abortRequested ? 'arrêt demandé' : `aucun QR lu en ${TIMEOUT_MS / 1000} s`) : null,
    };
  } finally {
    // Arrêt immédiat du flux : le voyant caméra doit s'éteindre dès la lecture terminée.
    stream.getTracks().forEach((mediaTrack) => mediaTrack.stop());
    video.srcObject = null;
    decodedText = null;
  }
}

async function run(choice: DecoderChoice): Promise<void> {
  abortRequested = false;
  startButton.disabled = true;
  stopButton.disabled = false;
  statusLine.textContent = 'Ouverture de la caméra…';
  let report: ScanReport;
  try {
    report = await scan(choice);
    statusLine.textContent = report.success
      ? `QR lu en ${report.timeToDecodeMs} ms (${report.framesAnalyzed} images, ${report.decoderUsed}).`
      : `Échec : ${report.error ?? 'inconnu'}`;
  } catch (error) {
    report = emptyReport(choice, describeError(error));
    statusLine.textContent = `Échec : ${report.error}`;
  } finally {
    startButton.disabled = false;
    stopButton.disabled = true;
  }
  publishReport(reportOutput, report);
}

startButton.addEventListener('click', () => {
  void run(parseChoice(decoderSelect.value));
});
stopButton.addEventListener('click', () => {
  abortRequested = true;
});

if (queryParam('auto') === '1') {
  const choice = parseChoice(queryParam('decoder'));
  decoderSelect.value = choice;
  void run(choice);
}
