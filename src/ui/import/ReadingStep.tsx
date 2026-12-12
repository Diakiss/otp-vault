import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { IconName } from '../components/icon-paths.ts';
import { Icon } from '../components/Icon.tsx';
import { Notice } from '../components/Notice.tsx';
import type { NoticeMessage } from '../components/notice-tone.ts';
import { TEXT } from '../text/fr.ts';
import { CameraScanner } from './CameraScanner.tsx';
import { ImageImport } from './ImageImport.tsx';
import { isReadyForPreview, sessionAccounts, sessionProgress, type ImportSession } from './import-session.ts';
import { PasteImport } from './PasteImport.tsx';
import type { ReadFeedback } from './read-feedback.ts';

type Method = 'camera' | 'image' | 'lien';

const METHODS: readonly { readonly method: Method; readonly label: string; readonly icon: IconName }[] = [
  { method: 'camera', label: TEXT.import.camera, icon: 'camera' },
  { method: 'image', label: TEXT.import.image, icon: 'image' },
  { method: 'lien', label: TEXT.import.paste, icon: 'link' },
];

interface ReadingStepProps {
  readonly session: ImportSession;
  readonly onRead: (text: string) => ReadFeedback;
  readonly onPreview: () => void;
  readonly onRestart: () => void;
}

/** Lecture des QR : caméra, image ou lien collé, avec la progression d'un export en plusieurs QR (ADR-0012). */
export function ReadingStep({ session, onRead, onPreview, onRestart }: ReadingStepProps): JSX.Element {
  const [method, setMethod] = useState<Method>('camera');
  const [messages, setMessages] = useState<readonly NoticeMessage[]>([]);
  const progress = sessionProgress(session);
  const count = sessionAccounts(session).length;
  const readOne = (text: string): NoticeMessage => onRead(text).message;

  return (
    <section class="section" aria-labelledby="lecture-titre">
      <h2 id="lecture-titre">{TEXT.import.methodsLabel}</h2>
      <div class="segmented" role="group" aria-labelledby="lecture-titre">
        {METHODS.map((choice) => (
          <button
            key={choice.method}
            type="button"
            class="segmented__option"
            aria-pressed={choice.method === method}
            onClick={() => {
              setMethod(choice.method);
              setMessages([]);
            }}
          >
            <Icon name={choice.icon} />
            {choice.label}
          </button>
        ))}
      </div>
      <Notice tone="attention" live={false}>
        {TEXT.import.keepAfterExport}
      </Notice>
      {method === 'camera' && (
        <CameraScanner
          onText={(text) => {
            const feedback = onRead(text);
            setMessages([feedback.message]);
            return feedback.stop;
          }}
          onError={(message) => {
            setMessages([message]);
          }}
        />
      )}
      {method === 'image' && <ImageImport onText={readOne} onMessages={setMessages} />}
      {method === 'lien' && <PasteImport onText={readOne} onMessages={setMessages} />}
      {messages.length > 0 && (
        <ul class="messages" aria-live="polite">
          {messages.map((message, index) => (
            <li key={`${String(index)}-${message.text}`}>
              <Notice tone={message.tone} live={false}>
                {message.text}
              </Notice>
            </li>
          ))}
        </ul>
      )}
      {progress !== undefined && <p class="muted">{TEXT.import.progress(progress)}</p>}
      <div class="row">
        <button type="button" class="button button--primary" disabled={!isReadyForPreview(session)} onClick={onPreview}>
          {TEXT.import.previewAction}
        </button>
        <button type="button" class="button" disabled={count === 0 && progress === undefined} onClick={onRestart}>
          {TEXT.import.restart}
        </button>
      </div>
    </section>
  );
}
