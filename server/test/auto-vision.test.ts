import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isFogged,
  parseVision,
  visionSourcesOf,
  type CharacterReply,
  type CharacterView,
  type ClientToServerEvents,
  type ImageInfo,
  type LoginResponse,
  type SceneSummary,
  type ServerToClientEvents,
  type StateSnapshot,
  type TokenView,
} from "@vtt/shared";
import { api, pngHeader, startServer, uploadForm, type TestServer } from "./helpers.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

describe("alcance de visão (prancha 46)", () => {
  it("aceita metros ou casas, de 1 a 200 m ou de 1 a 100 casas; vazio é sem visão", () => {
    expect(parseVision("")).toEqual({ ok: true, meters: null, unit: null });
    expect(parseVision("  ")).toEqual({ ok: true, meters: null, unit: null });
    expect(parseVision("30")).toEqual({ ok: true, meters: 30, unit: "m" });
    expect(parseVision("30 m")).toEqual({ ok: true, meters: 30, unit: "m" });
    expect(parseVision("200m")).toMatchObject({ meters: 200 });
    expect(parseVision("15 casas")).toEqual({ ok: true, meters: 30, unit: "casas" });
    expect(parseVision("1 casa")).toMatchObject({ meters: 2 });
    expect(parseVision("100c")).toMatchObject({ meters: 200 });
    for (const bad of ["0", "201", "0 casas", "101 casas", "-3", "abc", "10 km", "1,5 casas"]) {
      expect(parseVision(bad).ok, bad).toBe(false);
    }
  });

  it("com visão automática só os círculos revelam; token oculto ou derrotado não enxerga", () => {
    const scene = { id: 1, gridPx: 70, metersPerSquare: 2 };
    const token = (id: number, extra: object = {}) => ({
      id,
      sceneId: 1,
      x: 100 * id,
      y: 100,
      hidden: false,
      defeated: false,
      visionM: 10,
      ...extra,
    });
    const sources = visionSourcesOf(
      [
        token(1),
        token(2, { hidden: true }),
        token(3, { defeated: true }),
        token(4, { visionM: null }),
        token(5, { sceneId: 2 }),
      ],
      scene,
    );
    expect(sources).toEqual([{ tokenId: 1, x: 100, y: 100, r: 350 }]);
    const fog = { enabled: false, shapes: [], vision: sources };
    expect(isFogged(fog, 100 + 350, 100)).toBe(false);
    expect(isFogged(fog, 100 + 351, 100)).toBe(true);
    expect(isFogged({ ...fog, vision: [] }, 100, 100)).toBe(true);
  });
});

