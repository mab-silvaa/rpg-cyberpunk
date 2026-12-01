import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Icon, type IconName } from "./icons";
import type { RailState } from "./Rail";
import { Badge, Button, IconButton } from "./ui";

/* Popups da mesa (prancha 44): cada menu da barra esquerda abre num popup que o usuário arrasta,
 * redimensiona, minimiza e pode soltar numa janela do navegador. */

export interface PopupRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PopupMeta {
  key: string;
  title: string;
  icon: IconName;
  /** Tamanho da primeira abertura. */
  size: { w: number; h: number };
  /** Pode sair para uma janela solta do navegador? */
  popout: boolean;
  /** O conteúdo cuida do próprio espaço (sem o padding de 16 px do painel). */
  bare?: boolean;
}

interface Entry {
  openedAt: number;
  focusedAt: number;
  minimized: boolean;
  popped: boolean;
}

/** No máximo 4 abertos; o quinto fecha o mais antigo. */
export const MAX_OPEN_POPUPS = 4;
export const POPUP_MIN_W = 320;
export const POPUP_MIN_H = 240;
/** Altura da barra de título. */
export const POPUP_TITLE_H = 40;
const SNAP_PX = 16;
const STORE_KEY = "salandra.popups";

function loadRects(): Record<string, PopupRect> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Record<string, PopupRect>;
    const clean: Record<string, PopupRect> = {};
    for (const [key, r] of Object.entries(raw)) {
      if ([r.x, r.y, r.w, r.h].every((n) => Number.isFinite(n))) clean[key] = r;
    }
    return clean;
  } catch {
    return {};
  }
}

/** Endereço de um menu numa janela própria (segundo monitor). */
export const menuWindowUrl = (key: string): string => `/?menu=${encodeURIComponent(key)}`;

export type PopupManager = ReturnType<typeof usePopups>;

/**
 * Estado dos popups: quais estão abertos, qual está na frente, posição lembrada por menu neste
 * navegador e as janelas soltas. Com `docked`, só um menu por vez (encaixado à direita).
 */
