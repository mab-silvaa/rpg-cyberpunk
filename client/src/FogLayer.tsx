import { useMemo } from "react";
import { Image as KonvaImage } from "react-konva";
import type { FogShape } from "@vtt/shared";
import { drawFog, MAX_BITMAP_SIDE } from "./fogBitmap";

interface Props {
  shapes: FogShape[];
  map: { width: number; height: number };
  /** O mestre vê a fog em hachura, para saber o que está escondido sem perder o mapa. */
  translucent: boolean;
  /** Lado do quadrado do grid, em pixels do mapa: define a força do desfoque da borda (jogador). */
  gridPx?: number;
}

export function FogLayer({ shapes, map, translucent, gridPx }: Props) {
  const canvas = useMemo(() => {
    const factor = Math.min(1, MAX_BITMAP_SIDE / Math.max(map.width, map.height));
    const el = document.createElement("canvas");
    el.width = Math.max(1, Math.round(map.width * factor));
    el.height = Math.max(1, Math.round(map.height * factor));
    drawFog(el, shapes, map, factor, translucent, gridPx);
    return el;
  }, [shapes, map, translucent, gridPx]);

  return (
    <KonvaImage
      image={canvas}
      width={map.width}
      height={map.height}
      opacity={1}
      listening={false}
    />
  );
}
