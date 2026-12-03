import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SKILLS,
  SKILL_DESCRIPTION_MAX_LENGTH,
  type ApiError,
  type CharacterReply,
  type CharacterView,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type SkillCatalogEntry,
  type SkillCatalogFile,
  type SkillImportResult,
} from "@vtt/shared";
import { api, startServer, type TestServer } from "./helpers.js";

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

const skill = <T = SkillCatalogEntry & ApiError>(
  method: string,
  route: string,
  body?: unknown,
  cookie = gm,
) => api<T>(server, method, `/api/skills${route}`, { cookie, body });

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
const patch = (client: Client, id: number, data: object) =>
  new Promise<CharacterReply>((resolve) =>
    client.emit("character:patch", id, data as never, resolve),
  );

describe("catálogo de perícias", () => {
  it("nasce vazio", async () => {
    expect((await skill<SkillCatalogEntry[]>("GET", "")).body).toEqual([]);
  });

  it("jogador lê, mas só o mestre muda", async () => {
    const created = (await skill("POST", "", { name: "Furtividade", stat: "DEX" })).body;
    expect((await skill<SkillCatalogEntry[]>("GET", "", undefined, rita)).body).toHaveLength(1);
    expect((await skill("POST", "", { name: "X", stat: "INT" }, rita)).status).toBe(403);
    expect((await skill("PATCH", `/${created.id}`, { name: "Y" }, rita)).status).toBe(403);
    expect((await skill("DELETE", `/${created.id}`, undefined, rita)).status).toBe(403);
    expect((await skill("POST", "/import", { skills: [] }, rita)).status).toBe(403);
    expect((await skill("GET", "/export", undefined, rita)).status).toBe(403);
    expect((await skill("GET", "", undefined, "")).status).toBe(401);
  });

  it("cria, edita e apaga; nome repetido (sem ligar para maiúsculas) é recusado", async () => {
    const a = (
      await skill("POST", "", {
        name: "Furtividade",
        stat: "DEX",
        category: "Corpo",
        description: "Passar sem ser visto.",
      })
    ).body;
    expect(a).toMatchObject({ name: "Furtividade", stat: "DEX", category: "Corpo" });
    expect((await skill("POST", "", { name: "furtividade", stat: "INT" })).status).toBe(409);
    const b = (await skill("POST", "", { name: "Hackear", stat: "INT" })).body;
    expect((await skill("PATCH", `/${b.id}`, { name: "FURTIVIDADE" })).status).toBe(409);
    const edited = await skill("PATCH", `/${a.id}`, { description: "Nova." });
    expect(edited.body).toMatchObject({ name: "Furtividade", description: "Nova." });
    // Excluir só remove (fica nas fichas); "purge" exclui de vez.
    expect((await skill("DELETE", `/${a.id}`)).status).toBe(204);
    expect((await skill("DELETE", `/${a.id}?purge=1`)).status).toBe(204);
    expect((await skill("DELETE", `/${a.id}`)).status).toBe(404);
    expect((await skill("PATCH", "/999", { name: "Z" })).status).toBe(404);
  });

  it("valida os campos", async () => {
    expect((await skill("POST", "", { stat: "INT" })).status).toBe(400);
    expect((await skill("POST", "", { name: "A", stat: "XYZ" })).status).toBe(400);
    expect((await skill("POST", "", { name: "x".repeat(41), stat: "INT" })).status).toBe(400);
    const tooLong = "x".repeat(SKILL_DESCRIPTION_MAX_LENGTH + 1);
    expect((await skill("POST", "", { name: "A", stat: "INT", description: tooLong })).status).toBe(
      400,
    );
  });

  it("avisa todo mundo quando muda", async () => {
    const player = await open(rita);
    const changed = new Promise<void>((resolve) => player.once("skills:changed", resolve));
    await skill("POST", "", { name: "A", stat: "INT" });
    await changed;
  });

  it("exporta e importa (somar e substituir), tudo ou nada", async () => {
    await skill("POST", "", { name: "A", stat: "INT", description: "a" });
    await skill("POST", "", { name: "B", stat: "REF" });
    const file = (await skill<SkillCatalogFile>("GET", "/export")).body;
    expect(file).toMatchObject({ format: "salandra-skills", version: 1 });
    expect(file.skills.map((s) => s.name)).toEqual(["A", "B"]);

    const merged = await skill<SkillImportResult & ApiError>("POST", "/import", {
      skills: [
        { name: "a", stat: "INT", description: "atualizada" },
        { name: "C", stat: "TECH" },
        { name: "C", stat: "TECH" },
      ],
    });
    expect(merged.body).toMatchObject({ added: 1, updated: 1, skipped: 1 });
    expect(merged.body.skills.map((s) => s.name)).toEqual(["a", "B", "C"].map((n) => n));

    // Item inválido: nada muda.
    const bad = await skill("POST", "/import", {
      skills: [{ name: "D", stat: "INT" }, { name: "" }],
    });
    expect(bad.status).toBe(400);
    expect((await skill<SkillCatalogEntry[]>("GET", "")).body).toHaveLength(3);

    const replaced = await skill<SkillImportResult>("POST", "/import", {
      mode: "replace",
      skills: file.skills,
    });
    expect(replaced.body.skills.map((s) => s.name)).toEqual(["A", "B"]);
    expect((await skill("POST", "/import", { skills: "x" })).status).toBe(400);
  });

  it("acrescenta as perícias do jogo só com nome e STAT, sem repetir", async () => {
    await skill("POST", "", { name: "handgun", stat: "REF", description: "minha" });
    const result = await skill<SkillImportResult>("POST", "/import-defaults");
    expect(result.body.added).toBe(DEFAULT_SKILLS.length - 1);
    const all = (await skill<SkillCatalogEntry[]>("GET", "")).body;
    expect(all).toHaveLength(DEFAULT_SKILLS.length);
    expect(all.find((s) => s.name === "handgun")?.description).toBe("minha");
    expect(all.filter((s) => s.name !== "handgun").every((s) => s.description === "")).toBe(true);
  });
});

