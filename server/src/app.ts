import { Pointers } from "./pointers.js";
import { backupErrorMessage, createBackup, lastBackupAt } from "./backup.js";
import { defaultMigrationsDir } from "./db.js";
import { RestoreGate, registerSaveRoutes } from "./saves.js";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { Server, type Socket } from "socket.io";
import type Database from "better-sqlite3";
import type {
  ApiError,
  BackupSaved,
  CombatEventInput,
  ClientToServerEvents,
  HealthResponse,
  LoginRequest,
  LoginResponse,
  PresenceUser,
  SaveEntry,
  ServerToClientEvents,
  SocketData,
  TunnelInfo,
  User,
} from "@vtt/shared";
import {
  CHARACTER_NAME_FALLBACK,
  eventForPlayers,
  sameSkillName,
  maxHp,
  NAME_MAX_LENGTH,
  NAME_MIN_LENGTH,
  type CharacterView,
  type TokenView,
} from "@vtt/shared";
import type { Config } from "./config.js";
import {
  createSessionToken,
  FailureLimiter,
  parseCookies,
  passwordMatches,
  SESSION_COOKIE,
  SESSION_MAX_AGE_MS,
  verifySessionToken,
} from "./session.js";
import { normalizeName, Presence, Users } from "./users.js";
import { Images } from "./images.js";
import { registerMapRoutes, registerMapSocket, snapshotFor } from "./map.js";
import { Scenes, toView } from "./scenes.js";
import {
  CharacterHub,
  Characters,
  registerCharacterRoutes,
  registerCharacterSocket,
} from "./characters.js";
import { Initiative, registerInitiativeRoutes } from "./initiative.js";
import { Notes, registerNoteRoutes } from "./notes.js";
import { PlayerNotes, registerPlayerNoteRoutes } from "./playerNotes.js";
import { SkillCatalog, registerSkillRoutes } from "./skills.js";
import { registerDiceSocket, Rolls } from "./dice.js";
import { CombatLog } from "./events.js";
import { Fog, registerFogRoutes } from "./fog.js";
import { registerTokenRoutes, registerTokenSocket, TokenHub, Tokens } from "./tokens.js";

export type VttServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export type VttSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export interface AppContext {
  httpServer: http.Server;
  io: VttServer;
  close: () => Promise<void>;
}

export interface AppHooks {
  /**
   * Reinicia o app com o save escolhido (prancha 47). Sem isto a restauração fica desligada
   * (por exemplo, nos testes que não montam o runtime).
   */
  restoreSave?: (zipPath: string, restoreId: string, entry: SaveEntry) => void;
}

const fail = (res: Response, status: number, error: string): void => {
  const body: ApiError = { error };
  res.status(status).json(body);
};

