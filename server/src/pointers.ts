import type { Server } from "socket.io";
import {
  PING_COOLDOWN_MS,
  isFogged,
  isPingKind,
  type ClientToServerEvents,
  type FogState,
  type PingEvent,
  type ServerToClientEvents,
  type SocketData,
} from "@vtt/shared";
import type { VttSocket } from "./app.js";

type VttServer = Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>;

const MAX_COORD = 100_000;
const CURSOR_MIN_INTERVAL_MS = 25;
const isCoord = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= MAX_COORD;

export interface PointerDeps {
  io: VttServer;
  /** Id da cena ativa, ou null. */
  activeSceneId: () => number | null;
  /** Id da cena que os jogadores veem agora (null se o mapa está escondido). Padrão: a ativa. */
  visibleSceneId?: () => number | null;
  /** Fog de uma cena (o servidor decide o que o cursor e o ping do mestre revelam). */
  fogOf: (sceneId: number) => FogState | null;
}

/**
 * Cursores e pings. Regras de visibilidade:
 * - o cursor de jogador chega a todos, até sobre a fog;
 * - o cursor do mestre não chega aos jogadores quando está sobre a fog, nem fora da cena ativa;
 * - o ping chega a todos (é uma comunicação explícita), mas só na cena ativa;
 * - jogador silenciado: só ele (e o mestre) recebe o próprio ping, sem aviso.
 */
export class Pointers {
  private muted = new Set<number>();
  private lastPing = new Map<number, number>();
  private nextPingId = 1;

  constructor(private deps: PointerDeps) {}

  mutedIds(): number[] {
    return [...this.muted];
  }

  register(socket: VttSocket): void {
    const { user } = socket.data;
    let lastCursorAt = 0;
    let hiddenFromPlayers = false;

    const hide = (): void => {
      socket.broadcast.emit("cursor:gone", user.id);
      hiddenFromPlayers = false;
    };

    socket.on("cursor:move", (sceneId, x, y) => {
      if (!Number.isInteger(sceneId) || !isCoord(x) || !isCoord(y)) return;
      const now = Date.now();
      if (now - lastCursorAt < CURSOR_MIN_INTERVAL_MS) return;
      lastCursorAt = now;
      const point = { userId: user.id, sceneId, x, y };
      if (!user.isGm) {
        socket.broadcast.emit("cursor:move", point);
        return;
      }
      // Mestre: os jogadores só o veem na cena ativa e fora da fog.
      this.deps.io.to("gm").except(socket.id).emit("cursor:move", point);
      const shown = (this.deps.visibleSceneId ?? this.deps.activeSceneId)();
      const fog = shown === sceneId ? this.deps.fogOf(sceneId) : null;
      const visible = shown === sceneId && !(fog && isFogged(fog, x, y));
      if (visible) {
        hiddenFromPlayers = false;
        socket.to("players").emit("cursor:move", point);
      } else if (!hiddenFromPlayers) {
        hiddenFromPlayers = true;
        socket.to("players").emit("cursor:gone", user.id);
      }
    });
    socket.on("cursor:hide", hide);
    socket.on("disconnect", () => {
      // Sem sinal: os outros veem o cursor congelar em cinza antes de sumir.
      socket.broadcast.emit("cursor:lost", user.id);
      hiddenFromPlayers = false;
    });

    socket.on("ping:send", (raw, ack) => {
      const reply = typeof ack === "function" ? ack : () => undefined;
      if (
        !raw ||
        !isPingKind(raw.kind) ||
        !Number.isInteger(raw.sceneId) ||
        !isCoord(raw.x) ||
        !isCoord(raw.y)
      ) {
        return reply({ ok: false, error: "Ping inválido" });
      }
      const shown = (this.deps.visibleSceneId ?? this.deps.activeSceneId)();
      // O mestre pinga na cena ativa mesmo com o mapa escondido; só os jogadores deixam de ver.
      if ((user.isGm ? this.deps.activeSceneId() : shown) !== raw.sceneId) {
        return reply({ ok: false, error: "Esta cena não está ativa" });
      }
      const now = Date.now();
      if (!user.isGm) {
        const wait = PING_COOLDOWN_MS - (now - (this.lastPing.get(user.id) ?? 0));
        if (wait > 0) return reply({ ok: false, error: "Aguarde", waitMs: wait });
        this.lastPing.set(user.id, now);
      }
      const ping: PingEvent = {
        id: this.nextPingId++,
        userId: user.id,
        name: user.name,
        gm: user.isGm,
        kind: raw.kind,
        sceneId: raw.sceneId,
        x: raw.x,
        y: raw.y,
      };
      if (!user.isGm && this.muted.has(user.id)) {
        // Silenciado: só ele e o mestre veem, sem aviso.
        this.deps.io.to(`user:${user.id}`).to("gm").emit("ping:show", ping);
      } else if (user.isGm && shown !== raw.sceneId) {
        // Mapa escondido: o ping do mestre fica só com ele.
        this.deps.io.to("gm").emit("ping:show", ping);
      } else {
        this.deps.io.emit("ping:show", ping);
      }
      reply({ ok: true });
    });

    socket.on("ping:mute", (userId, muted) => {
      if (!user.isGm || !Number.isInteger(userId)) return;
      if (muted) this.muted.add(userId);
      else this.muted.delete(userId);
      this.deps.io.to("gm").emit("ping:muted", this.mutedIds());
    });
  }
}
