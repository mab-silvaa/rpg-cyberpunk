import { useEffect, useRef, useState } from "react";
import type Konva from "konva";
import { Circle, Group, Image as KonvaImage, Line, Rect, Shape, Text } from "react-konva";
import {
  initials,
  snapToGrid,
  tokenLabel,
  tokenShapeOf,
  TOKEN_MOVE_PER_SECOND,
  type TokenMove,
  type TokenShapeKind,
  type TokenView,
} from "@vtt/shared";
import { useImageState } from "./useImage";

const EMIT_INTERVAL_MS = 1000 / TOKEN_MOVE_PER_SECOND;

// Constantes do canvas, direto do sistema de design (prancha 03 · Mapa).
const BG = "#07080d";
const TEXT = "#e8ecf8";
const ACCENT = "#22e5ff";
const GM = "#ff4fa8";
const TURN = "#ffc61a";
const OK = "#3ddc97";
const DANGER = "#ff5c6c";
const SURFACE_3 = "#1c2234";
const TEXT_DIM = "#a3acc7";
const HOSTILE_RING_GAP = 4;
const RADIUS_PER_SQUARE = 0.42;
/** Zoom bem afastado: o token para de encolher em 15 px de diâmetro (prancha 25). */
const MIN_RADIUS_PX = 7.5;
/** Abaixo desse raio na tela, as iniciais saem. */
const INITIALS_MIN_RADIUS_PX = 12;
/** Abaixo desse zoom só o selecionado, o da vez e o que está sob o mouse têm etiqueta. */
const LABEL_MIN_SCALE = 0.5;
const MIN_TOUCH_PX = 44;

interface Props {
  token: TokenView;
  gridPx: number;
  map: { width: number; height: number };
  /** Escala atual do mapa, para o rótulo e as linhas manterem o tamanho na tela. */
  scale: number;
  /** Pode arrastar agora (dono ou mestre, com a ferramenta de mover). */
  draggable: boolean;
  /** É a vez deste token na iniciativa. */
  turn: boolean;
  selected: boolean;
  onSelect: () => void;
  /** O mestre travou os tokens e este é o do jogador: não arrasta, e tentar mostra o aviso (prancha 37). */
  lockedMine?: boolean;
  /** Cadeado âmbar no canto: os tokens de jogador enquanto o movimento está travado. */
  showLock?: boolean;
  onLockedTry?: (at: { x: number; y: number }) => void;
  /** Clique ou toque (sem arrastar). Na pilha de tokens abre a lista de nomes (prancha 30). */
  onPick?: () => void;
  /** Duplo clique: abre o cartão do token (só no PC). */
  onOpen?: () => void;
  onMove: (move: TokenMove) => void;
}

const hexPoints = (r: number): number[] =>
  Array.from({ length: 6 }, (_, i) => {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    return [r * Math.cos(a), r * Math.sin(a)];
  }).flat();

/** Pontos de cada forma com cantos, no mesmo raio do círculo (área parecida). O círculo não tem pontos. */
function shapePoints(shape: TokenShapeKind, r: number): number[] | null {
  switch (shape) {
    case "hexagon":
      return hexPoints(r);
    case "square": {
      const s = r * 0.9;
      return [-s, -s, s, -s, s, s, -s, s];
    }
    case "diamond":
      return [0, -r * 1.12, r * 1.12, 0, 0, r * 1.12, -r * 1.12, 0];
    case "triangle":
      return [0, -r * 1.196, r * 1.127, r * 0.754, -r * 1.127, r * 0.754];
    default:
      return null;
  }
}

/** Maior distância de um ponto da forma ao centro, nos dois eixos (a seleção usa esse quadro). */
const reach = (pts: number[] | null, r: number): number =>
  pts ? Math.max(...pts.map((v) => Math.abs(v))) : r;

/** O contorno de um anel (hostil ou da vez): a mesma forma, afastada `gap` do token. */
function Ring({
  pts,
  r,
  gap,
  ...rest
}: {
  pts: number[] | null;
  r: number;
  gap: number;
  stroke: string;
  strokeWidth: number;
  dash?: number[];
  opacity?: number;
}) {
  if (!pts) return <Circle radius={r + gap} listening={false} {...rest} />;
  const k = (r + gap) / r;
  return <Line points={pts.map((v) => v * k)} closed listening={false} {...rest} />;
}

