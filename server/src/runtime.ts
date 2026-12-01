import type { AddressInfo } from "node:net";
import type { SaveEntry } from "@vtt/shared";
import { createApp, type AppContext } from "./app.js";
import { startAutosave, type Autosave } from "./autosave.js";
import { restoreBackup } from "./backup.js";
import type { Config } from "./config.js";
import { defaultMigrationsDir, openDatabase } from "./db.js";
import { writeRestoreStatus } from "./saves.js";
import type Database from "better-sqlite3";

export interface Runtime {
  ctx: () => AppContext;
  listen: (port: number, host?: string) => Promise<void>;
  /** Para tudo: autosave final, servidor e banco. */
  stop: () => Promise<void>;
}

/**
 * Sobe banco, app e autosave e sabe reiniciar tudo com um save restaurado (prancha 47).
 * Reiniciar em vez de trocar os dados por baixo do app garante que nada fique em cache com o estado antigo.
 */
export function startRuntime(
  config: Config,
  log: (message: string) => void = (m) => console.log(m),
): Runtime {
  let db: Database.Database;
  let ctx: AppContext;
  let autosave: Autosave;
  let listening: { port: number; host?: string } | null = null;

  const boot = (): void => {
    db = openDatabase(config.dataDir);
    ctx = createApp(config, db, { restoreSave: (zip, id, entry) => void restart(zip, id, entry) });
    autosave = startAutosave({
      dataDir: config.dataDir,
      backupDir: config.backupDir,
      intervalMin: config.autosaveIntervalMin,
      keep: config.autosaveKeep,
      log,
    });
  };

  const listen = (port: number, host?: string): Promise<void> => {
    return new Promise((resolve) => {
      const done = (): void => {
        // Porta 0 (testes) vira a porta sorteada, para o reinício voltar ao mesmo lugar.
        listening = { port: (ctx.httpServer.address() as AddressInfo).port, host };
        resolve();
      };
      if (host) ctx.httpServer.listen(port, host, done);
      else ctx.httpServer.listen(port, done);
    });
  };

  async function restart(zipPath: string, restoreId: string, entry: SaveEntry): Promise<void> {
    log(`Restaurando o save ${entry.id}...`);
    autosave.stop();
    await ctx.close();
    db.close();
    try {
      restoreBackup(zipPath, config.dataDir, defaultMigrationsDir, { force: true, inPlace: true });
      writeRestoreStatus(config.dataDir, { state: "done", restoreId, save: entry });
      log("Save restaurado.");
    } catch (err) {
      // Nada foi trocado antes da validação: a mesa volta como estava.
      writeRestoreStatus(config.dataDir, {
        state: "error",
        restoreId,
        save: entry,
        error: (err as Error).message,
      });
      log(`Restauração falhou: ${(err as Error).message}`);
    }
    boot();
    if (listening) await listen(listening.port, listening.host);
  }

  boot();
  return {
    ctx: () => ctx,
    listen,
    stop: async () => {
      autosave.stop();
      await ctx.close();
      await autosave.runNow();
      db.close();
    },
  };
}
