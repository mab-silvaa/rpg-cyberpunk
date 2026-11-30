import { createApp } from "./app.js";
import { backupDirProblem } from "./backup.js";
import { startAutosave } from "./autosave.js";
import { loadConfig } from "./config.js";
import { defaultMigrationsDir, openDatabase } from "./db.js";
import { recoverIfNeeded } from "./recovery.js";

const config = loadConfig();

// Depois de uma queda de energia, confere o banco e, se preciso, volta ao último backup bom.
try {
  const recovery = recoverIfNeeded(config.dataDir, config.backupDir, defaultMigrationsDir);
  if (recovery.status === "recovered") {
    console.warn(
      `O banco estava danificado e foi restaurado de ${recovery.restoredFrom}. O arquivo ruim ficou em ${recovery.quarantine}.`,
    );
  }
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

const db = openDatabase(config.dataDir);
const { httpServer, close } = createApp(config, db);
const autosave = startAutosave({
  dataDir: config.dataDir,
  backupDir: config.backupDir,
  intervalMin: config.autosaveIntervalMin,
  keep: config.autosaveKeep,
  log: (m) => console.log(m),
});
// Pasta de backups sem permissão faz o "Salvar" e o autosave falharem; avisa já na partida.
const backupProblem = backupDirProblem(config.backupDir);
if (backupProblem) console.warn(`ATENÇÃO: ${backupProblem}`);
if (!config.gmPassword) {
  console.warn("GM_PASSWORD não definida: o login de mestre está desativado. Rode npm run setup.");
}

httpServer.listen(config.port, () => {
  console.log(`VTT ouvindo em http://localhost:${config.port} (dados em ${config.dataDir})`);
  if (config.autosaveIntervalMin > 0) {
    console.log(
      `Autosave a cada ${config.autosaveIntervalMin} min em ${config.backupDir}/auto (mantém ${config.autosaveKeep})`,
    );
  }
});

function shutdown(): void {
  autosave.stop();
  void close()
    .then(() => autosave.runNow())
    .then(() => {
      db.close();
      process.exit(0);
    });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
