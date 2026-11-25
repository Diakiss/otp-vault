import type { JSX } from 'preact';
import type { VaultSettings } from '../../messaging/protocol.ts';
import { TEXT } from '../text/fr.ts';
import type { SaveSettings } from './save-settings.ts';
import { SettingToggle } from './SettingToggle.tsx';

/** Masquage des codes dans la popup (ADR-0011). */
export function DisplaySettings({ settings, onSave }: { readonly settings: VaultSettings; readonly onSave: SaveSettings }): JSX.Element {
  return (
    <SettingToggle
      id="masquage"
      title={TEXT.options.displayTitle}
      label={TEXT.options.hideCodesLabel}
      hint={TEXT.options.hideCodesHint}
      checked={settings.hideCodes === true}
      onSave={(hideCodes) => onSave({ ...settings, hideCodes })}
    />
  );
}
