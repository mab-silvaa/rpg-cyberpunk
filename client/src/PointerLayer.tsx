import { useEffect, useState } from "react";
import {
  CURSOR_IDLE_FADE_MS,
  CURSOR_IDLE_GONE_MS,
  CURSOR_LOST_MS,
  PING_GM_MS,
  PING_LABELS,
  PING_PLAYER_MS,
  type PingKind,
  type PresenceUser,
} from "@vtt/shared";
import { Icon } from "./icons";
import { GM_COLOR, userColor, type CursorEntry, type PingEntry } from "./pointers";
import type { View } from "./view";

const DARK = "#07080D";

/** Hora atual, atualizada de meio em meio segundo (esmaecer cursor, sumir ping). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/** Etiqueta com cantos chanfrados: cheia na cor do jogador, só contorno magenta para o mestre. */
export function PointerTag({
  color,
  gm = false,
  children,
}: {
  color: string;
  gm?: boolean;
  children: string;
}) {
  return (
    <span className={`ptag ${gm ? "gm" : ""}`} style={{ ["--ptag" as string]: color }}>
      <span className="ptag-in">
        {gm && <Icon name="shield" size={13} color={color} />}
        {children}
      </span>
    </span>
  );
}

function CursorArrow({ color, gm }: { color: string; gm: boolean }) {
  return (
    <svg
      width="22"
      height="28"
      viewBox="-3 -3 22 28"
      className="cursor-arrow"
      aria-hidden="true"
      style={{ overflow: "visible" }}
    >
      {gm && (
        <path d="M0 -7L7 0L0 7L-7 0Z" fill="none" stroke={color} strokeWidth="1.5" opacity=".9" />
      )}
      <path
        d="M0 0L0 19L4.6 14.8L8.2 22L11.2 20.6L7.7 13.6L13.8 13.2Z"
        fill={color}
        stroke={DARK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Desenho do ping de cada tipo, 170 × 170, animado por CSS (prancha 20, seção 05). */
function PingFx({ kind, color }: { kind: PingKind; color: string }) {
  const stroke = { fill: "none", stroke: color, strokeWidth: 2.5 } as const;
  return (
    <svg width="170" height="170" viewBox="0 0 170 170" className={`ping-fx ${kind}`}>
      {kind === "attention" && (
        <>
          <circle className="r1" cx="85" cy="85" r="46" {...stroke} />
          <circle className="r2" cx="85" cy="85" r="46" {...stroke} />
          <circle cx="85" cy="85" r="7" fill={color} />
        </>
      )}
      {kind === "go" && (
        <>
          <circle className="r1" cx="85" cy="93" r="30" {...stroke} />
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              className={`arrow a${i}`}
              d={`M76 ${45.3 + i * 13}L85 ${54.3 + i * 13}L94 ${45.3 + i * 13}`}
              fill="none"
              stroke={color}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          <path d="M71 93H99" stroke={color} strokeWidth="3" strokeLinecap="round" />
        </>
      )}
      {kind === "target" && (
        <>
          <circle className="close" cx="85" cy="85" r="36" {...stroke} />
          <circle cx="85" cy="85" r="6" fill="none" stroke={color} strokeWidth="2" />
          <path
            d="M113.7 85H130.7M56.3 85H39.3M85 113.7V130.7M85 56.3V39.3"
            stroke={color}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "danger" && (
        <>
          <polygon
            className="t1"
            points="85,46.8 119.4,111.7 50.6,111.7"
            {...stroke}
            strokeLinejoin="round"
          />
          <polygon
            className="t2"
            points="85,67.5 100.7,97.2 69.3,97.2"
            {...stroke}
            strokeLinejoin="round"
          />
          <polygon points="85,76 93,91 77,91" fill={color} />
        </>
      )}
      {kind === "doubt" && (
        <>
          <circle className="r1" cx="85" cy="85" r="30" {...stroke} />
          <g className="qmark">
            <text
              x="85"
              y="68"
              textAnchor="middle"
              fontFamily="'Chakra Petch','Arial Narrow',sans-serif"
              fontSize="30"
              fontWeight="700"
              fill={color}
              stroke={DARK}
              strokeWidth="3"
              paintOrder="stroke"
            >
              ?
            </text>
            <circle cx="85" cy="93" r="5" fill={color} />
          </g>
        </>
      )}
    </svg>
  );
}

interface Props {
  view: View;
  size: { width: number; height: number };
  sceneId: number;
  users: PresenceUser[];
  selfId: number;
  cursors: Record<number, CursorEntry>;
  pings: PingEntry[];
  seeCursors: boolean;
  seePings: boolean;
  /** Mestre: onde o próprio cursor está quando os jogadores não o veem (sobre a fog ou em prévia). */
  selfGhost?: { x: number; y: number } | null;
  /** Clicar num ping fora da tela leva o mapa até ele. */
  onCenter: (x: number, y: number) => void;
}

const EDGE = 28;

/** Cursores e pings dos outros, por cima do mapa e da fog. Não captura cliques. */
export function PointerLayer({
  view,
  size,
  sceneId,
  users,
  selfId,
  cursors,
  pings,
  seeCursors,
  seePings,
  selfGhost = null,
  onCenter,
}: Props) {
  const now = useNow(true);
  const byId = new Map(users.map((u) => [u.id, u]));
  const place = (x: number, y: number) => {
    const sx = view.x + x * view.scale;
    const sy = view.y + y * view.scale;
    const inside = sx >= 0 && sy >= 0 && sx <= size.width && sy <= size.height;
    return { sx, sy, inside };
  };
  /** Ponto na borda do mapa, apontando para onde o alvo está. */
  const clamp = (sx: number, sy: number) => {
    const cx = size.width / 2;
    const cy = size.height / 2;
    const dx = sx - cx;
    const dy = sy - cy;
    const k = Math.min(
      (cx - EDGE) / Math.max(Math.abs(dx), 1e-6),
      (cy - EDGE) / Math.max(Math.abs(dy), 1e-6),
    );
    return { x: cx + dx * k, y: cy + dy * k, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
  };

  const liveCursors = seeCursors
    ? Object.values(cursors).filter(
        (c) =>
          c.point.sceneId === sceneId &&
          c.point.userId !== selfId &&
          (c.lostAt ? now - c.lostAt < CURSOR_LOST_MS : now - c.at < CURSOR_IDLE_GONE_MS),
      )
    : [];
  const livePings = seePings
    ? pings.filter(
        (p) => p.sceneId === sceneId && now - p.at < (p.gm ? PING_GM_MS : PING_PLAYER_MS),
      )
    : [];

  return (
    <div className="pointer-layer" aria-hidden={liveCursors.length + livePings.length === 0}>
      {selfGhost &&
        (() => {
          const { sx, sy, inside } = place(selfGhost.x, selfGhost.y);
          if (!inside) return null;
          return (
            <div
              key="self-ghost"
              className={`cursor ${sx > size.width - 150 ? "flip" : ""}`}
              style={{ left: sx, top: sy, opacity: 0.55 }}
            >
              <CursorArrow color={GM_COLOR} gm />
              <div className="cursor-tag">
                <PointerTag color={GM_COLOR} gm>
                  Mestre
                </PointerTag>
              </div>
            </div>
          );
        })()}
      {liveCursors.map(({ point, at, lostAt }) => {
        const user = byId.get(point.userId);
        const gm = user?.isGm ?? false;
        const lost = lostAt !== undefined;
        const color = lost ? "#6B7385" : userColor(point.userId, gm, users);
        const { sx, sy, inside } = place(point.x, point.y);
        const idle = now - at;
        const opacity = lost || idle >= CURSOR_IDLE_FADE_MS ? 0.5 : 1;
        const base = gm ? "Mestre" : (user?.name ?? "?");
        const name = lost ? `${base} · sem sinal` : base;
        if (!inside) {
          const edge = clamp(sx, sy);
          return (
            <div
              key={`c${point.userId}`}
              className="edge-tag"
              style={{ left: edge.x, top: edge.y, opacity }}
            >
              <PointerTag color={color} gm={gm}>
                {name}
              </PointerTag>
              <svg
                width="14"
                height="14"
                viewBox="-7 -7 14 14"
                style={{ transform: `rotate(${edge.angle}deg)` }}
              >
                <path d="M-5 -5L5 0L-5 5Z" fill={color} />
              </svg>
            </div>
          );
        }
        // Perto da borda direita a etiqueta vira para a esquerda, sempre inteira dentro do mapa.
        const flip = sx > size.width - 150;
        return (
          <div
            key={`c${point.userId}`}
            className={`cursor ${flip ? "flip" : ""}`}
            style={{ left: sx, top: sy, opacity }}
          >
            <CursorArrow color={color} gm={gm} />
            <div className="cursor-tag">
              <PointerTag color={color} gm={gm}>
                {name}
              </PointerTag>
            </div>
          </div>
        );
      })}
      {livePings.map((ping) => {
        const color = userColor(ping.userId, ping.gm, users);
        const { sx, sy, inside } = place(ping.x, ping.y);
        const duration = ping.gm ? PING_GM_MS : PING_PLAYER_MS;
        const label = `${ping.gm ? "Mestre" : ping.name} · ${PING_LABELS[ping.kind]}`;
        if (!inside) {
          const edge = clamp(sx, sy);
          return (
            <button
              key={`p${ping.id}`}
              type="button"
              className="edge-tag ping-edge"
              style={{ left: edge.x, top: edge.y }}
              aria-label={`${label}. Centralizar o mapa`}
              onClick={() => onCenter(ping.x, ping.y)}
            >
              <PointerTag color={color} gm={ping.gm}>
                {label}
              </PointerTag>
              <svg
                width="14"
                height="14"
                viewBox="-7 -7 14 14"
                style={{ transform: `rotate(${edge.angle}deg)` }}
              >
                <path d="M-5 -5L5 0L-5 5Z" fill={color} />
              </svg>
            </button>
          );
        }
        return (
          <div
            key={`p${ping.id}`}
            className={`ping ${ping.gm ? "gm" : ""}`}
            style={{ left: sx, top: sy, ["--ping-ms" as string]: `${duration}ms` }}
          >
            <PingFx kind={ping.kind} color={color} />
            <div className="ping-tag">
              <PointerTag color={color} gm={ping.gm}>
                {label}
              </PointerTag>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export { GM_COLOR };