export function usePopups({
  metas,
  docked,
  initial = [],
  onBlocked,
}: {
  metas: Record<string, PopupMeta>;
  docked: boolean;
  initial?: string[];
  onBlocked: () => void;
}) {
  const seq = useRef(0);
  const [entries, setEntries] = useState<Record<string, Entry>>(() => {
    const first: Record<string, Entry> = {};
    for (const key of initial) {
      first[key] = {
        openedAt: ++seq.current,
        focusedAt: seq.current,
        minimized: false,
        popped: false,
      };
    }
    return first;
  });
  const [rects, setRects] = useState<Record<string, PopupRect>>(loadRects);
  const [notice, setNotice] = useState<string | null>(null);
  const wins = useRef(new Map<string, Window>());

  const setRect = useCallback((key: string, rect: PopupRect) => {
    setRects((current) => {
      const next = { ...current, [key]: rect };
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(next));
      } catch {
        /* sem armazenamento: só vale nesta sessão */
      }
      return next;
    });
  }, []);

  const open = useCallback(
    (key: string) => {
      setNotice(null);
      setEntries((current) => {
        const now = ++seq.current;
        const existing = current[key];
        if (existing) {
          return { ...current, [key]: { ...existing, minimized: false, focusedAt: now } };
        }
        let next = { ...current };
        // Quem está em janela solta não ocupa espaço na mesa.
        const live = () => Object.keys(next).filter((k) => !next[k]!.popped);
        while (live().length >= (docked ? 1 : MAX_OPEN_POPUPS)) {
          const oldest = live().sort((a, b) => next[a]!.openedAt - next[b]!.openedAt)[0]!;
          const { [oldest]: _gone, ...rest } = next;
          void _gone;
          next = rest;
        }
        next[key] = { openedAt: now, focusedAt: now, minimized: false, popped: false };
        return next;
      });
    },
    [docked],
  );

  const focus = useCallback((key: string) => {
    setEntries((current) => {
      const entry = current[key];
      if (!entry) return current;
      return { ...current, [key]: { ...entry, focusedAt: ++seq.current } };
    });
  }, []);

  const close = useCallback((key: string) => {
    setNotice((n) => (n === key ? null : n));
    setEntries((current) => {
      if (!current[key]) return current;
      const { [key]: _gone, ...rest } = current;
      void _gone;
      return rest;
    });
  }, []);

  const minimize = useCallback((key: string) => {
    setEntries((current) => {
      const entry = current[key];
      return entry ? { ...current, [key]: { ...entry, minimized: true } } : current;
    });
  }, []);

  /** A janela solta voltou (ou foi fechada): o popup reaparece onde estava. */
  const settle = useCallback((key: string) => {
    wins.current.delete(key);
    setNotice((n) => (n === key ? null : n));
    setEntries((current) => {
      const entry = current[key];
      return entry && entry.popped
        ? { ...current, [key]: { ...entry, popped: false, focusedAt: ++seq.current } }
        : current;
    });
  }, []);

  const popout = useCallback(
    (key: string): boolean => {
      const meta = metas[key];
      if (!meta) return false;
      const win = window.open(
        menuWindowUrl(key),
        `salandra-menu-${key}`,
        `popup=yes,width=${Math.min(meta.size.w, 1000)},height=${Math.min(meta.size.h + 60, 820)},resizable=yes,scrollbars=yes`,
      );
      if (!win) {
        onBlocked();
        return false;
      }
      win.focus();
      wins.current.set(key, win);
      setEntries((current) => {
        const existing = current[key] ?? {
          openedAt: ++seq.current,
          focusedAt: seq.current,
          minimized: false,
          popped: false,
        };
        return { ...current, [key]: { ...existing, popped: true } };
      });
      return true;
    },
    [metas, onBlocked],
  );

  const bringBack = useCallback(
    (key: string) => {
      wins.current.get(key)?.close();
      settle(key);
    },
    [settle],
  );

  // Fechar a janela solta traz o popup de volta para o mesmo lugar.
  const anyPopped = Object.values(entries).some((e) => e.popped);
  useEffect(() => {
    if (!anyPopped) return;
    const timer = window.setInterval(() => {
      for (const [key, win] of wins.current) if (win.closed) settle(key);
    }, 600);
    return () => window.clearInterval(timer);
  }, [anyPopped, settle]);
  // Sem a mesa, as janelas soltas ficariam órfãs.
  useEffect(() => {
    const closeAll = () => wins.current.forEach((w) => w.close());
    window.addEventListener("pagehide", closeAll);
    return () => window.removeEventListener("pagehide", closeAll);
  }, []);

  const front =
    Object.entries(entries)
      .filter(([, e]) => !e.popped && !e.minimized)
      .sort((a, b) => b[1].focusedAt - a[1].focusedAt)[0]?.[0] ?? null;

  /** Clique no ícone da barra (ou a tecla do menu). */
  const toggle = useCallback(
    (key: string) => {
      const entry = entries[key];
      if (entry?.popped) {
        wins.current.get(key)?.focus();
        setNotice(key);
      } else if (!entry || entry.minimized) open(key);
      else if (front !== key) focus(key);
      else close(key);
    },
    [entries, front, open, focus, close],
  );

  const stateOf = (key: string): RailState => {
    const entry = entries[key];
    if (!entry) return undefined;
    if (entry.popped) return "popped";
    return key === front ? "front" : "behind";
  };

  return {
    entries,
    rects,
    front,
    notice,
    dismissNotice: () => setNotice(null),
    stateOf,
    open,
    close,
    focus,
    minimize,
    popout,
    bringBack,
    toggle,
    setRect,
  };
}

/** Posição da primeira abertura: o primeiro vão livre da direita para a esquerda; sem vão, escalonado. */
function defaultRect(
  meta: PopupMeta,
  index: number,
  area: { w: number; h: number },
  taken: PopupRect[] = [],
): PopupRect {
  const w = Math.min(meta.size.w, area.w * 0.9);
  const h = Math.min(meta.size.h, area.h * 0.9);
  const overlaps = (r: PopupRect) =>
    taken.some((o) => r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y);
  for (let x = area.w - w - 16; x >= 16; x -= w + 16) {
    const free = { x, y: 16, w, h };
    if (!overlaps(free)) return free;
  }
  return { x: area.w - w - 16 - index * 32, y: 16 + index * 32, w, h };
}

