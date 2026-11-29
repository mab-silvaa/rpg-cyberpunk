import { useCallback, useSyncExternalStore } from "react";
import type { CursorPoint, PingEvent, PingKind, PresenceUser } from "@vtt/shared";
import type { IconName } from "./icons";

/** Seis cores de jogador (prancha 19). Magenta é do mestre, âmbar da vez e vermelho do perigo. */
export const PLAYER_COLORS = ["#22E5FF", "#B4FF39", "#5C8DFF", "#B197FF", "#FF7A9C", "#F2F6FF"];
export const GM_COLOR = "#FF4FA8";

/** A cor vem da ordem de entrada na mesa (id do usuário) e se repete depois do sexto jogador. */
export function userColor(userId: number, isGm: boolean, users: PresenceUser[]): string {
  if (isGm) return GM_COLOR;
  const order = users
    .filter((u) => !u.isGm)
    .map((u) => u.id)
    .sort((a, b) => a - b);
  const index = Math.max(0, order.indexOf(userId));
  return PLAYER_COLORS[index % PLAYER_COLORS.length]!;
}

export const PING_ICONS: Record<PingKind, IconName> = {
  attention: "pingEye",
  go: "pingGo",
  target: "pingTarget",
  danger: "alert",
  doubt: "pingDoubt",
};

export interface CursorEntry {
  point: CursorPoint;
  /** Hora (ms) do último movimento. */
  at: number;
  /** Hora (ms) em que a conexão caiu: o cursor fica cinza e parado. */
  lostAt?: number;
}

export interface PingEntry extends PingEvent {
  /** Hora (ms) em que chegou. */
  at: number;
}

// ---------- Opções da pessoa (guardadas no aparelho) ----------

export interface PointerSettings {
  seeCursors: boolean;
  showMyCursor: boolean;
  seePings: boolean;
  pingSound: boolean;
  /** Cada ping vira uma linha no histórico (prancha 28). */
  pingHistory: boolean;
  /** `KeyboardEvent.code` da tecla que abre a roda. */
  pingKey: string;
}

const DEFAULTS: PointerSettings = {
  seeCursors: true,
  showMyCursor: true,
  seePings: true,
  pingSound: true,
  pingHistory: true,
  pingKey: "KeyZ",
};
const STORAGE_KEY = "salandra:pointer-settings";

let current: PointerSettings = load();
const listeners = new Set<() => void>();

function load(): PointerSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<PointerSettings>;
    return {
      seeCursors: raw.seeCursors ?? DEFAULTS.seeCursors,
      showMyCursor: raw.showMyCursor ?? DEFAULTS.showMyCursor,
      seePings: raw.seePings ?? DEFAULTS.seePings,
      pingSound: raw.pingSound ?? DEFAULTS.pingSound,
      pingHistory: raw.pingHistory ?? DEFAULTS.pingHistory,
      pingKey: typeof raw.pingKey === "string" && raw.pingKey ? raw.pingKey : DEFAULTS.pingKey,
    };
  } catch {
    return DEFAULTS;
  }
}

/** Salva as opções; devolve false se o aparelho não deixou guardar (a tela volta ao valor antigo). */
export function updatePointerSettings(change: Partial<PointerSettings>): boolean {
  const next = { ...current, ...change };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  current = next;
  for (const listener of listeners) listener();
  return true;
}

export function usePointerSettings(): PointerSettings {
  return useSyncExternalStore(
    useCallback((listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }, []),
    () => current,
  );
}

/** Nome legível de uma tecla (`KeyZ` vira Z). */
export function keyLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return code.replace("Left", "").replace("Right", "");
}

/** Teclas que não podem abrir a roda: escrevem, mexem na tela ou são do navegador. */
export const RESERVED_KEYS = new Set(["Escape", "Enter", "Tab", "Space", "Backspace", "Delete"]);

// ---------- Som ----------

let audio: AudioContext | null = null;
/** Bipe curto do ping: grave e seco para perigo, agudo para o resto. */
export function playPingSound(kind: PingKind): void {
  try {
    audio ??= new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "triangle";
    osc.frequency.value = kind === "danger" ? 220 : kind === "doubt" ? 520 : 740;
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, audio.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.22);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.25);
  } catch {
    // Sem áudio: o ping continua visível.
  }
}
