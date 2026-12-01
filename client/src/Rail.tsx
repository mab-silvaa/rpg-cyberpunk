import { useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./icons";

/** Estado de um menu na barra esquerda (prancha 44, seção 02). */
export type RailState = "front" | "behind" | "popped" | undefined;

export interface RailButtonProps {
  icon: IconName;
  label: string;
  /** Tecla de atalho, mostrada na dica ("Tokens · 2"). */
  shortcut?: string;
  /** Ferramenta ligada (ciano, ou magenta nas do mestre). */
  pressed?: boolean;
  /** Menu: popup em foco, atrás de outro, ou em janela solta. */
  state?: RailState;
  gm?: boolean;
  disabled?: boolean;
  /** Contador no canto: cinza para quantidade, âmbar para o combate em andamento. */
  count?: { text: string; tone?: "turn" };
  /** Ponto ciano de novidade. */
  dot?: boolean;
  /** Quadrado magenta com olho riscado (mapa escondido). */
  hiddenMark?: boolean;
  onClick?: (el: HTMLButtonElement) => void;
}

/** Botão de 52 × 42 da barra esquerda, com dica ao lado ("Nome · atalho"). */
export function RailButton(p: RailButtonProps) {
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const popped = p.state === "popped";
  const on = p.pressed || p.state === "front" || p.state === "behind" || popped;
  const classes = [
    "rail-btn",
    p.gm ? "gm" : "",
    p.state === "behind" ? "behind" : "",
    p.state === "front" ? "front" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setTip({ x: r.right + 10, y: r.top + r.height / 2 });
  };
  const name = p.shortcut ? `${p.label} · ${p.shortcut}` : p.label;
  const counted = p.count ? `, ${p.count.text}` : "";
  return (
    <button
      type="button"
      className={classes}
      aria-label={`${p.label}${counted}${popped ? ", em janela solta" : ""}${p.hiddenMark ? ", mapa escondido" : ""}${p.dot ? ", novidade" : ""}`}
      aria-pressed={on}
      aria-keyshortcuts={p.shortcut}
      disabled={p.disabled}
      onClick={(e) => p.onClick?.(e.currentTarget)}
      onPointerEnter={(e) => e.pointerType === "mouse" && show(e.currentTarget)}
      onPointerLeave={() => setTip(null)}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && show(e.currentTarget)}
      onBlur={() => setTip(null)}
    >
      <Icon name={p.icon} size={20} />
      {p.count && (
        <span className={`rail-count${p.count.tone === "turn" ? " turn" : ""}`} aria-hidden="true">
          {p.count.text}
        </span>
      )}
      {p.dot && <span className="rail-dot" aria-hidden="true" />}
      {p.hiddenMark && (
        <span className="rail-hidden" aria-hidden="true">
          <Icon name="eyeoff" size={11} />
        </span>
      )}
      {popped && (
        <span className="rail-popped" aria-hidden="true">
          <Icon name="window" size={11} />
        </span>
      )}
      {tip &&
        createPortal(
          <span className="rail-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>
            {name}
          </span>,
          document.body,
        )}
    </button>
  );
}

/** Linha entre os grupos da barra. */
export function RailSep() {
  return <hr className="rail-sep" />;
}

/**
 * A barra esquerda de 56 px: ferramentas do mapa (o mapa as desenha aqui dentro, em `toolsHost`),
 * depois os menus. O mapa ocupa a largura inteira ao lado dela.
 */
export function Rail({
  toolsHost,
  label,
  children,
}: {
  toolsHost: Ref<HTMLDivElement>;
  label: string;
  children: ReactNode;
}) {
  return (
    <nav className="rail" aria-label={label}>
      <div className="rail-tools" ref={toolsHost} role="toolbar" aria-label="Ferramentas do mapa" />
      <RailSep />
      {children}
    </nav>
  );
}
