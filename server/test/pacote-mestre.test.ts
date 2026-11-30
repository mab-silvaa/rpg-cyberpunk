import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  describeEvent,
  type ApiError,
  type BackupSaved,
  type CharacterView,
  type ClientToServerEvents,
  type ImageInfo,
  type InitiativeView,
  type LoginResponse,
  type SceneSummary,
  type ServerToClientEvents,
  type StateSnapshot,
  type TokenView,
} from "@vtt/shared";
import { api, pngHeader, startServer, uploadForm, type TestServer } from "./helpers.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let server: TestServer;
let gm: string;
let rita: string;
let scene: SceneSummary;
const clients: Client[] = [];

beforeEach(async () => {
  server = await startServer();
  gm = (
    await api(server, "POST", "/api/login", {
      body: { name: "Mestre", gm: true, password: "senha-do-mestre" },
    })
  ).cookie!;
  rita = (await api<LoginResponse>(server, "POST", "/api/login", { body: { name: "Rita" } }))
    .cookie!;
  const image = await api<ImageInfo>(server, "POST", "/api/images", {
    cookie: gm,
    form: uploadForm(pngHeader(1000, 800)),
  });
  const scenes = await api<SceneSummary[]>(server, "POST", "/api/scenes", {
    cookie: gm,
    body: { name: "Telhado", imageId: image.body.id },
  });
  scene = scenes.body[0]!;
});
afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  await server.stop();
});

async function open(cookie: string): Promise<{ client: Client; snapshot: StateSnapshot }> {
  const client: Client = connect(server.url, {
    transports: ["websocket"],
    extraHeaders: { cookie },
    reconnection: false,
  });
  clients.push(client);
  const snapshot = await new Promise<StateSnapshot>((resolve) =>
    client.once("state:snapshot", resolve),
  );
  return { client, snapshot };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 80));
const createToken = (body: object) =>
  api<TokenView & ApiError>(server, "POST", "/api/tokens", {
    cookie: gm,
    body: { sceneId: scene.id, name: "Kira", x: 100, y: 100, ...body },
  });

describe("Turno (antes Rodada)", () => {
  it("a mensagem de combate diz Turno N", () => {
    expect(
      describeEvent({
        id: 1,
        at: "",
        kind: "turn",
        actor: "Kira",
        userId: null,
        from: null,
        to: null,
        max: null,
        round: 2,
        secret: false,
        author: null,
        authorName: null,
        source: null,
      }),
    ).toBe("Turno 2 · vez de Kira");
  });
});

describe("Salvar (backup manual)", () => {
  it("o mestre salva agora e o arquivo aparece na pasta de backups; jogador não", async () => {
    // Banco direto em dataDir, como em produção (o backup procura vtt.db ali).
    await server.stop();
    server = await startServer({}, { flatDb: true });
    gm = (
      await api(server, "POST", "/api/login", {
        body: { name: "Mestre", gm: true, password: "senha-do-mestre" },
      })
    ).cookie!;
    rita = (await api<LoginResponse>(server, "POST", "/api/login", { body: { name: "Rita" } }))
      .cookie!;
    expect((await api(server, "POST", "/api/backup", { cookie: rita })).status).toBe(403);
    expect((await api(server, "POST", "/api/backup", { cookie: "" })).status).toBe(401);
    const res = await api<BackupSaved>(server, "POST", "/api/backup", { cookie: gm });
    expect(res.status).toBe(201);
    expect(res.body.file).toMatch(/^salandra-backup-.*\.zip$/);
    expect(fs.existsSync(path.join(server.dataDir, "backups", res.body.file))).toBe(true);
    const status = await api<{ lastBackupAt: string | null }>(server, "GET", "/api/backup-status", {
      cookie: gm,
    });
    expect(status.body.lastBackupAt).toBe(res.body.at);
  });
});

describe("Salvar com falha", () => {
  it("devolve 500 com mensagem em português quando a pasta de backups não serve", async () => {
    const blocker = path.join(os.tmpdir(), `vtt-bloqueio-${process.pid}`);
    fs.writeFileSync(blocker, "x");
    const broken = await startServer({ backupDir: path.join(blocker, "backups") });
    try {
      const gm = (
        await api(broken, "POST", "/api/login", {
          body: { name: "Mestre", gm: true, password: "senha-do-mestre" },
        })
      ).cookie!;
      const res = await api<{ error: string }>(broken, "POST", "/api/backup", { cookie: gm });
      expect(res.status).toBe(500);
      expect(res.body.error).toMatch(/Não consegui salvar/);
    } finally {
      await broken.stop();
      fs.rmSync(blocker, { force: true });
    }
  });
});

