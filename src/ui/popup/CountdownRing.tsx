import type { JSX } from 'preact';
import { RING_CIRCUMFERENCE, RING_RADIUS, RING_SIZE, ringDashOffset } from './countdown-ring.ts';

const CENTER = RING_SIZE / 2;

/** Anneau du temps qui reste à un code ; décoratif, le nombre de secondes est lu à part par les lecteurs d'écran. */
export function CountdownRing({ remainingFraction }: { readonly remainingFraction: number }): JSX.Element {
  return (
    <svg class="ring" viewBox={`0 0 ${String(RING_SIZE)} ${String(RING_SIZE)}`} aria-hidden="true">
      <circle class="ring__track" cx={CENTER} cy={CENTER} r={RING_RADIUS} />
      <circle
        class="ring__value"
        cx={CENTER}
        cy={CENTER}
        r={RING_RADIUS}
        stroke-dasharray={RING_CIRCUMFERENCE}
        stroke-dashoffset={ringDashOffset(remainingFraction)}
        transform={`rotate(-90 ${String(CENTER)} ${String(CENTER)})`}
      />
    </svg>
  );
}
