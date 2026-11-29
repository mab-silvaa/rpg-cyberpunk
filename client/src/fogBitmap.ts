import type { FogShape } from "@vtt/shared";

/** Lado máximo do bitmap da fog; mapas maiores são desenhados em menor resolução. */
export const MAX_BITMAP_SIDE = 3072;

/** Lado máximo do bitmap onde o desfoque é calculado (a borda mole não precisa de mais detalhe). */
const SOFT_MAX_SIDE = 1024;

/** Desfoque da borda da fog do jogador, em quadrados do grid (desvio padrão do blur). */
export const FOG_BLUR_SQUARES = 0.4;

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

/**
 * Desenha a fog num canvas fora da tela.
 *
 * Mestre (`hatch`): hachura magenta de 45°, ele vê através. Jogador: cor sólida do fundo, com a
 * borda desfocada quando `gridPx` é informado e o navegador sabe desfocar.
 *
 * O desfoque NUNCA clareia o que está coberto: primeiro entra uma camada borrada, mais forte (a
 * borda mole fica só do lado revelado), e por cima a fog dura, 100% opaca onde o mestre cobriu.
 * Assim a camada mole só pode escurecer a área revelada perto da borda, nunca mostrar o escondido.
 */
export function drawFog(
  canvas: HTMLCanvasElement,
  shapes: FogShape[],
  map: { width: number; height: number },
  factor: number,
  hatch = false,
  gridPx?: number,
): void {
  paintHard(canvas, shapes, map, factor, hatch);
  if (hatch || !gridPx || !canBlur()) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Bitmap pequeno só para o desfoque: o blur de 28 px em 3000 px custaria caro a cada pincelada.
  const soft = Math.min(factor, SOFT_MAX_SIDE / Math.max(map.width, map.height));
  const hard = document.createElement("canvas");
  hard.width = Math.max(1, Math.round(map.width * soft));
  hard.height = Math.max(1, Math.round(map.height * soft));
  paintHard(hard, shapes, map, soft, false);
  const blurred = document.createElement("canvas");
  blurred.width = hard.width;
  blurred.height = hard.height;
  const bctx = blurred.getContext("2d");
  if (!bctx) return;
  bctx.filter = `blur(${(gridPx * FOG_BLUR_SQUARES * soft).toFixed(2)}px)`;
  bctx.drawImage(hard, 0, 0);
  // O blur vale 0,5 exatamente na borda; somado a si mesmo (no bitmap pequeno, que é barato),
  // chega a 100% ali e desce até 0 do lado revelado.
  bctx.filter = "none";
  bctx.globalCompositeOperation = "lighter";
  bctx.drawImage(blurred, 0, 0);

  // Por baixo da fog dura: onde ela é opaca nada muda; só a área revelada ganha a borda mole.
  ctx.imageSmoothingQuality = "high";
  ctx.globalCompositeOperation = "destination-over";
  ctx.drawImage(blurred, 0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "source-over";
}
