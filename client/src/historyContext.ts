import { createContext, useContext } from "react";
import type { PingLogEntry, PresenceUser } from "@vtt/shared";

/** O que o histórico precisa da mesa para as linhas de ping (prancha 28). */
export interface HistoryActions {
  /** Cena ativa agora: ping de outra cena fica desativado ("Cena anterior"). */
  activeSceneId: number | null;
  users: PresenceUser[];
  /** "Mostrar pings no histórico" ligado. */
  pingsOn: boolean;
  /** Leva o mapa até o ponto (no celular, troca para a aba Mapa). */
  goToPing: (ping: PingLogEntry) => void;
}

export const HistoryContext = createContext<HistoryActions>({
  activeSceneId: null,
  users: [],
  pingsOn: false,
  goToPing: () => undefined,
});

export const useHistoryActions = (): HistoryActions => useContext(HistoryContext);
