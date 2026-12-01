import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { zipSync } from "fflate";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  ClientToServerEvents,
  RestoreStarted,
  RestoreStatus,
  SaveEntry,
  SavesList,
  SceneSummary,
  ServerToClientEvents,
} from "@vtt/shared";
import type { Config } from "../src/config.js";
import { startRuntime, type Runtime } from "../src/runtime.js";
import { listSaves, savePath } from "../src/saves.js";
import { api, type TestServer } from "./helpers.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let tmp: string;
let config: Config;
let runtime: Runtime;
let server: TestServer;
let gm: string;
let rita: string;
const clients: Client[] = [];

const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "saves-test-"));
  config = {
    port: 0,
    dataDir: path.join(tmp, "data"),
    clientDir: path.join(tmp, "sem-client"),
    version: "9.9.9",
    gmPassword: "senha-do-mestre",
    sessionSecret: "segredo-de-teste",
    maxUploadMb: 15,
    trustProxy: false,
    tunnelMetricsUrl: undefined,
    backupDir: path.join(tmp, "backups"),
    autosaveIntervalMin: 0,
    autosaveKeep: 24,
  };
  runtime = startRuntime(config, (m) => process.env.SAVES_DEBUG && console.log(m));
  await runtime.listen(0, "127.0.0.1");
  const port = (runtime.ctx().httpServer.address() as AddressInfo).port;
  // O restart sobe de novo na mesma porta: o helper de API lê a URL deste objeto.
  server = {
    url: `http://127.0.0.1:${port}`,
    ctx: runtime.ctx(),
    dataDir: tmp,
    stop: async () => {},
  };
  config.port = port;
  gm = (
    await api(server, "POST", "/api/login", {
      body: { name: "Mestre", gm: true, password: "senha-do-mestre" },
    })
  ).cookie!;
  rita = (await api(server, "POST", "/api/login", { body: { name: "Rita" } })).cookie!;
});
afterEach(async () => {
  for (const c of clients.splice(0)) c.disconnect();
  await runtime.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const scenes = async () =>
  (await api<SceneSummary[]>(server, "GET", "/api/scenes", { cookie: gm })).body;

async function waitStatus(): Promise<RestoreStatus> {
  for (let i = 0; i < 100; i++) {
    await settle(100);
    try {
      const r = await api<RestoreStatus>(server, "GET", "/api/saves/restore-status", {
        cookie: gm,
      });
      if (r.status === 200 && r.body.state !== "restoring") return r.body;
    } catch {
      /* o servidor está reiniciando */
    }
  }
  throw new Error("a restauração não terminou");
}

describe("lista de saves", () => {
  it("só o mestre vê e junta manuais, automáticos e 'Antes de restaurar'", async () => {
    expect((await api(server, "GET", "/api/saves", { cookie: rita })).status).toBe(403);
    expect((await api(server, "GET", "/api/saves")).status).toBe(401);
    expect((await api<SavesList>(server, "GET", "/api/saves", { cookie: gm })).body.saves).toEqual(
      [],
    );

    await api(server, "POST", "/api/backup", { cookie: gm });
    const auto = path.join(config.backupDir, "auto");
    fs.mkdirSync(auto, { recursive: true });
    fs.writeFileSync(path.join(auto, "salandra-auto-2026-11-30-213000.zip"), "x");
    fs.writeFileSync(path.join(auto, "salandra-antes-restaurar-2026-11-30-215200.zip"), "x");
    fs.writeFileSync(path.join(auto, "estranho.txt"), "x");

    const { saves } = (await api<SavesList>(server, "GET", "/api/saves", { cookie: gm })).body;
    expect(saves.map((s) => [s.kind, s.origin]).sort()).toEqual([
      ["auto", "auto"],
      ["auto", "before-restore"],
      ["manual", "manual"],
    ]);
    // Mais novo primeiro.
    const times = saves.map((s) => Date.parse(s.at));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it("ids que não estão na lista (ou tentam sair da pasta) não viram arquivo", () => {
    expect(savePath(config.backupDir, "m:../data/vtt.db")).toBeNull();
    expect(savePath(config.backupDir, "m:nao-existe.zip")).toBeNull();
    expect(savePath(config.backupDir, "x:qualquer.zip")).toBeNull();
    expect(listSaves(path.join(tmp, "vazio"))).toEqual([]);
  });
});

describe("restaurar", () => {
  it("só o mestre restaura e id desconhecido dá 404", async () => {
    expect((await api(server, "POST", "/api/saves/m:x.zip/restore", { cookie: rita })).status).toBe(
      403,
    );
    expect((await api(server, "POST", "/api/saves/m:x.zip/restore", { cookie: gm })).status).toBe(
      404,
    );
  });

  it("save quebrado é recusado sem derrubar ninguém", async () => {
    fs.mkdirSync(config.backupDir, { recursive: true });
    fs.writeFileSync(path.join(config.backupDir, "salandra-backup-ruim.zip"), "isso não é um zip");
    const reply = await api<{ error: string }>(
      server,
      "POST",
      "/api/saves/m:salandra-backup-ruim.zip/restore",
      {
        cookie: gm,
      },
    );
    expect(reply.status).toBe(422);
    expect(reply.body.error).toMatch(/inválido|corrompido/);
    expect((await api(server, "GET", "/api/health")).status).toBe(200);
  });

  it("volta ao save, avisa e desconecta os jogadores e guarda o estado de antes", async () => {
    await api(server, "POST", "/api/scenes", {
      cookie: gm,
      body: { name: "Antes", metersPerSquare: 2, imageId: null },
    }).catch(() => undefined);
    const before = (await scenes()).map((s) => s.name);
    await api(server, "POST", "/api/backup", { cookie: gm });
    const saved = (await api<SavesList>(server, "GET", "/api/saves", { cookie: gm })).body.saves;
    expect(saved).toHaveLength(1);

    // Depois do save entra uma cena nova: a restauração tem de fazê-la sumir.
    await api(server, "POST", "/api/scenes", {
      cookie: gm,
      body: { name: "Depois", metersPerSquare: 2, imageId: null },
    });
    expect((await scenes()).map((s) => s.name)).toContain("Depois");

    const playerClient: Client = connect(server.url, {
      transports: ["websocket"],
      extraHeaders: { cookie: rita },
      reconnection: false,
    });
    clients.push(playerClient);
    await new Promise<void>((resolve) => playerClient.once("state:snapshot", () => resolve()));
    const warned = new Promise<boolean>((resolve) => {
      playerClient.once("table:restoring", () => resolve(true));
      setTimeout(() => resolve(false), 3000);
    });
    const dropped = new Promise<string>((resolve) => playerClient.once("disconnect", resolve));

    const started = await api<RestoreStarted>(
      server,
      "POST",
      `/api/saves/${encodeURIComponent(saved[0]!.id)}/restore`,
      {
        cookie: gm,
      },
    );
    expect(started.status).toBe(202);
    expect(started.body.before.origin).toBe("before-restore");
    expect(started.body.before.kind).toBe("auto");
    expect(await warned).toBe(true);
    expect(await dropped).toBe("io server disconnect");

    const status = await waitStatus();
    expect(status.state).toBe("done");
    expect(status.restoreId).toBe(started.body.restoreId);
    expect((await scenes()).map((s) => s.name)).toEqual(before);

    // O estado de antes continua na lista, como automático.
    const after = (await api<SavesList>(server, "GET", "/api/saves", { cookie: gm })).body.saves;
    expect(after.some((s: SaveEntry) => s.id === started.body.before.id)).toBe(true);
    // O app voltou e aceita jogadores de novo.
    expect((await api(server, "GET", "/api/health")).status).toBe(200);
  }, 30000);

  it("banco corrompido no save: erro explicado e a mesa volta como estava", async () => {
    await api(server, "POST", "/api/scenes", {
      cookie: gm,
      body: { name: "Fica", metersPerSquare: 2, imageId: null },
    });
    const manifest = {
      app: "salandra-cyberpunk",
      createdAt: new Date().toISOString(),
      migrations: [],
      uploads: 0,
    };
    fs.mkdirSync(config.backupDir, { recursive: true });
    fs.writeFileSync(
      path.join(config.backupDir, "salandra-backup-quebrado.zip"),
      zipSync({
        "manifest.json": new TextEncoder().encode(JSON.stringify(manifest)),
        "vtt.db": new TextEncoder().encode("não sou um banco sqlite, só texto solto".repeat(20)),
      }),
    );
    const started = await api<RestoreStarted>(
      server,
      "POST",
      "/api/saves/m:salandra-backup-quebrado.zip/restore",
      {
        cookie: gm,
      },
    );
    expect(started.status).toBe(202);
    const status = await waitStatus();
    expect(status.state).toBe("error");
    expect(status.error).toMatch(/banco/);
    expect((await scenes()).map((s) => s.name)).toContain("Fica");
    expect((await api(server, "GET", "/api/health")).status).toBe(200);
  }, 30000);

  it("sem permissão para gravar o save de segurança, nada é restaurado", async () => {
    await api(server, "POST", "/api/backup", { cookie: gm });
    const [saved] = (await api<SavesList>(server, "GET", "/api/saves", { cookie: gm })).body.saves;
    // Um arquivo no lugar da pasta auto/ faz o save de segurança falhar.
    fs.writeFileSync(path.join(config.backupDir, "auto"), "arquivo, não pasta");
    const reply = await api(server, "POST", `/api/saves/${encodeURIComponent(saved!.id)}/restore`, {
      cookie: gm,
    });
    expect(reply.status).toBe(500);
    // A mesa não ficou travada.
    expect((await api(server, "GET", "/api/health")).status).toBe(200);
    expect((await api(server, "GET", "/api/scenes", { cookie: gm })).status).toBe(200);
  });
});
