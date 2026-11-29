import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { restoreBackup, stamp } from "./backup.js";

export interface RecoveryResult {
  status: "fresh" | "ok" | "recovered";
  /** Backup usado na recuperação. */
  restoredFrom?: string;
  /** Pasta onde ficou o banco danificado. */
  quarantine?: string;
}

const DB_FILES = ["vtt.db", "vtt.db-wal", "vtt.db-shm"];

/** Abre o banco (o SQLite reaplica o WAL sozinho) e confere a integridade. */
function isHealthy(dbPath: string): boolean {
  let db: Database.Database | undefined;
  try {
    db = new Database(dbPath, { fileMustExist: true });
    return db.pragma("integrity_check", { simple: true }) === "ok";
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

function listZips(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".zip"))
    .map((f) => path.join(dir, f));
}

/** Backups candidatos (autosave e manuais), do mais novo para o mais antigo. */
export function backupCandidates(backupDir: string): string[] {
  return [...listZips(path.join(backupDir, "auto")), ...listZips(backupDir)]
    .map((file) => ({ file, mtime: fs.statSync(file).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
    .map((c) => c.file);
}

/**
 * Roda antes de abrir o banco. Se o banco estiver danificado (ex.: queda de energia),
 * guarda o arquivo ruim em corrupted-DATA/ dentro de dataDir e restaura o backup mais novo que funcionar.
 * Sem nenhum backup utilizável, não mexe em nada e lança erro, em vez de subir um banco vazio.
 */
export function recoverIfNeeded(
  dataDir: string,
  backupDir: string,
  migrationsDir: string,
  now = new Date(),
): RecoveryResult {
  const dbPath = path.join(dataDir, "vtt.db");
  if (!fs.existsSync(dbPath)) return { status: "fresh" };
  if (isHealthy(dbPath)) return { status: "ok" };

  const quarantine = path.join(dataDir, `corrupted-${stamp(now)}`);
  fs.mkdirSync(quarantine, { recursive: true });
  const moved: string[] = [];
  for (const name of DB_FILES) {
    const src = path.join(dataDir, name);
    if (fs.existsSync(src)) {
      fs.renameSync(src, path.join(quarantine, name));
      moved.push(name);
    }
  }

  for (const candidate of backupCandidates(backupDir)) {
    try {
      restoreBackup(candidate, dataDir, migrationsDir);
      return { status: "recovered", restoredFrom: candidate, quarantine };
    } catch {
      // Backup inválido: tenta o próximo mais antigo.
    }
  }

  for (const name of moved) fs.renameSync(path.join(quarantine, name), path.join(dataDir, name));
  fs.rmSync(quarantine, { recursive: true, force: true });
  throw new Error(
    `O banco em ${dbPath} está danificado e nenhum backup utilizável foi encontrado em ${backupDir}. Nada foi alterado.`,
  );
}
