/**
 * Réglages de l'extension (ADR-0010, ADR-0011) : le délai d'inactivité avant le verrouillage automatique et le
 * masquage des codes dans la popup. Une valeur stockée illisible redonne les réglages par défaut : c'est plus
 * prudent qu'une erreur qui empêcherait de verrouiller.
 */
import { isRecordWithKeys } from '../../shared/guards.ts';
import { ok, type Result } from '../../shared/result.ts';
import { checkInactivityMinutes, DEFAULT_INACTIVITY_MINUTES, type InactivitySettingError } from './lock-policy.ts';

export interface VaultSettings {
  readonly inactivityMinutes: number;
  /**
   * Codes masqués dans la popup. Facultatif : absent, les codes s'affichent, et les réglages enregistrés avant ce
   * champ restent lisibles tels quels.
   */
  readonly hideCodes?: boolean;
}

export const DEFAULT_SETTINGS: VaultSettings = { inactivityMinutes: DEFAULT_INACTIVITY_MINUTES };
/** Clés attendues, triées (isRecordWithKeys) : sans puis avec le masquage des codes. */
const SETTINGS_KEYS = ['inactivityMinutes'];
const SETTINGS_KEYS_WITH_DISPLAY = ['hideCodes', 'inactivityMinutes'];

export type SettingsError = InactivitySettingError;

export function parseSettings(value: unknown): VaultSettings {
  if (!isRecordWithKeys(value, SETTINGS_KEYS) && !isRecordWithKeys(value, SETTINGS_KEYS_WITH_DISPLAY)) {
    return DEFAULT_SETTINGS;
  }
  const minutes = value['inactivityMinutes'];
  const hideCodes = value['hideCodes'];
  if (typeof minutes !== 'number' || !checkInactivityMinutes(minutes).ok) {
    return DEFAULT_SETTINGS;
  }
  if (hideCodes === undefined) {
    return { inactivityMinutes: minutes };
  }
  return typeof hideCodes === 'boolean' ? { inactivityMinutes: minutes, hideCodes } : DEFAULT_SETTINGS;
}

/** Réglages demandés par la page d'options, avant de les enregistrer. */
export function checkSettings(settings: VaultSettings): Result<VaultSettings, SettingsError> {
  const minutes = checkInactivityMinutes(settings.inactivityMinutes);
  if (!minutes.ok) {
    return minutes;
  }
  const { hideCodes } = settings;
  return ok(hideCodes === undefined ? { inactivityMinutes: minutes.value } : { inactivityMinutes: minutes.value, hideCodes });
}
