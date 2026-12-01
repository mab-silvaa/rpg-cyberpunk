import { Circle, Group, Rect, Text } from "react-konva";
import { tokenLabel, type TokenView, type VisionSource } from "@vtt/shared";

/* Visão automática, vista do mestre (prancha 46): a névoa fica desligada e cada campo de visão vira um
   pontilhado na cor do token, com um contorno preto por baixo para ler em cena clara e escura, e uma
   etiqueta com o nome e o alcance. */

const TEXT = "#e8ecf8";
const UNDER = "rgba(0,0,0,0.85)";

let measureCtx: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string, size: number): number {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * size * 0.6;
  measureCtx.font = `600 ${size}px JetBrains Mono, monospace`;
  return measureCtx.measureText(text).width;
}

/**
 * Onde pôr a etiqueta de um círculo: no ponto mais alto do contorno que cai dentro do mapa (por
 * margem), para ela não ficar fora da imagem quando o círculo passa da borda. Sem ponto dentro do
 * mapa (círculo maior que a cena), fica em cima do token.
 */
function labelAnchor(
  s: VisionSource,
  map: { width: number; height: number },
  margin: number,
): { x: number; y: number } {
  for (let step = 0; step <= 12; step++) {
    for (const sign of step === 0 ? [1] : [1, -1]) {
      const angle = -Math.PI / 2 + sign * step * (Math.PI / 12);
      const x = s.x + Math.cos(angle) * s.r;
      const y = s.y + Math.sin(angle) * s.r;
      if (x >= margin && x <= map.width - margin && y >= margin && y <= map.height - margin) {
        return { x, y };
      }
    }
  }
  return { x: s.x, y: Math.max(margin, s.y - margin) };
}

export function VisionRings({
  sources,
  tokens,
  map,
  scale,
}: {
  sources: readonly VisionSource[];
  tokens: readonly TokenView[];
  map: { width: number; height: number };
  /** Zoom do mapa: traço e etiqueta mantêm o tamanho na tela. */
  scale: number;
}) {
  const px = 1 / scale;
  const size = 11;
  const pad = 4;
  return (
    <>
      {sources.map((source) => {
        const token = tokens.find((t) => t.id === source.tokenId);
        if (!token) return null;
        const text = `${tokenLabel(token.name)} · ${token.visionM} m`;
        const width = textWidth(text, size) + pad * 2;
        const height = size + pad * 2 + 2;
        const at = labelAnchor(source, map, (height + 12) * px);
        return (
          <Group key={source.tokenId} listening={false}>
            <Circle
              x={source.x}
              y={source.y}
              radius={source.r}
              stroke={UNDER}
              strokeWidth={5}
              dash={[0.1, 7]}
              lineCap="round"
              strokeScaleEnabled={false}
            />
            <Circle
              x={source.x}
              y={source.y}
              radius={source.r}
              stroke={token.color}
              strokeWidth={2.5}
              dash={[0.1, 7]}
              lineCap="round"
              strokeScaleEnabled={false}
            />
            <Group
              x={Math.min(
                Math.max(at.x - (width * px) / 2, 0),
                Math.max(0, map.width - width * px),
              )}
              y={at.y - (height + 4) * px}
              scaleX={px}
              scaleY={px}
            >
              <Rect
                width={width}
                height={height}
                fill="rgba(7,8,13,0.88)"
                stroke={token.color}
                strokeWidth={1}
              />
              <Text
                text={text}
                fontFamily="JetBrains Mono, monospace"
                fontStyle="600"
                fontSize={size}
                fill={TEXT}
                padding={pad}
              />
            </Group>
          </Group>
        );
      })}
    </>
  );
}
