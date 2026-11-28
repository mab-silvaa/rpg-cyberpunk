import type Database from "better-sqlite3";
import { EVENT_HISTORY_LIMIT, type CombatEvent, type CombatEventInput } from "@vtt/shared";

interface Row {
  id: number;
  kind: CombatEvent["kind"];
  actor: string | null;
  user_id: number | null;
  from_value: number | null;
  to_value: number | null;
  max_value: number | null;
  round: number | null;
  secret: number;
  created_at: string;
}

const COLUMNS =
  "id, kind, actor, user_id, from_value, to_value, max_value, round, secret, created_at";

const toEvent = (row: Row): CombatEvent => ({
  id: row.id,
  kind: row.kind,
  actor: row.actor,
  userId: row.user_id,
  from: row.from_value,
  to: row.to_value,
  max: row.max_value,
  round: row.round,
  secret: row.secret === 1,
  at: row.created_at,
});

/** Histórico de combate: HP, derrotado, turnos. As rolagens ficam em `Rolls`. */
export class CombatLog {
  constructor(private db: Database.Database) {}

  add(input: CombatEventInput): CombatEvent {
    const row = this.db
      .prepare(
        `INSERT INTO combat_events (kind, actor, user_id, from_value, to_value, max_value, round, secret)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
      )
      .get(
        input.kind,
        input.actor,
        input.userId,
        input.from,
        input.to,
        input.max,
        input.round,
        input.secret ? 1 : 0,
      ) as Row;
    return toEvent(row);
  }

  /** Os últimos acontecimentos, do mais antigo para o mais novo. Secretos só se pedido. */
  recent(includeSecret: boolean, limit = EVENT_HISTORY_LIMIT): CombatEvent[] {
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM combat_events ${includeSecret ? "" : "WHERE secret = 0"}
         ORDER BY id DESC LIMIT ?`,
      )
      .all(limit) as Row[];
    return rows.reverse().map(toEvent);
  }
}
