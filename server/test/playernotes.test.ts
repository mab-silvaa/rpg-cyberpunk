import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  NOTE_BODY_MAX_LENGTH,
  PLAYER_NOTES_MAX_PER_USER,
  type ApiError,
  type ClientToServerEvents,
  type PlayerNote,
  type ServerToClientEvents,
  type StateSnapshot,
} from "@vtt/shared";
import { api, startServer, type TestServer } from "./helpers.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let server: TestServer;
let gm: string;
let rita: string;
let caio: string;
const clients: Client[] = [];

beforeEach(async () => {
  server = await startServer();
  gm = (
    await api(server, "POST", "/api/login", {
      body: { name: "Mestre", gm: true, password: "senha-do-mestre" },
    })
  ).cookie!;
  rita = (await api(server, "POST", "/api/login", { body: { name: "Rita" } })).cookie!;
  caio = (await api(server, "POST", "/api/login", { body: { name: "Caio" } })).cookie!;
});
afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  await server.stop();
});

const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

/** Conecta um socket que anota tudo o que o servidor manda (nome do evento + argumentos). */
async function listen(cookie: string): Promise<{ events: unknown[]; snapshot: StateSnapshot }> {
  const client: Client = connect(server.url, {
    transports: ["websocket"],
    extraHeaders: { cookie },
    reconnection: false,
  });
  clients.push(client);
  const events: unknown[] = [];
  client.onAny((name: string, ...args: unknown[]) => events.push({ name, args }));
  const snapshot = await new Promise<StateSnapshot>((resolve) =>
    client.once("state:snapshot", resolve),
  );
  events.length = 0;
  return { events, snapshot };
}

const notes = (method: string, route: string, cookie: string, body?: unknown) =>
  api<PlayerNote & PlayerNote[] & ApiError>(server, method, `/api/player-notes${route}`, {
    cookie,
    body,
  });
const changed = (events: unknown[]) =>
  events.filter((e) => (e as { name: string }).name === "notes:changed").length;

describe("notas dos jogadores: privacidade", () => {
  it("nota privada não chega a ninguém além do autor, nem ao mestre", async () => {
    const mine = (
      await notes("POST", "", rita, { title: "Segredo", body: "o chefe é o Caio", shared: false })
    ).body;
    // Lista: só a própria Rita recebe.
    expect((await notes("GET", "", rita)).body.map((n) => n.id)).toEqual([mine.id]);
    expect((await notes("GET", "", gm)).body).toEqual([]);
    expect((await notes("GET", "", caio)).body).toEqual([]);
    // Tentar ler, editar ou apagar por id: 404, como se não existisse (não revela que existe).
    for (const cookie of [gm, caio]) {
      expect((await notes("PATCH", `/${mine.id}`, cookie, { body: "x" })).status).toBe(404);
      expect((await notes("DELETE", `/${mine.id}`, cookie)).status).toBe(404);
    }
    expect((await notes("GET", "", rita)).body[0]?.body).toBe("o chefe é o Caio");
  });

  it("o texto nunca passa pelo socket e o aviso de nota privada só vai ao dono", async () => {
    const master = await listen(gm);
    const other = await listen(caio);
    const owner = await listen(rita);

    const note = (await notes("POST", "", rita, { title: "Segredo", body: "senha-do-cofre-42" }))
      .body;
    await notes("PATCH", `/${note.id}`, rita, { body: "senha-do-cofre-43" });
    await settle();
    expect(changed(owner.events)).toBe(2);
    expect(changed(master.events)).toBe(0);
    expect(changed(other.events)).toBe(0);
    for (const seen of [master, other, owner]) {
      expect(JSON.stringify(seen.events)).not.toContain("senha-do-cofre");
    }

    await notes("DELETE", `/${note.id}`, rita);
    await settle();
    expect(changed(master.events)).toBe(0);
    expect(changed(other.events)).toBe(0);

    // Quem conecta depois também não recebe nota nenhuma no estado inicial.
    await notes("POST", "", rita, { title: "Outra", body: "senha-do-cofre-99" });
    for (const cookie of [gm, caio, rita]) {
      expect(JSON.stringify((await listen(cookie)).snapshot)).not.toContain("senha-do-cofre");
    }
  });

  it("nota compartilhada: mestre e jogadores leem, só o autor edita, e todos são avisados", async () => {
    const master = await listen(gm);
    const other = await listen(caio);
    const note = (
      await notes("POST", "", rita, { title: "Pista", body: "A chave está no bar", shared: true })
    ).body;
    await settle();
    expect(changed(master.events)).toBe(1);
    expect(changed(other.events)).toBe(1);

    for (const cookie of [gm, caio]) {
      const seen = (await notes("GET", "", cookie)).body;
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ title: "Pista", ownerName: "Rita", shared: true });
    }
    expect((await notes("PATCH", `/${note.id}`, caio, { body: "x" })).status).toBe(403);
    expect((await notes("PATCH", `/${note.id}`, gm, { body: "x" })).status).toBe(403);
    expect((await notes("DELETE", `/${note.id}`, caio)).status).toBe(403);
    expect((await notes("GET", "", rita)).body[0]?.body).toBe("A chave está no bar");
  });

  it("ao voltar a privada, some para os outros (e eles são avisados para tirá-la da lista)", async () => {
    const master = await listen(gm);
    const other = await listen(caio);
    const note = (await notes("POST", "", rita, { title: "Pista", body: "x", shared: true })).body;
    await settle();
    master.events.length = 0;
    other.events.length = 0;

    await notes("PATCH", `/${note.id}`, rita, { shared: false });
    await settle();
    expect(changed(master.events)).toBe(1);
    expect(changed(other.events)).toBe(1);
    expect((await notes("GET", "", gm)).body).toEqual([]);
    expect((await notes("GET", "", caio)).body).toEqual([]);
    expect((await notes("PATCH", `/${note.id}`, caio, { body: "y" })).status).toBe(404);
  });

  it("sem login não lê nada, e o mestre não cria nota de jogador", async () => {
    expect((await notes("GET", "", "")).status).toBe(401);
    expect((await notes("POST", "", "", { title: "x" })).status).toBe(401);
    expect((await notes("POST", "", gm, { title: "x" })).status).toBe(403);
  });

  it("as notas do painel do mestre continuam separadas e só dele", async () => {
    await api(server, "POST", "/api/notes", {
      cookie: gm,
      body: { title: "Mestre", body: "vilão" },
    });
    await notes("POST", "", rita, { title: "Minha", shared: true });
    expect((await notes("GET", "", gm)).body.map((n) => n.title)).toEqual(["Minha"]);
    const gmNotes = await api<{ title: string }[]>(server, "GET", "/api/notes", { cookie: gm });
    expect(gmNotes.body.map((n) => n.title)).toEqual(["Mestre"]);
    expect((await api(server, "GET", "/api/notes", { cookie: rita })).status).toBe(403);
  });

  it("expulsar o jogador apaga as notas dele", async () => {
    await notes("POST", "", rita, { title: "Pista", shared: true });
    const rita2 = (
      await api<{ id: number }[]>(server, "GET", "/api/users", { cookie: gm })
    ).body.find((u) => (u as unknown as { name: string }).name === "Rita")!;
    expect((await api(server, "DELETE", `/api/users/${rita2.id}`, { cookie: gm })).status).toBe(
      204,
    );
    expect((await notes("GET", "", caio)).body).toEqual([]);
  });
});

