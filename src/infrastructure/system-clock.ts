/**
 * Horloge du système, branchée sur les ports du domaine, qui ne la lit jamais lui-même (ADR-0007).
 */
import type { Clock } from '../core/vault/ports.ts';

export const systemClock: Clock = {
  now: () => Date.now(),
};
