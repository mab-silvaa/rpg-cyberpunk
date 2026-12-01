import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  FOG_BLUR_OPTIONS,
  FOG_BRUSH_MAX,
  FOG_BRUSH_MIN,
  PING_KINDS,
  type PingKind,
  type RulerUnit,
} from "@vtt/shared";
import { Icon, type IconName } from "./icons";
import { PING_ICONS } from "./pointers";
import { SegmentedFilter } from "./ui";

/* Configurações de uma ferramenta do mapa (prancha 43): popover aberto pelo segundo clique na
   ferramenta, com o tamanho do pincel num controle logarítmico de 4 a 2000 px. */

// ---------- O que cada ferramenta guarda neste aparelho ----------

export interface ToolSettings {
  /** Tamanho do pincel de revelar e de cobrir, em px do mapa; null = 1 casa da cena. */
  revealPx: number | null;
  coverPx: number | null;
  rectMode: "reveal" | "cover";
  rulerUnit: RulerUnit;
  /** Tipo do ping de um clique. */
  pingKind: PingKind;
}

const DEFAULTS: ToolSettings = {
  revealPx: null,
  coverPx: null,
  rectMode: "reveal",
  rulerUnit: "m",
  pingKind: "attention",
};
const STORAGE_KEY = "salandra:tool-settings";

function load(): ToolSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<ToolSettings>;
    const size = (v: unknown): number | null =>
      typeof v === "number" && v >= FOG_BRUSH_MIN && v <= FOG_BRUSH_MAX ? v : null;
    return {
      revealPx: size(raw.revealPx),
      coverPx: size(raw.coverPx),
      rectMode: raw.rectMode === "cover" ? "cover" : "reveal",
      rulerUnit: raw.rulerUnit === "casas" ? "casas" : "m",
      pingKind: PING_KINDS.includes(raw.pingKind as PingKind)
        ? (raw.pingKind as PingKind)
        : DEFAULTS.pingKind,
    };
  } catch {
    return DEFAULTS;
  }
}

/** Valores de cada ferramenta, lembrados neste aparelho. */
export function useToolSettings(): [ToolSettings, (patch: Partial<ToolSettings>) => void] {
  const [settings, setSettings] = useState<ToolSettings>(load);
  const change = (patch: Partial<ToolSettings>) =>
    setSettings((current) => {
      const next = { ...current, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* sem armazenamento: vale só nesta sessão */
      }
      return next;
    });
  return [settings, change];
}

// ---------- Tamanho do pincel: régua logarítmica ----------

const LOG_RANGE = Math.log(FOG_BRUSH_MAX / FOG_BRUSH_MIN);
/** Posição de um tamanho na régua, de 0 a 1. */
export const sizeToFraction = (px: number): number =>
  Math.min(1, Math.max(0, Math.log(px / FOG_BRUSH_MIN) / LOG_RANGE));
/** Tamanho de uma posição da régua (arredondado para px inteiros). */
export const fractionToSize = (f: number): number =>
  clampSize(Math.round(FOG_BRUSH_MIN * Math.exp(Math.min(1, Math.max(0, f)) * LOG_RANGE)));
export const clampSize = (px: number): number =>
  Math.min(FOG_BRUSH_MAX, Math.max(FOG_BRUSH_MIN, px));

/** "2,5 casas" para um tamanho em px numa grade de `gridPx`. */
export function casasLabel(px: number, gridPx: number): string {
  const casas = Math.round((px / gridPx) * 10) / 10;
  return `${String(casas).replace(".", ",")} ${casas === 1 ? "casa" : "casas"}`;
}

const TICKS = [1, 2, 5, 10, 40];
const TRACK = 190;

