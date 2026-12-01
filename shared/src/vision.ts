/**
 * Visão automática da névoa (prancha 46). Cada ficha pode ter um "Alcance de visão": com a visão
 * automática ligada, a névoa dos jogadores revela um círculo em volta de cada token que tem visão.
 */

/** Pelas regras do Cyberpunk RED, um quadrado vale 2 m (é o que a ficha usa para converter). */
export const VISION_METERS_PER_SQUARE = 2;
export const VISION_MAX_METERS = 200;
export const VISION_MAX_SQUARES = 100;

export type VisionParse =
  | {
      ok: true;
      /** Alcance em metros; null = campo vazio, ou seja, "sem visão". */
      meters: number | null;
      /** Unidade em que o mestre digitou; null quando o campo está vazio. */
      unit: "m" | "casas" | null;
    }
  | { ok: false; error: string };

/**
 * Lê o que o mestre digitou no campo "Alcance de visão": metros ("30", "30 m") ou casas
 * ("15 casas", "15c"). Sem unidade vale metros. Vazio quer dizer "sem visão".
 */
export function parseVision(text: string): VisionParse {
  const raw = text.trim().toLowerCase();
  if (raw === "") return { ok: true, meters: null, unit: null };
  const match = /^(\d+(?:[.,]\d+)?)\s*([a-zçã.]*)$/.exec(raw);
  if (!match) return { ok: false, error: "Use um número, como 30 m ou 15 casas" };
  const amount = Number(match[1]!.replace(",", "."));
  const unit = match[2]!.replace(/\.$/, "");
  const squares = ["c", "casa", "casas", "q", "quadrado", "quadrados"].includes(unit);
  if (!squares && !["", "m", "metro", "metros"].includes(unit)) {
    return { ok: false, error: "Use metros (m) ou casas" };
  }
  if (squares) {
    if (!Number.isInteger(amount) || amount < 1 || amount > VISION_MAX_SQUARES) {
      return { ok: false, error: `Use de 1 a ${VISION_MAX_SQUARES} casas` };
    }
    return { ok: true, meters: amount * VISION_METERS_PER_SQUARE, unit: "casas" };
  }
  if (!Number.isInteger(amount) || amount < 1 || amount > VISION_MAX_METERS) {
    return { ok: false, error: `Use de 1 a ${VISION_MAX_METERS} m` };
  }
  return { ok: true, meters: amount, unit: "m" };
}

/** "30 m" e a conversão em casas: "15 casas" (ou "1,5 casa" para 3 m). */
export function visionText(meters: number): { meters: string; squares: string } {
  const squares = meters / VISION_METERS_PER_SQUARE;
  const shown = Number.isInteger(squares) ? String(squares) : String(squares).replace(".", ",");
  return { meters: `${meters} m`, squares: `${shown} ${squares === 1 ? "casa" : "casas"}` };
}

/** Valor guardado na ficha: de 1 a 200 m, ou null (sem visão). */
export function cleanVision(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const meters = Math.round(value);
  return meters >= 1 && meters <= VISION_MAX_METERS ? meters : null;
}

/** Um círculo de visão no mapa, em pixels da imagem. `tokenId` liga o círculo ao token. */
export interface VisionSource {
  tokenId: number;
  x: number;
  y: number;
  /** Raio, em pixels. */
  r: number;
}

interface VisionToken {
  id: number;
  sceneId: number;
  x: number;
  y: number;
  hidden: boolean;
  defeated: boolean;
  visionM: number | null;
}

/**
 * Círculos de visão de uma cena. Token oculto ou derrotado não enxerga; `live` traz posições mais
 * novas que as do token (arrasto em andamento).
 */
export function visionSourcesOf(
  tokens: readonly VisionToken[],
  scene: { id: number; gridPx: number; metersPerSquare: number },
  live?: ReadonlyMap<number, { x: number; y: number }>,
): VisionSource[] {
  const out: VisionSource[] = [];
  for (const token of tokens) {
    if (token.sceneId !== scene.id || token.hidden || token.defeated || token.visionM === null) {
      continue;
    }
    const at = live?.get(token.id) ?? token;
    out.push({
      tokenId: token.id,
      x: at.x,
      y: at.y,
      r: (token.visionM / scene.metersPerSquare) * scene.gridPx,
    });
  }
  return out;
}

export function inVision(sources: readonly VisionSource[], x: number, y: number): boolean {
  return sources.some((s) => (x - s.x) ** 2 + (y - s.y) ** 2 <= s.r ** 2);
}
