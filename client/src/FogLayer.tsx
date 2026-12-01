import { useMemo } from "react";
import { Image as KonvaImage, Shape } from "react-konva";
import type { FogShape, VisionSource } from "@vtt/shared";
import { drawFog, drawVisionFog, fogLimit, MAX_BITMAP_SIDE, VISION_BITMAP_SIDE } from "./fogBitmap";

interface Props {
  shapes: FogShape[];
  map: { width: number; height: number };
  /** O mestre vê a fog em hachura, para saber o que está escondido sem perder o mapa. */
  translucent: boolean;
  /** Lado do quadrado do grid, em pixels do mapa: a suavidade da borda é medida em quadrados. */
  gridPx?: number;
  /** Suavidade da borda da cena, em quadrados do grid (0 = borda dura). */
  blur?: number;
  /** Visão automática (prancha 46): as formas são ignoradas e só os círculos de visão ficam à vista. */
  vision?: readonly VisionSource[] | null;
}

export function FogLayer({ shapes, map, translucent, gridPx, blur = 0, vision = null }: Props) {
  const canvas = useMemo(() => {
    const side = vision ? VISION_BITMAP_SIDE : MAX_BITMAP_SIDE;
    const factor = Math.min(1, side / Math.max(map.width, map.height));
    const el = document.createElement("canvas");
    el.width = Math.max(1, Math.round(map.width * factor));
    el.height = Math.max(1, Math.round(map.height * factor));
    if (vision) {
      // A borda mole fica toda do lado de fora do círculo: o dobro do desvio do blur manual.
      drawVisionFog(el, vision, map, factor, (gridPx ?? 0) * blur * 2);
    } else {
      drawFog(el, shapes, map, factor, translucent, gridPx, blur);
    }
    return el;
  }, [shapes, map, translucent, gridPx, blur, vision]);

  // Mestre com borda mole: uma linha fina marca onde a névoa é 100% dura (o limite real).
  const limit = useMemo(
    () => (translucent && !vision && blur > 0 ? fogLimit(shapes, map) : []),
    [shapes, map, translucent, blur, vision],
  );

  return (
    <>
      <KonvaImage
        image={canvas}
        width={map.width}
        height={map.height}
        opacity={1}
        listening={false}
      />
      {limit.length > 0 && (
        <Shape
          listening={false}
          stroke="rgba(255,79,168,0.9)"
          strokeWidth={1.5}
          strokeScaleEnabled={false}
          sceneFunc={(ctx, shape) => {
            ctx.beginPath();
            for (let i = 0; i + 3 < limit.length; i += 4) {
              ctx.moveTo(limit[i]!, limit[i + 1]!);
              ctx.lineTo(limit[i + 2]!, limit[i + 3]!);
            }
            ctx.strokeShape(shape);
          }}
        />
      )}
    </>
  );
}
