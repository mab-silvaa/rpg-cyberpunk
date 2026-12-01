import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type ApiError,
  type ClientToServerEvents,
  type FogState,
  type ImageInfo,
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
  const login = await api<LoginResponse>(server, "POST", "/api/login", { body: { name: "Rita" } });
  rita = login.cookie!;
  ritaId = login.body.user.id;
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

describe("Jogadores movem tokens (prancha 37)", () => {
  it("só o mestre muda; todos recebem o aviso e o estado vale para quem entra depois", async () => {
    expect(
      (
        await api(server, "PUT", "/api/map/players-move", {
          cookie: rita,
          body: { allowed: false },
        })
      ).status,
    ).toBe(403);
    expect(
      (await api(server, "PUT", "/api/map/players-move", { cookie: gm, body: { allowed: "não" } }))
        .status,
    ).toBe(400);
    const player = await open(rita);
    expect(player.snapshot.playersMove).toBe(true);
    const seen: boolean[] = [];
    player.client.on("table:players-move", (allowed) => seen.push(allowed));
    const res = await api<{ allowed: boolean }>(server, "PUT", "/api/map/players-move", {
      cookie: gm,
      body: { allowed: false },
    });
    expect(res.body.allowed).toBe(false);
    await settle();
    expect(seen).toEqual([false]);
    expect((await open(rita)).snapshot.playersMove).toBe(false);
    expect((await open(gm)).snapshot.playersMove).toBe(false);
  });

  it("travado, o jogador não move o próprio token e o servidor devolve a posição; o mestre move", async () => {
    const token = await createToken({ ownerId: ritaId });
    await api(server, "PUT", "/api/map/players-move", { cookie: gm, body: { allowed: false } });
    const player = await open(rita);
    const corrections: TokenView[] = [];
    player.client.on("token:upsert", (t) => corrections.push(t));
    player.client.emit("token:move", { id: token.body.id, x: 400, y: 400, final: true });
    await settle();
    expect(corrections.at(-1)).toMatchObject({ id: token.body.id, x: 100, y: 100 });
    const master = await open(gm);
    expect(master.snapshot.tokens[0]).toMatchObject({ x: 100, y: 100 });
    master.client.emit("token:move", { id: token.body.id, x: 300, y: 300, final: true });
    await settle();
    expect((await open(gm)).snapshot.tokens[0]).toMatchObject({ x: 300, y: 300 });

    // Liberado de novo, o jogador volta a mover.
    await api(server, "PUT", "/api/map/players-move", { cookie: gm, body: { allowed: true } });
    player.client.emit("token:move", { id: token.body.id, x: 500, y: 500, final: true });
    await settle();
    expect((await open(gm)).snapshot.tokens[0]).toMatchObject({ x: 500, y: 500 });
  });
});

describe("Mapa escondido (prancha 39)", () => {
  it("o jogador sabe que o mapa está escondido, para mostrar o aviso próprio", async () => {
    await api(server, "PUT", "/api/map/hidden", { cookie: gm, body: { hidden: true } });
    const player = await open(rita);
    expect(player.snapshot.scene).toBeNull();
    expect(player.snapshot.mapHidden).toBe(true);
    const seen: boolean[] = [];
    player.client.on("map:hidden", (hidden) => seen.push(hidden));
    await api(server, "PUT", "/api/map/hidden", { cookie: gm, body: { hidden: false } });
    await settle();
    expect(seen).toEqual([false]);
  });
});

describe("Suavidade da borda da fog (prancha 42)", () => {
  const patch = (body: object, cookie = gm) =>
    api<FogState & ApiError>(server, "PATCH", `/api/scenes/${scene.id}/fog`, { cookie, body });

  it("começa em 0,25 quadrado e o mestre escolhe entre os cinco valores", async () => {
    const first = await api<FogState>(server, "GET", `/api/scenes/${scene.id}/fog`, { cookie: gm });
    expect(first.body.blur).toBe(0.25);
    for (const blur of [0, 0.5, 1, 2, 0.25]) {
      const res = await patch({ blur });
      expect(res.status).toBe(200);
      expect(res.body.blur).toBe(blur);
    }
  });

  it("recusa valores fora da lista, pedido vazio e quem não é mestre", async () => {
    expect((await patch({ blur: 0.3 })).status).toBe(400);
    expect((await patch({ blur: "1" })).status).toBe(400);
    expect((await patch({})).status).toBe(400);
    expect((await patch({ blur: 1 }, rita)).status).toBe(403);
  });

  it("liga a fog e muda a suavidade no mesmo pedido, e o jogador recebe o valor", async () => {
    const player = await open(rita);
    const seen: FogState[] = [];
    player.client.on("fog:set", (fog) => seen.push(fog));
    const res = await patch({ enabled: true, blur: 2 });
    expect(res.body).toMatchObject({ enabled: true, blur: 2 });
    await settle();
    expect(seen.at(-1)).toMatchObject({ sceneId: scene.id, blur: 2 });
    expect((await open(rita)).snapshot.fogs[0]).toMatchObject({ blur: 2 });
  });
});
