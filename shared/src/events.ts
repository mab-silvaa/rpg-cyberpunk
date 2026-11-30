import type { RollResult } from "./dice.js";
import type { PingEvent } from "./pointers.js";

/** Tipos de acontecimento do combate que entram no histórico da mesa, junto das rolagens. */
export type CombatEventKind =
  "hp" | "defeated" | "revived" | "turn" | "combat-start" | "combat-end";

/** Um acontecimento do combate. As rolagens têm o próprio tipo (`RollResult`). */
export interface CombatEvent {
  id: number;
  kind: CombatEventKind;
  /** Quem foi afetado: ficha, token ou entrada da iniciativa. */
  actor: string | null;
  /** Dono do personagem ou do token, para o filtro "Minhas". */
  userId: number | null;
  /** HP antes e depois (só em `hp`). */
  from: number | null;
  to: number | null;
  max: number | null;
  /** Rodada (só em `turn`, `combat-start`). */
  round: number | null;
  /** Só o mestre vê (NPC ou token oculto). */
  secret: boolean;
  /**
   * Quem causou (prancha 28): "gm" = ajuste do mestre; "user" = outro usuário (authorName);
   * "self" = o próprio dono mexeu na ficha; "hidden" = o jogador não pode saber (ajuste do mestre
   * visto por um jogador); null = evento antigo, sem autor guardado.
   */
  author: CombatAuthor | null;
  /** Nome de quem mexeu na ficha, quando `author` é "user" ou "self". */
  authorName: string | null;
  /** Origem em texto livre (ex.: nome da arma). Opcional. */
  source: string | null;
  at: string;
}

export type CombatAuthor = "gm" | "user" | "self" | "hidden";

export type CombatEventInput = Omit<CombatEvent, "id" | "at" | "author" | "authorName" | "source"> &
  Partial<Pick<CombatEvent, "author" | "authorName" | "source">>;

/** O mesmo acontecimento como um jogador o recebe: o ajuste do mestre não diz que foi o mestre. */
export function eventForPlayers(event: CombatEvent): CombatEvent {
  return event.author === "gm" ? { ...event, author: "hidden", authorName: null } : event;
}

/** Quantos acontecimentos ficam à mão no histórico (os mais novos). */
export const EVENT_HISTORY_LIMIT = 100;

/** Item do histórico unificado da mesa: rolagem ou acontecimento de combate. */
export type HistoryItem =
  | { type: "roll"; key: string; at: string; roll: RollResult }
  | { type: "event"; key: string; at: string; event: CombatEvent }
  | { type: "ping"; key: string; at: string; ping: PingLogEntry };

/** Ping guardado no histórico (prancha 28): repetidos do mesmo jogador e tipo em 10 s viram "×N". */
export interface PingLogEntry extends PingEvent {
  at: string;
  /** Quantos pings iguais foram agrupados nesta linha. */
  count: number;
}

/** Janela para agrupar pings repetidos numa linha só. */
export const PING_GROUP_MS = 10_000;

/** Texto em português de um acontecimento. */
export function describeEvent(e: CombatEvent): string {
  const who = e.actor ?? "Alguém";
  switch (e.kind) {
    case "hp": {
      const from = e.from ?? 0;
      const to = e.to ?? 0;
      const max = e.max === null ? "" : `/${e.max}`;
      return to < from
        ? `${who} perdeu ${from - to} de HP (${to}${max})`
        : `${who} recuperou ${to - from} de HP (${to}${max})`;
    }
    case "defeated":
      return `${who} foi derrotado`;
    case "revived":
      return `${who} foi revivido`;
    case "turn":
      return `Turno ${e.round ?? "?"} · vez de ${who}`;
    case "combat-start":
      return "O combate começou";
    case "combat-end":
      return "O combate terminou";
  }
}
