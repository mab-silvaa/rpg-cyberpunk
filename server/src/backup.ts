import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { unzipSync, zipSync, type Zippable } from "fflate";
import Database from "better-sqlite3";
import { runMigrations } from "./db.js";

const APP_ID = "salandra-cyberpunk";
const LAST_BACKUP_FILE = "last-backup.json";

export interface BackupManifest {
  app: string;
  createdAt: string;
  migrations: string[];
  uploads: number;
}

export interface BackupResult {
  file: string;
  uploads: number;
  bytes: number;
}

/** Confere se dá para gravar em dir (criando a pasta se preciso). Devolve a mensagem do problema, ou null se está tudo certo. */
export function backupDirProblem(dir: string): string | null {
  const probe = path.join(dir, `.teste-${process.pid}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(probe, "ok");
    fs.rmSync(probe, { force: true });
    return null;
  } catch (err) {
    return backupErrorMessage(err, dir);
  }
}

/** Traduz o erro de gravação do backup para algo que o mestre entende e sabe corrigir. */
export function backupErrorMessage(err: unknown, dir?: string): string {
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  const where = dir ? ` (${dir})` : "";
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") {
    return `O app não tem permissão para gravar na pasta de backups${where}. Veja o README: "Salvar dá erro de permissão".`;
  }
  if (code === "ENOSPC") return "O disco do computador está cheio. Libere espaço e tente de novo.";
  return "Não consegui salvar agora. Tente de novo ou rode npm run backup";
}

export function stamp(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

/** Nome de arquivo seguro para uma entrada de uploads (sem pastas, sem pontos iniciais). */
export function isSafeUploadName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) && !name.includes("..");
}

/** Gera um .zip com uma cópia consistente do banco e a pasta uploads/. */
export async function createBackup(
  dataDir: string,
  outDir: string,
  now = new Date(),
  options: { prefix?: string; record?: boolean } = {},
): Promise<BackupResult> {
  const dbPath = path.join(dataDir, "vtt.db");
  if (!fs.existsSync(dbPath)) throw new Error(`Banco não encontrado em ${dbPath}`);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "salandra-backup-"));
  try {
    const snapshot = path.join(tmp, "vtt.db");
    const db = new Database(dbPath, { fileMustExist: true });
    let migrations: string[];
    try {
      await db.backup(snapshot);
      migrations = (
        db.prepare("SELECT name FROM schema_migrations ORDER BY name").all() as { name: string }[]
      ).map((r) => r.name);
    } finally {
      db.close();
    }

    const files: Zippable = {};
    files["vtt.db"] = [fs.readFileSync(snapshot), { level: 6 }];
    let uploads = 0;
    const uploadsDir = path.join(dataDir, "uploads");
    if (fs.existsSync(uploadsDir)) {
      for (const entry of fs.readdirSync(uploadsDir, { withFileTypes: true })) {
        if (!entry.isFile() || !isSafeUploadName(entry.name)) continue;
        // Imagens já são comprimidas: guardar sem recomprimir.
        files[`uploads/${entry.name}`] = [
          fs.readFileSync(path.join(uploadsDir, entry.name)),
          { level: 0 },
        ];
        uploads++;
      }
    }
    const manifest: BackupManifest = {
      app: APP_ID,
      createdAt: now.toISOString(),
      migrations,
      uploads,
    };
    files["manifest.json"] = new TextEncoder().encode(JSON.stringify(manifest, null, 2));

    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `${options.prefix ?? "salandra-backup"}-${stamp(now)}.zip`);
    const data = zipSync(files);
    fs.writeFileSync(file, data);
    // Só backups manuais zeram o aviso do painel; o autosave fica no mesmo disco.
    if (options.record !== false) {
      fs.writeFileSync(
        path.join(dataDir, LAST_BACKUP_FILE),
        JSON.stringify({ at: now.toISOString(), file: path.basename(file) }),
      );
    }
    return { file, uploads, bytes: data.length };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Data do último backup feito por `npm run backup`, ou null se nunca houve. */
export function lastBackupAt(dataDir: string): string | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, LAST_BACKUP_FILE), "utf8")) as {
      at?: unknown;
    };
    return typeof raw.at === "string" && !Number.isNaN(Date.parse(raw.at)) ? raw.at : null;
  } catch {
    return null;
  }
}

export interface RestoreResult {
  uploads: number;
  /** Onde ficaram os dados anteriores, se havia algum. */
  previous: string | null;
}

/** Lê o .zip e confere o que dá para conferir sem abrir o banco: manifesto, versão e vtt.db presente. */
export function readBackup(
  zipPath: string,
  migrationsDir: string,
): { entries: Record<string, Uint8Array>; dbBytes: Uint8Array } {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(fs.readFileSync(zipPath)));
  } catch (cause) {
    throw new Error("Arquivo de backup inválido ou corrompido.", { cause });
  }

  const manifestRaw = entries["manifest.json"];
  if (!manifestRaw) throw new Error("Backup sem manifest.json: não é um backup do Salandra.");
  let manifest: BackupManifest;
  try {
    manifest = JSON.parse(new TextDecoder().decode(manifestRaw)) as BackupManifest;
  } catch {
    throw new Error("manifest.json ilegível.");
  }
  if (manifest.app !== APP_ID) throw new Error("Este arquivo não é um backup do Salandra.");

  const known = new Set(fs.readdirSync(migrationsDir).filter((f) => /^\d+_.+\.sql$/.test(f)));
  const unknown = (manifest.migrations ?? []).filter((m) => !known.has(m));
  if (unknown.length > 0) {
    throw new Error(
      `Backup feito por uma versão mais nova (migrações desconhecidas: ${unknown.join(", ")}). Atualize o app antes de restaurar.`,
    );
  }

  const dbBytes = entries["vtt.db"];
  if (!dbBytes) throw new Error("Backup sem vtt.db.");
  return { entries, dbBytes };
}

/** Restaura um backup em dataDir. Dados existentes só são substituídos com force e vão para uma pasta de segurança. */
export function restoreBackup(
  zipPath: string,
  dataDir: string,
  migrationsDir: string,
  options: {
    force?: boolean;
    now?: Date;
    /**
     * Troca só vtt.db e uploads/ dentro do próprio dataDir, sem pasta de segurança ao lado.
     * É o caminho do app rodando (o chamador já guardou o estado atual num save "Antes de restaurar").
     */
    inPlace?: boolean;
  } = {},
): RestoreResult {
  const { entries, dbBytes } = readBackup(zipPath, migrationsDir);

  // Valida o banco numa pasta temporária antes de tocar nos dados atuais.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "salandra-restore-"));
  try {
    const tmpDb = path.join(tmp, "vtt.db");
    fs.writeFileSync(tmpDb, dbBytes);
    const check = new Database(tmpDb);
    try {
      const result = check.pragma("integrity_check", { simple: true });
      if (result !== "ok") throw new Error("O banco do backup está corrompido.");
      runMigrations(check, migrationsDir);
      check.pragma("journal_mode = DELETE");
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("O banco")) throw err;
      throw new Error("O banco do backup não pôde ser lido.", { cause: err });
    } finally {
      check.close();
    }

    const hasData = fs.existsSync(path.join(dataDir, "vtt.db"));
    if (hasData && !options.force) {
      throw new Error(
        "Já existem dados em uso. Use --force para substituí-los (eles serão guardados).",
      );
    }

    fs.mkdirSync(dataDir, { recursive: true });
    if (hasData && options.inPlace) return swapInPlace(entries, tmpDb, dataDir);
    let previous: string | null = null;
    if (hasData) {
      previous = `${dataDir}.before-restore-${stamp(options.now ?? new Date())}`;
      fs.mkdirSync(previous, { recursive: true });
      for (const name of fs.readdirSync(dataDir)) {
        // No Docker os backups ficam em data/backups: não podem sair do lugar na restauração.
        if (name === "backups") continue;
        fs.renameSync(path.join(dataDir, name), path.join(previous, name));
      }
    }

    fs.copyFileSync(tmpDb, path.join(dataDir, "vtt.db"));
    let uploads = 0;
    const uploadsDir = path.join(dataDir, "uploads");
    fs.mkdirSync(uploadsDir, { recursive: true });
    for (const [name, bytes] of Object.entries(entries)) {
      const match = /^uploads\/([^/\\]+)$/.exec(name);
      if (!match || !isSafeUploadName(match[1]!)) continue;
      fs.writeFileSync(path.join(uploadsDir, match[1]!), bytes);
      uploads++;
    }
    // A chave de sessão não faz parte do backup; segue a que já existia.
    if (previous) {
      for (const keep of ["session-secret"]) {
        const src = path.join(previous, keep);
        if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dataDir, keep));
      }
    }
    return { uploads, previous };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Grava as imagens do backup numa pasta ao lado e troca banco e uploads/ por renomeação (sem janela com a pasta pela metade). */
function swapInPlace(
  entries: Record<string, Uint8Array>,
  newDb: string,
  dataDir: string,
): RestoreResult {
  const stage = path.join(dataDir, "uploads.restoring");
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  let uploads = 0;
  for (const [name, bytes] of Object.entries(entries)) {
    const match = /^uploads\/([^/\\]+)$/.exec(name);
    if (!match || !isSafeUploadName(match[1]!)) continue;
    fs.writeFileSync(path.join(stage, match[1]!), bytes);
    uploads++;
  }
  fs.copyFileSync(newDb, path.join(dataDir, "vtt.db.restoring"));

  const dbPath = path.join(dataDir, "vtt.db");
  const uploadsPath = path.join(dataDir, "uploads");
  // O banco antigo não pode deixar WAL/SHM para trás: eles valeriam para o arquivo novo.
  for (const f of ["vtt.db-wal", "vtt.db-shm"]) fs.rmSync(path.join(dataDir, f), { force: true });
  fs.renameSync(path.join(dataDir, "vtt.db.restoring"), dbPath);
  fs.rmSync(`${uploadsPath}.old`, { recursive: true, force: true });
  if (fs.existsSync(uploadsPath)) fs.renameSync(uploadsPath, `${uploadsPath}.old`);
  fs.renameSync(stage, uploadsPath);
  fs.rmSync(`${uploadsPath}.old`, { recursive: true, force: true });
  return { uploads, previous: null };
}

/** Sem DATA_DIR, usa data/ (Docker) se já tiver banco; senão data-dev/ (desenvolvimento). */
export function cliDataDir(env: NodeJS.ProcessEnv, root: string): string {
  if (env.DATA_DIR) return path.resolve(env.DATA_DIR);
  const docker = path.join(root, "data");
  return fs.existsSync(path.join(docker, "vtt.db")) ? docker : path.join(root, "data-dev");
}