describe("Esconder mapa", () => {
  it("só o mestre muda; quem entra de novo recebe o estado certo", async () => {
    await createToken({});
    expect(
      (await api(server, "PUT", "/api/map/hidden", { cookie: rita, body: { hidden: true } }))
        .status,
    ).toBe(403);
    expect(
      (await api(server, "PUT", "/api/map/hidden", { cookie: gm, body: { hidden: "sim" } })).status,
    ).toBe(400);
    const player = await open(rita);
    expect(player.snapshot.scene?.id).toBe(scene.id);
    expect(player.snapshot.tokens).toHaveLength(1);

    const scenesSeen: (unknown | null)[] = [];
    const tokensSeen: TokenView[][] = [];
    player.client.on("scene:update", (s) => scenesSeen.push(s));
    player.client.on("tokens:set", (t) => tokensSeen.push(t));
    const master = await open(gm);
    const masterHidden: boolean[] = [];
    master.client.on("map:hidden", (h) => masterHidden.push(h));
    const masterScenes: (unknown | null)[] = [];
    master.client.on("scene:update", (s) => masterScenes.push(s));

    expect(
      (await api(server, "PUT", "/api/map/hidden", { cookie: gm, body: { hidden: true } })).status,
    ).toBe(200);
    await settle();
    // Jogador: sem cena e sem tokens. Mestre: continua com a cena e é avisado.
    expect(scenesSeen).toEqual([null]);
    expect(tokensSeen.at(-1)).toEqual([]);
    expect(masterHidden).toEqual([true]);
    expect(masterScenes).toEqual([]);

    const later = await open(rita);
    expect(later.snapshot.scene).toBeNull();
    expect(later.snapshot.tokens).toEqual([]);
    expect(later.snapshot.mapHidden).toBe(true);
    const laterGm = await open(gm);
    expect(laterGm.snapshot.scene?.id).toBe(scene.id);
    expect(laterGm.snapshot.mapHidden).toBe(true);

    // Mostrar de novo: todos voltam a ver.
    expect(
      (await api(server, "PUT", "/api/map/hidden", { cookie: gm, body: { hidden: false } })).status,
    ).toBe(200);
    await settle();
    expect(scenesSeen.at(-1)).toMatchObject({ id: scene.id });
    expect(tokensSeen.at(-1)).toHaveLength(1);
  });

  it("trocar de cena com o mapa escondido não mostra nada aos jogadores", async () => {
    await api(server, "PUT", "/api/map/hidden", { cookie: gm, body: { hidden: true } });
    const player = await open(rita);
    const seen: (unknown | null)[] = [];
    player.client.on("scene:update", (s) => seen.push(s));
    const other = await api<SceneSummary[]>(server, "POST", "/api/scenes", {
      cookie: gm,
      body: { name: "Beco" },
    });
    const beco = other.body.find((s) => s.name === "Beco")!;
    await api(server, "POST", `/api/scenes/${beco.id}/activate`, { cookie: gm });
    await settle();
    expect(seen.every((s) => s === null)).toBe(true);
  });

  it("jogador não move o próprio token com o mapa escondido", async () => {
    const created = await createToken({
      ownerId: (await api<LoginResponse>(server, "GET", "/api/me", { cookie: rita })).body.user.id,
    });
    await api(server, "PUT", "/api/map/hidden", { cookie: gm, body: { hidden: true } });
    const player = await open(rita);
    player.client.emit("token:move", { id: created.body.id, x: 400, y: 400, final: true });
    await settle();
    const master = await open(gm);
    expect(master.snapshot.tokens.find((t) => t.id === created.body.id)).toMatchObject({
      x: 100,
      y: 100,
    });
  });

  it("a régua do mestre não chega aos jogadores com o mapa escondido", async () => {
    await api(server, "PUT", "/api/map/hidden", { cookie: gm, body: { hidden: true } });
    const player = await open(rita);
    const master = await open(gm);
    const rulers: unknown[] = [];
    player.client.on("ruler:update", (_id, r) => rulers.push(r));
    master.client.emit("ruler:update", { x1: 0, y1: 0, x2: 10, y2: 10 });
    await settle();
    expect(rulers).toEqual([]);
  });
});

