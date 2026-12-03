import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type Konva from "konva";
import {
  Circle,
  Group,
  Image as KonvaImage,
  Label,
  Layer,
  Line,
  Rect,
  Shape,
  Stage,
  Tag,
  Text,
} from "react-konva";
import {
  FOG_MAX_BRUSH_POINTS,
  formatMeasureIn,
  measureLine,
  type FogMode,
  type FogShapeInput,
  type FogState,
  PING_COOLDOWN_MS,
  isFogged,
  PING_KINDS,
  type PingKind,
  type PingReply,
  type PingRequest,
  type PresenceUser,
  type RulerLine,
  type RulerState,
  type RulerUnit,
  type SceneView,
  type TokenMove,
  type TokenView,
  type VisionSource,
} from "@vtt/shared";
import { FogLayer } from "./FogLayer";
import { PointerLayer } from "./PointerLayer";
import {
  PingWheel,
  WHEEL_PC,
  WHEEL_TOUCH,
  WHEEL_TOUCH_LIFT,
  wheelSelection,
  type WheelBlock,
} from "./PingWheel";
import { userColor, type CursorEntry, type PingEntry, type PointerSettings } from "./pointers";
import { TokenShape } from "./TokenShape";
import { VisionRings } from "./VisionRings";
import { useImageState } from "./useImage";
import { fitView, zoomAt, zoomBy, type View } from "./view";
import { Icon } from "./icons";
import { Button, IconButton, ToolButton } from "./ui";
import { RailButton, RailSep } from "./Rail";
import { Thumb } from "./TokenCard";
import { ToolPopover, clampSize, useToolSettings, type PopoverTool } from "./ToolPopover";

const DEFAULT_MAP = { width: 2000, height: 1400 };
const RULER_EMIT_INTERVAL_MS = 50;
const MOBILE_MAX_ZOOM = 4;

type Tool = "mover" | "regua" | "ret-revelar" | "ret-cobrir" | "pincel-revelar" | "pincel-cobrir";

// Constantes do canvas, direto do sistema de design (prancha 03 · Mapa).
const BG = "#07080d";
const ACCENT = "#22e5ff";
const GM = "#ff4fa8";
const TEXT = "#e8ecf8";

const fogToolInfo = (tool: Tool): { kind: "rect" | "brush"; mode: FogMode } | null => {
  if (tool === "mover" || tool === "regua") return null;
  return {
    kind: tool.startsWith("ret") ? "rect" : "brush",
    mode: tool.endsWith("revelar") ? "reveal" : "cover",
  };
};

/** Forma de fog sendo desenhada pelo mestre, ainda não enviada. */
type Draft =
  | { kind: "rect"; mode: FogMode; x1: number; y1: number; x2: number; y2: number }
  | { kind: "brush"; mode: FogMode; points: number[] };

/** Cursores e pings (pranchas 19 e 20). Só existem na mesa de verdade, não na prévia do mestre. */
export interface PointerProps {
  users: PresenceUser[];
  cursors: Record<number, CursorEntry>;
  pings: PingEntry[];
  settings: PointerSettings;
  connected: boolean;
  onCursor: (sceneId: number, x: number, y: number) => void;
  onCursorHide: () => void;
  onPing: (request: PingRequest) => Promise<PingReply>;
}

const LONG_PRESS_MS = 450;
const LONG_PRESS_SLOP = 12;
const CURSOR_EMIT_INTERVAL_MS = 40;

interface Wheel {
  /** Centro da roda, em pixels do mapa na tela. */
  cx: number;
  cy: number;
  /** Ponto do mapa (px da imagem) onde o ping vai cair. */
  mapX: number;
  mapY: number;
  touch: boolean;
  by: "key" | "button" | "touch";
  selected: PingKind | null;
  sent: PingKind | null;
  block: WheelBlock;
  /** Item escolhido pelo teclado (setas ou 1 a 5): ganha o contorno de foco (prancha 20). */
  keyboard?: boolean;
  /** Quando abriu: um clique rápido sem escolher nada manda o ping de um clique da ferramenta. */
  openedAt: number;
}

const POPOVER_WIDTH = 300;
/** Distância (na tela) abaixo da qual os tokens formam uma pilha. */
const STACK_PX = 15;
/** A lista da pilha mostra 6 linhas e rola. */
const STACK_ROWS = 6;

interface Stack {
  key: string;
  members: TokenView[];
  x: number;
  y: number;
  radius: number;
}

/**
 * Lista "N tokens aqui" (prancha 30): abre acima da pilha, com a ponta para ela, ou abaixo se não
 * houver espaço; no celular vira uma folha de baixo com linhas de 56 px. Setas sobem e descem,
 * Enter escolhe, Esc fecha.
 */
function StackList({
  stack,
  sheet,
  isGm,
  mapHeight,
  onHover,
  onPick,
  onClose,
  onKeep,
  onLeave,
}: {
  stack: Stack;
  sheet: boolean;
  isGm: boolean;
  mapHeight: number;
  onHover: (id: number | null) => void;
  onPick: (token: TokenView) => void;
  onClose: () => void;
  onKeep: () => void;
  onLeave: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const count = stack.members.length;
  const rows = (
    <div
      className="stack-list-rows"
      role="listbox"
      aria-label="Tokens neste lugar"
      onKeyDown={(e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>(".stack-row") ?? [])];
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(at + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      }}
    >
      {stack.members.map((t) => {
        // Derrotado: o mestre ainda escolhe; o jogador não.
        const locked = t.defeated && !isGm;
        return (
          <button
            key={t.id}
            type="button"
            role="option"
            aria-selected={false}
            className={`stack-row${t.defeated ? " defeated" : ""}`}
            disabled={locked}
            onMouseEnter={() => onHover(t.id)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(t.id)}
            onClick={() => onPick(t)}
          >
            <Thumb token={t} size={28} />
            <span className={t.name.trim() ? "" : "unnamed"}>
              {t.name.trim() || "Token sem nome"}
            </span>
            {isGm && t.hidden && <Icon name="eyeoff" size={16} color={GM} />}
          </button>
        );
      })}
    </div>
  );
  if (sheet) {
    return (
      <div className="stack-sheet" ref={ref} role="dialog" aria-label={`${count} tokens aqui`}>
        <div className="stack-sheet-head">
          <span className="stack-list-title" style={{ padding: 0, border: 0 }}>
            {count} tokens aqui
          </span>
          <IconButton icon="x" label="Fechar" variant="ghost" onClick={onClose} />
        </div>
        {rows}
      </div>
    );
  }
  const height = 34 + Math.min(count, STACK_ROWS) * 44 + (count > STACK_ROWS ? 34 : 0);
  const above =
    stack.y - stack.radius - 16 - height >= 8 || stack.y + stack.radius + height > mapHeight;
  return (
    <div
      ref={ref}
      className="stack-list"
      data-side={above ? "above" : "below"}
      style={
        above
          ? { left: stack.x, top: stack.y - stack.radius - 16 - height }
          : { left: stack.x, top: stack.y + stack.radius + 16 }
      }
      onMouseEnter={onKeep}
      onMouseLeave={onLeave}
    >
      <div className="stack-list-title">{count} tokens aqui</div>
      {rows}
      {count > STACK_ROWS && (
        <div className="stack-list-more">+{count - STACK_ROWS} tokens · role a lista</div>
      )}
      <span className="stack-tip" aria-hidden="true" />
    </div>
  );
}
const POPOVER_GUESS_HEIGHT = 250;
/** Distância do anel de seleção e margem até a borda do mapa (prancha 27). */
const POPOVER_GAP = 24;
const POPOVER_MARGIN = 16;
const POPOVER_TIP = 12;

