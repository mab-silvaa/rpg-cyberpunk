import { PING_KINDS, PING_LABELS, type PingKind } from "@vtt/shared";
import { Icon } from "./icons";
import { PING_ICONS } from "./pointers";

const SIZE = 320;
const MID = SIZE / 2;
const OUTER = 148;
const INNER = 56;
export const WHEEL_PC = 1;
/** No celular a roda tem 260 px (prancha 20, seção 09). */
export const WHEEL_TOUCH = 260 / SIZE;
/** No celular a roda abre 90 px acima do dedo, para a mão não cobri-la. */
export const WHEEL_TOUCH_LIFT = 90;

export type WheelBlock = { kind: "wait"; waitMs: number } | { kind: "offline" } | null;

const polar = (r: number, deg: number) => {
  const rad = (deg * Math.PI) / 180;
  return [MID + r * Math.cos(rad), MID + r * Math.sin(rad)] as const;
};

function sectorPath(index: number, grow: number): string {
  const centre = -90 + index * 72;
  // Fatias encostadas: só o contorno de 1 px separa uma da outra.
  const a0 = centre - 36;
  const a1 = centre + 36;
  const [ox0, oy0] = polar(OUTER + grow, a0);
  const [ox1, oy1] = polar(OUTER + grow, a1);
  const [ix1, iy1] = polar(INNER, a1);
  const [ix0, iy0] = polar(INNER, a0);
  return `M${ox0} ${oy0}A${OUTER + grow} ${OUTER + grow} 0 0 1 ${ox1} ${oy1}L${ix1} ${iy1}A${INNER} ${INNER} 0 0 0 ${ix0} ${iy0}Z`;
}

/**
 * Item sob a direção do ponteiro, a partir do centro da roda. `null` = nenhum (perto do centro).
 * No celular, soltar fora da roda ou muito abaixo dela cancela.
 */
export function wheelSelection(
  dx: number,
  dy: number,
  scale: number,
  touch: boolean,
): PingKind | null {
  const dist = Math.hypot(dx, dy);
  if (dist < 30 * scale) return null;
  if (touch && (dist > (OUTER + 40) * scale || dy > INNER * scale)) return null;
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
  return PING_KINDS[Math.floor(((angle + 36) % 360) / 72)] ?? null;
}

interface Props {
  /** Centro da roda, em pixels do mapa. */
  x: number;
  y: number;
  scale: number;
  color: string;
  selected: PingKind | null;
  /** Mostra "Enviado" por 150 ms antes de fechar. */
  sent: PingKind | null;
  block: WheelBlock;
  /** O item escolhido veio do teclado: contorno de foco tracejado ciano por fora da fatia. */
  keyboard?: boolean;
}

/** Roda de seleção do ping (prancha 20, seção 02). Não captura o mouse: o mapa decide pela direção. */
export function PingWheel({ x, y, scale, color, selected, sent, block, keyboard }: Props) {
  const disabled = block !== null;
  const picked = sent ?? selected;
  const centre = block
    ? block.kind === "offline"
      ? "SEM SINAL"
      : `AGUARDE ${Math.ceil(block.waitMs / 1000)} S`
    : sent
      ? "ENVIADO"
      : selected
        ? PING_LABELS[selected].toUpperCase()
        : "soltar = cancelar";
  return (
    <div
      className="ping-wheel"
      style={{ left: x, top: y, width: SIZE * scale, height: SIZE * scale }}
      role="group"
      aria-label="Escolher o tipo de ping"
    >
      <svg width={SIZE * scale} height={SIZE * scale} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <circle cx={MID} cy={MID} r={154} fill="rgba(7,8,13,0.55)" />
        {PING_KINDS.map((kind, i) => {
          const on = !disabled && picked === kind;
          const filled = sent === kind;
          const [ix, iy] = polar((OUTER + INNER) / 2 + (on ? 5 : 0), -90 + i * 72);
          return (
            <g key={kind}>
              {on && keyboard && !sent && (
                <path
                  d={sectorPath(i, 16)}
                  fill="none"
                  stroke="#22E5FF"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                />
              )}
              <path
                d={sectorPath(i, on ? 10 : 0)}
                fill={filled ? color : on ? "rgba(20,25,38,0.98)" : "rgba(20,25,38,0.94)"}
                stroke={on ? color : "#5B6891"}
                strokeWidth={on ? 2.5 : 1}
                strokeDasharray={disabled ? "4 4" : undefined}
                opacity={disabled ? 0.5 : 1}
              />
              <g transform={`translate(${ix - 12} ${iy - 12 - 6})`} opacity={disabled ? 0.45 : 1}>
                <Icon
                  name={PING_ICONS[kind]}
                  size={24}
                  color={filled ? "#07080D" : on ? color : "#E8ECF8"}
                />
              </g>
              <text
                x={ix}
                y={iy + 22}
                textAnchor="middle"
                fontFamily="'JetBrains Mono',ui-monospace,monospace"
                fontSize="11"
                fontWeight="600"
                fill={filled ? "#07080D" : "#E8ECF8"}
                opacity={disabled ? 0.4 : 0.85}
              >
                {i + 1}
              </text>
            </g>
          );
        })}
        <circle cx={MID} cy={MID} r={52} fill="#07080D" stroke="#5B6891" strokeWidth="1" />
        <circle cx={MID} cy={MID} r={4} fill={block?.kind === "offline" ? "#FF5C6C" : color} />
        <text
          x={MID}
          y={MID + 22}
          textAnchor="middle"
          fontFamily="'JetBrains Mono',ui-monospace,monospace"
          fontSize={selected || sent || block ? 11 : 9.5}
          fontWeight={selected || sent || block ? 700 : 400}
          fill={block?.kind === "offline" ? "#FF5C6C" : selected || sent ? color : "#8089A8"}
        >
          {centre}
        </text>
      </svg>
    </div>
  );
}
