/**
 * Réglages du coffre (ADR-0010) : le délai d'inactivité avant le verrouillage automatique. Une valeur stockée
 * illisible redonne les réglages par défaut : c'est plus prudent qu'une erreur qui empêcherait de verrouiller.
 */
import { isRecordWithKeys } from '../../shared/guards.ts';
import { ok, type Result } from '../../shared/result.ts';
import { checkInactivityMinutes, DEFAULT_INACTIVITY_MINUTES, type InactivitySettingError } from './lock-policy.ts';

export interface VaultSettings {
  readonly inactivityMinutes: number;
}

export const DEFAULT_SETTINGS: VaultSettings = { inactivityMinutes: DEFAULT_INACTIVITY_MINUTES };
/** Clés attendues, triées (isRecordWithKeys). */
const SETTINGS_KEYS = ['inactivityMinutes'];

export type SettingsError = InactivitySettingError;

export function parseSettings(value: unknown): VaultSettings {
  if (!isRecordWithKeys(value, SETTINGS_KEYS)) {
    return DEFAULT_SETTINGS;
  }
  const minutes = value['inactivityMinutes'];
  return typeof minutes === 'number' && checkInactivityMinutes(minutes).ok ? { inactivityMinutes: minutes } : DEFAULT_SETTINGS;
}

/** Réglages demandés par la page d'options, avant de les enregistrer. */
export function checkSettings(settings: VaultSettings): Result<VaultSettings, SettingsError> {
  const minutes = checkInactivityMinutes(settings.inactivityMinutes);
  return minutes.ok ? ok({ inactivityMinutes: minutes.value }) : minutes;
}
