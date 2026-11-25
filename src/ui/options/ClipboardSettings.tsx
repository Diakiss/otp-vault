import type { JSX } from 'preact';
import { clearsClipboard } from '../../messaging/page-rules.ts';
import type { VaultSettings } from '../../messaging/protocol.ts';
import { TEXT } from '../text/fr.ts';
import type { SaveSettings } from './save-settings.ts';
import { SettingToggle } from './SettingToggle.tsx';

/** Effacement du presse-papiers 30 s après une copie, actif par défaut (ADR-0013). */
export function ClipboardSettings({ settings, onSave }: { readonly settings: VaultSettings; readonly onSave: SaveSettings }): JSX.Element {
  return (
    <SettingToggle
      id="effacement-presse-papiers"
      title={TEXT.options.clipboardTitle}
      label={TEXT.options.clearClipboardLabel}
      hint={TEXT.options.clearClipboardHint}
      checked={clearsClipboard(settings)}
      onSave={(clearClipboard) => onSave({ ...settings, clearClipboard })}
    />
  );
}
