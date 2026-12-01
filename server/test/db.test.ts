import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, runMigrations } from "../src/db.js";
import Database from "better-sqlite3";

const tmpDirs: string[] = [];
function tmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vtt-test-"));
  tmpDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("migrações", () => {
  it("cria o banco e aplica a migração inicial", () => {
    const db = openDatabase(path.join(tmp(), "data"));
    const meta = db.prepare("SELECT value FROM meta WHERE key = 'created_at'").get();
    expect(meta).toBeDefined();
    db.close();
  });

  it("não reaplica migrações já feitas", () => {
    const dir = tmp();
    const migrations = path.join(dir, "migrations");
    fs.mkdirSync(migrations);
    fs.writeFileSync(path.join(migrations, "001_a.sql"), "CREATE TABLE a (id INTEGER);");
    const db = new Database(":memory:");
    expect(runMigrations(db, migrations)).toEqual(["001_a.sql"]);
    expect(runMigrations(db, migrations)).toEqual([]);

    fs.writeFileSync(path.join(migrations, "002_b.sql"), "CREATE TABLE b (id INTEGER);");
    expect(runMigrations(db, migrations)).toEqual(["002_b.sql"]);
    db.close();
  });

  it("desfaz a migração inteira se o SQL falhar", () => {
    const dir = tmp();
    fs.writeFileSync(
      path.join(dir, "001_ruim.sql"),
      "CREATE TABLE c (id INTEGER); INSERT INTO nao_existe VALUES (1);",
    );
    const db = new Database(":memory:");
    expect(() => runMigrations(db, dir)).toThrow();
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE name = 'c'").all();
    expect(tables).toHaveLength(0);
    db.close();
  });
  it("prancha 48: cenas no padrão antigo vão para 0,25 e tokens vermelhos para o laranja", () => {
    const all = path.resolve(import.meta.dirname, "..", "migrations");
    const dir = tmp();
    const copy = (keep: (name: string) => boolean) => {
      for (const name of fs.readdirSync(all).filter(keep)) {
        fs.copyFileSync(path.join(all, name), path.join(dir, name));
      }
    };
    const db = new Database(":memory:");
    copy((name) => name < "018");
    runMigrations(db, dir);
    for (const blur of [0, 0.5, 1, 2]) {
      db.prepare("INSERT INTO scenes (name, fog_blur) VALUES (?, ?)").run(`cena ${blur}`, blur);
    }
    for (const color of ["#E8453C", "#e8453c", "#22e5ff"]) {
      db.prepare("INSERT INTO tokens (scene_id, name, x, y, color) VALUES (1, 't', 0, 0, ?)").run(
        color,
      );
    }
    copy((name) => name >= "018");
    expect(runMigrations(db, dir)).toEqual(["018_fog_blur_fora.sql", "019_token_sem_vermelho.sql"]);
    const blurs = db.prepare("SELECT fog_blur FROM scenes ORDER BY id").pluck().all();
    expect(blurs).toEqual([0, 0.25, 1, 2]);
    const colors = db.prepare("SELECT color FROM tokens ORDER BY id").pluck().all();
    expect(colors).toEqual(["#ff7a59", "#ff7a59", "#22e5ff"]);
    db.close();
  });
});