/** Mantém o popup dentro da área: tamanho entre o mínimo e 90 % dela, barra de título à vista. */
function clampRect(r: PopupRect, area: { w: number; h: number }, minimized: boolean): PopupRect {
  const w = Math.max(Math.min(POPUP_MIN_W, area.w), Math.min(r.w, area.w * 0.9));
  const h = Math.max(Math.min(POPUP_MIN_H, area.h), Math.min(r.h, area.h * 0.9));
  const shownH = minimized ? POPUP_TITLE_H + 2 : h;
  return {
    w,
    h,
    x: Math.max(0, Math.min(r.x, area.w - w)),
    y: Math.max(0, Math.min(r.y, area.h - shownH)),
  };
}

/** Gruda a 16 px da borda da área ou de outro popup; devolve as guias ciano. */
function snapRect(
  r: PopupRect,
  others: PopupRect[],
  area: { w: number; h: number },
): { rect: PopupRect; guide: { x?: number; y?: number } } {
  let { x, y } = r;
  const guide: { x?: number; y?: number } = {};
  let bestX = SNAP_PX + 1;
  let bestY = SNAP_PX + 1;
  const tryX = (edge: number, target: number, asRight: boolean) => {
    const d = Math.abs(edge - target);
    if (d < bestX) {
      bestX = d;
      x = asRight ? target - r.w : target;
      guide.x = target;
    }
  };
  const tryY = (edge: number, target: number, asBottom: boolean) => {
    const d = Math.abs(edge - target);
    if (d < bestY) {
      bestY = d;
      y = asBottom ? target - r.h : target;
      guide.y = target;
    }
  };
  tryX(r.x, 0, false);
  tryX(r.x + r.w, area.w, true);
  tryY(r.y, 0, false);
  tryY(r.y + r.h, area.h, true);
  for (const o of others) {
    tryX(r.x, o.x + o.w, false);
    tryX(r.x + r.w, o.x, true);
    tryY(r.y, o.y + o.h, false);
    tryY(r.y + r.h, o.y, true);
  }
  return { rect: { ...r, x, y }, guide };
}

const interactive = "button, a, input, textarea, select, [contenteditable], [role=menuitem]";

