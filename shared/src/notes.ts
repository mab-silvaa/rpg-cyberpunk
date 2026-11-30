export interface Note {
  id: number;
  title: string;
  body: string;
  updatedAt: string;
}

export interface NoteInput {
  title?: string;
  body?: string;
}

export const NOTE_TITLE_MAX_LENGTH = 80;
export const NOTE_BODY_MAX_LENGTH = 50_000;
export const NOTES_MAX = 300;

/**
 * Nota de jogador. Privada (`shared` = false): só o autor recebe, nem o mestre. Compartilhada:
 * todos os jogadores e o mestre leem, e só o autor edita.
 */
export interface PlayerNote {
  id: number;
  title: string;
  body: string;
  shared: boolean;
  ownerId: number;
  ownerName: string;
  updatedAt: string;
}

export interface PlayerNoteInput {
  title?: string;
  body?: string;
  shared?: boolean;
}

/** Notas de cada jogador. */
export const PLAYER_NOTES_MAX_PER_USER = 100;
