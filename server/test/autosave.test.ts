import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startAutosave, rotateAutosaves } from "../src/autosave.js";
import { createBackup } from "../src/backup.js";
import { openDatabase } from "../src/db.js";
import { recoverIfNeeded } from "../src/recovery.js";

const migrations = path.resolve(import.meta.dirname, "..", "migrations");
let tmp: string;
let dataDir: string;
let backupDir: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "as-test-"));
  dataDir = path.join(tmp, "data");
  backupDir = path.join(tmp, "backups");
  const db = openDatabase(dataDir);
  db.prepare("INSERT INTO users (name, name_key) VALUES ('Ana', 'ana')").run();
  db.close();
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("autosave", () => {
  it("só salva quando algo mudou e mantém os N mais recentes", async () => {
    const auto = startAutosave({ dataDir, backupDir, intervalMin: 60, keep: 2 });
    const first = await auto.runNow();
    expect(first).not.toBeNull();
    expect(await auto.runNow()).toBeNull();
    for (let i = 0; i < 3; i++) {
      const db = openDatabase(dataDir);
      db.prepare("INSERT INTO users (name, name_key) VALUES (?, ?)").run(`P${i}`, `p${i}`);
      db.close();
      await new Promise((r) => setTimeout(r, 1100));
      await auto.runNow();
    }
    auto.stop();
    expect(fs.readdirSync(path.join(backupDir, "auto"))).toHaveLength(2);
  }, 15000);

  it("não toca em backups manuais ao rotacionar", () => {
    const dir = path.join(backupDir, "auto");
    fs.mkdirSync(dir, { recursive: true });
    for (const n of ["a", "b", "c"]) fs.writeFileSync(path.join(dir, `salandra-auto-${n}.zip`), "");
    fs.writeFileSync(path.join(dir, "salandra-backup-x.zip"), "");
    expect(rotateAutosaves(dir, 1)).toEqual(["salandra-auto-a.zip", "salandra-auto-b.zip"]);
    expect(fs.existsSync(path.join(dir, "salandra-backup-x.zip"))).toBe(true);
  });
});

describe("recuperação ao subir", () => {
  it("banco íntegro e pasta vazia não mudam nada", () => {
    expect(recoverIfNeeded(dataDir, backupDir, migrations).status).toBe("ok");
    expect(recoverIfNeeded(path.join(tmp, "novo"), backupDir, migrations).status).toBe("fresh");
  });

  it("restaura o último backup quando o banco está corrompido", async () => {
    await createBackup(dataDir, path.join(backupDir, "auto"), new Date(), {
      prefix: "salandra-auto",
      record: false,
    });
    fs.writeFileSync(path.join(dataDir, "vtt.db"), Buffer.alloc(4096, 7));
    fs.rmSync(path.join(dataDir, "vtt.db-wal"), { force: true });
    fs.rmSync(path.join(dataDir, "vtt.db-shm"), { force: true });
    const result = recoverIfNeeded(dataDir, backupDir, migrations);
    expect(result.status).toBe("recovered");
    expect(fs.existsSync(path.join(result.quarantine!, "vtt.db"))).toBe(true);
    const db = openDatabase(dataDir);
    expect(db.prepare("SELECT name FROM users").all()).toEqual([{ name: "Ana" }]);
    db.close();
  });

  it("sem backup utilizável, não altera nada e avisa", () => {
    fs.writeFileSync(path.join(dataDir, "vtt.db"), Buffer.alloc(4096, 7));
    expect(() => recoverIfNeeded(dataDir, backupDir, migrations)).toThrow(/nenhum backup/);
    expect(fs.readFileSync(path.join(dataDir, "vtt.db")).length).toBe(4096);
    expect(fs.readdirSync(dataDir).some((f) => f.startsWith("corrupted"))).toBe(false);
  });
});