/** Cadeado âmbar de 16 px no canto do token (prancha 37). */
function LockBadge({ x, y, px }: { x: number; y: number; px: number }) {
  return (
    <Group x={x} y={y} scaleX={px} scaleY={px} listening={false}>
      <Circle radius={8.5} fill={TURN} stroke={BG} strokeWidth={1.5} />
      <Shape
        sceneFunc={(ctx, shape) => {
          ctx.beginPath();
          ctx.rect(-3.2, -0.5, 6.4, 5);
          ctx.moveTo(-2, -0.5);
          ctx.lineTo(-2, -2.2);
          ctx.arc(0, -2.2, 2, Math.PI, 0);
          ctx.lineTo(2, -0.5);
          ctx.fillStrokeShape(shape);
        }}
        fill={BG}
        stroke={BG}
        strokeWidth={1.2}
        lineJoin="round"
      />
    </Group>
  );
}

/** Sem escolha do mestre: jogador = círculo, NPC (sem dono) = hexágono; oculto = traço magenta. */
export function TokenShape({
  token,
  gridPx,
  map,
  scale,
  draggable,
  turn,
  selected,
  lockedMine = false,
  showLock = false,
  onLockedTry,
  onSelect,
  onPick,
  onOpen,
  onMove,
}: Props) {
  const { image, failed } = useImageState(token.imageUrl);
  const [hover, setHover] = useState(false);
  const [pulse, setPulse] = useState(false);
  const lastEmit = useRef(0);
  const group = useRef<Konva.Group>(null);
  const pulseTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // O arrasto que o mestre travou no meio volta para o lugar (o servidor também recusa o final).
  const draggableRef = useRef(draggable);
  useEffect(() => {
    draggableRef.current = draggable;
  });
  const r = Math.max(token.size * gridPx * RADIUS_PER_SQUARE, MIN_RADIUS_PX / scale);
  const px = 1 / scale;
  // Derrotado (prancha 16): hostil com HP zero cai sozinho, NPC aliado só pelo mestre; o servidor decide.
  const defeated = token.defeated;
  const canDrag = draggable && !defeated;

  // Recorta o centro quadrado da imagem, para ela preencher a forma sem esticar.
  const crop = image
    ? (() => {
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        return {
          x: (image.naturalWidth - side) / 2,
          y: (image.naturalHeight - side) / 2,
          width: side,
          height: side,
        };
      })()
    : undefined;

  /** Posição do arrasto: encaixada no grid (Shift solta) e dentro do mapa. */
  function place(node: Konva.Node, shift: boolean): { x: number; y: number } {
    const raw = {
      x: Math.min(Math.max(node.x(), 0), map.width),
      y: Math.min(Math.max(node.y(), 0), map.height),
    };
    const pos = shift ? raw : snapToGrid(raw, token.size, gridPx);
    node.position(pos);
    return pos;
  }

  const pts = shapePoints(tokenShapeOf(token), r);
  const fillColor = defeated ? SURFACE_3 : token.color;
  const body = pts ? (
    <Line points={pts} closed fill={fillColor} />
  ) : (
    <Circle radius={r} fill={fillColor} />
  );
  const outline = {
    stroke: token.hidden ? GM : defeated ? TEXT_DIM : failed ? TURN : BG,
    strokeWidth: 2 * px,
    dash: token.hidden
      ? [4 * px, 3 * px]
      : defeated
        ? [4 * px, 3 * px]
        : failed
          ? [5 * px, 3 * px]
          : undefined,
  };
  const ringGap = HOSTILE_RING_GAP * px;
  const ringR = r + ringGap;
  /** Meia largura do quadro de seleção: a forma, ou o anel hostil, mais 4 px. */
  const frame = (token.hostile ? reach(pts, r) * (ringR / r) : reach(pts, r)) + 4 * px;
  const top = pts ? Math.min(...pts.filter((_, i) => i % 2 === 1)) : -r;

  /** Tentou arrastar o token travado: tremida de 3 px, anel âmbar tracejado e o balão do mapa. */
  function tryLocked(): void {
    const node = group.current;
    if (!node) return;
    const origin = node.x();
    [3, -3, 2, -2, 0].forEach((dx, i) =>
      setTimeout(() => group.current?.x(origin + dx / scale), i * 45),
    );
    setPulse(true);
    clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setPulse(false), 1400);
    const at = node.getAbsolutePosition();
    onLockedTry?.({ x: at.x, y: at.y - r * scale });
  }

  return (
    <Group
      ref={group}
      name="token"
      x={token.x}
      y={token.y}
      draggable={canDrag}
      onMouseEnter={(e) => {
        setHover(true);
        if (lockedMine) e.target.getStage()!.container().style.cursor = "not-allowed";
      }}
      onMouseLeave={(e) => {
        setHover(false);
        if (lockedMine) e.target.getStage()!.container().style.cursor = "";
      }}
      onMouseDown={lockedMine ? tryLocked : undefined}
      onTouchStart={lockedMine ? tryLocked : undefined}
      onClick={onPick ?? onSelect}
      onTap={onPick ?? onSelect}
      onDblClick={onOpen}
      onDragStart={onSelect}
      onDragMove={(e) => {
        const shift = (e.evt as MouseEvent).shiftKey === true;
        const pos = place(e.target, shift);
        const now = Date.now();
        if (now - lastEmit.current >= EMIT_INTERVAL_MS) {
          lastEmit.current = now;
          onMove({ id: token.id, x: pos.x, y: pos.y, final: false });
        }
      }}
      onDragEnd={(e) => {
        if (!draggableRef.current) {
          e.target.position({ x: token.x, y: token.y });
          return;
        }
        const pos = place(e.target, (e.evt as MouseEvent).shiftKey === true);
        onMove({ id: token.id, x: pos.x, y: pos.y, final: true });
      }}
    >
      {/* Área de toque: no mínimo 44 px em volta do token */}
      <Circle radius={Math.max(r, MIN_TOUCH_PX / 2 / scale)} fill="rgba(0,0,0,0.001)" />
      {token.hostile && hover && canDrag && (
        <Ring
          pts={pts}
          r={r}
          gap={ringGap + 4 * px}
          stroke={DANGER}
          strokeWidth={8 * px}
          opacity={0.35}
        />
      )}
      {token.hostile && (
        <Ring
          pts={pts}
          r={r}
          gap={ringGap}
          stroke={defeated ? TEXT_DIM : DANGER}
          strokeWidth={2 * px}
          dash={defeated ? [4 * px, 3 * px] : undefined}
        />
      )}
      {pulse && (
        <Ring
          pts={pts}
          r={r}
          gap={ringGap + 6 * px}
          stroke={TURN}
          strokeWidth={2 * px}
          dash={[5 * px, 3 * px]}
        />
      )}
      {turn && (
        <>
          <Ring pts={pts} r={r} gap={8 * px} stroke={TURN} strokeWidth={3 * px} />
          <Line
            points={[
              -7 * px,
              top * ((r + 8 * px) / r) - 14 * px,
              7 * px,
              top * ((r + 8 * px) / r) - 14 * px,
              0,
              top * ((r + 8 * px) / r) - 5 * px,
            ]}
            closed
            fill={TURN}
            listening={false}
          />
        </>
      )}
      <Group opacity={token.hidden ? 0.35 : 1}>
        {body}
        {image && (
          <Group
            clipFunc={(ctx) => {
              if (pts) {
                ctx.moveTo(pts[0]!, pts[1]!);
                for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
                ctx.closePath();
              } else {
                ctx.arc(0, 0, r, 0, Math.PI * 2, false);
              }
            }}
          >
            <KonvaImage image={image} crop={crop} x={-r} y={-r} width={2 * r} height={2 * r} />
          </Group>
        )}
      </Group>
      {!image && !failed && !defeated && r * scale >= INITIALS_MIN_RADIUS_PX && (
        <Text
          text={initials(token.name)}
          x={-r}
          y={-r}
          width={2 * r}
          height={2 * r}
          align="center"
          verticalAlign="middle"
          fontFamily="Chakra Petch, sans-serif"
          fontSize={r * 0.85}
          fontStyle="bold"
          fill={BG}
          opacity={token.hidden ? 0.6 : 1}
          listening={false}
        />
      )}
      {defeated && (
        <>
          <Line
            points={[-r * 0.45, -r * 0.45, r * 0.45, r * 0.45]}
            stroke={TEXT_DIM}
            strokeWidth={2 * px}
            listening={false}
          />
          <Line
            points={[r * 0.45, -r * 0.45, -r * 0.45, r * 0.45]}
            stroke={TEXT_DIM}
            strokeWidth={2 * px}
            listening={false}
          />
        </>
      )}
      {failed && (
        <>
          <Circle
            x={r * 0.7}
            y={-r * 0.7}
            radius={Math.max(6 * px, r * 0.3)}
            fill={TURN}
            listening={false}
          />
          <Text
            text="!"
            x={r * 0.7 - 6 * px}
            y={-r * 0.7 - 6 * px}
            width={12 * px}
            height={12 * px}
            align="center"
            verticalAlign="middle"
            fontFamily="Chakra Petch, sans-serif"
            fontStyle="bold"
            fontSize={11 * px}
            fill={BG}
            listening={false}
          />
        </>
      )}
      {pts ? (
        <Line points={pts} closed listening={false} {...outline} />
      ) : (
        <Circle radius={r} listening={false} {...outline} />
      )}
      {selected && <Corners r={frame} px={px} />}
      {showLock && <LockBadge x={reach(pts, r) * 0.78} y={-reach(pts, r) * 0.78} px={px} />}
      {token.hp && token.hp.max > 0 && (
        <HpBar hp={token.hp} width={Math.max(2 * r, 40 * px)} y={-r - 9 * px} scale={scale} />
      )}
      <TokenLabels
        token={token}
        r={token.hostile ? ringR : r}
        px={px}
        scale={scale}
        defeated={defeated}
        showShort={scale >= LABEL_MIN_SCALE || selected || turn || hover}
        showFull={selected || hover}
      />
    </Group>
  );
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Largura do texto na etiqueta (mono 600), para centralizá-la sob o token. */
function textWidth(text: string, size: number): number {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * size * 0.6;
  measureCtx.font = `600 ${size}px JetBrains Mono, monospace`;
  return measureCtx.measureText(text).width;
}

