import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { TEXT } from '../text/fr.ts';

interface PasteImportProps {
  readonly onText: (text: string) => NoticeMessage;
  readonly onMessages: (messages: readonly NoticeMessage[]) => void;
}

/** Liens collés, un par ligne ; le champ est vidé dès la lecture (plan initial, § 5). */
export function PasteImport({ onText, onMessages }: PasteImportProps): JSX.Element {
  const [text, setText] = useState('');

  function read(): void {
    const links = text.split(/\s+/u).filter((link) => link !== '');
    setText('');
    onMessages(links.map(onText));
  }

  return (
    <form
      class="stack"
      onSubmit={(event) => {
        event.preventDefault();
        read();
      }}
    >
      <div class="field">
        <label for="liens">{TEXT.import.pasteLabel}</label>
        <textarea
          id="liens"
          rows={4}
          value={text}
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          aria-describedby="liens-aide"
          onInput={(event) => {
            setText(event.currentTarget.value);
          }}
        />
        <p id="liens-aide" class="field__hint">
          {TEXT.import.pasteHint}
        </p>
      </div>
      <div class="row">
        <button type="submit" class="button button--primary" disabled={text.trim() === ''}>
          {TEXT.import.pasteSubmit}
        </button>
      </div>
    </form>
  );
}
