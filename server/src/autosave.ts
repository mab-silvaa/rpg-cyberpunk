import fs from "node:fs";
import path from "node:path";
import { createBackup } from "./backup.js";

const AUTO_PREFIX = "salandra-auto";
const AUTO_PATTERN = /^salandra-auto-.*\.zip$/;

export interface AutosaveOptions {
  dataDir: string;
  /** Pasta onde os backups manuais ficam; o autosave usa a subpasta auto/. */
  backupDir: string;
  /** Intervalo em minutos. 0 desativa o autosave. */
  intervalMin: number;
  /** Quantos autosaves manter; os mais antigos são apagados. */
  keep: number;
  log?: (message: string) => void;
}

export interface Autosave {
  /** Faz um autosave agora, se algo mudou desde o último. Retorna o arquivo criado ou null. */
  runNow(): Promise<string | null>;
  stop(): void;
}

export function autoDir(backupDir: string): string {
  return path.join(backupDir, "auto");
}

/** Mantém só os `keep` autosaves mais recentes (o nome carrega a data, então ordem alfabética = ordem de tempo). */
export function rotateAutosaves(dir: string, keep: number): string[] {
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((f) => AUTO_PATTERN.test(f))
    .sort();
  const remove = files.slice(0, Math.max(0, files.length - Math.max(1, keep)));
  for (const f of remove) fs.rmSync(path.join(dir, f), { force: true });
  return remove;
}

/** Muda quando banco, log WAL ou a pasta de imagens mudam. */
function fingerprint(dataDir: string): string {
  const parts = ["vtt.db", "vtt.db-wal", "uploads"].map((name) => {
    try {
      const st = fs.statSync(path.join(dataDir, name));
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return "-";
    }
  });
  return parts.join("|");
}

export function startAutosave(options: AutosaveOptions): Autosave {
  const log = options.log ?? (() => {});
  const dir = autoDir(options.backupDir);
  let last: string | null = null;
  let running: Promise<string | null> | null = null;

  async function run(): Promise<string | null> {
    const before = fingerprint(options.dataDir);
    if (before === last) return null;
    try {
      const result = await createBackup(options.dataDir, dir, new Date(), {
        prefix: AUTO_PREFIX,
        record: false,
      });
      last = before;
      const removed = rotateAutosaves(dir, options.keep);
      log(
        `Autosave: ${path.basename(result.file)} (${(result.bytes / 1024 / 1024).toFixed(1)} MB, ${removed.length} antigo(s) removido(s))`,
      );
      return result.file;
    } catch (err) {
      // Um autosave que falha não pode derrubar a mesa.
      log(`Autosave falhou: ${(err as Error).message}`);
      return null;
    }
  }

  function runNow(): Promise<string | null> {
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  }

  const timer =
    options.intervalMin > 0
      ? setInterval(() => void runNow(), options.intervalMin * 60_000)
      : undefined;
  timer?.unref();

  return {
    runNow: () => (options.intervalMin > 0 ? runNow() : Promise.resolve(null)),
    stop: () => clearInterval(timer),
  };
}