export function createApp(config: Config, db: Database.Database, hooks: AppHooks = {}): AppContext {
  const app = express();
  const gate = new RestoreGate();
  if (config.trustProxy) app.set("trust proxy", 1);
  // Notas e fichas podem ser grandes; o resto das rotas aceita pouco.
  const smallJson = express.json({ limit: "10kb" });
  const bigJson = express.json({ limit: "200kb" });
  app.use((req, res, next) =>
    (req.path.startsWith("/api/notes") ||
      req.path.startsWith("/api/player-notes") ||
      req.path.startsWith("/api/characters") ||
      req.path.startsWith("/api/skills")
      ? bigJson
      : smallJson)(req, res, next),
  );

  // Durante a restauração o banco vai ser trocado: ninguém grava nada e o /api/health avisa que ainda não voltou.
  app.use((req, res, next) => {
    if (!gate.restoring || !req.path.startsWith("/api")) return next();
    if (req.path === "/api/saves/restore-status") return next();
    fail(res, 503, "O mestre está restaurando a mesa. Tente de novo em instantes.");
  });

  const users = new Users(db);
  const presence = new Presence();
  const gmLimiter = new FailureLimiter();

  const userFromCookie = (header: string | undefined): User | null => {
    const token = parseCookies(header)[SESSION_COOKIE];
    const id = token ? verifySessionToken(token, config.sessionSecret) : null;
    return id === null ? null : users.byId(id);
  };

  const requireUser = (req: Request, res: Response, next: NextFunction): void => {
    const user = userFromCookie(req.headers.cookie);
    if (!user) return fail(res, 401, "Entre com seu nome para continuar");
    users.touch(user.id);
    res.locals.user = user;
    next();
  };

  const requireGm = (req: Request, res: Response, next: NextFunction): void => {
    requireUser(req, res, () => {
      if (!(res.locals.user as User).isGm) return fail(res, 403, "Só o mestre pode fazer isso");
      next();
    });
  };

  const presenceList = (): PresenceUser[] =>
    users.list().map((user) => ({ ...user, online: presence.isOnline(user.id) }));

  const images = new Images(db, path.join(config.dataDir, "uploads"));
  const scenes = new Scenes(db, images);
  const fog = new Fog(db);
  const rolls = new Rolls(db);
  const combatLog = new CombatLog(db);
  const initiative = new Initiative(
    db,
    (tokenId) => tokens.byId(tokenId)?.defeated ?? false,
    (tokenId) => tokens.byId(tokenId)?.hidden ?? false,
  );
  const notes = new Notes(db);
  const playerNotes = new PlayerNotes(db);
  const skillCatalog = new SkillCatalog(db);
  const characters = new Characters(db, users, skillCatalog);
  const tokens = new Tokens(db, images, scenes, users, fog);
  // Uploads que o mestre enviou e nunca usou numa cena não ficam para sempre.
  images.sweepOrphans(24 * 60 * 60 * 1000);

  const httpServer = http.createServer(app);
  const io: VttServer = new Server(httpServer);
  const pointers = new Pointers({
    io,
    activeSceneId: () => scenes.active()?.id ?? null,
    visibleSceneId: () => scenes.visibleActive()?.id ?? null,
    fogOf: (sceneId) => tokens.effectiveFog(sceneId),
  });
  const tokenHub = new TokenHub(io, tokens, () => broadcastInitiative());
  const characterHub = new CharacterHub(io);
  // Mudou a ficha: os tokens ligados a ela mostram o HP novo.
  const onCharacterChanged = (id: number, tokenIds?: number[]): void => {
    for (const tokenId of tokenIds ?? tokens.byCharacter(id).map((t) => t.id)) {
      const token = tokens.byId(tokenId);
      if (token) tokenHub.upsert(token);
    }
  };
  // Histórico de combate: grava e entrega em tempo real (secretos só ao mestre).
  const logEvent = (input: CombatEventInput): void => {
    const event = combatLog.add(input);
    io.to("gm").emit("log:event", event);
    if (!event.secret) io.to("players").emit("log:event", eventForPlayers(event));
  };
  /** Quem mexeu na ficha vira o autor: o mestre, o próprio dono, ou (no futuro) outro jogador. */
  const logHpChange = (before: CharacterView, after: CharacterView, by?: User): void => {
    const from = before.data.hpCurrent;
    const to = after.data.hpCurrent;
    if (from === to) return;
    const author = !by ? null : by.isGm ? "gm" : by.id === after.ownerId ? "self" : "user";
    logEvent({
      author,
      authorName: author === "user" || author === "self" ? by!.name : null,
      kind: "hp",
      actor: after.data.handle || CHARACTER_NAME_FALLBACK,
      userId: after.ownerId,
      from,
      to,
      max: maxHp(after.data),
      round: null,
      // Vida de NPC é segredo do mestre; só a de personagem de jogador é pública.
      secret: after.ownerId === null,
    });
    // Hostil que chega a zero de HP cai sozinho.
    if (from > 0 && to <= 0) {
      for (const token of tokens.byCharacter(after.id)) {
        if (token.defeated) logDefeat(token);
      }
    }
  };
  const logDefeat = (token: TokenView): void =>
    logEvent({
      kind: token.defeated ? "defeated" : "revived",
      actor: token.name,
      userId: token.ownerId,
      from: null,
      to: null,
      max: null,
      round: null,
      secret: token.hidden,
    });
  const broadcastPresence = (): void => {
    io.emit("presence:update", presenceList());
  };

  app.get("/api/health", (_req, res) => {
    db.prepare("SELECT 1").get();
    const body: HealthResponse = { status: "ok", version: config.version };
    res.json(body);
  });

  app.post("/api/login", (req, res) => {
    const body = (req.body ?? {}) as Partial<LoginRequest>;
    const name = normalizeName(body.name);
    if (!name)
      return fail(res, 400, `Digite um nome de ${NAME_MIN_LENGTH} a ${NAME_MAX_LENGTH} caracteres`);

    let user: User;
    if (body.gm) {
      if (!config.gmPassword) return fail(res, 503, "A senha do mestre não foi configurada");
      if (gmLimiter.isBlocked(req.ip ?? "")) {
        return fail(res, 429, "Muitas tentativas. Espere um minuto e tente de novo");
      }
      if (typeof body.password !== "string" || !passwordMatches(body.password, config.gmPassword)) {
        gmLimiter.recordFailure(req.ip ?? "");
        return fail(res, 401, "Senha do mestre incorreta");
      }
      const existing = users.byName(name);
      if (existing) {
        if (!existing.isGm) users.promoteToGm(existing.id);
        user = { ...existing, isGm: true };
      } else {
        user = users.create(name, true);
      }
    } else {
      const existing = users.byName(name);
      if (existing?.isGm) return fail(res, 403, "Esse nome é do mestre. Escolha outro");
      if (existing) {
        const current = userFromCookie(req.headers.cookie);
        if (presence.isOnline(existing.id) && current?.id !== existing.id) {
          return fail(res, 409, "Esse nome já está em uso por alguém conectado");
        }
        user = existing;
      } else {
        user = users.create(name, false);
      }
    }

    res.cookie(SESSION_COOKIE, createSessionToken(user.id, config.sessionSecret), {
      httpOnly: true,
      sameSite: "lax",
      secure: req.secure,
      maxAge: SESSION_MAX_AGE_MS,
      path: "/",
    });
    const response: LoginResponse = { user };
    res.json(response);
    broadcastPresence();
  });

  app.post("/api/logout", (_req, res) => {
    res.clearCookie(SESSION_COOKIE, { path: "/" });
    res.status(204).end();
  });

  app.get("/api/me", requireUser, (_req, res) => {
    res.json({ user: res.locals.user as User });
  });

  app.get("/api/users", requireUser, (_req, res) => {
    res.json(presenceList());
  });

  // O mestre renomeia qualquer um; cada jogador renomeia só a si mesmo.
  app.patch("/api/users/:id", requireUser, (req, res) => {
    const id = Number(req.params.id);
    const self = res.locals.user as User;
    if (!self.isGm && id !== self.id) return fail(res, 403, "Só o mestre faz isso");
    const name = normalizeName((req.body as { name?: unknown } | undefined)?.name);
    if (!users.byId(id)) return fail(res, 404, "Usuário não encontrado");
    if (!name)
      return fail(res, 400, `Digite um nome de ${NAME_MIN_LENGTH} a ${NAME_MAX_LENGTH} caracteres`);
    if (!users.rename(id, name)) return fail(res, 409, "Esse nome já está em uso");
    res.json(presenceList());
    broadcastPresence();
  });

  app.delete("/api/users/:id", requireGm, (req, res) => {
    const id = Number(req.params.id);
    if (id === (res.locals.user as User).id)
      return fail(res, 400, "Você não pode expulsar a si mesmo");
    if (!users.byId(id)) return fail(res, 404, "Usuário não encontrado");
    const orphaned = characters.ownedBy(id).map((c) => c.id);
    users.delete(id);
    io.in(`user:${id}`).disconnectSockets(true);
    res.status(204).end();
    broadcastPresence();
    // Os tokens e as fichas dele(a) ficam sem dono; o mestre precisa ver isso.
    for (const characterId of orphaned) {
      const c = characters.byId(characterId);
      if (c) characterHub.update(c);
    }
    tokenHub.resync();
  });

  app.get("/api/backup-status", requireGm, (_req, res) => {
    res.json({ lastBackupAt: lastBackupAt(config.dataDir) });
  });

  // "Salvar": backup manual agora (o mesmo de `npm run backup`), na pasta de backups.
  app.post("/api/backup", requireGm, async (_req, res) => {
    try {
      const now = new Date();
      const result = await createBackup(config.dataDir, config.backupDir, now);
      const body: BackupSaved = {
        file: path.basename(result.file),
        at: now.toISOString(),
        uploads: result.uploads,
        bytes: result.bytes,
      };
      res.status(201).json(body);
    } catch (err) {
      console.error(`Salvar falhou: ${(err as Error).message}`);
      fail(res, 500, backupErrorMessage(err, config.backupDir));
    }
  });

  // Tela "Saves" (prancha 47): lista os saves e restaura um. Sem o gancho de reinício, não restaura.
  const restoreSave = hooks.restoreSave;
  registerSaveRoutes({
    app,
    dataDir: config.dataDir,
    backupDir: config.backupDir,
    migrationsDir: defaultMigrationsDir,
    gate,
    requireGm,
    kickPlayers: async () => {
      io.to("players").emit("table:restoring");
      // Dá tempo de o aviso chegar antes de a conexão cair.
      await new Promise((resolve) => setTimeout(resolve, 200));
      io.in("players").disconnectSockets(true);
    },
    restart: (zipPath, restoreId, entry) => restoreSave?.(zipPath, restoreId, entry),
    enabled: restoreSave !== undefined,
  });

  app.get("/api/tunnel", requireGm, async (_req, res) => {
    const info = await readTunnel(config.tunnelMetricsUrl);
    res.json(info);
  });

  const { clearRulers, rulers } = registerMapRoutes({
    app,
    config,
    images,
    scenes,
    requireUser,
    requireGm,
    emitScene: (scene) => {
      // Ao trocar de cena, as réguas da cena antiga somem.
      clearRulers();
      fog.invalidate();
      // Mapa escondido: os jogadores ficam como se não houvesse cena ativa.
      io.to("gm").emit("scene:update", scene);
      io.to("players").emit("scene:update", scenes.isHidden() ? null : scene);
      const visible = scenes.visibleActive();
      const visibleFog = visible ? fog.state(visible.id) : null;
      if (visibleFog) io.to("players").emit("fog:set", visibleFog);
      tokenHub.resync();
    },
    isMapHidden: () => scenes.isHidden(),
    onMapHiddenChange: () => {
      io.emit("map:hidden", scenes.isHidden());
      const visible = scenes.visibleActive();
      io.to("players").emit("scene:update", visible ? toView(visible) : null);
      const visibleFog = visible ? fog.state(visible.id) : null;
      if (visibleFog) io.to("players").emit("fog:set", visibleFog);
      tokenHub.resync();
    },
    onPlayersMoveChange: (allowed) => {
      io.emit("table:players-move", allowed);
    },
    onAutoVisionChange: (enabled) => {
      io.emit("table:auto-vision", enabled);
      // Quem vê o quê muda de uma vez: manda a lista certa de tokens para cada jogador.
      tokenHub.resync();
    },
  });
  registerTokenRoutes({
    app,
    tokens,
    hub: tokenHub,
    requireGm,
    requireUser,
    onDefeatedChange: logDefeat,
  });
  registerCharacterRoutes({
    app,
    characters,
    hub: characterHub,
    requireUser,
    requireGm,
    onChanged: onCharacterChanged,
    tokenIdsOf: (id) => tokens.byCharacter(id).map((t) => t.id),
  });
  registerNoteRoutes({ app, notes, requireGm });
  registerPlayerNoteRoutes({
    app,
    notes: playerNotes,
    requireUser,
    // Só um aviso, sem texto. Nota privada avisa apenas o dono (nem o mestre fica sabendo).
    onChanged: (ownerId, audience) => {
      if (audience === "table") {
        io.to("players").emit("notes:changed");
        io.to("gm").emit("notes:changed");
      } else {
        io.to(`user:${ownerId}`).emit("notes:changed");
      }
    },
  });
  registerSkillRoutes({
    app,
    catalog: skillCatalog,
    requireUser,
    requireGm,
    onChanged: () => io.emit("skills:changed"),
    usageOf: (skillName) =>
      characters.list().filter((c) => c.data.skills.some((s) => sameSkillName(s.name, skillName)))
        .length,
  });
  const broadcastInitiative = (): void => {
    io.to("gm").emit("initiative:set", initiative.view(true));
    io.to("players").emit("initiative:set", initiative.view(false));
  };
  registerInitiativeRoutes({
    app,
    initiative,
    requireGm,
    tokensById: (ids) =>
      ids.flatMap((id) => {
        const token = tokens.byId(id);
        return token ? [{ id: token.id, name: token.name, hidden: token.hidden }] : [];
      }),
    rollFor: (entry) => {
      const token = entry.tokenId === null ? null : tokens.byId(entry.tokenId);
      const sheet = token?.characterId == null ? null : characters.byId(token.characterId);
      const reflex = sheet?.data.stats.REF ?? 0;
      // A rolagem sai no histórico, no nome do mestre; a de entrada oculta é secreta.
      const gmUser = users.list().find((u) => u.isGm);
      if (!gmUser) return null;
      const reply = rolls.roll(gmUser, {
        expression: `1d10+${reflex}`,
        label: `Iniciativa: ${entry.name}`,
        secret: entry.hidden,
      });
      if (!reply.ok) return null;
      if (reply.roll.secret) io.to("gm").emit("dice:result", reply.roll);
      else io.emit("dice:result", reply.roll);
      return reply.roll.total;
    },
    onChange: broadcastInitiative,
    onEvent: (kind) => {
      const view = initiative.view(true);
      const active = view.entries.find((e) => e.id === view.activeId);
      const base = { userId: null, from: null, to: null, max: null } as const;
      if (kind === "end") {
        logEvent({ ...base, kind: "combat-end", actor: null, round: null, secret: false });
      } else if (kind === "start") {
        logEvent({ ...base, kind: "combat-start", actor: null, round: view.round, secret: false });
      }
      if (kind !== "end" && active) {
        // Entrada oculta: os jogadores nem sabem quem é, então o aviso é só do mestre.
        logEvent({
          ...base,
          kind: "turn",
          actor: active.name,
          round: view.round,
          secret:
            active.hidden || (active.tokenId !== null && !!tokens.byId(active.tokenId)?.hidden),
        });
      }
    },
  });
  registerFogRoutes({
    app,
    fog,
    requireGm,
    onSet: (state) => {
      io.to("gm").emit("fog:set", state);
      if (scenes.visibleActive()?.id === state.sceneId) io.to("players").emit("fog:set", state);
      tokenHub.refresh();
    },
    onAdd: (sceneId, shape) => {
      io.to("gm").emit("fog:add", sceneId, shape);
      if (scenes.visibleActive()?.id === sceneId) io.to("players").emit("fog:add", sceneId, shape);
      tokenHub.refresh();
    },
  });

  // Em produção o servidor entrega o front compilado; em desenvolvimento o Vite cuida disso.
  if (fs.existsSync(config.clientDir)) {
    app.use(express.static(config.clientDir));
    app.get("/{*splat}", (_req, res) => res.sendFile(path.join(config.clientDir, "index.html")));
  }

  io.use((socket, next) => {
    if (gate.restoring) return next(new Error("restoring"));
    const user = userFromCookie(socket.handshake.headers.cookie);
    if (!user) return next(new Error("unauthorized"));
    socket.data.user = user;
    next();
  });

  io.on("connection", (socket) => {
    const { user } = socket.data;
    void socket.join(`user:${user.id}`);
    void socket.join(user.isGm ? "gm" : "players");
    presence.add(user.id, socket.id);
    socket.emit("server:hello", { version: config.version, user });
    const sceneForUser = user.isGm ? scenes.active() : scenes.visibleActive();
    const activeFog = sceneForUser ? fog.state(sceneForUser.id) : null;
    socket.emit(
      "state:snapshot",
      snapshotFor(
        sceneForUser,
        rulers,
        tokenHub.attach(socket),
        user.isGm ? fog.all() : activeFog ? [activeFog] : [],
        rolls.recent(user.isGm),
        combatLog.recent(user.isGm),
        characters.forUser(user),
        initiative.view(user.isGm),
        scenes.isHidden(),
        scenes.playersMove(),
        scenes.autoVision(),
        tokens.playerVision(),
      ),
    );
    registerMapSocket(socket, rulers, () => scenes.isHidden());
    pointers.register(socket);
    if (user.isGm) socket.emit("ping:muted", pointers.mutedIds());
    registerTokenSocket(socket, tokens, tokenHub, () => scenes.playersMove());
    registerDiceSocket(socket, io, rolls);
    registerCharacterSocket(socket, characters, characterHub, onCharacterChanged, logHpChange);
    broadcastPresence();

    socket.on("echo:ping", (message, ack) => {
      ack({ message, receivedAt: Date.now() });
    });
    socket.on("disconnect", () => {
      presence.remove(user.id, socket.id);
      broadcastPresence();
    });
  });

  return {
    httpServer,
    io,
    close: async () => {
      const closing = io.close();
      // Conexões HTTP paradas (keep-alive) seguram o close; na restauração o servidor precisa soltar a porta já.
      httpServer.closeAllConnections();
      await closing;
      if (httpServer.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    },
  };
}

/** Pergunta ao cloudflared qual é o link público atual do quick tunnel. */
async function readTunnel(metricsUrl: string | undefined): Promise<TunnelInfo> {
  if (!metricsUrl) return { url: null, error: "Nenhum tunnel configurado (rodando sem Docker?)" };
  try {
    const res = await fetch(metricsUrl, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return { url: null, error: `O tunnel respondeu ${res.status}` };
    const { hostname } = (await res.json()) as { hostname?: string };
    return hostname
      ? { url: `https://${hostname}` }
      : { url: null, error: "O tunnel ainda está iniciando. Tente de novo em instantes" };
  } catch {
    return { url: null, error: "Não consegui falar com o tunnel" };
  }
}
