import type { Express, NextFunction, Request, Response } from "express";
import type Database from "better-sqlite3";
import {
  NOTE_BODY_MAX_LENGTH,
  NOTE_TITLE_MAX_LENGTH,
  PLAYER_NOTES_MAX_PER_USER,
  type ApiError,
  type PlayerNote,
  type PlayerNoteInput,
  type User,
} from "@vtt/shared";

interface Row {
  id: number;
  owner_id: number;
  owner_name: string;
  title: string;
  body: string;
  shared: number;
  updated_at: string;
}

const SELECT = `SELECT n.id, n.owner_id, u.name AS owner_name, n.title, n.body, n.shared, n.updated_at
  FROM player_notes n JOIN users u ON u.id = n.owner_id`;

const toNote = (row: Row): PlayerNote => ({
  id: row.id,
  title: row.title,
  body: row.body,
  shared: row.shared === 1,
  ownerId: row.owner_id,
  ownerName: row.owner_name,
  updatedAt: row.updated_at,
});

/** Tira caracteres de controle (menos quebra de linha e tab). O texto nunca vira HTML no cliente. */
const cleanBody = (text: string): string =>
  text.replace(/[\p{Cc}]/gu, (c) => (/[\n\r\t]/.test(c) ? c : ""));

export type ParseResult = { ok: true; value: PlayerNoteInput } | { ok: false; error: string };

export function parsePlayerNoteInput(body: unknown, creating: boolean): ParseResult {
  const raw = (body ?? {}) as Record<string, unknown>;
  const value: PlayerNoteInput = {};
  if (raw.title !== undefined || creating) {
    const title = typeof raw.title === "string" ? raw.title.replace(/\p{Cc}/gu, "").trim() : "";
    if (title.length < 1 || title.length > NOTE_TITLE_MAX_LENGTH) {
      return { ok: false, error: `Dê um título à nota (até ${NOTE_TITLE_MAX_LENGTH} caracteres)` };
    }
    value.title = title;
  }
  if (raw.body !== undefined) {
    if (typeof raw.body !== "string" || raw.body.length > NOTE_BODY_MAX_LENGTH) {
      return { ok: false, error: `A nota pode ter até ${NOTE_BODY_MAX_LENGTH} caracteres` };
    }
    value.body = cleanBody(raw.body);
  }
  if (raw.shared !== undefined) {
    if (typeof raw.shared !== "boolean")
      return { ok: false, error: "Escolha privada ou compartilhada" };
    value.shared = raw.shared;
  }
  return { ok: true, value };
}

export class PlayerNotes {
  constructor(private db: Database.Database) {}

  /**
   * O que `viewer` pode ler: as próprias notas (todas) e as compartilhadas dos outros.
   * Notas privadas de outra pessoa, inclusive para o mestre, nunca saem daqui.
   */
  visibleTo(viewer: User): PlayerNote[] {
    const rows = this.db
      .prepare(
        `${SELECT} WHERE n.owner_id = ? OR n.shared = 1 ORDER BY n.updated_at DESC, n.id DESC`,
      )
      .all(viewer.id) as Row[];
    return rows.map(toNote);
  }

  byId(id: number): PlayerNote | null {
    const row = this.db.prepare(`${SELECT} WHERE n.id = ?`).get(id) as Row | undefined;
    return row ? toNote(row) : null;
  }

  countOf(ownerId: number): number {
    return (
      this.db.prepare("SELECT COUNT(*) AS n FROM player_notes WHERE owner_id = ?").get(ownerId) as {
        n: number;
      }
    ).n;
  }

  create(ownerId: number, input: PlayerNoteInput): PlayerNote {
    const result = this.db
      .prepare("INSERT INTO player_notes (owner_id, title, body, shared) VALUES (?, ?, ?, ?)")
      .run(ownerId, input.title, input.body ?? "", input.shared ? 1 : 0);
    return this.byId(Number(result.lastInsertRowid))!;
  }

  update(id: number, input: PlayerNoteInput): PlayerNote | null {
    const current = this.byId(id);
    if (!current) return null;
    this.db
      .prepare(
        "UPDATE player_notes SET title = ?, body = ?, shared = ?, updated_at = datetime('now') WHERE id = ?",
      )
      .run(
        input.title ?? current.title,
        input.body ?? current.body,
        (input.shared ?? current.shared) ? 1 : 0,
        id,
      );
    return this.byId(id);
  }

  delete(id: number): boolean {
    return this.db.prepare("DELETE FROM player_notes WHERE id = ?").run(id).changes > 0;
  }
}

type Middleware = (req: Request, res: Response, next: NextFunction) => void;

const fail = (res: Response, status: number, error: string): void => {
  const body: ApiError = { error };
  res.status(status).json(body);
};

/**
 * Notas dos jogadores. Quem escreve é o jogador; o mestre só lê as compartilhadas. O servidor é
 * quem garante a privacidade: nota privada de outra pessoa responde 404, como se não existisse.
 */
export function registerPlayerNoteRoutes(deps: {
  app: Express;
  notes: PlayerNotes;
  requireUser: Middleware;
  /** Avisa as telas (sem conteúdo): `audience` = só o dono, ou toda a mesa quando a nota é/era pública. */
  onChanged: (ownerId: number, audience: "owner" | "table") => void;
}): void {
  const { app, notes, requireUser, onChanged } = deps;

  /** A nota, se `user` puder lê-la; senão null (e o chamador responde 404). */
  const readable = (user: User, id: number): PlayerNote | null => {
    const note = notes.byId(id);
    return note && (note.ownerId === user.id || note.shared) ? note : null;
  };

  app.get("/api/player-notes", requireUser, (_req, res) => {
    res.json(notes.visibleTo(res.locals.user as User));
  });

  app.post("/api/player-notes", requireUser, (req, res) => {
    const user = res.locals.user as User;
    if (user.isGm) return fail(res, 403, "O mestre usa as notas do painel");
    const parsed = parsePlayerNoteInput(req.body, true);
    if (!parsed.ok) return fail(res, 400, parsed.error);
    if (notes.countOf(user.id) >= PLAYER_NOTES_MAX_PER_USER) {
      return fail(res, 409, "Notas demais. Apague algumas");
    }
    const note = notes.create(user.id, parsed.value);
    res.status(201).json(note);
    onChanged(user.id, note.shared ? "table" : "owner");
  });

  app.patch("/api/player-notes/:id", requireUser, (req, res) => {
    const user = res.locals.user as User;
    const current = readable(user, Number(req.params.id));
    if (!current) return fail(res, 404, "Nota não encontrada");
    if (current.ownerId !== user.id) return fail(res, 403, "Só quem escreveu pode editar a nota");
    const parsed = parsePlayerNoteInput(req.body, false);
    if (!parsed.ok) return fail(res, 400, parsed.error);
    const note = notes.update(current.id, parsed.value)!;
    res.json(note);
    // Se era pública e virou privada, os outros também precisam saber (para tirá-la da lista).
    onChanged(user.id, current.shared || note.shared ? "table" : "owner");
  });

  app.delete("/api/player-notes/:id", requireUser, (req, res) => {
    const user = res.locals.user as User;
    const current = readable(user, Number(req.params.id));
    if (!current) return fail(res, 404, "Nota não encontrada");
    if (current.ownerId !== user.id) return fail(res, 403, "Só quem escreveu pode apagar a nota");
    notes.delete(current.id);
    res.status(204).end();
    onChanged(user.id, current.shared ? "table" : "owner");
  });
}