function PopupWindow({
  meta,
  title,
  count,
  rect,
  minimized,
  focused,
  locked,
  z,
  docked,
  area,
  others,
  onFocus,
  onCommit,
  onGuide,
  onMinimize,
  onClose,
  onPopout,
  children,
}: {
  meta: PopupMeta;
  title: string;
  count?: ReactNode;
  rect: PopupRect;
  minimized: boolean;
  focused: boolean;
  locked: boolean;
  z: number;
  docked: boolean;
  area: { w: number; h: number };
  others: PopupRect[];
  onFocus: () => void;
  onCommit: (rect: PopupRect) => void;
  onGuide: (guide: { x?: number; y?: number } | null) => void;
  onMinimize: () => void;
  onClose: () => void;
  onPopout?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<PopupRect | null>(null);
  const shown = live ?? rect;
  const gesture = useRef<
    { kind: "move" | "size"; x0: number; y0: number; start: PopupRect; moved: boolean } | undefined
  >(undefined);

  const begin = (kind: "move" | "size", e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || docked) return;
    if (kind === "move" && (e.target as Element).closest(interactive)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { kind, x0: e.clientX, y0: e.clientY, start: rect, moved: false };
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true;
    if (!g.moved) return;
    if (g.kind === "move") {
      const raw = clampRect({ ...g.start, x: g.start.x + dx, y: g.start.y + dy }, area, minimized);
      if (e.altKey) {
        onGuide(null);
        setLive(raw);
      } else {
        const snapped = snapRect(raw, others, area);
        onGuide(snapped.guide);
        setLive(clampRect(snapped.rect, area, minimized));
      }
    } else {
      setLive(clampRect({ ...g.start, w: g.start.w + dx, h: g.start.h + dy }, area, false));
    }
  };
  const end = (e: ReactPointerEvent<HTMLElement>) => {
    const g = gesture.current;
    gesture.current = undefined;
    onGuide(null);
    if (!g) return;
    if (live) onCommit(live);
    else if (!g.moved && g.kind === "move" && minimized) onMinimize();
    setLive(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const style = docked
    ? undefined
    : {
        left: shown.x,
        top: shown.y,
        width: shown.w,
        height: minimized ? undefined : shown.h,
        zIndex: z,
      };
  return (
    <div
      ref={ref}
      className={`popup${focused ? " focus" : ""}${minimized ? " min" : ""}${docked ? " docked" : ""}${live ? " dragging" : ""}`}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      style={style}
      onPointerDownCapture={(e) => {
        onFocus();
        if (!(e.target as Element).closest(`${interactive}, [tabindex]`)) {
          ref.current?.focus({ preventScroll: true });
        }
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented || !focused || locked) return;
        const target = e.target as HTMLElement;
        // Só vale com o teclado dentro do popup (um menu aberto ou um campo cuidam do próprio Esc).
        if (!e.currentTarget.contains(target)) return;
        if (target.closest("input, textarea, select, [contenteditable='true']")) return;
        // Um menu aberto (o botão que o abriu está com aria-expanded) fecha com o próprio Esc.
        if (
          target.closest(
            "[aria-haspopup][aria-expanded='true'], [role=combobox][aria-expanded='true']",
          )
        )
          return;
        onClose();
      }}
    >
      <div
        className="popup-title"
        onPointerDown={(e) => begin("move", e)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <span className="popup-grip" aria-hidden="true">
          <Icon name="grip" size={16} />
        </span>
        <Icon name={meta.icon} size={16} color={focused ? "var(--accent)" : "var(--text-dim)"} />
        <h2 className="popup-name">{title}</h2>
        {count !== undefined && <Badge>{count}</Badge>}
        <span className="popup-spacer" />
        <IconButton
          icon="dash"
          label={minimized ? "Restaurar" : "Minimizar"}
          variant="ghost"
          size="sm"
          disabled={locked}
          onClick={onMinimize}
        />
        {onPopout && (
          <IconButton
            icon="window"
            label="Abrir em janela solta"
            variant="ghost"
            size="sm"
            onClick={onPopout}
          />
        )}
        <IconButton
          icon="x"
          label="Fechar"
          variant="ghost"
          size="sm"
          disabled={locked}
          onClick={onClose}
        />
      </div>
      {!minimized && <div className={`popup-body${meta.bare ? " bare" : ""}`}>{children}</div>}
      {!minimized && !docked && (
        <div
          className="popup-resize"
          aria-hidden="true"
          onPointerDown={(e) => begin("size", e)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        />
      )}
    </div>
  );
}

/** O popup abriu em janela solta: o ícone leva até ela, e daqui dá para trazer de volta. */
function PoppedNotice({
  title,
  rect,
  onBack,
  onDismiss,
}: {
  title: string;
  rect: PopupRect;
  onBack: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 8000);
    return () => window.clearTimeout(timer);
  }, [onDismiss]);
  return (
    <div className="popup-notice" role="status" style={{ left: rect.x, top: rect.y, width: 300 }}>
      <div className="popup-notice-head">
        <Icon name="window" size={16} color="var(--accent)" />
        <b>{title} está em janela solta</b>
      </div>
      <p>
        O ícone da barra esquerda leva até a janela. Fechar a janela traz o popup de volta para o
        mesmo lugar.
      </p>
      <Button size="sm" block onClick={onBack}>
        Trazer de volta
      </Button>
    </div>
  );
}

/**
 * Camada dos popups sobre o mapa. Com `docked` (abaixo de 1100 px) o menu aberto encaixa à direita,
 * com a altura toda, num `aside`; fora disso flutua e arrasta.
 */
export function PopupLayer({
  manager,
  metas,
  titleOf,
  countOf,
  render,
  docked,
  locked = [],
}: {
  manager: PopupManager;
  metas: Record<string, PopupMeta>;
  /** Menus que não podem ser fechados agora (confirmando ou restaurando um save). */
  locked?: string[];
  titleOf?: (key: string) => string | undefined;
  countOf?: (key: string) => ReactNode;
  render: (key: string) => ReactNode;
  docked: boolean;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [guide, setGuide] = useState<{ x?: number; y?: number } | null>(null);
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el) return;
    const measure = () => setArea({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [docked]);

  const keys = Object.keys(manager.entries)
    .filter((k) => metas[k] && !manager.entries[k]!.popped)
    .sort((a, b) => manager.entries[a]!.openedAt - manager.entries[b]!.openedAt);
  const sized = area.w > 0 && area.h > 0;
  // A primeira abertura de cada menu procura um vão livre e guarda a posição (lembrada por menu).
  const missing = keys.filter((k) => !manager.rects[k]).join(",");
  const { rects, setRect } = manager;
  useLayoutEffect(() => {
    if (!sized || docked || !missing) return;
    const taken = keys.filter((k) => rects[k]).map((k) => clampRect(rects[k]!, area, false));
    for (const key of missing.split(",")) {
      const rect = clampRect(defaultRect(metas[key]!, taken.length, area, taken), area, false);
      taken.push(rect);
      setRect(key, rect);
    }
    // `keys` e `metas` só mudam junto com `missing`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sized, docked, missing, area.w, area.h]);
  const rectOf = (key: string, index: number): PopupRect =>
    clampRect(
      manager.rects[key] ?? defaultRect(metas[key]!, index, area),
      area,
      manager.entries[key]!.minimized,
    );
  const order = [...keys].sort(
    (a, b) => manager.entries[a]!.focusedAt - manager.entries[b]!.focusedAt,
  );

  if (docked) {
    const key = manager.front;
    if (!key || !metas[key]) return null;
    return (
      <aside className="dock" aria-label={titleOf?.(key) ?? metas[key].title}>
        <PopupWindow
          meta={metas[key]}
          title={titleOf?.(key) ?? metas[key].title}
          count={countOf?.(key)}
          rect={{ x: 0, y: 0, w: 0, h: 0 }}
          minimized={false}
          focused
          locked={locked.includes(key)}
          z={0}
          docked
          area={area}
          others={[]}
          onFocus={() => undefined}
          onCommit={() => undefined}
          onGuide={() => undefined}
          onMinimize={() => manager.minimize(key)}
          onClose={() => manager.close(key)}
          onPopout={metas[key].popout ? () => manager.popout(key) : undefined}
        >
          {render(key)}
        </PopupWindow>
      </aside>
    );
  }

  const poppedNotice = manager.notice && manager.entries[manager.notice]?.popped;
  return (
    <div className="popup-layer" ref={layer}>
      {sized &&
        keys.map((key, index) => {
          const meta = metas[key]!;
          const entry = manager.entries[key]!;
          const others = keys.filter((k) => k !== key).map((k) => rectOf(k, keys.indexOf(k)));
          return (
            <PopupWindow
              key={key}
              meta={meta}
              title={titleOf?.(key) ?? meta.title}
              count={countOf?.(key)}
              rect={rectOf(key, index)}
              minimized={entry.minimized}
              focused={manager.front === key}
              locked={locked.includes(key)}
              z={30 + order.indexOf(key)}
              docked={false}
              area={area}
              others={others}
              onFocus={() => manager.front !== key && manager.focus(key)}
              onCommit={(r) => manager.setRect(key, r)}
              onGuide={setGuide}
              onMinimize={() => (entry.minimized ? manager.open(key) : manager.minimize(key))}
              onClose={() => manager.close(key)}
              onPopout={meta.popout ? () => manager.popout(key) : undefined}
            >
              {render(key)}
            </PopupWindow>
          );
        })}
      {sized && poppedNotice && manager.notice && metas[manager.notice] && (
        <PoppedNotice
          title={titleOf?.(manager.notice) ?? metas[manager.notice]!.title}
          rect={clampRect(
            manager.rects[manager.notice] ?? defaultRect(metas[manager.notice]!, 0, area),
            area,
            false,
          )}
          onBack={() => manager.bringBack(manager.notice!)}
          onDismiss={manager.dismissNotice}
        />
      )}
      {guide?.x !== undefined && (
        <span className="popup-guide v" style={{ left: guide.x }} aria-hidden="true" />
      )}
      {guide?.y !== undefined && (
        <span className="popup-guide h" style={{ top: guide.y }} aria-hidden="true" />
      )}
    </div>
  );
}