/**
 * Etiquetas do token (prancha 25): a curta embaixo, de 10 a 12 px conforme o zoom, e o nome inteiro
 * acima quando o token está selecionado ou sob o mouse.
 */
function TokenLabels({
  token,
  r,
  px,
  scale,
  defeated,
  showShort,
  showFull,
}: {
  token: TokenView;
  r: number;
  px: number;
  scale: number;
  defeated: boolean;
  showShort: boolean;
  showFull: boolean;
}) {
  const size = Math.min(12, Math.max(10, 12 * scale));
  const short = tokenLabel(token.name);
  const full = token.name.trim();
  const pad = 3;
  const tag = (text: string, y: number, key: string, above: boolean) => {
    const width = textWidth(text, size) + pad * 2;
    const height = size + pad * 2 + 2;
    return (
      <Group
        key={`${key}:${text}`}
        x={-(width * px) / 2}
        y={above ? y - height * px : y}
        scaleX={px}
        scaleY={px}
        listening={false}
      >
        <Rect
          width={width}
          height={height}
          fill="rgba(7,8,13,0.88)"
          stroke={above ? ACCENT : undefined}
          strokeWidth={1}
        />
        <Text
          text={text}
          textDecoration={defeated ? "line-through" : ""}
          fontFamily="JetBrains Mono, monospace"
          fontStyle="600"
          fontSize={size}
          fill={defeated ? TEXT_DIM : TEXT}
          padding={pad}
        />
      </Group>
    );
  };
  return (
    <>
      {showFull && full !== short && tag(full, -r - 14 * px, "full", true)}
      {showShort && tag(short, r + 4 * px, "short", false)}
    </>
  );
}