describe("perícias na ficha", () => {
  async function setup() {
    await skill("POST", "", { name: "Furtividade", stat: "DEX", description: "Passar escondido." });
    const sheet = (
      await api<CharacterView>(server, "POST", "/api/characters", { cookie: rita, body: {} })
    ).body;
    return { sheet, player: await open(rita), master: await open(gm) };
  }

  it("o jogador escolhe do catálogo: nome e STAT vêm do catálogo, ele define o nível", async () => {
    const { sheet, player } = await setup();
    const reply = await patch(player, sheet.id, {
      skills: [{ name: "furtividade", stat: "COOL", level: 3 }],
    });
    expect(reply.ok && reply.character.data.skills).toEqual([
      { name: "Furtividade", stat: "DEX", level: 3 },
    ]);
  });

  it("o jogador não cria perícia fora do catálogo", async () => {
    const { sheet, player } = await setup();
    const reply = await patch(player, sheet.id, {
      skills: [
        { name: "Inventada", stat: "INT", level: 5 },
        { name: "Furtividade", stat: "DEX", level: 1 },
        { name: "Furtividade", stat: "DEX", level: 2 },
      ],
    });
    expect(reply.ok && reply.character.data.skills).toEqual([
      { name: "Furtividade", stat: "DEX", level: 1 },
    ]);
  });

  it("perícia personalizada que a ficha já tinha é mantida, sem perder dados", async () => {
    const { sheet, player, master } = await setup();
    await patch(master, sheet.id, {
      skills: [{ name: "Gíria de rua", stat: "COOL", level: 2 }],
    });
    // O jogador mexe no nível e tenta mudar o STAT: o nível vale, o STAT não.
    const reply = await patch(player, sheet.id, {
      skills: [{ name: "gíria de rua", stat: "INT", level: 4 }],
    });
    expect(reply.ok && reply.character.data.skills).toEqual([
      { name: "Gíria de rua", stat: "COOL", level: 4 },
    ]);
    // Apagar do catálogo não tira nada de quem já tem.
    const listed = (await skill<SkillCatalogEntry[]>("GET", "")).body[0];
    await skill("DELETE", `/${listed!.id}`);
    const kept = await patch(player, sheet.id, {
      skills: [{ name: "Gíria de rua", stat: "COOL", level: 4 }],
    });
    expect(kept.ok && kept.character.data.skills).toHaveLength(1);
  });

  it("removida fica na ficha com o nível congelado; ninguém a acrescenta; restaurar devolve", async () => {
    const { sheet, player } = await setup();
    await patch(player, sheet.id, { skills: [{ name: "Furtividade", stat: "DEX", level: 2 }] });
    const listed = (await skill<SkillCatalogEntry[]>("GET", "")).body[0]!;
    expect((await skill("DELETE", `/${listed.id}`)).status).toBe(204);
    const all = (await skill<SkillCatalogEntry[]>("GET", "")).body;
    expect(all[0]).toMatchObject({ removed: true, usedBy: 1 });
    // O jogador tenta subir o nível: continua 2.
    const frozen = await patch(player, sheet.id, {
      skills: [{ name: "Furtividade", stat: "DEX", level: 5 }],
    });
    expect(frozen.ok && frozen.character.data.skills).toEqual([
      { name: "Furtividade", stat: "DEX", level: 2 },
    ]);
    // Com gente usando, não exclui de vez.
    expect((await skill("DELETE", `/${listed.id}?purge=1`)).status).toBe(409);
    expect((await skill("POST", `/${listed.id}/restore`)).body).toMatchObject({ removed: false });
  });

  it("perícia do livro não é editada nem excluída; duplicar cria uma cópia editável", async () => {
    await skill("POST", "/import-defaults");
    const book = (await skill<SkillCatalogEntry[]>("GET", "")).body.find((s) => s.book)!;
    expect(book).toBeDefined();
    expect((await skill("PATCH", `/${book.id}`, { name: "Outra" })).status).toBe(403);
    expect((await skill("DELETE", `/${book.id}`)).status).toBe(403);
    const copy = await skill("POST", `/${book.id}/duplicate`);
    expect(copy.status).toBe(201);
    expect(copy.body).toMatchObject({ name: `${book.name} (cópia)`, book: false, stat: book.stat });
  });

  it("o mestre cria perícias livres na ficha", async () => {
    const { sheet, master } = await setup();
    const reply = await patch(master, sheet.id, {
      skills: [{ name: "Qualquer coisa", stat: "TECH", level: 1 }],
    });
    expect(reply.ok && reply.character.data.skills).toEqual([
      { name: "Qualquer coisa", stat: "TECH", level: 1 },
    ]);
  });

  it("o jogador que só mexe em outros campos não perde perícias personalizadas", async () => {
    const { sheet, player, master } = await setup();
    await patch(master, sheet.id, { skills: [{ name: "Gíria", stat: "COOL", level: 2 }] });
    const reply = await patch(player, sheet.id, { handle: "Zeta" });
    expect(reply.ok && reply.character.data.skills).toHaveLength(1);
  });
});
