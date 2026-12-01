import type { FogShape, VisionSource } from "@vtt/shared";

/** Lado máximo do bitmap da fog; mapas maiores são desenhados em menor resolução. */
export const MAX_BITMAP_SIDE = 3072;

/** Lado máximo do bitmap onde o desfoque é calculado (a borda mole não precisa de mais detalhe). */
const SOFT_MAX_SIDE = 1024;

/** Fog do jogador: --bg a 100%. */
const FOG_PLAYER_COLOR = "#07080d";

/** Hachura do mestre: --gm entre 20% e 60%, a 45°. */
function hatchPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  const tile = document.createElement("canvas");
  tile.width = 8;
  tile.height = 8;
  const t = tile.getContext("2d");
  if (!t) return "rgba(255,79,168,0.4)";
  t.fillStyle = "rgba(255,79,168,0.2)";
  t.fillRect(0, 0, 8, 8);
  t.strokeStyle = "rgba(255,79,168,0.6)";
  t.lineWidth = 2;
  t.beginPath();
  for (const d of [-8, 0, 8]) {
    t.moveTo(d, 8 + 0);
    t.lineTo(d + 8, 0);
  }
  t.stroke();
  return ctx.createPattern(tile, "repeat") ?? "rgba(255,79,168,0.4)";
}

