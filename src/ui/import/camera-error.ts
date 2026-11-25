/** Échecs de l'ouverture de la caméra (ADR-0012), traduits depuis les exceptions de getUserMedia. */
export type CameraError = 'camera-refusee' | 'camera-absente' | 'camera-indisponible';

export function cameraError(error: unknown): CameraError {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'camera-refusee';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'camera-absente';
  }
  return 'camera-indisponible';
}