describe("Forma do token", () => {
  it("aceita as formas, recusa as inválidas e a cópia leva a forma", async () => {
    const created = await createToken({ shape: "diamond" });
    expect(created.status).toBe(201);
    expect(created.body.shape).toBe("diamond");
    expect((await createToken({ shape: "estrela" })).status).toBe(400);
    expect((await createToken({})).body.shape).toBeNull();
    const patched = await api<TokenView>(server, "PATCH", `/api/tokens/${created.body.id}`, {
      cookie: gm,
      body: { shape: "triangle" },
    });
    expect(patched.body.shape).toBe("triangle");
    const unchanged = await api<TokenView>(server, "PATCH", `/api/tokens/${created.body.id}`, {
      cookie: gm,
      body: { name: "Outro" },
    });
    expect(unchanged.body.shape).toBe("triangle");
    const copy = await api<TokenView>(server, "POST", `/api/tokens/${created.body.id}/duplicate`, {
      cookie: gm,
    });
    expect(copy.body.shape).toBe("triangle");
    const reset = await api<TokenView>(server, "PATCH", `/api/tokens/${created.body.id}`, {
      cookie: gm,
      body: { shape: null },
    });
    expect(reset.body.shape).toBeNull();
  });
});

describe("Editar ficha (só o mestre mexe em NPC)", () => {
  it("jogador não edita a ficha de NPC nem a de outro jogador; o mestre edita as duas", async () => {
    const npc = (
      await api<CharacterView>(server, "POST", "/api/characters", {
        cookie: gm,
        body: { ownerId: null },
      })
    ).body;
    const patch = (client: Client, id: number) =>
      new Promise<{ ok: boolean }>((resolve) =>
        client.emit("character:patch", id, { handle: "Alterado" }, resolve),
      );
    const player = await open(rita);
    expect((await patch(player.client, npc.id)).ok).toBe(false);
    const master = await open(gm);
    expect((await patch(master.client, npc.id)).ok).toBe(true);
  });
});

describe("Iniciativa: token sem ficha e token oculto", () => {
  const rollAll = () => api<InitiativeView>(server, "POST", "/api/initiative/roll", { cookie: gm });

  it("token sem ficha rola 1d10 (REF 0) e a ficha entra com o REF dela", async () => {
    const bare = await createToken({ name: "Sem ficha" });
    const npc = (
      await api<CharacterView>(server, "POST", "/api/characters", {
        cookie: gm,
        body: { ownerId: null },
      })
    ).body;
    const withSheet = await createToken({ name: "Com ficha", characterId: npc.id });
    await api(server, "POST", "/api/initiative/from-tokens", {
      cookie: gm,
      body: { tokenIds: [bare.body.id, withSheet.body.id] },
    });
    const view = (await rollAll()).body;
    const byName = (n: string) => view.entries.find((e) => e.name === n)!;
    expect(byName("Sem ficha").value).toBeGreaterThanOrEqual(1);
    expect(byName("Sem ficha").value).toBeLessThanOrEqual(10);
    const ref = npc.data.stats.REF;
    expect(byName("Com ficha").value).toBeGreaterThanOrEqual(1 + ref);
    expect(byName("Com ficha").value).toBeLessThanOrEqual(10 + ref);
  });

  it("entrada de token oculto nunca chega ao jogador, mesmo que a entrada não esteja marcada", async () => {
    const hiddenToken = await createToken({ name: "Emboscada", hidden: true });
    await api(server, "POST", "/api/initiative/from-tokens", {
      cookie: gm,
      body: { tokenIds: [hiddenToken.body.id] },
    });
    // O token foi ocultado depois de entrar na iniciativa como visível.
    const shown = await createToken({ name: "Guarda" });
    await api(server, "POST", "/api/initiative/from-tokens", {
      cookie: gm,
      body: { tokenIds: [shown.body.id] },
    });
    await api(server, "PATCH", `/api/tokens/${shown.body.id}`, {
      cookie: gm,
      body: { hidden: true },
    });
    const player = await open(rita);
    expect(player.snapshot.initiative.entries).toEqual([]);
    const master = await open(gm);
    expect(master.snapshot.initiative.entries.map((e) => e.name).sort()).toEqual([
      "Emboscada",
      "Guarda",
    ]);
  });
});