function LogSlider({
  value,
  gridPx,
  label,
  onChange,
}: {
  value: number;
  gridPx: number;
  label: string;
  onChange: (px: number) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const fraction = sizeToFraction(value);
  const at = (e: ReactPointerEvent) => {
    const rect = track.current!.getBoundingClientRect();
    return fractionToSize((e.clientX - rect.left) / rect.width);
  };
  const onKey = (e: ReactKeyboardEvent) => {
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = value * 1.1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = value / 1.1;
    else if (e.key === "PageUp") next = value + gridPx;
    else if (e.key === "PageDown") next = value - gridPx;
    else if (e.key === "Home") next = FOG_BRUSH_MIN;
    else if (e.key === "End") next = FOG_BRUSH_MAX;
    if (next === null) return;
    e.preventDefault();
    // Arredonda para cima ao crescer e para baixo ao diminuir: o passo nunca fica parado.
    const rounded = next > value ? Math.ceil(next) : Math.floor(next);
    onChange(clampSize(rounded === value ? value + Math.sign(next - value) : rounded));
  };
  return (
    <div
      ref={track}
      className="log-slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={FOG_BRUSH_MIN}
      aria-valuemax={FOG_BRUSH_MAX}
      aria-valuenow={value}
      aria-valuetext={`${value} pixels, ${casasLabel(value, gridPx)}`}
      style={{ width: TRACK }}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(true);
        onChange(at(e));
      }}
      onPointerMove={(e) => drag && onChange(at(e))}
      onPointerUp={() => setDrag(false)}
      onPointerCancel={() => setDrag(false)}
    >
      <div className="log-rail" />
      <div className="log-fill" style={{ width: fraction * TRACK }} />
      {TICKS.map((casas) => {
        const f = sizeToFraction(casas * gridPx);
        if (casas * gridPx > FOG_BRUSH_MAX || casas * gridPx < FOG_BRUSH_MIN) return null;
        return (
          <span key={casas}>
            <span className="log-tick" style={{ left: f * TRACK }} />
            <span className="log-tick-label" style={{ left: f * TRACK - 10 }}>
              {casas}
            </span>
          </span>
        );
      })}
      <div className="log-thumb" style={{ left: fraction * TRACK - 10 }} />
      {drag && (
        <div className="log-balloon" style={{ left: fraction * TRACK }}>
          {value} px
        </div>
      )}
    </div>
  );
}

const QUICK_CASAS = [1, 2, 5, 10];

/** Tamanho: régua, número editável em px e atalhos em casas da grade. */
function SizeControl({
  value,
  gridPx,
  onChange,
}: {
  value: number;
  gridPx: number;
  onChange: (px: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const typed = text === null ? null : Number(text.replace(",", "."));
  const invalid =
    typed !== null && (!Number.isFinite(typed) || typed < FOG_BRUSH_MIN || typed > FOG_BRUSH_MAX);
  const commit = () => {
    if (typed !== null) onChange(clampSize(Number.isFinite(typed) ? Math.round(typed) : value));
    setText(null);
  };
  const id = useId();
  return (
    <div className="tool-section">
      <div className="tool-row">
        <span className="tool-label">Tamanho</span>
        <span className="grow" />
        <span className="tool-mono">{casasLabel(value, gridPx)}</span>
      </div>
      <div className="tool-size-row">
        <LogSlider value={value} gridPx={gridPx} label="Tamanho do pincel" onChange={onChange} />
        <div className={`px-field${invalid ? " error" : ""}`}>
          <input
            id={id}
            inputMode="numeric"
            aria-label="Tamanho em pixels"
            aria-invalid={invalid}
            value={text ?? String(value)}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              }
              if (e.key === "Escape" && text !== null) {
                e.stopPropagation();
                setText(null);
              }
            }}
          />
          <span>px</span>
        </div>
      </div>
      {invalid && (
        <span className="field-msg" role="alert">
          <Icon name="alert" size={14} />
          Use de {FOG_BRUSH_MIN} a {FOG_BRUSH_MAX} px.
        </span>
      )}
      <div className="tool-quick">
        {QUICK_CASAS.map((casas) => (
          <button
            key={casas}
            type="button"
            aria-pressed={clampSize(Math.round(casas * gridPx)) === value}
            onClick={() => onChange(clampSize(Math.round(casas * gridPx)))}
          >
            {casas} {casas === 1 ? "casa" : "casas"}
          </button>
        ))}
      </div>
    </div>
  );
}

const blurKey = (n: number): string => String(n);
const blurLabel = (n: number): string => String(n).replace(".", ",");

/** "Suavidade da borda": vale para a cena inteira (prancha 42). */
function BlurControl({ value, onChange }: { value: number; onChange: (blur: number) => void }) {
  return (
    <div className="tool-section tight">
      <div className="tool-row">
        <span className="tool-label">Suavidade da borda</span>
        <span className="grow" />
        <span className="tool-mono">em casas</span>
      </div>
      <SegmentedFilter
        label="Suavidade da borda, em casas"
        gm
        size="sm"
        value={blurKey(value)}
        options={FOG_BLUR_OPTIONS.map((n) => ({ key: blurKey(n), label: blurLabel(n) }))}
        onChange={(key) => onChange(Number(key))}
      />
      {value >= 0.5 && (
        <p className="tool-hint" role="note">
          Com 0,5 casa ou mais, a luz passa por paredes finas. Pinte rente à parede.
        </p>
      )}
    </div>
  );
}

// ---------- O popover ----------

export type PopoverTool = "pincel-revelar" | "pincel-cobrir" | "retangulo" | "regua" | "ping";

