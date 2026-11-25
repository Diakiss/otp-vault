/** Retour affiché après chaque texte lu (ADR-0012), et arrêt de la caméra quand il n'y a plus rien à lire. */
import type { NoticeMessage } from '../components/notice-tone.ts';
import { TEXT } from '../text/fr.ts';
import { readErrorText } from '../text/import-text.ts';
import { isReadyForPreview, progressLabel, type ImportSession, type ReadOutcome } from './import-session.ts';

export interface ReadFeedback {
  readonly message: NoticeMessage;
  /** Vrai quand la caméra doit s'éteindre : export complet, ou compte `otpauth://` lu. */
  readonly stop: boolean;
}

export function readFeedback(session: ImportSession, outcome: ReadOutcome): ReadFeedback {
  switch (outcome.kind) {
    case 'deja-lu':
      return { message: { tone: 'info', text: TEXT.import.alreadyRead }, stop: false };
    case 'refuse':
      return { message: { tone: 'erreur', text: readErrorText(outcome.error) }, stop: false };
    case 'compte-ajoute':
      return { message: { tone: 'succes', text: TEXT.import.accountRead }, stop: true };
    case 'qr-ajoute':
      return { message: { tone: 'succes', text: TEXT.import.progress(progressLabel(outcome.progress)) }, stop: isReadyForPreview(session) };
  }
}
