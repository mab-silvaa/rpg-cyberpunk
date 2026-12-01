import fs from "node:fs";
import path from "node:path";
import type { Express, NextFunction, Request, Response } from "express";
import type {
  ApiError,
  RestoreStarted,
  RestoreStatus,
  SaveEntry,
  SaveOrigin,
  SavesList,
} from "@vtt/shared";
import { backupErrorMessage, createBackup, readBackup } from "./backup.js";
import { autoDir } from "./autosave.js";

/* Tela "Saves" do mestre (prancha 47): lista os backups da pasta de backups e restaura um deles. */

const BEFORE_PREFIX = "salandra-antes-restaurar";
const BEFORE_PATTERN = /^salandra-antes-restaurar-.*\.zip$/;
const AUTO_PATTERN = /^salandra-auto-.*\.zip$/;
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/;
/** Quantos "Antes de restaurar" ficam guardados (o autosave não os apaga). */
const BEFORE_KEEP = 10;
const STATUS_FILE = "restore-status.json";

const originOf = (file: string): SaveOrigin =>
  BEFORE_PATTERN.test(file) ? "before-restore" : AUTO_PATTERN.test(file) ? "auto" : "manual";

/** O id leva a pasta de origem junto ("m:" = pasta de backups, "a:" = auto/), então nunca é um caminho. */
const idOf = (inAuto: boolean, file: string): string => `${inAuto ? "a" : "m"}:${file}`;

function scan(dir: string, inAuto: boolean): SaveEntry[] {
  let files: string[];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const found: SaveEntry[] = [];
  for (const file of files) {
    if (!SAFE_NAME.test(file)) continue;
    let st: fs.Stats;
    try {
      st = fs.statSync(path.join(dir, file));
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    const origin = originOf(file);
    found.push({
      id: idOf(inAuto, file),
      kind: origin === "manual" ? "manual" : "auto",
      origin,
      at: new Date(st.mtimeMs).toISOString(),
      bytes: st.size,
    });
  }
  return found;
}

/** Todos os saves, do mais novo para o mais antigo. */
export function listSaves(backupDir: string): SaveEntry[] {
  return [...scan(backupDir, false), ...scan(autoDir(backupDir), true)].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id),
  );
}

/** Caminho do arquivo de um id da lista, ou null se o id não existe. */
export function savePath(backupDir: string, id: string): string | null {
  const match = /^([ma]):(.+)$/.exec(id);
  if (!match || !SAFE_NAME.test(match[2]!)) return null;
  const dir = match[1] === "a" ? autoDir(backupDir) : backupDir;
  const file = path.join(dir, match[2]!);
  return fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}

/** Mantém só os BEFORE_KEEP "Antes de restaurar" mais novos. */
function rotateBefore(dir: string): void {
  if (!fs.existsSync(dir)) return;
  const files = fs
    .readdirSync(dir)
    .filter((f) => BEFORE_PATTERN.test(f))
    .sort();
  for (const f of files.slice(0, Math.max(0, files.length - BEFORE_KEEP))) {
    fs.rmSync(path.join(dir, f), { force: true });
  }
}

export const readRestoreStatus = (dataDir: string): RestoreStatus => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dataDir, STATUS_FILE), "utf8")) as RestoreStatus;
  } catch {
    return { state: "idle" };
  }
};

export const writeRestoreStatus = (dataDir: string, status: RestoreStatus): void => {
  try {
    fs.writeFileSync(path.join(dataDir, STATUS_FILE), JSON.stringify(status));
  } catch {
    /* sem gravar o estado, o cliente cai no tempo limite e avisa */
  }
};

/** Estado compartilhado entre as rotas e o restante do app durante uma restauração. */
export class RestoreGate {
  restoring = false;
}

const fail = (res: Response, status: number, error: string): void => {
  const body: ApiError = { error };
  res.status(status).json(body);
};

export interface SaveRoutesDeps {
  app: Express;
  dataDir: string;
  backupDir: string;
  migrationsDir: string;
  gate: RestoreGate;
  requireGm: (req: Request, res: Response, next: NextFunction) => void;
  /** Avisa e desconecta os jogadores. */
  kickPlayers: () => Promise<void>;
  /** Reinicia o app com o save restaurado; roda depois que a resposta foi enviada. */
  restart: (zipPath: string, restoreId: string, entry: SaveEntry) => void;
  /** Falso quando o app não sabe se reiniciar: aí "Restaurar" responde 501. */
  enabled: boolean;
}

export function registerSaveRoutes(deps: SaveRoutesDeps): void {
  const { app, dataDir, backupDir, migrationsDir, gate, requireGm } = deps;

  app.get("/api/saves", requireGm, (_req, res) => {
    const body: SavesList = { saves: listSaves(backupDir) };
    res.json(body);
  });

  app.get("/api/saves/restore-status", requireGm, (_req, res) => {
    res.json(readRestoreStatus(dataDir));
  });

  app.post("/api/saves/:id/restore", requireGm, async (req, res) => {
    if (!deps.enabled) return fail(res, 501, "Restaurar pela tela não está disponível aqui.");
    if (gate.restoring) return fail(res, 409, "Já tem uma restauração em andamento.");
    const id = String(req.params.id);
    const entry = listSaves(backupDir).find((s) => s.id === id);
    const file = entry ? savePath(backupDir, id) : null;
    if (!entry || !file) return fail(res, 404, "Esse save não existe mais. Atualize a lista.");

    // Confere o arquivo antes de derrubar os jogadores: save quebrado não derruba ninguém.
    try {
      readBackup(file, migrationsDir);
    } catch (err) {
      return fail(res, 422, (err as Error).message);
    }

    gate.restoring = true;
    const restoreId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    writeRestoreStatus(dataDir, { state: "restoring", restoreId, save: entry });
    await deps.kickPlayers();
    try {
      const dir = autoDir(backupDir);
      const result = await createBackup(dataDir, dir, new Date(), {
        prefix: BEFORE_PREFIX,
        record: false,
      });
      rotateBefore(dir);
      const before = listSaves(backupDir).find(
        (s) => s.id === idOf(true, path.basename(result.file)),
      );
      const body: RestoreStarted = { restoreId, before: before! };
      res.status(202).json(body);
      // Só depois da resposta: o reinício derruba a conexão que a trouxe.
      res.once("finish", () => setImmediate(() => deps.restart(file, restoreId, entry)));
    } catch (err) {
      // Sem o save de segurança nada é restaurado: a mesa continua como estava.
      gate.restoring = false;
      writeRestoreStatus(dataDir, {
        state: "error",
        restoreId,
        save: entry,
        error: backupErrorMessage(err, backupDir),
      });
      console.error(`Restaurar falhou ao guardar o estado atual: ${(err as Error).message}`);
      fail(res, 500, backupErrorMessage(err, backupDir));
    }
  });
}