/** Desenha a fog sem desfoque: tudo coberto, e cada forma revela ou cobre em ordem. */
function paintHard(
  canvas: HTMLCanvasElement,
  shapes: FogShape[],
  map: { width: number; height: number },
  factor: number,
  hatch: boolean,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(factor, factor);
  const paint = hatch ? hatchPattern(ctx) : FOG_PLAYER_COLOR;
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, map.width, map.height);
  for (const shape of shapes) {
    ctx.globalCompositeOperation = shape.mode === "reveal" ? "destination-out" : "source-over";
    ctx.fillStyle = paint;
    ctx.strokeStyle = paint;
    if (shape.kind === "rect") {
      ctx.fillRect(shape.x, shape.y, shape.w, shape.h);
    } else {
      ctx.lineWidth = shape.size;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(shape.points[0]!, shape.points[1]!);
      // Um ponto só vira um traço de comprimento zero, que o lineCap redondo transforma num círculo.
      if (shape.points.length === 2) ctx.lineTo(shape.points[0]!, shape.points[1]!);
      for (let i = 2; i + 1 < shape.points.length; i += 2) {
        ctx.lineTo(shape.points[i]!, shape.points[i + 1]!);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** O canvas aceita `ctx.filter`? (O Safari não aceita; lá a borda continua dura.) */
export function canBlur(): boolean {
  try {
    return "filter" in document.createElement("canvas").getContext("2d")!;
  } catch {
    return false;
  }
}

/** Mapa de bits pequeno com a fog dura (opaca) e depois desfocada: a "borda mole". */
function softMask(
  shapes: FogShape[],
  map: { width: number; height: number },
  factor: number,
  sigmaPx: number,
): HTMLCanvasElement | null {
  const soft = Math.min(factor, SOFT_MAX_SIDE / Math.max(map.width, map.height));
  const hard = document.createElement("canvas");
  hard.width = Math.max(1, Math.round(map.width * soft));
  hard.height = Math.max(1, Math.round(map.height * soft));
  paintHard(hard, shapes, map, soft, false);
  const blurred = document.createElement("canvas");
  blurred.width = hard.width;
  blurred.height = hard.height;
  const bctx = blurred.getContext("2d");
  if (!bctx) return null;
  bctx.filter = `blur(${(sigmaPx * soft).toFixed(2)}px)`;
  bctx.drawImage(hard, 0, 0);
  // O blur vale 0,5 exatamente na borda; somado a si mesmo (no bitmap pequeno, que é barato),
  // chega a 100% ali e desce até 0 do lado revelado.
  bctx.filter = "none";
  bctx.globalCompositeOperation = "lighter";
  bctx.drawImage(blurred, 0, 0);
  return blurred;
}

/**
 * Desenha a fog num canvas fora da tela.
 *
 * Mestre (`hatch`): hachura magenta de 45°, ele vê através. Jogador: cor sólida do fundo. Nos dois,
 * a borda ganha `blur` quadrados do grid de suavidade (0 = borda dura) quando o navegador sabe
 * desfocar.
 *
 * O desfoque NUNCA clareia o que está coberto para o jogador: primeiro entra uma camada borrada,
 * mais forte (a borda mole fica só do lado revelado), e por cima a fog dura, 100% opaca onde o
 * mestre cobriu. Assim a camada mole só pode escurecer a área revelada perto da borda, nunca
 * mostrar o escondido.
 */
export function drawFog(
  canvas: HTMLCanvasElement,
  shapes: FogShape[],
  map: { width: number; height: number },
  factor: number,
  hatch = false,
  gridPx?: number,
  blur = 0,
): void {
  const sigma = gridPx ? gridPx * blur : 0;
  const soft = sigma > 0 && canBlur();
  if (!soft) return paintHard(canvas, shapes, map, factor, hatch);
  const mask = softMask(shapes, map, factor, sigma);
  if (!mask) return paintHard(canvas, shapes, map, factor, hatch);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingQuality = "high";
  if (hatch) {
    // Mestre: a hachura toma a forma da máscara mole.
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(mask, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = hatchPattern(ctx);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
    return;
  }
  paintHard(canvas, shapes, map, factor, false);
  // Por baixo da fog dura: onde ela é opaca nada muda; só a área revelada ganha a borda mole.
  ctx.globalCompositeOperation = "destination-over";
  ctx.drawImage(mask, 0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "source-over";
}

/** Lado máximo do bitmap da visão automática: ele é redesenhado a cada passo de um token. */
export const VISION_BITMAP_SIDE = 2048;

/**
 * Fog da visão automática (prancha 46): tudo coberto, e cada círculo de visão revela por inteiro até
 * o seu raio. A borda mole, quando existe, fica sempre do lado de fora do círculo (`feather`, em
 * pixels do mapa), para o espaço dentro do alcance nunca escurecer.
 */
export function drawVisionFog(
  canvas: HTMLCanvasElement,
  sources: readonly VisionSource[],
  map: { width: number; height: number },
  factor: number,
  feather: number,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(factor, factor);
  ctx.fillStyle = FOG_PLAYER_COLOR;
  ctx.fillRect(0, 0, map.width, map.height);
  ctx.globalCompositeOperation = "destination-out";
  for (const s of sources) {
    const outer = s.r + feather;
    if (feather > 0) {
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, outer);
      const inner = s.r / outer;
      // Cheio até o raio; daí em diante desce suave (curva em S) até zero.
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(inner, "rgba(0,0,0,1)");
      for (const t of [0.25, 0.5, 0.75]) {
        const k = t * t * (3 - 2 * t);
        g.addColorStop(inner + (1 - inner) * t, `rgba(0,0,0,${(1 - k).toFixed(3)})`);
      }
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = "#000";
    }
    ctx.beginPath();
    ctx.arc(s.x, s.y, feather > 0 ? outer : s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Limite real da fog (onde ela é 100% dura), como segmentos soltos [x1, y1, x2, y2, ...] em pixels
 * do mapa. O mestre vê esta linha por cima da borda mole para saber até onde a névoa vai de verdade.
 * Marching squares sobre um mapa de bits pequeno.
 */
export function fogLimit(shapes: FogShape[], map: { width: number; height: number }): number[] {
  const side = Math.min(1, SOFT_MAX_SIDE / Math.max(map.width, map.height));
  const w = Math.max(2, Math.round(map.width * side));
  const h = Math.max(2, Math.round(map.height * side));
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  paintHard(el, shapes, map, w / map.width, false);
  const ctx = el.getContext("2d");
  if (!ctx) return [];
  const alpha = new Uint8ClampedArray(w * h);
  const px = ctx.getImageData(0, 0, w, h).data;
  for (let i = 0; i < alpha.length; i++) alpha[i] = px[i * 4 + 3]!;
  const out: number[] = [];
  const sx = map.width / w;
  const sy = map.height / h;
  const at = (x: number, y: number) => alpha[y * w + x]!;
  const mid = (a: number, b: number) => (b === a ? 0.5 : (128 - a) / (b - a));
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = at(x, y);
      const tr = at(x + 1, y);
      const br = at(x + 1, y + 1);
      const bl = at(x, y + 1);
      const idx =
        (tl >= 128 ? 8 : 0) | (tr >= 128 ? 4 : 0) | (br >= 128 ? 2 : 0) | (bl >= 128 ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      // Pontos sobre as arestas (centros dos pixels como cantos).
      const T = [x + mid(tl, tr), y] as const;
      const R = [x + 1, y + mid(tr, br)] as const;
      const B = [x + mid(bl, br), y + 1] as const;
      const L = [x, y + mid(tl, bl)] as const;
      const seg = (p: readonly [number, number], q: readonly [number, number]) =>
        out.push((p[0] + 0.5) * sx, (p[1] + 0.5) * sy, (q[0] + 0.5) * sx, (q[1] + 0.5) * sy);
      switch (idx) {
        case 1:
        case 14:
          seg(L, B);
          break;
        case 2:
        case 13:
          seg(B, R);
          break;
        case 3:
        case 12:
          seg(L, R);
          break;
        case 4:
        case 11:
          seg(T, R);
          break;
        case 5:
          seg(T, L);
          seg(B, R);
          break;
        case 6:
        case 9:
          seg(T, B);
          break;
        case 7:
        case 8:
          seg(T, L);
          break;
        case 10:
          seg(T, R);
          seg(L, B);
          break;
      }
    }
  }
  return out;
}
