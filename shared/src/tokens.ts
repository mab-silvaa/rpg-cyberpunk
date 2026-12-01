/** Estado da vida em palavras (o jogador vê isto, e não os números, dos tokens que não são dele). */
export type TokenCondition = "standing" | "hurt" | "down";

/** Em pé, ferido (metade da vida ou menos) ou caído (zero). */
export function conditionOf(hp: { current: number; max: number }): TokenCondition {
  if (hp.current <= 0) return "down";
  return hp.max > 0 && hp.current / hp.max <= 0.5 ? "hurt" : "standing";
}

/** Formas de token no mapa. */
export const TOKEN_SHAPES = ["circle", "hexagon", "square", "diamond", "triangle"] as const;
export type TokenShapeKind = (typeof TOKEN_SHAPES)[number];

export const isTokenShape = (v: unknown): v is TokenShapeKind =>
  typeof v === "string" && (TOKEN_SHAPES as readonly string[]).includes(v);

/** Forma que vale para o token: a escolhida, ou círculo (jogador) / hexágono (NPC). */
export const tokenShapeOf = (token: {
  shape: TokenShapeKind | null;
  ownerId: number | null;
}): TokenShapeKind => token.shape ?? (token.ownerId === null ? "hexagon" : "circle");

/** Token como o cliente o enxerga. Coordenadas em pixels da imagem; x e y são o centro. */
export interface TokenView {
  id: number;
  sceneId: number;
  name: string;
  x: number;
  y: number;
  /** Lado do token em quadrados do grid (0,5 a 10). */
  size: number;
  /** Cor de fundo e do aro, como #rrggbb. */
  color: string;
  /** Forma escolhida pelo mestre; null = a padrão (círculo de jogador, hexágono de NPC). */
  shape: TokenShapeKind | null;
  imageUrl: string | null;
  /** Jogador que pode mover o token; null = só o mestre. */
  ownerId: number | null;
  /** Escondido dos jogadores. Quem não é mestre nunca recebe um token oculto. */
  hidden: boolean;
  /** Inimigo: o mapa desenha um anel vermelho em volta do token. */
  hostile: boolean;
  /**
   * Derrotado: o token "apaga" no mapa. Hostil cai sozinho quando o HP chega a zero; NPC aliado,
   * só pelo mestre; token de jogador nunca fica derrotado.
   */
  defeated: boolean;
  /** Ficha ligada ao token (para o mestre; o jogador só vê o HP). */
  characterId: number | null;
  /** Estado da vida em palavras; null se o token não tem ficha com HP. Todos recebem. */
  condition: TokenCondition | null;
  /** HP da ficha ligada. Jogadores só recebem o HP de fichas que têm dono (personagens). */
  hp: { current: number; max: number } | null;
  /** Armadura (SP) da ficha ligada. Só de personagens de jogador (e do mestre): NPC nunca vai ao jogador. */
  sp: { head: number; body: number } | null;
  /**
   * Alcance de visão da ficha ligada, em metros (prancha 46). null = sem visão. Só o mestre
   * recebe; para o jogador vem sempre null.
   */
  visionM: number | null;
  /** Nota do mestre (prancha 30). Só o mestre recebe; para o jogador vem sempre vazia. */
  gmNote: string;
}

/** Campos que o mestre pode definir ao criar ou mudar um token. */
export interface TokenInput {
  sceneId?: number;
  name?: string;
  x?: number;
  y?: number;
  size?: number;
  color?: string;
  shape?: TokenShapeKind | null;
  imageId?: number | null;
  ownerId?: number | null;
  hidden?: boolean;
  hostile?: boolean;
  /** Marca ou desfaz o "derrotado" manual (só vale para tokens sem dono). */
  defeated?: boolean;
  characterId?: number | null;
  gmNote?: string;
}

/** Nota do mestre no token: até 200 caracteres. */
export const TOKEN_NOTE_MAX_LENGTH = 200;

/** Movimento de um token. `final` é true ao soltar: só aí o servidor grava a posição. */
export interface TokenMove {
  id: number;
  x: number;
  y: number;
  final: boolean;
}

export const TOKEN_NAME_MAX_LENGTH = 40;
export const TOKEN_SIZE_MIN = 0.5;
export const TOKEN_SIZE_MAX = 10;
export const TOKEN_DEFAULT_COLOR = "#f5e90a";
/** Eventos de arrasto por segundo, no máximo. */
export const TOKEN_MOVE_PER_SECOND = 20;

/**
 * Encaixa o centro do token no grid. Tokens de tamanho ímpar ficam no centro do quadrado;
 * de tamanho par, no cruzamento das linhas.
 */
export function snapToGrid(
  point: { x: number; y: number },
  size: number,
  gridPx: number,
): { x: number; y: number } {
  const offset = Math.ceil(size) % 2 === 1 ? gridPx / 2 : 0;
  const snap = (v: number): number => Math.round((v - offset) / gridPx) * gridPx + offset;
  return { x: snap(point.x), y: snap(point.y) };
}

/** A primeira palavra do nome, inteira (é o que aparece no token do mapa). */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "?";
}

/** Palavra maior que isso é cortada com reticências na etiqueta do token. */
export const TOKEN_LABEL_MAX = 16;

/**
 * Etiqueta curta do token (prancha 25): a primeira palavra e, se o nome termina com uma letra ou
 * número curto ("Inimigo A", "Guarda 2"), esse final, porque é o que diferencia um do outro.
 */
export function tokenLabel(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const cut = (w: string) => {
    const letters = Array.from(w);
    return letters.length > TOKEN_LABEL_MAX ? `${letters.slice(0, TOKEN_LABEL_MAX).join("")}…` : w;
  };
  const first = cut(words[0]!);
  const last = words.length > 1 ? words[words.length - 1]! : "";
  return last && Array.from(last).length <= 2 ? `${first} ${last}` : first;
}

/** Até duas iniciais do nome, para tokens sem imagem. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters =
    words.length === 1
      ? Array.from(words[0]!).slice(0, 2)
      : [Array.from(words[0]!)[0]!, Array.from(words[words.length - 1]!)[0]!];
  return letters.join("").toUpperCase();
}
