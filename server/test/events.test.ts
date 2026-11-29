import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  CharacterView,
  ClientToServerEvents,
  CombatEvent,
  ServerToClientEvents,
  StateSnapshot,
  TokenView,
} from "@vtt/shared";
import { api, pngHeader, startServer, uploadForm, type TestServer } from "./helpers.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let server: TestServer;
let gm: string;
let rita: string;
const clients: Client[] = [];

beforeEach(async () => {
  server = await startServer();
  gm = (
    await api(server, "POST", "/api/login", {
      body: { name: "Mestre", gm: true, password: "senha-do-mestre" },
    })
  ).cookie!;
  rita = (await api(server, "POST", "/api/login", { body: { name: "Rita" } })).cookie!;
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
const collect = (client: Client): CombatEvent[] => {
  const got: CombatEvent[] = [];
  client.on("log:event", (e) => got.push(e));
  return got;
};

describe("histórico de combate", () => {
  it("HP de jogador é público; HP de NPC e token oculto só vão ao mestre", async () => {
    const mine = (
      await api<CharacterView>(server, "POST", "/api/characters", {
        cookie: rita,
        body: { data: { handle: "Kira", hpCurrent: 30 } },
      })
    ).body;
    const npc = (
      await api<CharacterView>(server, "POST", "/api/characters", {
        cookie: gm,
        body: { data: { handle: "Guarda", hpCurrent: 20 } },
      })
    ).body;
    const player = await open(rita);
    const master = await open(gm);
    const seenByPlayer = collect(player.client);
    const seenByMaster = collect(master.client);

    const patch = (c: Client, id: number, hpCurrent: number) =>
      new Promise((resolve) => c.emit("character:patch", id, { hpCurrent }, resolve));
    await patch(player.client, mine.id, 25);
    await patch(master.client, npc.id, 10);
    await settle();

    expect(seenByPlayer.map((e) => [e.actor, e.from, e.to])).toEqual([["Kira", 30, 25]]);
    expect(seenByMaster.map((e) => e.actor)).toEqual(["Kira", "Guarda"]);
    expect(seenByMaster[1]!.secret).toBe(true);

    // Persistido: quem entra depois vê o histórico; o jogador não vê o segredo.
    expect((await open(rita)).snapshot.events.map((e) => e.actor)).toEqual(["Kira"]);
    expect((await open(gm)).snapshot.events.map((e) => e.actor)).toEqual(["Kira", "Guarda"]);
  });

  it("guarda quem causou: o mestre aparece ao jogador como origem oculta", async () => {
    const mine = (
      await api<CharacterView>(server, "POST", "/api/characters", {
        cookie: rita,
        body: { data: { handle: "Kira", hpCurrent: 30 } },
      })
    ).body;
    const player = await open(rita);
    const master = await open(gm);
    const seenByPlayer = collect(player.client);
    const seenByMaster = collect(master.client);
    const patch = (c: Client, hpCurrent: number) =>
      new Promise((resolve) => c.emit("character:patch", mine.id, { hpCurrent }, resolve));
    await patch(player.client, 25);
    await patch(master.client, 20);
    await settle();
    expect(seenByMaster.map((e) => e.author)).toEqual(["self", "gm"]);
    expect(seenByPlayer.map((e) => e.author)).toEqual(["self", "hidden"]);
    expect((await open(rita)).snapshot.events.map((e) => e.author)).toEqual(["self", "hidden"]);
    expect((await open(gm)).snapshot.events.map((e) => e.author)).toEqual(["self", "gm"]);
  });

  it("início, vez e fim do combate; entrada oculta é secreta; marcar derrotado registra", async () => {
    await api(server, "POST", "/api/initiative/entries", {
      cookie: gm,
      body: { name: "Kira", value: 12 },
    });
    await api(server, "POST", "/api/initiative/entries", {
      cookie: gm,
      body: { name: "Sombra", value: 5, hidden: true },
    });
    const player = await open(rita);
    const seen = collect(player.client);
    await api(server, "POST", "/api/initiative/start", { cookie: gm });
    await api(server, "POST", "/api/initiative/next", { cookie: gm });
    await api(server, "POST", "/api/initiative/end", { cookie: gm });
    await settle();
    expect(seen.map((e) => e.kind)).toEqual(["combat-start", "turn", "combat-end"]);
    expect(seen[1]).toMatchObject({ actor: "Kira", round: 1 });

    const all = (await open(gm)).snapshot.events;
    expect(all.map((e) => e.kind)).toEqual(["combat-start", "turn", "turn", "combat-end"]);
    expect(all[2]).toMatchObject({ actor: "Sombra", secret: true });
  });

  it("derrotado manual e revivido entram no histórico", async () => {
    const image = await api<{ id: number }>(server, "POST", "/api/images", {
      cookie: gm,
      form: uploadForm(pngHeader(1000, 800)),
    });
    const scenes = await api<{ id: number }[]>(server, "POST", "/api/scenes", {
      cookie: gm,
      body: { name: "Telhado", imageId: image.body.id },
    });
    const master = await open(gm);
    const seen = collect(master.client);
    const token = (
      await api<TokenView>(server, "POST", "/api/tokens", {
        cookie: gm,
        body: { sceneId: scenes.body[0]!.id, name: "Ajudante", x: 50, y: 50 },
      })
    ).body;
    const set = (defeated: boolean) =>
      api(server, "PATCH", `/api/tokens/${token.id}`, { cookie: gm, body: { defeated } });
    await set(true);
    await set(false);
    await settle();
    expect(seen.map((e) => [e.kind, e.actor])).toEqual([
      ["defeated", "Ajudante"],
      ["revived", "Ajudante"],
    ]);
  });
});
