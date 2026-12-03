// Teste ponta a ponta: sobe o servidor compilado e usa dois navegadores reais (mestre e jogador).
// Uso: npm run build && npm run e2e   (CHROMIUM_PATH aponta para um Chrome/Chromium, se necessário)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { chromium } from "playwright";
import { io } from "socket.io-client";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = process.env.E2E_PORT ?? "3199";
const BASE = `http://127.0.0.1:${PORT}`;
const shots = process.env.E2E_SHOTS;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "salandra-e2e-"));

let step = 0;
const log = (msg) => console.log(`${String(++step).padStart(2, "0")}. ${msg}`);
function check(cond, msg) {
  if (!cond) throw new Error(`Falhou: ${msg}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** PNG sólido, sem arquivo de imagem no repositório. */
function makePng(width, height) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 90)]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const server = spawn("node", ["server/dist/index.js"], {
  cwd: root,
  env: { ...process.env, PORT, DATA_DIR: dataDir, GM_PASSWORD: "e2e-pw", SESSION_SECRET: "e2e" },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));

async function waitHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {
      /* ainda subindo */
    }
    await sleep(250);
  }
  throw new Error("Servidor não respondeu ao health check");
}

/** Cliente de socket usando a sessão (cookie) de um contexto do navegador. */
async function socketFor(context) {
  const cookie = (await context.cookies(BASE)).map((c) => `${c.name}=${c.value}`).join("; ");
  const socket = io(BASE, { extraHeaders: { cookie }, transports: ["websocket"] });
  const events = [];
  socket.onAny((name, ...args) => events.push({ name, args }));
  const snapshot = new Promise((resolve) => socket.once("state:snapshot", resolve));
  await new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return { socket, events, snapshot: await snapshot };
}

async function login(page, name, gmPassword) {
  await page.goto(BASE);
  await page.getByLabel("Seu nome").fill(name);
  if (gmPassword) {
    await page.getByLabel("Sou o mestre").check();
    await page.getByLabel("Senha do mestre").fill(gmPassword);
  }
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("status").filter({ hasText: "conectado" }).waitFor();
}

/** Abre um menu da barra esquerda (popup) e devolve o popup. Se já estiver aberto, só o devolve. */
async function openMenu(page, name) {
  const popup = page.getByRole("dialog", { name, exact: true });
  if ((await popup.count()) === 0) {
    await page
      .locator(".rail")
      .getByRole("button", { name: new RegExp(`^${name}`) })
      .click();
  }
  await popup.waitFor();
  // Aberto atrás de outro? Um clique no título traz para a frente.
  await popup.locator(".popup-name").click();
  return popup;
}

/** Fecha todos os popups da mesa (eles cobrem parte do mapa). */
async function closeMenus(page) {
  const close = page.locator(".popup").getByRole("button", { name: "Fechar", exact: true });
  while ((await close.count()) > 0) await close.first().click();
}

async function api(page, method, url, data) {
  const res = await page.request.fetch(`${BASE}${url}`, { method, data });
  check(res.ok(), `${method} ${url} respondeu ${res.status()}: ${await res.text()}`);
  return res.json();
}

let browser;
try {
  await waitHealth();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const gmCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const playerCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const gm = await gmCtx.newPage();
  const player = await playerCtx.newPage();
  const errors = [];
  for (const page of [gm, player]) page.on("pageerror", (e) => errors.push(e.message));

  log("Mestre e jogador entram pela tela de login");
  await login(gm, "Mestre", "e2e-pw");
  await login(player, "Ana");
  const users = await api(gm, "GET", "/api/users");
  const ana = users.find((u) => u.name === "Ana");
  check(ana, "jogador Ana aparece na lista");
  await openMenu(gm, "Mesa");
  await gm.locator("ul.players li.online", { hasText: "Ana" }).first().waitFor();

  log("Mestre sem backup vê o aviso de backup");
  await openMenu(gm, "Cena");
  await gm.getByText("ainda não fez nenhum backup").waitFor();

  log("Mestre cria cena com mapa enviado e a ativa");
  const upload = await gm.request.post(`${BASE}/api/images`, {
    multipart: { file: { name: "mapa.png", mimeType: "image/png", buffer: makePng(800, 600) } },
  });
  check(upload.status() === 201, `upload respondeu ${upload.status()}`);
  const image = await upload.json();
  const scenes = await api(gm, "POST", "/api/scenes", { name: "Teste", imageId: image.id });
  const scene = scenes.at(-1);
  await api(gm, "POST", `/api/scenes/${scene.id}/activate`);

  log("Mestre cria um token do jogador e um token de inimigo");
  const rex = await api(gm, "POST", "/api/tokens", {
    sceneId: scene.id,
    name: "Rex",
    x: 100,
    y: 100,
    ownerId: ana.id,
  });
  const boss = await api(gm, "POST", "/api/tokens", {
    sceneId: scene.id,
    name: "Chefe",
    x: 400,
    y: 300,
  });

  const g = await socketFor(gmCtx);
  const p = await socketFor(playerCtx);
  check(
    p.snapshot.tokens
      .map((t) => t.name)
      .sort()
      .join() === "Chefe,Rex",
    "jogador vê os dois tokens no início",
  );

  log("Jogador move o próprio token e o mestre recebe; mover o do inimigo é recusado");
  p.socket.emit("token:move", { id: rex.id, x: 250, y: 150, final: true });
  p.socket.emit("token:move", { id: boss.id, x: 10, y: 10, final: true });
  await sleep(600);
  const moved = g.events.find((e) => e.name === "token:move" && e.args[0] === rex.id);
  check(moved && moved.args[1] === 250 && moved.args[2] === 150, "mestre recebeu o movimento");
  check(
    !g.events.some((e) => e.name === "token:move" && e.args[0] === boss.id),
    "inimigo ficou parado",
  );
  const again = await socketFor(playerCtx);
  const rexNow = again.snapshot.tokens.find((t) => t.id === rex.id);
  check(rexNow.x === 250 && rexNow.y === 150, "posição ficou salva no servidor");
  again.socket.close();

  log("Mestre liga o fog e cobre tudo: jogador perde o inimigo, mas mantém o próprio token");
  await api(gm, "PATCH", `/api/scenes/${scene.id}/fog`, { enabled: true });
  await api(gm, "POST", `/api/scenes/${scene.id}/fog/cover-all`);
  await sleep(500);
  const hidden = await socketFor(playerCtx);
  check(
    hidden.snapshot.tokens.map((t) => t.name).join() === "Rex",
    `sob fog o jogador só vê o próprio token (viu: ${hidden.snapshot.tokens.map((t) => t.name)})`,
  );
  hidden.socket.close();

  log("Mestre revela tudo e o inimigo volta para o jogador");
  await api(gm, "POST", `/api/scenes/${scene.id}/fog/reveal-all`);
  await sleep(500);
  const shown = await socketFor(playerCtx);
  check(shown.snapshot.tokens.length === 2, "inimigo voltou a aparecer");
  shown.socket.close();

  log("Jogador dá duplo clique no token de um NPC e vê o cartão ancorado, sem ficha nem HP");
  const mapBox = await player.locator(".map").boundingBox();
  // O mapa de teste (800x600) abre ajustado e centralizado, com zoom máximo de 1,5.
  const fit = Math.min(1.5, mapBox.width / 800, mapBox.height / 600);
  const bossX = mapBox.x + (mapBox.width - 800 * fit) / 2 + boss.x * fit;
  const bossY = mapBox.y + (mapBox.height - 600 * fit) / 2 + boss.y * fit;
  const popover = player.locator(".token-pop");
  // Clique simples só seleciona; o cartão abre com duplo clique.
  await player.mouse.click(bossX, bossY);
  await sleep(300);
  check((await popover.count()) === 0, "clique simples não abre o cartão");
  await player.mouse.dblclick(bossX, bossY);
  await popover.waitFor();
  const popText = await popover.innerText();
  check(popText.toLowerCase().includes("chefe"), `cartão mostra o nome (mostrou: ${popText})`);
  check(!/\d+\s*\/\s*\d+/.test(popText), "cartão do NPC não vaza números de HP");
  if (shots) await player.screenshot({ path: path.join(shots, "e2e-cartao-token.png") });
  await player.keyboard.press("Escape");
  await popover.waitFor({ state: "detached" });

  log("Cursor do jogador aparece para o mestre e o ping aparece para os dois");
  const cx = mapBox.x + mapBox.width / 2;
  const cy = mapBox.y + mapBox.height / 2;
  await player.mouse.move(cx - 60, cy - 40);
  await player.mouse.move(cx - 20, cy);
  await gm.locator(".cursor .ptag").first().waitFor();
  check((await player.locator(".cursor").count()) === 0, "o jogador não vê o próprio cursor");
  // Botão Ping da barra: clicar no mapa abre a roda, mover para cima (Atenção) e soltar envia.
  await player.getByRole("button", { name: /Ping/ }).click();
  await player.mouse.move(cx, cy);
  await player.mouse.down();
  await player.getByRole("group", { name: "Escolher o tipo de ping" }).waitFor();
  await player.mouse.move(cx, cy - 90);
  if (shots) await player.screenshot({ path: path.join(shots, "e2e-roda-ping.png") });
  await player.mouse.up();
  await gm.locator(".ping .ptag").filter({ hasText: "Atenção" }).waitFor();
  await player.locator(".ping .ptag").filter({ hasText: "Atenção" }).waitFor();
  if (shots) await gm.screenshot({ path: path.join(shots, "e2e-ping-mestre.png") });
  // Alt + clique no mapa abre a roda sem o botão; ir para a direita escolhe "Ir para cá".
  await closeMenus(gm);
  const gmBox = await gm.locator(".map").boundingBox();
  const gx = gmBox.x + gmBox.width / 2;
  const gy = gmBox.y + gmBox.height / 2;
  await gm.mouse.move(gx, gy);
  await gm.keyboard.down("Alt");
  await gm.mouse.down();
  await gm.getByRole("group", { name: "Escolher o tipo de ping" }).waitFor();
  await gm.mouse.move(gx + 90, gy - 25);
  await gm.mouse.up();
  await gm.keyboard.up("Alt");
  await player.locator(".ping .ptag").filter({ hasText: "Ir para cá" }).waitFor();

  log("Jogador rola 2d6+3 pela tela e o mestre vê o resultado");
  await openMenu(gm, "Histórico");
  await player.getByLabel("Expressão de dados").fill("2d6+3");
  await player.getByRole("button", { name: "Rolar", exact: true }).click();
  // O cartão novo anima o dado no painel do mestre antes de mostrar o resultado.
  await gm.locator(".roll .roll-die").first().waitFor();
  if (shots) await gm.screenshot({ path: path.join(shots, "e2e-dado-girando.png") });
  await gm.getByLabel("Histórico da mesa").getByText("Ana").first().waitFor();
  await openMenu(player, "Histórico");
  await player.getByLabel("Histórico da mesa").getByText("Ana").first().waitFor();

  log("Rolagem secreta do mestre não aparece para o jogador");
  await gm.getByLabel("Expressão de dados").fill("1d20");
  await gm.getByRole("button", { name: /Rolar em segredo/ }).click();
  await gm.locator(".roll.secret").first().waitFor();
  await sleep(400);
  check((await player.locator(".roll.secret").count()) === 0, "jogador não viu rolagem secreta");

  log("Jogador cria a ficha, edita o nome e o mestre vê a ficha");
  await openMenu(player, "Ficha");
  await player.getByRole("button", { name: "Criar minha própria ficha" }).click();
  await player.getByRole("button", { name: "Abrir ficha" }).click();
  await player.getByRole("textbox", { name: "Nome", exact: true }).fill("Zeta");
  await player.getByText(/salvo/i).first().waitFor();
  await openMenu(gm, "Fichas");
  await gm.locator(".lk-name", { hasText: "Zeta" }).waitFor();

  log("Ficha: arma com perícia escolhida na lista, ROF e notas ficam salvos");
  // O catálogo nasce vazio: o mestre acrescenta as skills do jogo e o jogador escolhe uma.
  await api(gm, "POST", "/api/skills/import-defaults");
  // Skill do livro não se edita: o mestre duplica e descreve a cópia.
  const book = (await api(gm, "GET", "/api/skills")).find((x) => x.name === "Handgun");
  const copy = await api(gm, "POST", `/api/skills/${book.id}/duplicate`);
  await api(gm, "PATCH", `/api/skills/${copy.id}`, { description: "Tiros com pistola." });
  await player.getByRole("combobox", { name: "Escolher uma perícia do catálogo" }).fill("handg");
  await player.getByRole("option", { name: /Handgun \(cópia\)/ }).click();
  await player.getByText("Tiros com pistola.").first().waitFor();
  await player.getByRole("button", { name: "Adicionar perícia", exact: true }).click();
  check(
    (await player.getByRole("button", { name: "Nova arma" }).count()) === 0,
    "armas ficam fora da aba principal da ficha",
  );
  await player.getByRole("tab", { name: "Armas" }).click();
  if (shots) await player.screenshot({ path: path.join(shots, "e2e-ficha-armas.png") });
  await player.getByRole("button", { name: "Nova arma" }).click();
  await player.getByLabel("Perícia da arma").selectOption({ index: 1 });
  await player.getByLabel("ROF").fill("2");
  await player.getByLabel("Notas da arma").fill("Silenciador");
  let weapon;
  for (let i = 0; i < 20 && !weapon; i++) {
    await sleep(300);
    const fresh = await socketFor(gmCtx);
    fresh.socket.close();
    weapon = fresh.snapshot.characters
      .flatMap((c) => c.data.weapons)
      .find((w) => w.notes === "Silenciador" && w.rof === 2);
  }
  check(weapon && weapon.rof === 2 && weapon.skill !== "", "arma salva com perícia, ROF e notas");

  log("Mestre cria uma perícia no catálogo pela tela");
  await openMenu(gm, "Perícias");
  await gm.getByRole("button", { name: "Nova perícia" }).click();
  await gm.getByLabel("Nome da perícia").fill("Hackear drones");
  await gm.getByLabel("O que a perícia faz").fill("Invadir drones de segurança.");
  await gm.getByRole("button", { name: "Criar perícia" }).click();
  await gm.getByText("Perícia salva").waitFor();
  await player.getByRole("tab", { name: "Ficha" }).last().click();
  await player.getByRole("combobox", { name: "Escolher uma perícia do catálogo" }).fill("hackear");
  await player.getByRole("option", { name: /Hackear drones/ }).hover();
  await player.getByText("Invadir drones de segurança.").first().waitFor();

  log("Filtros em grupo: o mestre troca o filtro das fichas");
  await openMenu(gm, "Fichas");
  await gm
    .locator(".lk")
    .getByRole("button", { name: /^Sem dono/ })
    .click();
  check(
    (await gm
      .locator(".lk")
      .getByRole("button", { name: /^Sem dono/ })
      .getAttribute("aria-pressed")) === "true",
    "filtro Sem dono ativo",
  );
  await gm
    .locator(".lk")
    .getByRole("button", { name: /^Todas/ })
    .click();

  log("Vínculo: o mestre solta a ficha, liga de novo, e o jogador recebe os avisos");
  const sheetsNow = async () => {
    const fresh = await socketFor(gmCtx);
    fresh.socket.close();
    return fresh.snapshot.characters;
  };
  const sheet = (await sheetsNow()).find((c) => c.data.handle === "Zeta");
  await gm.locator(".lk-pick", { hasText: "Zeta" }).click();
  await gm
    .getByRole("button", { name: /^Desvincular/ })
    .first()
    .click();
  await gm.getByRole("alertdialog").getByRole("button", { name: "Desvincular" }).click();
  await gm.getByText(/deixou de controlar Zeta/).waitFor();
  await player.getByText(/Você não controla mais a ficha Zeta/).waitFor();
  await player.getByText("Você ainda não tem ficha").waitFor();
  await gm.locator(".lk-pick", { hasText: "Zeta" }).click();
  await gm
    .locator(".lk")
    .getByRole("button", { name: /^Vincular Zeta/ })
    .click();
  await gm.getByText(/agora controla Zeta/).waitFor();
  await player.getByText(/O mestre ligou você à ficha Zeta/).waitFor();
  await player.locator(".popup").getByRole("button", { name: "Abrir ficha" }).click();
  check(
    (await sheetsNow()).find((c) => c.id === sheet.id).ownerId !== null,
    "ficha voltou a ter dono",
  );
  await closeMenus(gm);

  log("Mestre marca o NPC como derrotado e o jogador recebe o token apagado");
  await api(gm, "PATCH", `/api/tokens/${boss.id}`, { defeated: true });
  await sleep(500);
  check(
    p.events.some(
      (e) => e.name === "token:upsert" && e.args[0].id === boss.id && e.args[0].defeated === true,
    ),
    "jogador viu o token derrotado",
  );

  log("Painel do mestre: nota privada nunca chega ao jogador");
  const note = await gm.request.post(`${BASE}/api/notes`, {
    data: { title: "Segredo", body: "# Plano\nO chefe é traidor" },
  });
  check(note.ok(), `criar nota respondeu ${note.status()}`);
  const playerNotes = await player.request.get(`${BASE}/api/notes`);
  check(
    playerNotes.status() === 403,
    `jogador deveria receber 403 nas notas (recebeu ${playerNotes.status()})`,
  );

  log(
    "Notas dos jogadores: popup com ferramentas; a privada não chega ao mestre, a compartilhada sim",
  );
  // A ficha das etapas anteriores ainda está aberta sobre a mesa.
  await player.locator(".sheet-frame").getByRole("button", { name: "Fechar ficha" }).click();
  await openMenu(player, "Notas");
  await player.locator(".btn", { hasText: "Nova nota" }).first().click();
  const noteDialog = player.locator(".note-modal");
  await noteDialog.waitFor();
  await player.keyboard.type("Plano secreto");
  await player.locator("textarea.note-area").click();
  await player.keyboard.type("so a Ana sabe");
  await player.keyboard.press("Control+a");
  await player.getByRole("button", { name: "Lista com marcadores" }).click();
  check(
    (await player.locator("textarea.note-area").inputValue()) === "- so a Ana sabe",
    "ferramenta de lista escreveu a marca no texto",
  );
  await noteDialog.getByRole("status").filter({ hasText: /salvo/i }).waitFor();
  const blur = await noteDialog.evaluate((el) =>
    // eslint-disable-next-line no-undef -- roda dentro do navegador
    getComputedStyle(el.parentElement).backdropFilter.includes("blur"),
  );
  check(blur, "o fundo do popup é desfocado");
  const privateNotes = await api(gm, "GET", "/api/player-notes");
  check(privateNotes.length === 0, "mestre não recebe nota privada");
  await noteDialog.getByRole("button", { name: "Privada" }).click();
  await noteDialog.getByRole("menuitemradio", { name: /Compartilhada com o mestre/ }).click();
  await openMenu(gm, "Notas");
  await gm.getByRole("button", { name: "Plano secreto", exact: true }).waitFor();
  await player.keyboard.press("Escape");
  await noteDialog.waitFor({ state: "detached" });

  log("Barra esquerda: a tecla 2 abre o popup, que arrasta, minimiza e sai para uma janela solta");
  await closeMenus(gm);
  await gm.keyboard.press("2");
  const tokensPopup = gm.getByRole("dialog", { name: "Tokens", exact: true });
  await tokensPopup.waitFor();
  const start = await tokensPopup.boundingBox();
  const bar = await tokensPopup.locator(".popup-title").boundingBox();
  await gm.mouse.move(bar.x + 140, bar.y + 20);
  await gm.mouse.down();
  await gm.mouse.move(bar.x + 40, bar.y + 140, { steps: 5 });
  await gm.mouse.up();
  const moved2 = await tokensPopup.boundingBox();
  check(moved2.x < start.x - 50 && moved2.y > start.y + 80, "o popup foi arrastado");
  await tokensPopup.getByRole("button", { name: "Minimizar" }).click();
  check((await tokensPopup.boundingBox()).height < 60, "minimizado fica só com a barra de título");
  await tokensPopup.getByRole("button", { name: "Restaurar" }).click();
  const [soltaWin] = await Promise.all([
    gmCtx.waitForEvent("page"),
    tokensPopup.getByRole("button", { name: "Abrir em janela solta" }).click(),
  ]);
  await soltaWin.getByRole("heading", { name: "Tokens" }).waitFor();
  await tokensPopup.waitFor({ state: "detached" });
  await soltaWin.close();
  await tokensPopup.waitFor();
  await closeMenus(gm);

  log("Celular: tela estreita fica em modo só-ver (sem Régua)");
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await login(phone, "Bia");
  check((await phone.getByRole("button", { name: "Régua" }).count()) === 0, "celular sem régua");
  check((await player.getByRole("button", { name: "Régua" }).count()) === 1, "desktop com régua");
  await phoneCtx.close();

  log("Backup: o servidor passa a informar a data do último backup");
  await new Promise((resolve, reject) => {
    const bk = spawn("node", ["server/dist/cli/backup.js"], {
      cwd: root,
      env: {
        ...process.env,
        DATA_DIR: dataDir,
        BACKUP_DIR: path.join(dataDir, "..", "e2e-backups"),
      },
      stdio: "ignore",
    });
    bk.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("backup falhou"))));
  });
  const status = await api(gm, "GET", "/api/backup-status");
  check(status.lastBackupAt, "servidor passou a informar o último backup");

  check(errors.length === 0, `erros de JavaScript no navegador: ${errors.join(" | ")}`);
  if (shots) {
    fs.mkdirSync(shots, { recursive: true });
    await gm.screenshot({ path: path.join(shots, "e2e-mestre.png"), fullPage: true });
    await player.screenshot({ path: path.join(shots, "e2e-jogador.png"), fullPage: true });
  }
  g.socket.close();
  p.socket.close();
  console.log(`\nOK: ${step} etapas passaram.`);
} catch (error) {
  console.error(`\nERRO na etapa ${step}: ${error.message}`);
  console.error(serverLog.split("\n").slice(-15).join("\n"));
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill("SIGTERM");
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(path.join(dataDir, "..", "e2e-backups"), { recursive: true, force: true });
  // Sockets abertos pelo teste não deixam o Node sair sozinho.
  process.exit(process.exitCode ?? 0);
}