describe("visão automática no servidor", () => {
  let server: TestServer;
  let gm: string;
  let rita: string;
  let ritaId: number;
  let scene: SceneSummary;
  const clients: Client[] = [];

  beforeEach(async () => {
    server = await startServer();
    gm = (
      await api(server, "POST", "/api/login", {
        body: { name: "Mestre", gm: true, password: "senha-do-mestre" },
      })
    ).cookie!;
    const r = await api<LoginResponse>(server, "POST", "/api/login", { body: { name: "Rita" } });
    rita = r.cookie!;
    ritaId = r.body.user.id;
    const image = await api<ImageInfo>(server, "POST", "/api/images", {
      cookie: gm,
      form: uploadForm(pngHeader(2000, 1500)),
    });
    scene = (
      await api<SceneSummary[]>(server, "POST", "/api/scenes", {
        cookie: gm,
        body: { name: "Telhado", imageId: image.body.id },
      })
    ).body[0]!;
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
  const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
  const character = (ownerId: number | null, visionM: number | null, cookie = gm) =>
    api<CharacterView>(server, "POST", "/api/characters", {
      cookie,
      body: { ownerId, data: { handle: "Fulano", visionM } },
    });
  const token = (name: string, x: number, y: number, extra: object = {}) =>
    api<TokenView>(server, "POST", "/api/tokens", {
      cookie: gm,
      body: { sceneId: scene.id, name, x, y, ...extra },
    });
  const autoVision = (enabled: boolean) =>
    api(server, "PUT", "/api/map/auto-vision", { cookie: gm, body: { enabled } });

  it("só o mestre liga; vale para a mesa toda e chega no snapshot", async () => {
    expect((await autoVision(true)).status).toBe(200);
    expect(
      (await api(server, "PUT", "/api/map/auto-vision", { cookie: rita, body: { enabled: true } }))
        .status,
    ).toBe(403);
    expect(
      (await api(server, "PUT", "/api/map/auto-vision", { cookie: gm, body: { enabled: "sim" } }))
        .status,
    ).toBe(400);
    expect((await open(rita)).snapshot.autoVision).toBe(true);
    await autoVision(false);
    expect((await open(rita)).snapshot.autoVision).toBe(false);
  });

  it("o jogador só recebe os tokens dentro dos círculos, e o alcance nunca vai a ele", async () => {
    const mine = await character(ritaId, 10); // 10 m = 5 quadrados = 350 px
    await token("Perto", 300, 300);
    const far = await token("Longe", 1500, 1000);
    const hidden = await token("Oculto", 320, 300, { hidden: true });
    const rita1 = await token("Rita", 200, 300, { ownerId: ritaId, characterId: mine.body.id });
    const player = await open(rita);
    // Sem visão automática e sem fog, vê tudo que não é oculto.
    expect(player.snapshot.tokens.map((t) => t.name).sort()).toEqual(["Longe", "Perto", "Rita"]);

    await autoVision(true);
    const set = new Promise<TokenView[]>((resolve) => player.client.once("tokens:set", resolve));
    await autoVision(false);
    await set;
    const next = new Promise<TokenView[]>((resolve) => player.client.once("tokens:set", resolve));
    await autoVision(true);
    const tokens = await next;
    expect(tokens.map((t) => t.name).sort()).toEqual(["Perto", "Rita"]);
    expect(tokens.every((t) => t.visionM === null)).toBe(true);
    expect(far.status).toBe(201);
    expect(hidden.status).toBe(201);
    expect(rita1.body.visionM).toBe(10);

    const reopened = await open(rita);
    expect(reopened.snapshot.vision).toEqual([{ tokenId: rita1.body.id, x: 200, y: 300, r: 350 }]);
    // O mestre recebe tudo, com o alcance.
    const master = await open(gm);
    expect(master.snapshot.tokens).toHaveLength(4);
    expect(master.snapshot.tokens.find((t) => t.name === "Rita")?.visionM).toBe(10);
  });

  it("a visão acompanha o token: quem entra no círculo aparece, quem sai some", async () => {
    const mine = await character(ritaId, 10);
    const far = await token("Longe", 1000, 300);
    const rita1 = await token("Rita", 200, 300, { ownerId: ritaId, characterId: mine.body.id });
    await autoVision(true);
    const player = await open(rita);
    expect(player.snapshot.tokens.map((t) => t.name)).toEqual(["Rita"]);

    const added: TokenView[] = [];
    const removed: number[] = [];
    const vision: StateSnapshot["vision"][] = [];
    player.client.on("token:upsert", (t) => added.push(t));
    player.client.on("token:remove", (id) => removed.push(id));
    player.client.on("vision:set", (v) => vision.push(v));

    // Arrasta (sem soltar) até perto do outro token: ele aparece na hora e o círculo vai junto.
    player.client.emit("token:move", { id: rita1.body.id, x: 800, y: 300, final: false });
    await settle();
    expect(added.map((t) => t.name)).toEqual(["Longe"]);
    expect(vision.at(-1)).toEqual([{ tokenId: rita1.body.id, x: 800, y: 300, r: 350 }]);
    // Ao soltar, vale a posição gravada.
    player.client.emit("token:move", { id: rita1.body.id, x: 200, y: 300, final: true });
    await settle();
    expect(removed).toContain(far.body.id);
    expect(vision.at(-1)).toEqual([{ tokenId: rita1.body.id, x: 200, y: 300, r: 350 }]);
  });

  it("token oculto não abre a névoa, e esconder o token fecha o círculo", async () => {
    const npc = await character(null, 20);
    const lantern = await token("Lanterna", 300, 300, { characterId: npc.body.id });
    const near = await token("Perto", 400, 300);
    await autoVision(true);
    const player = await open(rita);
    expect(player.snapshot.tokens.map((t) => t.name).sort()).toEqual(["Lanterna", "Perto"]);
    expect(player.snapshot.vision).toHaveLength(1);

    const removed: number[] = [];
    player.client.on("token:remove", (id) => removed.push(id));
    await api(server, "PATCH", `/api/tokens/${lantern.body.id}`, {
      cookie: gm,
      body: { hidden: true },
    });
    await settle();
    expect(removed.sort()).toEqual([lantern.body.id, near.body.id].sort());
  });

  it("o jogador não muda o próprio alcance de visão", async () => {
    const mine = await character(ritaId, 10);
    const player = await open(rita);
    const reply = await new Promise<CharacterReply>((resolve) =>
      player.client.emit(
        "character:patch",
        mine.body.id,
        { visionM: 200, handle: "Rita" },
        resolve,
      ),
    );
    expect(reply.ok && reply.character.data.visionM).toBe(10);
    // Ficha criada pelo jogador nasce sem visão.
    const other = await api<LoginResponse>(server, "POST", "/api/login", {
      body: { name: "Caio" },
    });
    const created = await character(null, 50, other.cookie!);
    expect(created.body.data.visionM).toBeNull();
    // O mestre muda.
    const master = await open(gm);
    const set = await new Promise<CharacterReply>((resolve) =>
      master.client.emit("character:patch", mine.body.id, { visionM: 30 }, resolve),
    );
    expect(set.ok && set.character.data.visionM).toBe(30);
    // Fora do limite, o valor é descartado (sem visão).
    const bad = await new Promise<CharacterReply>((resolve) =>
      master.client.emit("character:patch", mine.body.id, { visionM: 500 }, resolve),
    );
    expect(bad.ok && bad.character.data.visionM).toBeNull();
  });
});