describe("notas dos jogadores: conteúdo", () => {
  it("cria, edita, lista e apaga; lista as do autor", async () => {
    const a = (await notes("POST", "", rita, { title: "A" })).body;
    expect(a).toMatchObject({ shared: false, body: "", ownerName: "Rita" });
    await notes("POST", "", rita, { title: "B", body: "texto" });
    const edited = await notes("PATCH", `/${a.id}`, rita, { body: "# Cena\n- item", shared: true });
    expect(edited.body).toMatchObject({ title: "A", body: "# Cena\n- item", shared: true });
    expect((await notes("GET", "", rita)).body.map((n) => n.title).sort()).toEqual(["A", "B"]);
    expect((await notes("DELETE", `/${a.id}`, rita)).status).toBe(204);
    expect((await notes("DELETE", `/${a.id}`, rita)).status).toBe(404);
    expect((await notes("PATCH", "/999", rita, { body: "x" })).status).toBe(404);
  });

  it("valida título, tamanho e o campo de compartilhar", async () => {
    expect((await notes("POST", "", rita, {})).status).toBe(400);
    expect((await notes("POST", "", rita, { title: "  " })).status).toBe(400);
    expect((await notes("POST", "", rita, { title: "x".repeat(81) })).status).toBe(400);
    expect((await notes("POST", "", rita, { title: "ok", shared: "sim" })).status).toBe(400);
    const note = (await notes("POST", "", rita, { title: "ok" })).body;
    expect(
      (await notes("PATCH", `/${note.id}`, rita, { body: "x".repeat(NOTE_BODY_MAX_LENGTH + 1) }))
        .status,
    ).toBe(400);
    expect((await notes("PATCH", `/${note.id}`, rita, { body: 5 })).status).toBe(400);
  });

  it("limita a quantidade de notas por jogador", async () => {
    for (let i = 0; i < PLAYER_NOTES_MAX_PER_USER; i++) {
      expect((await notes("POST", "", rita, { title: `n${i}` })).status).toBe(201);
    }
    expect((await notes("POST", "", rita, { title: "demais" })).status).toBe(409);
    expect((await notes("POST", "", caio, { title: "outra pessoa" })).status).toBe(201);
  });

  it("HTML e scripts ficam como texto puro e caracteres de controle são removidos", async () => {
    const evil = `<script>alert(1)</script><img src=x onerror=alert(2)>[x](javascript:alert(3))`;
    const note = (
      await notes("POST", "", rita, {
        title: "<b>oi</b>\u0000",
        body: `${evil}\u0007\nlinha`,
        shared: true,
      })
    ).body;
    // O servidor guarda texto, não marcação: nada é interpretado nem escapado duas vezes.
    expect(note.title).toBe("<b>oi</b>");
    expect(note.body).toBe(`${evil}\nlinha`);
    expect((await notes("GET", "", caio)).body[0]?.body).toBe(`${evil}\nlinha`);
  });
});
