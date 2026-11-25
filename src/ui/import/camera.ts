/**
 * Caméra de la page d'import (ADR-0003, ADR-0012) : 1080p souhaité, caméra arrière si l'appareil en a une. Le flux
 * reste en mémoire : aucune image n'est enregistrée, et la caméra s'éteint dès que la lecture s'arrête.
 */
import { err, ok, type Result } from '../../shared/result.ts';
import { cameraError, type CameraError } from './camera-error.ts';

const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: 'environment' },
};

export async function openCamera(): Promise<Result<MediaStream, CameraError>> {
  try {
    return ok(await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS));
  } catch (error) {
    return err(cameraError(error));
  }
}

/** Arrête chaque piste : le voyant de la caméra s'éteint. */
export function closeCamera(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}