const TITLES: Record<PopoverTool, { title: string; icon: IconName; gm: boolean }> = {
  "pincel-revelar": { title: "Pincel · revelar", icon: "eye", gm: true },
  "pincel-cobrir": { title: "Pincel · cobrir", icon: "fog", gm: true },
  retangulo: { title: "Retângulo", icon: "shapeSquare", gm: true },
  regua: { title: "Régua", icon: "ruler", gm: false },
  ping: { title: "Ping", icon: "pin", gm: false },
};

const PING_NAMES: Record<PingKind, string> = {
  attention: "Atenção",
  go: "Ir para cá",
  target: "Alvo",
  danger: "Perigo",
  doubt: "Dúvida",
};

export function ToolPopover({
  tool,
  settings,
  onSettings,
  gridPx,
  metersPerSquare,
  blur,
  onBlur,
  onClose,
  style,
  sheet,
}: {
  tool: PopoverTool;
  settings: ToolSettings;
  onSettings: (patch: Partial<ToolSettings>) => void;
  gridPx: number;
  metersPerSquare: number;
  blur: number;
  onBlur: (blur: number) => void;
  onClose: () => void;
  /** Posição no mapa (PC); o celular usa uma folha de baixo. */
  style?: { top: number; tipTop: number };
  sheet?: boolean;
}) {
  const { title, icon, gm } = TITLES[tool];
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current
      ?.querySelector<HTMLElement>("[role=slider], button, input")
      ?.focus({ preventScroll: true });
  }, [tool]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const isBrush = tool === "pincel-revelar" || tool === "pincel-cobrir";
  const brushValue =
    (tool === "pincel-revelar" ? settings.revealPx : settings.coverPx) ?? clampSize(gridPx);

  let body: ReactNode;
  if (isBrush) {
    body = (
      <>
        <SizeControl
          value={brushValue}
          gridPx={gridPx}
          onChange={(px) =>
            onSettings(tool === "pincel-revelar" ? { revealPx: px } : { coverPx: px })
          }
        />
        <BlurControl value={blur} onChange={onBlur} />
        <p className="tool-hint">[ e ] mudam o tamanho · Shift + rolar também</p>
      </>
    );
  } else if (tool === "retangulo") {
    body = (
      <>
        <div className="tool-section tight">
          <span className="tool-label">Ação</span>
          <SegmentedFilter
            label="Ação do retângulo"
            gm
            size="sm"
            value={settings.rectMode}
            options={[
              { key: "reveal", label: "Revelar" },
              { key: "cover", label: "Cobrir" },
            ]}
            onChange={(rectMode) => onSettings({ rectMode })}
          />
        </div>
        <BlurControl value={blur} onChange={onBlur} />
        <p className="tool-hint">Shift prende em quadrado; Alt desenha a partir do centro.</p>
      </>
    );
  } else if (tool === "regua") {
    body = (
      <>
        <div className="tool-section tight">
          <span className="tool-label">Medida</span>
          <SegmentedFilter
            label="Unidade da régua"
            size="sm"
            value={settings.rulerUnit}
            options={[
              { key: "m", label: "Metros" },
              { key: "casas", label: "Casas" },
            ]}
            onChange={(rulerUnit) => onSettings({ rulerUnit })}
          />
        </div>
        <p className="tool-hint">
          A escala vem da cena: {String(metersPerSquare).replace(".", ",")} m por casa.
        </p>
      </>
    );
  } else {
    body = (
      <>
        <div className="tool-section tight">
          <span className="tool-label">Ping de um clique</span>
          <div className="tool-pings" role="radiogroup" aria-label="Tipo do ping de um clique">
            {PING_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={settings.pingKind === kind}
                aria-label={PING_NAMES[kind]}
                title={PING_NAMES[kind]}
                onClick={() => onSettings({ pingKind: kind })}
              >
                <Icon name={PING_ICONS[kind]} size={20} />
              </button>
            ))}
          </div>
        </div>
        <p className="tool-hint">Segurar o clique abre a roda com os cinco.</p>
      </>
    );
  }

  return (
    <div
      ref={box}
      className={`tool-pop${gm ? " gm" : ""}${sheet ? " sheet" : ""}`}
      role="dialog"
      aria-label={`Configurações: ${title}`}
      style={style ? { top: style.top } : undefined}
    >
      {!sheet && style && (
        <span className="tool-pop-tip" style={{ top: style.tipTop }} aria-hidden="true" />
      )}
      <div className="tool-pop-head">
        <Icon name={icon} size={16} color={gm ? "var(--gm)" : "var(--accent)"} />
        <span className="tool-pop-title">{title}</span>
        <span className="grow" />
        {sheet ? (
          <button type="button" className="tool-pop-close" aria-label="Fechar" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        ) : (
          <kbd className="tool-pop-esc">Esc</kbd>
        )}
      </div>
      <div className="tool-pop-body">{body}</div>
    </div>
  );
}