interface Props {
  scene: SceneView | null;
  /** Prévia do mestre: os jogadores não veem esta cena. */
  preview: boolean;
  rulers: RulerState[];
  isGm: boolean;
  selfId: number;
  /** Tokens da cena mostrada (já filtrados pelo que este usuário pode ver). */
  tokens: TokenView[];
  /** Fog da cena mostrada (null se a cena não tem). */
  fog: FogState | null;
  onFogShape: (shape: FogShapeInput) => void;
  selectedTokenId: number | null;
  onSelectToken: (id: number | null) => void;
  onMoveToken: (move: TokenMove) => void;
  onRuler: (line: RulerLine | null) => void;
  onLeavePreview: () => void;
  /** Token que está na vez da iniciativa. */
  turnTokenId?: number | null;
  /** Há faixa de iniciativa sobre o mapa (a prévia desce para não cobri-la). */
  hasInitiativeBar?: boolean;
  /** Celular: só olhar (arrastar, régua e fog ficam desligados). */
  viewOnly?: boolean;
  /** PC do jogador: cartão ancorado no token selecionado (acompanha pan e zoom). */
  tokenPopover?: (token: TokenView, helpers: { center: () => void }) => ReactNode;
  pointers?: PointerProps;
  /** Pedido de fora para centralizar o mapa num ponto (histórico: "Ir ao ponto"). `n` muda a cada pedido. */
  focusPoint?: { x: number; y: number; n: number } | null;
  /** "Jogadores movem tokens" está ligado? Desligado, o jogador não arrasta e vê o cadeado (prancha 37). */
  playersMove?: boolean;
  /** Um token começou ou terminou de ser arrastado (o aviso de trava muda de texto no meio do arrasto). */
  onDragActive?: (on: boolean) => void;
  /** O mestre escondeu o mapa: o jogador vê a tela "preparando" no lugar da cena. */
  preparing?: boolean;
  /** O mestre mudou a suavidade da borda da névoa desta cena (em quadrados do grid). */
  onFogBlur?: (blur: number) => void;
  /** Visão automática da névoa ligada? (Prancha 46: no lugar da névoa manual.) */
  autoVision?: boolean;
  /** Jogador (ou "Ver como jogador"): círculos de visão que abrem a névoa. */
  vision?: readonly VisionSource[] | null;
  /** Barra esquerda da mesa (prancha 44): as ferramentas do mapa são desenhadas lá dentro. */
  toolsHost?: HTMLElement | null;
}

/** Balão do mapa quando o jogador tenta mover o token com os tokens travados (prancha 37). */
function LockBalloon({ x, y, onDone }: { x: number; y: number; onDone: () => void }) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const timer = setTimeout(() => done.current(), 2200);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="lock-balloon" role="status" style={{ left: x, top: y }}>
      <Icon name="lock" size={14} />
      <span>Travado pelo mestre</span>
    </div>
  );
}

function RulerShape({
  line,
  scene,
  scale,
  mine,
  prefix,
  unit,
}: {
  line: RulerLine;
  scene: SceneView;
  scale: number;
  unit: RulerUnit;
  /** A sua régua tem brilho cheio; as dos outros ficam a 60%. */
  mine: boolean;
  prefix?: string;
}) {
  const text = formatMeasureIn(measureLine(line, scene.gridPx, scene.metersPerSquare), unit);
  return (
    <Group listening={false} opacity={mine ? 1 : 0.6}>
      <Line
        points={[line.x1, line.y1, line.x2, line.y2]}
        stroke={ACCENT}
        strokeWidth={2}
        dash={[8, 6]}
        strokeScaleEnabled={false}
      />
      <Circle x={line.x1} y={line.y1} radius={4 / scale} fill={ACCENT} />
      <Circle x={line.x2} y={line.y2} radius={4 / scale} fill={ACCENT} />
      <Label
        x={(line.x1 + line.x2) / 2}
        y={(line.y1 + line.y2) / 2}
        scaleX={1 / scale}
        scaleY={1 / scale}
      >
        <Tag fill="rgba(7,8,13,0.85)" stroke={ACCENT} strokeWidth={1} />
        <Text
          text={prefix ? `${prefix}: ${text}` : text}
          fontFamily="JetBrains Mono, monospace"
          fontStyle="600"
          fill={TEXT}
          fontSize={12}
          padding={5}
        />
      </Label>
    </Group>
  );
}