/** Seleção: quatro cantos de 7 px, 2 px, ciano. */
function Corners({ r, px }: { r: number; px: number }) {
  const len = 7 * px;
  const c = (sx: number, sy: number) => (
    <Line
      key={`${sx}${sy}`}
      points={[sx * r, sy * (r - len), sx * r, sy * r, sx * (r - len), sy * r]}
      stroke={ACCENT}
      strokeWidth={2 * px}
      listening={false}
    />
  );
  return (
    <>
      {c(-1, -1)}
      {c(1, -1)}
      {c(1, 1)}
      {c(-1, 1)}
    </>
  );
}

/** Barra de HP acima do token: verde, âmbar abaixo da metade, vermelha com HP zero. */
function HpBar({
  hp,
  width,
  y,
  scale,
}: {
  hp: { current: number; max: number };
  width: number;
  y: number;
  scale: number;
}) {
  const ratio = Math.min(1, Math.max(0, hp.current / hp.max));
  const color = hp.current <= 0 ? DANGER : ratio <= 0.5 ? TURN : OK;
  const height = 4 / scale;
  return (
    <Group listening={false} x={-width / 2} y={y}>
      <Rect width={width} height={height} fill={SURFACE_3} stroke={BG} strokeWidth={1 / scale} />
      <Rect width={width * ratio} height={height} fill={color} />
    </Group>
  );
}
