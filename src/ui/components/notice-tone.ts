/** Ton d'un message affiché à l'utilisateur ; une erreur est annoncée aussitôt par les lecteurs d'écran. */
export type NoticeTone = 'info' | 'succes' | 'attention' | 'erreur';

export interface NoticeMessage {
  readonly tone: NoticeTone;
  readonly text: string;
}
