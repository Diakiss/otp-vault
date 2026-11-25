/**
 * Réglages de l'extension (ADR-0010, ADR-0011, ADR-0013) : le délai d'inactivité avant le verrouillage automatique,
 * le masquage des codes dans la popup et l'effacement du presse-papiers après une copie. Une valeur stockée illisible
 * redonne les réglages par défaut : c'est plus prudent qu'une erreur qui empêcherait de verrouiller.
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
  /** Presse-papiers vidé 30 s après une copie. Facultatif : absent, l'effacement est actif (ADR-0013). */
  readonly clearClipboard?: boolean;
}

export const DEFAULT_SETTINGS: VaultSettings = { inactivityMinutes: DEFAULT_INACTIVITY_MINUTES };

/** Formes acceptées, clés triées (isRecordWithKeys) : le délai, seul ou avec l'un ou l'autre réglage facultatif. */
const SETTINGS_SHAPES: readonly (readonly string[])[] = [
  ['inactivityMinutes'],
  ['hideCodes', 'inactivityMinutes'],
  ['clearClipboard', 'inactivityMinutes'],
  ['clearClipboard', 'hideCodes', 'inactivityMinutes'],
];

export type SettingsError = InactivitySettingError;

/** Réglages de forme attendue, valeurs encore à vérifier. */
export function hasSettingsShape(value: unknown): value is Readonly<Record<string, unknown>> {
  return SETTINGS_SHAPES.some((keys) => isRecordWithKeys(value, keys));
}

/** L'effacement du presse-papiers est actif sauf s'il a été explicitement désactivé. */
export function clearsClipboard(settings: VaultSettings): boolean {
  return settings.clearClipboard !== false;
}

/** Réglage facultatif : absent, booléen, ou invalide. */
function optionalFlag(value: unknown): { readonly valid: boolean; readonly flag?: boolean } {
  if (value === undefined) {
    return { valid: true };
  }
  return typeof value === 'boolean' ? { valid: true, flag: value } : { valid: false };
}

/** Réglages complets, chaque champ facultatif n'étant repris que s'il est présent. */
function withFlags(inactivityMinutes: number, hideCodes: boolean | undefined, clearClipboard: boolean | undefined): VaultSettings {
  return {
    inactivityMinutes,
    ...(hideCodes === undefined ? {} : { hideCodes }),
    ...(clearClipboard === undefined ? {} : { clearClipboard }),
  };
}

export function parseSettings(value: unknown): VaultSettings {
  if (!hasSettingsShape(value)) {
    return DEFAULT_SETTINGS;
  }
  const minutes = value['inactivityMinutes'];
  if (typeof minutes !== 'number' || !checkInactivityMinutes(minutes).ok) {
    return DEFAULT_SETTINGS;
  }
  const hideCodes = optionalFlag(value['hideCodes']);
  const clearClipboard = optionalFlag(value['clearClipboard']);
  if (!hideCodes.valid || !clearClipboard.valid) {
    return DEFAULT_SETTINGS;
  }
  return withFlags(minutes, hideCodes.flag, clearClipboard.flag);
}

/** Réglages demandés par la page d'options, avant de les enregistrer. */
export function checkSettings(settings: VaultSettings): Result<VaultSettings, SettingsError> {
  const minutes = checkInactivityMinutes(settings.inactivityMinutes);
  if (!minutes.ok) {
    return minutes;
  }
  return ok(withFlags(minutes.value, settings.hideCodes, settings.clearClipboard));
}