export function MapView({
  scene,
  preview,
  rulers,
  isGm,
  viewOnly = false,
  selfId,
  tokens,
  fog,
  onFogShape,
  selectedTokenId,
  onSelectToken,
  onMoveToken,
  onRuler,
  onLeavePreview,
  turnTokenId = null,
  hasInitiativeBar = false,
  tokenPopover,
  pointers,
  focusPoint = null,
  playersMove = true,
  onDragActive,
  preparing = false,
  onFogBlur,
  autoVision = false,
  vision = null,
  toolsHost = null,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const [pickedTool, setTool] = useState<Tool>("mover");
  const tool: Tool = viewOnly ? "mover" : pickedTool;
  const [mine, setMine] = useState<RulerLine | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [settings, changeSettings] = useToolSettings();
  // Popover de configurações da ferramenta (prancha 43), aberto pelo segundo clique nela.
  const [popover, setPopover] = useState<{ tool: PopoverTool; top: number; tip: number } | null>(
    null,
  );
  const [brushCursor, setBrushCursor] = useState<{ x: number; y: number } | null>(null);
  const [pingArmed, setPingArmed] = useState(false);
  const [lockTry, setLockTry] = useState<{ x: number; y: number; n: number } | null>(null);
  const lastEmit = useRef(0);

  // "Tentar" (erro do mapa no celular) pede a imagem de novo.
  const [attempt, setAttempt] = useState(0);
  const { image, failed: imageFailed } = useImageState(
    scene?.imageUrl ? `${scene.imageUrl}${attempt ? `?tentativa=${attempt}` : ""}` : null,
  );
  const map = {
    width: scene?.imageWidth ?? DEFAULT_MAP.width,
    height: scene?.imageHeight ?? DEFAULT_MAP.height,
  };

  // O contêiner só existe quando há cena; sem ela o componente mostra o aviso de mapa vazio.
  const hasScene = scene !== null;
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, height: el.clientHeight }),
    );
    observer.observe(el);
    setSize({ width: el.clientWidth, height: el.clientHeight });
    return () => observer.disconnect();
  }, [hasScene]);

  // Enquadra o mapa quando troca de cena ou quando a imagem muda de tamanho. Feito durante a
  // renderização (e não num efeito) para não piscar o mapa na posição antiga.
  const sceneKey = scene ? `${scene.id}:${map.width}x${map.height}` : "";
  const sized = size.width > 0 && size.height > 0;
  const fitKey = sized ? sceneKey : "";
  const [fittedKey, setFittedKey] = useState("");
  if (fitKey !== fittedKey) {
    setFittedKey(fitKey);
    if (fitKey) setView(fitView(size, map));
  }

  // "Ir ao ponto": centraliza o ponto pedido, mantendo o zoom.
  const [focusApplied, setFocusApplied] = useState(0);
  if (focusPoint && sized && focusPoint.n !== focusApplied) {
    setFocusApplied(focusPoint.n);
    setView((v) => ({
      ...v,
      x: size.width / 2 - focusPoint.x * v.scale,
      y: size.height / 2 - focusPoint.y * v.scale,
    }));
  }

  // Trocar de cena ou de ferramenta cancela uma régua em andamento.
  const rulerKey = `${sceneKey}|${tool}`;
  const [rulerKeyApplied, setRulerKeyApplied] = useState(rulerKey);
  if (rulerKey !== rulerKeyApplied) {
    setRulerKeyApplied(rulerKey);
    setMine(null);
    setDraft(null);
  }
  useEffect(() => {
    onRuler(null);
  }, [rulerKey, onRuler]);

  const pointer = (stage: Konva.Stage) => stage.getRelativePointerPosition();

  // Celular: zoom em níveis de ×1,5 a partir do mapa inteiro (100 %), até 400 %.
  const fitScale = sized ? fitView(size, map).scale : 1;
  const minScale = viewOnly ? fitScale : undefined;
  const maxScale = viewOnly ? fitScale * MOBILE_MAX_ZOOM : undefined;
  const relative = view.scale / fitScale;
  const atMin = relative <= 1.005;
  const atMax = relative >= MOBILE_MAX_ZOOM - 0.005;
  const centre = { x: size.width / 2, y: size.height / 2 };
  const step = (factor: number, at = centre) =>
    setView((v) => zoomBy(v, at, factor, minScale, maxScale));

  // Pinça com dois dedos: zoom contínuo ao redor do ponto médio.
  const pinch = useRef<number | null>(null);
  const onPinch = (e: Konva.KonvaEventObject<TouchEvent>): boolean => {
    const touches = e.evt.touches;
    if (touches.length !== 2) {
      pinch.current = null;
      return false;
    }
    e.evt.preventDefault();
    const stage = e.target.getStage()!;
    if (stage.isDragging()) stage.stopDrag();
    const rect = stage.container().getBoundingClientRect();
    const a = { x: touches[0]!.clientX - rect.left, y: touches[0]!.clientY - rect.top };
    const b = { x: touches[1]!.clientX - rect.left, y: touches[1]!.clientY - rect.top };
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch.current && dist > 0) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const factor = dist / pinch.current;
      setView((v) => zoomBy(v, mid, factor, minScale, maxScale));
    }
    pinch.current = dist;
    return true;
  };

  // Visão automática: o mestre vê o mapa limpo, com o campo de visão de cada token em pontilhado;
  // as ferramentas da névoa manual ficam de lado até ele desligar.
  const gmSources = useMemo(
    () => (autoVision && isGm ? (vision ?? []) : []),
    [autoVision, isGm, vision],
  );
  const fogOn = isGm && !viewOnly && !autoVision && fog?.enabled === true;
  const fogTool = fogOn ? fogToolInfo(tool) : null;
  const brushPx = tool === "pincel-cobrir" ? settings.coverPx : settings.revealPx;
  const brushSize = clampSize(brushPx ?? scene?.gridPx ?? 70);
  const setBrushSize = (px: number) =>
    changeSettings(
      tool === "pincel-cobrir" ? { coverPx: clampSize(px) } : { revealPx: clampSize(px) },
    );

  // Mover: o mapa e os tokens arrastam. Com régua ou fog, o arrasto desenha.
  const panning = tool !== "regua" && !fogTool;

  // ---------- Popover de configurações da ferramenta (prancha 43) ----------
  const popTool = (t: Tool): PopoverTool | null =>
    t === "regua" || t === "pincel-revelar" || t === "pincel-cobrir"
      ? t
      : t === "mover"
        ? null
        : "retangulo";
  const activePop: PopoverTool | null = pingArmed ? "ping" : popTool(tool);
  // Trocar de ferramenta fecha o popover da anterior.
  const [popFor, setPopFor] = useState(activePop);
  if (popFor !== activePop) {
    setPopFor(activePop);
    setPopover(null);
  }
  const popoverOpen = popover !== null;
  useEffect(() => {
    if (!popoverOpen) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest(".tool-pop, .rail")) return;
      setPopover(null);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [popoverOpen]);
  const anchorPopover = (el: HTMLElement) => {
    const wrap = wrapRef.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const centre = r.top - (wrap?.top ?? 0) + r.height / 2;
    const top = Math.max(12, Math.min(centre - 40, size.height - 330));
    return { top, tip: Math.max(12, centre - top - 6) };
  };
  const clickTool = (t: Tool, el: HTMLElement) => {
    const pt = popTool(t);
    if (tool === t && !pingArmed && pt) {
      setPopover((p) => (p ? null : { tool: pt, ...anchorPopover(el) }));
      return;
    }
    setTool(t);
    setPingArmed(false);
    setPopover(null);
  };
  const clickPing = (el: HTMLElement) => {
    if (pingArmed) setPopover((p) => (p ? null : { tool: "ping", ...anchorPopover(el) }));
    else {
      setPingArmed(true);
      setPopover(null);
    }
  };

  // Atalhos das ferramentas, como na dica da barra esquerda: V, R, P, E, C e T.
  const toolKeyRef = useRef<(key: string) => boolean>(() => false);
  toolKeyRef.current = (key) => {
    switch (key) {
      case "v":
        setTool("mover");
        break;
      case "r":
        setTool("regua");
        break;
      case "p":
        if (!pointerOn) return false;
        setPingArmed((on) => !on);
        break;
      case "e":
      case "c":
      case "t":
        if (!fogOn) return false;
        setTool(key === "e" ? "pincel-revelar" : key === "c" ? "pincel-cobrir" : "ret-revelar");
        break;
      default:
        return false;
    }
    if (key !== "p") setPingArmed(false);
    setPopover(null);
    return true;
  };
  useEffect(() => {
    if (viewOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return;
      if (e.code === pointers?.settings.pingKey) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)))
        return;
      if (document.querySelector("[aria-modal='true'], .ping-wheel")) return;
      if (toolKeyRef.current(e.key.toLowerCase())) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewOnly, pointers?.settings.pingKey]);

  // Pincel: [ e ] mudam o tamanho; Shift + rolar também.
  const brushActive = fogTool?.kind === "brush";
  useEffect(() => {
    if (!brushActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "[" && e.key !== "]") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)))
        return;
      e.preventDefault();
      setBrushSize(
        e.key === "]"
          ? Math.max(brushSize + 1, Math.round(brushSize * 1.15))
          : Math.min(brushSize - 1, Math.round(brushSize / 1.15)),
      );
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brushActive, brushSize, tool]);

  // Altura real do cartão ancorado, medida depois de desenhar, para decidir acima ou abaixo.
  const popRef = useRef<HTMLDivElement>(null);
  const [popHeight, setPopHeight] = useState(POPOVER_GUESS_HEIGHT);
  // O cartão só abre com duplo clique no token (ou ao escolher na lista da pilha); o clique simples só seleciona.
  const [cardId, setCardId] = useState<number | null>(null);
  const [lastSelected, setLastSelected] = useState(selectedTokenId);
  if (lastSelected !== selectedTokenId) {
    // Trocou ou limpou a seleção: o cartão do token anterior fecha.
    setLastSelected(selectedTokenId);
    if (cardId !== selectedTokenId) setCardId(null);
  }
  const popoverId = tokenPopover && cardId === selectedTokenId ? cardId : null;
  useLayoutEffect(() => {
    const h = popRef.current?.offsetHeight;
    if (h && Math.abs(h - popHeight) > 1) setPopHeight(h);
  }, [popoverId, popHeight]);

  // Pilha de tokens com a lista aberta e o token da lista sob o mouse (ganha o anel no mapa).
  const [stackKey, setStackKey] = useState<string | null>(null);
  const [stackHover, setStackHover] = useState<number | null>(null);
  const stackTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // ---------- Cursores e pings ----------
  const stageRef = useRef<Konva.Stage>(null);
  const pointerOn = pointers !== undefined && scene !== null && !preview;
  const sceneId = scene?.id ?? 0;
  const [wheel, setWheel] = useState<Wheel | null>(null);
  const wheelRef = useRef<Wheel | null>(null);
  wheelRef.current = wheel;
  const cooldownUntil = useRef(0);
  const lastMouse = useRef<{ x: number; y: number } | null>(null);
  const lastCursorEmit = useRef(0);
  const [selfGhost, setSelfGhost] = useState<{ x: number; y: number } | null>(null);
  const pointersRef = useRef(pointers);
  pointersRef.current = pointers;
  const viewRef = useRef(view);
  viewRef.current = view;
  const myColor = userColor(selfId, isGm, pointers?.users ?? []);

  const local = (clientX: number, clientY: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) };
  };
  const toMap = (sx: number, sy: number) => ({
    x: (sx - viewRef.current.x) / viewRef.current.scale,
    y: (sy - viewRef.current.y) / viewRef.current.scale,
  });

  const showCursor = pointerOn && !viewOnly && pointers.settings.showMyCursor;
  useEffect(() => {
    if (!showCursor) pointersRef.current?.onCursorHide();
  }, [showCursor, sceneId]);

  const blockNow = (): WheelBlock => {
    if (!pointersRef.current?.connected) return { kind: "offline" };
    const wait = cooldownUntil.current - Date.now();
    return wait > 0 && !isGm ? { kind: "wait", waitMs: wait } : null;
  };
  const closeWheel = () => {
    setWheel(null);
    setPingArmed(false);
  };
  const openWheel = (by: Wheel["by"], sx: number, sy: number) => {
    if (!pointerOn) return;
    const touch = by === "touch";
    const at = toMap(sx, sy);
    const next: Wheel = {
      cx: sx,
      cy: touch ? Math.max(sy - WHEEL_TOUCH_LIFT, 0) : sy,
      mapX: at.x,
      mapY: at.y,
      touch,
      by,
      selected: null,
      sent: null,
      block: blockNow(),
      openedAt: Date.now(),
    };
    stageRef.current?.stopDrag();
    setWheel(next);
    if (next.block?.kind === "offline") setTimeout(closeWheel, 2000);
  };
  const moveWheel = (sx: number, sy: number) => {
    const w = wheelRef.current;
    if (!w || w.sent) return;
    const scale = w.touch ? WHEEL_TOUCH : WHEEL_PC;
    const selected = w.block ? null : wheelSelection(sx - w.cx, sy - w.cy, scale, w.touch);
    if (selected !== w.selected) setWheel({ ...w, selected, keyboard: false });
  };
  const finishWheel = () => {
    const w = wheelRef.current;
    if (!w) return;
    if (w.block?.kind === "offline") return; // fecha sozinha em 2 s
    // Clique rápido, sem arrastar até um item: vale o ping de um clique escolhido no popover do Ping.
    const quick = w.by === "button" && !w.selected && !w.block && Date.now() - w.openedAt < 300;
    if ((!w.selected && !quick) || w.block) return closeWheel();
    const kind = w.selected ?? settings.pingKind;
    cooldownUntil.current = Date.now() + PING_COOLDOWN_MS;
    setWheel({ ...w, sent: kind });
    setPingArmed(false);
    void pointersRef.current?.onPing({ kind, sceneId, x: w.mapX, y: w.mapY }).then((reply) => {
      if (!reply.ok && reply.waitMs) cooldownUntil.current = Date.now() + reply.waitMs;
    });
    setTimeout(() => setWheel((cur) => (cur?.sent ? null : cur)), 150);
  };
  const finishRef = useRef(finishWheel);
  finishRef.current = finishWheel;
  const moveRef = useRef(moveWheel);
  moveRef.current = moveWheel;
  const openRef = useRef(openWheel);
  openRef.current = openWheel;

  // Enquanto espera entre pings, o centro da roda mostra o tempo que falta.
  const waiting = wheel?.block?.kind === "wait";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      const wait = cooldownUntil.current - Date.now();
      const next: WheelBlock = wait > 0 ? { kind: "wait", waitMs: wait } : null;
      setWheel((cur) => (cur ? { ...cur, block: next } : cur));
    }, 250);
    return () => clearInterval(timer);
  }, [waiting]);

  // Roda aberta no PC: setas ou 1 a 5 escolhem o item, Enter envia, Esc cancela (prancha 20).
  const wheelOpen = wheel !== null && !wheel.touch;
  useEffect(() => {
    if (!wheelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const w = wheelRef.current;
      if (!w || w.sent) return;
      if (e.key === "Escape") {
        e.preventDefault();
        return closeWheel();
      }
      if (e.key === "Enter") {
        e.preventDefault();
        return finishRef.current();
      }
      if (w.block) return;
      const at = w.selected ? PING_KINDS.indexOf(w.selected) : -1;
      let next: number | null = null;
      if (/^[1-5]$/.test(e.key)) next = Number(e.key) - 1;
      else if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (at + 1) % PING_KINDS.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp")
        next = (at - 1 + PING_KINDS.length) % PING_KINDS.length;
      if (next === null) return;
      e.preventDefault();
      setWheel({ ...w, selected: PING_KINDS[next]!, keyboard: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [wheelOpen]);

  // Tecla da roda: segurar abre, soltar envia.
  const pingKey = pointers?.settings.pingKey;
  useEffect(() => {
    if (!pointerOn || viewOnly || !pingKey) return;
    const typing = (el: EventTarget | null) =>
      el instanceof HTMLElement &&
      (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
    const onDown = (e: KeyboardEvent) => {
      if (e.code !== pingKey || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typing(e.target) || document.querySelector("[aria-modal='true']")) return;
      const at = lastMouse.current;
      if (!at || wheelRef.current) return;
      e.preventDefault();
      openRef.current("key", at.x, at.y);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === pingKey && wheelRef.current?.by === "key") finishRef.current();
    };
    const onBlur = () => {
      if (wheelRef.current?.by === "key") closeWheel();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [pointerOn, viewOnly, pingKey]);

  // Celular: tocar e segurar 450 ms abre a roda; pinça e arrastar não abrem.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !pointerOn) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let start: { x: number; y: number } | null = null;
    const cancel = () => {
      clearTimeout(timer);
      timer = undefined;
      start = null;
    };
    const onStart = (e: TouchEvent) => {
      cancel();
      if (e.touches.length !== 1) return;
      const t = e.touches[0]!;
      const at = local(t.clientX, t.clientY);
      start = at;
      timer = setTimeout(() => {
        if (!start) return;
        navigator.vibrate?.(30);
        openRef.current("touch", start.x, start.y);
        timer = undefined;
      }, LONG_PRESS_MS);
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return cancel();
      const t = e.touches[0]!;
      const at = local(t.clientX, t.clientY);
      if (wheelRef.current?.touch) {
        e.preventDefault();
        moveRef.current(at.x, at.y);
      } else if (start && Math.hypot(at.x - start.x, at.y - start.y) > LONG_PRESS_SLOP) {
        cancel();
      }
    };
    const onEnd = () => {
      cancel();
      if (wheelRef.current?.touch) finishRef.current();
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      cancel();
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [pointerOn, hasScene]);

  const onWrapPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    const at = local(e.clientX, e.clientY);
    lastMouse.current = at;
    const overUi = e.target instanceof Element && e.target.closest(".tool-pop, .rail");
    if (fogTool?.kind === "brush" && !overUi) setBrushCursor(at);
    if (wheelRef.current && !wheelRef.current.touch) return moveWheel(at.x, at.y);
    if (!showCursor) return;
    const now = Date.now();
    if (now - lastCursorEmit.current < CURSOR_EMIT_INTERVAL_MS) return;
    lastCursorEmit.current = now;
    const p = toMap(at.x, at.y);
    pointers.onCursor(sceneId, p.x, p.y);
    if (isGm) {
      // Prévia: o mestre vê onde está o próprio cursor quando os jogadores não o veem.
      const hidden = autoVision
        ? isFogged({ enabled: true, shapes: [], vision: gmSources }, p.x, p.y)
        : fog
          ? isFogged(fog, p.x, p.y)
          : false;
      setSelfGhost(hidden ? p : null);
    }
  };
  const onWrapPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    lastMouse.current = null;
    setBrushCursor(null);
    setSelfGhost(null);
    if (showCursor) pointers.onCursorHide();
  };
  // Alt + clique no mapa, ou o botão Ping da barra seguido de um clique: abre a roda no ponto;
  // soltar o botão do mouse envia. Roda na fase de captura para o Konva não começar a arrastar
  // o mapa ou o token embaixo.
  const onWrapPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    if (!pingArmed && !(e.altKey && pointerOn && !viewOnly)) return;
    if (wheelRef.current) return;
    const at = local(e.clientX, e.clientY);
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    openWheel("button", at.x, at.y);
  };
  const onWrapPointerUp = () => {
    if (wheelRef.current?.by === "button") finishWheel();
  };

  const startRuler = useCallback(
    (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (fogTool) {
        const p = pointer(event.target.getStage()!);
        if (!p) return;
        setDraft(
          fogTool.kind === "rect"
            ? { kind: "rect", mode: fogTool.mode, x1: p.x, y1: p.y, x2: p.x, y2: p.y }
            : { kind: "brush", mode: fogTool.mode, points: [p.x, p.y] },
        );
        return;
      }
      if (tool !== "regua") return;
      const p = pointer(event.target.getStage()!);
      if (!p) return;
      setMine({ x1: p.x, y1: p.y, x2: p.x, y2: p.y });
    },
    [tool, fogTool],
  );

  const moveRuler = useCallback(
    (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (draft) {
        const p = pointer(event.target.getStage()!);
        if (!p) return;
        if (draft.kind === "rect") {
          setDraft({ ...draft, x2: p.x, y2: p.y });
        } else if (draft.points.length < FOG_MAX_BRUSH_POINTS * 2) {
          const n = draft.points.length;
          const dx = p.x - draft.points[n - 2]!;
          const dy = p.y - draft.points[n - 1]!;
          // Pontos muito próximos não mudam o traço; pular deixa a forma pequena.
          if (Math.hypot(dx, dy) * view.scale >= 3) {
            setDraft({ ...draft, points: [...draft.points, p.x, p.y] });
          }
        }
        return;
      }
      if (tool !== "regua" || !mine) return;
      const p = pointer(event.target.getStage()!);
      if (!p) return;
      const next = { ...mine, x2: p.x, y2: p.y };
      setMine(next);
      const now = Date.now();
      if (now - lastEmit.current >= RULER_EMIT_INTERVAL_MS) {
        lastEmit.current = now;
        onRuler(next);
      }
    },
    [tool, mine, onRuler, draft, view.scale],
  );

  const endRuler = useCallback(() => {
    if (draft) {
      setDraft(null);
      if (draft.kind === "rect") {
        const x = Math.min(draft.x1, draft.x2);
        const y = Math.min(draft.y1, draft.y2);
        const w = Math.abs(draft.x2 - draft.x1);
        const h = Math.abs(draft.y2 - draft.y1);
        // Um clique sem arrastar não cria uma forma de tamanho zero.
        if (w * view.scale >= 4 && h * view.scale >= 4) {
          onFogShape({ kind: "rect", mode: draft.mode, x, y, w, h });
        }
      } else {
        onFogShape({ kind: "brush", mode: draft.mode, size: brushSize, points: draft.points });
      }
      return;
    }
    if (!mine) return;
    setMine(null);
    onRuler(null);
  }, [mine, onRuler, draft, onFogShape, brushSize, view.scale]);

  if (!scene && preparing) {
    return (
      <div className="map-empty preparing" role="status">
        <Icon name="eyeoff" size={32} />
        <strong>O mestre está preparando o mapa</strong>
        <span>Assim que ele mostrar, a cena aparece aqui.</span>
      </div>
    );
  }
  if (!scene) {
    return (
      <div className="map-empty">
        <Icon name="map" size={32} />
        <strong>Nenhuma cena ativa</strong>
        <span>
          {isGm
            ? "Crie uma cena na aba Cena do painel e ative-a para os jogadores."
            : "Aguarde o mestre ativar uma cena."}
        </span>
      </div>
    );
  }

  // Grade: rgba(255,255,255,.07), e a cada 5 quadrados .16.
  // Quando a imagem não é múltipla do quadrado, a última coluna (ou linha) fica menor
  // e não teria a linha da borda; a linha fina fecha a grade na borda direita e na de baixo.
  const gridLines = (ctx: Konva.Context, shape: Konva.Shape, major: boolean) => {
    const step = scene.gridPx;
    ctx.beginPath();
    for (let i = 0, x = 0; x <= map.width; i++, x += step) {
      if ((i % 5 === 0) !== major) continue;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, map.height);
    }
    for (let j = 0, y = 0; y <= map.height; j++, y += step) {
      if ((j % 5 === 0) !== major) continue;
      ctx.moveTo(0, y);
      ctx.lineTo(map.width, y);
    }
    if (!major) {
      if (map.width % step !== 0) {
        ctx.moveTo(map.width, 0);
        ctx.lineTo(map.width, map.height);
      }
      if (map.height % step !== 0) {
        ctx.moveTo(0, map.height);
        ctx.lineTo(map.width, map.height);
      }
    }
    ctx.fillStrokeShape(shape);
  };

  // ---------- Pilha de tokens (prancha 30, seção 03) ----------
  // Dois ou mais tokens a menos de 15 px um do outro (na tela) formam uma pilha.
  const stacks = (() => {
    const pts = tokens.map((t) => ({
      t,
      x: view.x + t.x * view.scale,
      y: view.y + t.y * view.scale,
    }));
    const parent = pts.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        if (Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y) < STACK_PX) {
          parent[find(i)] = find(j);
        }
      }
    }
    const groups = new Map<number, typeof pts>();
    pts.forEach((p, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), p]));
    const rank = (t: TokenView) => (turnTokenId === t.id ? 0 : selectedTokenId === t.id ? 1 : 2);
    return [...groups.values()]
      .filter((g) => g.length > 1)
      .map((g) => {
        const members = g.map((p) => p.t).sort((a, b) => rank(a) - rank(b) || a.id - b.id);
        const top = g.find((p) => p.t.id === members[0]!.id)!;
        const radius = (top.t.size * scene.gridPx * view.scale) / 2;
        return { key: members.map((m) => m.id).join("-"), members, x: top.x, y: top.y, radius };
      });
  })();
  const stackOf = (id: number) => stacks.find((s) => s.members.some((m) => m.id === id));
  const openStack = stacks.find((s) => s.key === stackKey) ?? null;
  const pickFromStack = (token: TokenView) => {
    setStackKey(null);
    setStackHover(null);
    onSelectToken(token.id);
    setCardId(token.id);
  };

  // Cartão ancorado: acima do token (ou abaixo, se não couber), preso às bordas do mapa.
  const popoverToken = popoverId !== null ? (tokens.find((t) => t.id === popoverId) ?? null) : null;
  const popoverPos = (() => {
    if (!popoverToken) return null;
    const cx = view.x + popoverToken.x * view.scale;
    const cy = view.y + popoverToken.y * view.scale;
    const radius = (popoverToken.size * scene.gridPx * view.scale) / 2;
    // Abre acima do token; se não couber, vira para baixo. Desliza para ficar inteiro no mapa.
    const height = popHeight;
    const above = cy - radius - POPOVER_GAP - height >= POPOVER_MARGIN;
    const maxLeft = Math.max(POPOVER_MARGIN, size.width - POPOVER_WIDTH - POPOVER_MARGIN);
    const left = Math.min(Math.max(cx - POPOVER_WIDTH / 2, POPOVER_MARGIN), maxLeft);
    const top = above
      ? cy - radius - POPOVER_GAP - height
      : Math.min(
          cy + radius + POPOVER_GAP,
          Math.max(POPOVER_MARGIN, size.height - height - POPOVER_MARGIN),
        );
    const tip = Math.min(Math.max(cx - left, 20), POPOVER_WIDTH - 20);
    return { left, top, above, tip };
  })();

  return (
    <div
      className="map"
      ref={wrapRef}
      data-tool={pingArmed ? "ping" : fogTool ? "fog" : tool === "regua" ? "regua" : "mover"}
      onPointerMove={onWrapPointerMove}
      onPointerLeave={onWrapPointerLeave}
      onPointerDownCapture={onWrapPointerDown}
      onPointerUp={onWrapPointerUp}
    >
      {sized && (
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          x={view.x}
          y={view.y}
          scaleX={view.scale}
          scaleY={view.scale}
          draggable={panning && !pingArmed && !wheel}
          onDragEnd={(e) => {
            if (e.target === e.target.getStage())
              setView((v) => ({ ...v, x: e.target.x(), y: e.target.y() }));
          }}
          onWheel={(e) => {
            e.evt.preventDefault();
            const stage = e.target.getStage()!;
            const dy = e.evt.deltaY || e.evt.deltaX;
            // Shift + rolar com o pincel muda o tamanho dele, não o zoom.
            if (e.evt.shiftKey && fogTool?.kind === "brush") {
              setBrushSize(Math.round(dy < 0 ? brushSize * 1.1 + 1 : brushSize / 1.1 - 1));
              return;
            }
            const p = stage.getPointerPosition();
            if (p) setView((v) => zoomAt(v, p, dy < 0 ? 1 : -1));
          }}
          onClick={(e) => {
            if (!e.target.findAncestor(".token", true)) {
              onSelectToken(null);
              setStackKey(null);
            }
          }}
          onMouseDown={startRuler}
          onTouchStart={startRuler}
          onMouseMove={moveRuler}
          onTouchMove={(e) => {
            if (!onPinch(e)) moveRuler(e);
          }}
          onDblTap={(e) => {
            const p = e.target.getStage()?.getPointerPosition();
            if (p) step(1.5, p);
          }}
          onMouseUp={endRuler}
          onTouchEnd={() => {
            pinch.current = null;
            endRuler();
          }}
          onMouseLeave={endRuler}
        >
          <Layer
            onDragStart={(e) => e.target.name() === "token" && onDragActive?.(true)}
            onDragEnd={(e) => e.target.name() === "token" && onDragActive?.(false)}
          >
            <Rect width={map.width} height={map.height} fill={BG} />
            {image && (
              <KonvaImage image={image} width={map.width} height={map.height} listening={false} />
            )}
            {scene.gridVisible && (
              <>
                <Shape
                  sceneFunc={(ctx, shape) => gridLines(ctx, shape, false)}
                  stroke="rgba(255,255,255,0.07)"
                  strokeWidth={1}
                  strokeScaleEnabled={false}
                  listening={false}
                />
                <Shape
                  sceneFunc={(ctx, shape) => gridLines(ctx, shape, true)}
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth={1}
                  strokeScaleEnabled={false}
                  listening={false}
                />
              </>
            )}
            {autoVision ? (
              isGm ? (
                gmSources.length > 0 && (
                  <VisionRings sources={gmSources} tokens={tokens} map={map} scale={view.scale} />
                )
              ) : (
                <FogLayer
                  shapes={[]}
                  map={map}
                  translucent={false}
                  gridPx={scene.gridPx}
                  blur={fog?.blur ?? 0}
                  vision={vision ?? []}
                />
              )
            ) : (
              fog?.enabled && (
                <FogLayer
                  shapes={fog.shapes}
                  map={map}
                  translucent={isGm}
                  gridPx={scene.gridPx}
                  blur={fog.blur}
                />
              )
            )}
            {[...tokens]
              .sort((a, b) => {
                // Embaixo os derrotados; em cima o selecionado e, por último, o da vez (prancha 25).
                const rank = (t: TokenView) =>
                  turnTokenId === t.id ? 2 : selectedTokenId === t.id ? 1 : 0;
                return (
                  Number(b.defeated) - Number(a.defeated) ||
                  rank(a) - rank(b) ||
                  b.size - a.size ||
                  a.id - b.id
                );
              })
              .map((token) => (
                <TokenShape
                  key={token.id}
                  token={token}
                  gridPx={scene.gridPx}
                  map={map}
                  scale={view.scale}
                  draggable={
                    !viewOnly && panning && (isGm || (playersMove && token.ownerId === selfId))
                  }
                  lockedMine={!viewOnly && !isGm && !playersMove && token.ownerId === selfId}
                  showLock={!playersMove && token.ownerId !== null}
                  onLockedTry={(at) => setLockTry({ ...at, n: Date.now() })}
                  turn={turnTokenId === token.id}
                  selected={
                    selectedTokenId === token.id || (openStack !== null && stackHover === token.id)
                  }
                  onSelect={() => onSelectToken(token.id)}
                  onOpen={
                    tokenPopover && !stackOf(token.id)
                      ? () => {
                          onSelectToken(token.id);
                          setCardId(token.id);
                        }
                      : undefined
                  }
                  onPick={stackOf(token.id) ? () => setStackKey(stackOf(token.id)!.key) : undefined}
                  onMove={onMoveToken}
                />
              ))}
            {draft?.kind === "rect" && (
              <Rect
                x={Math.min(draft.x1, draft.x2)}
                y={Math.min(draft.y1, draft.y2)}
                width={Math.abs(draft.x2 - draft.x1)}
                height={Math.abs(draft.y2 - draft.y1)}
                fill={draft.mode === "reveal" ? "rgba(34,229,255,0.25)" : "rgba(255,79,168,0.3)"}
                stroke={draft.mode === "reveal" ? ACCENT : GM}
                strokeWidth={1.5}
                strokeScaleEnabled={false}
                dash={[6, 4]}
                listening={false}
              />
            )}
            {draft?.kind === "brush" && (
              <Line
                points={
                  draft.points.length === 2 ? [...draft.points, ...draft.points] : draft.points
                }
                stroke={draft.mode === "reveal" ? "rgba(34,229,255,0.35)" : "rgba(255,79,168,0.4)"}
                strokeWidth={brushSize}
                lineCap="round"
                lineJoin="round"
                listening={false}
              />
            )}
            {rulers.map((r) => (
              <RulerShape
                key={r.userId}
                line={r}
                scene={scene}
                scale={view.scale}
                mine={false}
                unit={settings.rulerUnit}
                prefix={r.name}
              />
            ))}
            {mine && (
              <RulerShape
                line={mine}
                scene={scene}
                scale={view.scale}
                unit={settings.rulerUnit}
                mine
              />
            )}
          </Layer>
        </Stage>
      )}

      {pointerOn && sized && (
        <PointerLayer
          view={view}
          size={size}
          sceneId={sceneId}
          users={pointers.users}
          selfId={selfId}
          cursors={pointers.cursors}
          pings={pointers.pings}
          seeCursors={pointers.settings.seeCursors}
          seePings={pointers.settings.seePings}
          selfGhost={isGm && showCursor ? selfGhost : null}
          onCenter={(x, y) =>
            setView((v) => ({
              ...v,
              x: size.width / 2 - x * v.scale,
              y: size.height / 2 - y * v.scale,
            }))
          }
        />
      )}
      {wheel && (
        <PingWheel
          x={wheel.cx}
          y={wheel.cy}
          scale={wheel.touch ? WHEEL_TOUCH : WHEEL_PC}
          color={myColor}
          selected={wheel.selected}
          sent={wheel.sent}
          block={wheel.block}
          keyboard={wheel.keyboard === true}
        />
      )}
      {!viewOnly &&
        toolsHost &&
        createPortal(
          <>
            <RailButton
              icon="move"
              label="Mover"
              shortcut="V"
              pressed={tool === "mover" && !pingArmed}
              onClick={(el) => clickTool("mover", el)}
            />
            <RailButton
              icon="ruler"
              label="Régua"
              shortcut="R"
              pressed={tool === "regua"}
              onClick={(el) => clickTool("regua", el)}
            />
            {pointerOn && (
              <RailButton
                icon="ring"
                label="Ping"
                shortcut="P"
                pressed={pingArmed}
                onClick={(el) => clickPing(el)}
              />
            )}
            {fogOn && (
              <>
                <RailSep />
                <RailButton
                  gm
                  icon="eye"
                  label="Revelar"
                  shortcut="E"
                  pressed={tool === "pincel-revelar"}
                  onClick={(el) => clickTool("pincel-revelar", el)}
                />
                <RailButton
                  gm
                  icon="fog"
                  label="Cobrir"
                  shortcut="C"
                  pressed={tool === "pincel-cobrir"}
                  onClick={(el) => clickTool("pincel-cobrir", el)}
                />
                <RailButton
                  gm
                  icon="rect"
                  label="Retângulo"
                  shortcut="T"
                  pressed={tool === "ret-revelar" || tool === "ret-cobrir"}
                  onClick={(el) =>
                    clickTool(tool === "ret-cobrir" ? "ret-cobrir" : "ret-revelar", el)
                  }
                />
              </>
            )}
          </>,
          toolsHost,
        )}
      {!viewOnly && popover && scene && (
        <ToolPopover
          tool={popover.tool}
          settings={{
            ...settings,
            rectMode: tool === "ret-cobrir" ? "cover" : "reveal",
          }}
          onSettings={(patch) => {
            if (patch.rectMode) {
              setTool(patch.rectMode === "cover" ? "ret-cobrir" : "ret-revelar");
              delete patch.rectMode;
            }
            if (Object.keys(patch).length) changeSettings(patch);
          }}
          gridPx={scene.gridPx}
          metersPerSquare={scene.metersPerSquare}
          blur={fog?.blur ?? 0}
          onBlur={(blur) => onFogBlur?.(blur)}
          onClose={() => setPopover(null)}
          style={{ top: popover.top, tipTop: popover.tip }}
        />
      )}
      {!viewOnly && brushActive && (popover || brushCursor) && (
        <span
          className={`brush-preview${fogTool?.mode === "cover" ? " cover" : ""}`}
          aria-hidden="true"
          style={{
            width: brushSize * view.scale,
            height: brushSize * view.scale,
            left: popover ? size.width / 2 : brushCursor!.x,
            top: popover ? size.height / 2 : brushCursor!.y,
          }}
        />
      )}
      {lockTry && (
        <LockBalloon key={lockTry.n} x={lockTry.x} y={lockTry.y} onDone={() => setLockTry(null)} />
      )}
      {viewOnly ? (
        <>
          <div className="m-zoom-chip" role="status">
            <span className={atMin ? "dim" : ""}>
              {atMin ? "MAPA INTEIRO" : `ZOOM ${Math.round(relative * 100)} %`}
            </span>
          </div>
          <div className="m-zoom" role="group" aria-label="Zoom do mapa">
            <button
              type="button"
              aria-label="Aproximar"
              disabled={atMax || imageFailed}
              onClick={() => step(1.5)}
            >
              <Icon name="plus" size={24} />
            </button>
            <hr />
            <button
              type="button"
              aria-label="Afastar"
              disabled={atMin || imageFailed}
              onClick={() => step(1 / 1.5)}
            >
              <Icon name="minus" size={24} />
            </button>
            <hr className="strong" />
            <button
              type="button"
              aria-label="Ajustar"
              disabled={atMin || imageFailed}
              onClick={() => setView(fitView(size, map))}
            >
              <Icon name="fit" size={24} />
            </button>
          </div>
          {imageFailed && (
            <div className="m-map-error" role="alert">
              <Icon name="alert" size={18} color="var(--danger)" />
              <span>O mapa não carregou.</span>
              <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
                Tentar
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="map-zoom">
          <ToolButton
            icon="minus"
            label="Afastar"
            onClick={() => setView((v) => zoomAt(v, centre, -1))}
          />
          <span>{Math.round(view.scale * 100)}%</span>
          <ToolButton
            icon="plus"
            label="Aproximar"
            onClick={() => setView((v) => zoomAt(v, centre, 1))}
          />
          <ToolButton icon="fit" label="Ajustar" onClick={() => setView(fitView(size, map))} />
        </div>
      )}
      {sized &&
        stacks.map((stack) => (
          <button
            key={stack.key}
            type="button"
            className="stack-badge"
            style={{ left: stack.x + stack.radius * 0.75, top: stack.y + stack.radius * 0.75 }}
            aria-label={`${stack.members.length} tokens aqui`}
            aria-expanded={stackKey === stack.key}
            onPointerEnter={(e) => {
              if (e.pointerType !== "mouse") return;
              clearTimeout(stackTimer.current);
              setStackKey(stack.key);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== "mouse") return;
              stackTimer.current = setTimeout(() => setStackKey(null), 250);
            }}
            onClick={() => {
              clearTimeout(stackTimer.current);
              setStackKey(stack.key);
            }}
          >
            {stack.members.length}
          </button>
        ))}
      {openStack && (
        <StackList
          stack={openStack}
          sheet={viewOnly}
          isGm={isGm}
          mapHeight={size.height}
          onHover={setStackHover}
          onPick={pickFromStack}
          onClose={() => {
            setStackKey(null);
            setStackHover(null);
          }}
          onKeep={() => clearTimeout(stackTimer.current)}
          onLeave={() => {
            stackTimer.current = setTimeout(() => {
              setStackKey(null);
              setStackHover(null);
            }, 250);
          }}
        />
      )}
      {popoverToken && tokenPopover && popoverPos && (
        <div
          className="token-pop"
          ref={popRef}
          data-side={popoverPos.above ? "above" : "below"}
          style={{ left: popoverPos.left, top: popoverPos.top, width: POPOVER_WIDTH }}
        >
          {tokenPopover(popoverToken, {
            center: () =>
              setView((v) => ({
                ...v,
                x: size.width / 2 - popoverToken.x * v.scale,
                y: size.height / 2 - popoverToken.y * v.scale,
              })),
          })}
          <span
            className="token-pop-tip"
            style={{ left: popoverPos.tip - POPOVER_TIP }}
            aria-hidden="true"
          />
        </div>
      )}
      {preview && (
        <div className={`map-preview ${hasInitiativeBar ? "has-init" : ""}`} role="status">
          <Icon name="eye" size={16} color={GM} />
          Prévia: os jogadores não veem esta cena
          <Button size="sm" onClick={onLeavePreview}>
            Voltar à cena ativa
          </Button>
        </div>
      )}
    </div>
  );
}
