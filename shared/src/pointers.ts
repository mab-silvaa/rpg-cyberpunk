/** Cursores e pings no mapa (pranchas 19 e 20). Posições em pixels da imagem da cena. */

export const PING_KINDS = ["attention", "go", "target", "danger", "doubt"] as const;
export type PingKind = (typeof PING_KINDS)[number];

export const PING_LABELS: Record<PingKind, string> = {
  attention: "Atenção",
  go: "Ir para cá",
  target: "Alvo",
  danger: "Perigo",
  doubt: "Dúvida",
};

export const PING_HINTS: Record<PingKind, string> = {
  attention: "Olhem aqui",
  go: "Movam-se para este ponto",
  target: "Ataquem este alvo",
  danger: "Cuidado com isto",
  doubt: "Não entendi, explique",
};

/** Duração do ping: 3 s para jogadores, 5 s para o mestre. */
export const PING_PLAYER_MS = 3000;
export const PING_GM_MS = 5000;
/** Espera entre pings do mesmo jogador (o mestre não espera). */
export const PING_COOLDOWN_MS = 2000;
/** Cursor parado esmaece em 3 s e some em 6 s. */
export const CURSOR_IDLE_FADE_MS = 3000;
export const CURSOR_IDLE_GONE_MS = 6000;
/** Cursor de quem perdeu a conexão: fica cinza e parado e some em 3 s. */
export const CURSOR_LOST_MS = 3000;

export const isPingKind = (value: unknown): value is PingKind =>
  typeof value === "string" && (PING_KINDS as readonly string[]).includes(value);

/** Cursor de outro usuário. */
export interface CursorPoint {
  userId: number;
  sceneId: number;
  x: number;
  y: number;
}

export interface PingEvent {
  id: number;
  userId: number;
  name: string;
  gm: boolean;
  kind: PingKind;
  sceneId: number;
  x: number;
  y: number;
}

export interface PingRequest {
  kind: PingKind;
  sceneId: number;
  x: number;
  y: number;
}

/** Resposta do pedido de ping: `waitMs` diz quanto falta quando ainda está na espera. */
export type PingReply = { ok: true } | { ok: false; error: string; waitMs?: number };
