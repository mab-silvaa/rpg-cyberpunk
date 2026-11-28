import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  ClientToServerEvents,
  CursorPoint,
  ImageInfo,
  LoginResponse,
  PingEvent,
  PingReply,
  SceneSummary,
  ServerToClientEvents,
} from "@vtt/shared";
import { api, pngHeader, startServer, uploadForm, type TestServer } from "./helpers.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let server: TestServer;
let gm: string;
let rita: string;
let bia: string;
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
  bia = (await api(server, "POST", "/api/login", { body: { name: "Bia" } })).cookie!;
  const image = await api<ImageInfo>(server, "POST", "/api/images", {
    cookie: gm,
    form: uploadForm(pngHeader(1000, 800)),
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

async function open(cookie: string): Promise<Client> {
  const client: Client = connect(server.url, {
    transports: ["websocket"],
    extraHeaders: { cookie },
    reconnection: false,
  });
  clients.push(client);
  await new Promise((resolve) => client.once("state:snapshot", resolve));
  return client;
}
const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
const ping = (c: Client, kind: string, x = 10, y = 10) =>
  new Promise<PingReply>((resolve) =>
    c.emit("ping:send", { kind, sceneId: scene.id, x, y } as never, resolve),
  );

describe("cursores", () => {
  it("o cursor de jogador chega aos outros; o do mestre some sobre a fog", async () => {
    const master = await open(gm);
    const a = await open(rita);
    const b = await open(bia);
    const seenByMaster: CursorPoint[] = [];
    const seenByB: CursorPoint[] = [];
    const goneForB: number[] = [];
    master.on("cursor:move", (c) => seenByMaster.push(c));
    b.on("cursor:move", (c) => seenByB.push(c));
    b.on("cursor:gone", (id) => goneForB.push(id));

    a.emit("cursor:move", scene.id, 5, 6);
    await settle();
    expect(seenByMaster).toHaveLength(1);
    expect(seenByB).toHaveLength(1);
    expect(seenByB[0]).toMatchObject({ userId: ritaId, x: 5, y: 6 });

    // Fog ligada e tudo coberto: o cursor do mestre não chega ao jogador.
    await api(server, "PATCH", `/api/scenes/${scene.id}/fog`, {
      cookie: gm,
      body: { enabled: true },
    });
    await api(server, "POST", `/api/scenes/${scene.id}/fog/cover-all`, { cookie: gm });
    master.emit("cursor:move", scene.id, 50, 50);
    await settle();
    expect(seenByB.filter((c) => c.userId !== ritaId)).toHaveLength(0);
    expect(goneForB.length).toBeGreaterThan(0);
  });
});

describe("pings", () => {
  it("todos veem o ping, com espera de 2 s para jogador e sem espera para o mestre", async () => {
    const master = await open(gm);
    const a = await open(rita);
    const b = await open(bia);
    const seenByB: PingEvent[] = [];
    b.on("ping:show", (p) => seenByB.push(p));

    expect(await ping(a, "danger")).toEqual({ ok: true });
    const again = await ping(a, "go");
    expect(again.ok).toBe(false);
    expect(await ping(master, "target")).toEqual({ ok: true });
    expect(await ping(master, "doubt")).toEqual({ ok: true });
    expect((await ping(a, "nao-existe")).ok).toBe(false);
    await settle();
    expect(seenByB.map((p) => [p.kind, p.gm])).toEqual([
      ["danger", false],
      ["target", true],
      ["doubt", true],
    ]);
  });

  it("jogador silenciado só vê o próprio ping; o mestre também vê", async () => {
    const master = await open(gm);
    const a = await open(rita);
    const b = await open(bia);
    const seen = { master: [] as PingEvent[], a: [] as PingEvent[], b: [] as PingEvent[] };
    master.on("ping:show", (p) => seen.master.push(p));
    a.on("ping:show", (p) => seen.a.push(p));
    b.on("ping:show", (p) => seen.b.push(p));

    master.emit("ping:mute", ritaId, true);
    await settle();
    a.emit("ping:mute", ritaId, false); // jogador não pode reativar
    await ping(a, "attention");
    await settle();
    expect(seen.a).toHaveLength(1);
    expect(seen.master).toHaveLength(1);
    expect(seen.b).toHaveLength(0);
  });

  it("recusa ping em cena que não está ativa", async () => {
    const a = await open(rita);
    const reply = await new Promise<PingReply>((resolve) =>
      a.emit("ping:send", { kind: "go", sceneId: 9999, x: 1, y: 1 }, resolve),
    );
    expect(reply.ok).toBe(false);
  });
});
