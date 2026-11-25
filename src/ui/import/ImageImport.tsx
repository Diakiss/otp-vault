import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { TEXT } from '../text/fr.ts';
import { decodeImageFile } from './qr-decoder.ts';

interface ImageImportProps {
  readonly onText: (text: string) => NoticeMessage;
  readonly onMessages: (messages: readonly NoticeMessage[]) => void;
}

/** Lecture d'images de QR, plusieurs à la fois si l'export en compte plusieurs (ADR-0012). */
export function ImageImport({ onText, onMessages }: ImageImportProps): JSX.Element {
  const [busy, setBusy] = useState(false);

  async function readFiles(input: HTMLInputElement): Promise<void> {
    const files = Array.from(input.files ?? []);
    // Le champ oublie aussitôt les fichiers choisis.
    input.value = '';
    setBusy(true);
    const messages: NoticeMessage[] = [];
    for (const file of files) {
      try {
        const text = await decodeImageFile(file);
        messages.push(text === undefined ? { tone: 'erreur', text: TEXT.import.noQrInImage(file.name) } : onText(text));
      } catch {
        messages.push({ tone: 'erreur', text: TEXT.import.unreadableImage(file.name) });
      }
    }
    setBusy(false);
    onMessages(messages);
  }

  return (
    <div class="stack">
      <p class="callout">{TEXT.import.imageWarning}</p>
      <div class="field">
        <label for="images">{TEXT.import.imageLabel}</label>
        <input
          id="images"
          type="file"
          accept="image/*"
          multiple
          disabled={busy}
          onChange={(event) => {
            void readFiles(event.currentTarget);
          }}
        />
      </div>
    </div>
  );
}
