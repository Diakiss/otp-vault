import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { TEXT } from '../text/fr.ts';
import { cameraErrorText } from '../text/import-text.ts';
import { closeCamera, openCamera } from './camera.ts';
import { decodeVideoFrame } from './qr-decoder.ts';

/** Une image analysée toutes les 120 ms : zxing en lit une en 8 à 32 ms (ADR-0003). */
const SCAN_INTERVAL_MS = 120;

interface CameraScannerProps {
  /** Texte lu ; renvoie vrai quand la caméra doit s'éteindre. */
  readonly onText: (text: string) => boolean;
  readonly onError: (message: NoticeMessage) => void;
}

/**
 * Lecture par la caméra (ADR-0003, ADR-0012) : la caméra s'allume à la demande et s'éteint dès que l'export est
 * complet, quand l'utilisateur l'arrête, quand l'onglet est masqué ou quand la page change d'étape.
 */
export function CameraScanner({ onText, onError }: CameraScannerProps): JSX.Element {
  const [running, setRunning] = useState(false);
  const [stoppedOnce, setStoppedOnce] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  // Le flux vit dans un effet qui ne dépend que de `running` : les rappels les plus récents sont lus par référence.
  const onTextRef = useRef(onText);
  const onErrorRef = useRef(onError);
  onTextRef.current = onText;
  onErrorRef.current = onError;

  useEffect(() => {
    const video = videoRef.current;
    if (!running || video === null) {
      return undefined;
    }
    let active = true;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = document.createElement('canvas');
    const stop = (): void => {
      setRunning(false);
    };
    const fail = (message: string): void => {
      onErrorRef.current({ tone: 'erreur', text: message });
      stop();
    };
    const scan = async (): Promise<void> => {
      try {
        const text = await decodeVideoFrame(video, frame);
        if (active && text !== undefined && onTextRef.current(text)) {
          stop();
          return;
        }
      } catch {
        fail(TEXT.import.decoderFailed);
        return;
      }
      if (active) {
        timer = setTimeout(() => {
          void scan();
        }, SCAN_INTERVAL_MS);
      }
    };
    void openCamera().then(async (opened) => {
      if (!opened.ok) {
        fail(cameraErrorText(opened.error));
        return;
      }
      if (!active) {
        closeCamera(opened.value);
        return;
      }
      stream = opened.value;
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        fail(cameraErrorText('camera-indisponible'));
        return;
      }
      void scan();
    });
    const stopWhenHidden = (): void => {
      if (document.visibilityState === 'hidden') {
        stop();
      }
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', stopWhenHidden);
      if (stream !== undefined) {
        closeCamera(stream);
      }
      video.srcObject = null;
      // Le canevas ne garde aucune image après la lecture.
      frame.width = 0;
      frame.height = 0;
      setStoppedOnce(true);
    };
  }, [running]);

  return (
    <div class="stack">
      <p class="field__hint">{TEXT.import.cameraHint}</p>
      {running && (
        <div class="camera">
          <video ref={videoRef} class="camera__video" muted playsInline />
          <div class="camera__frame" aria-hidden="true" />
        </div>
      )}
      {!running && stoppedOnce && (
        <p class="muted" role="status">
          {TEXT.import.cameraStopped}
        </p>
      )}
      <div class="row">
        <button
          type="button"
          class={running ? 'button' : 'button button--primary'}
          onClick={() => {
            setRunning(!running);
          }}
        >
          {running ? TEXT.import.cameraStop : TEXT.import.cameraStart}
        </button>
      </div>
    </div>
  );
}
