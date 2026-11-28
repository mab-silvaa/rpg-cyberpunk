import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type {
  CharacterData,
  CharacterReply,
  CharacterView,
  ClientToServerEvents,
  RollReply,
  RollRequest,
  ServerToClientEvents,
} from "@vtt/shared";
import { StateBox, SheetOverlay } from "./Summary";

type VttSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Endereço da ficha numa janela própria (segundo monitor). */
export const sheetWindowUrl = (id: number): string => `/?ficha=${id}`;

/** Abre a ficha numa janela separada do navegador. Devolve false se o navegador bloqueou. */
export function openSheetWindow(id: number): boolean {
  const win = window.open(
    sheetWindowUrl(id),
    `ficha-${id}`,
    "popup=yes,width=1100,height=900,resizable=yes,scrollbars=yes",
  );
  win?.focus();
  return win !== null;
}

/** Janela só com a ficha. Tem a própria conexão, então segue em tempo real com a mesa. */
export function SheetWindow({ id }: { id: number }) {
  const socketRef = useRef<VttSocket>(null);
  const [character, setCharacter] = useState<CharacterView | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const s: VttSocket = io();
    const take = (list: CharacterView[]) => setCharacter(list.find((c) => c.id === id) ?? null);
    s.on("state:snapshot", (snapshot) => {
      take(snapshot.characters);
      setReady(true);
    });
    s.on("character:update", (c) => c.id === id && setCharacter(c));
    s.on("character:remove", (removed) => removed === id && setCharacter(null));
    socketRef.current = s;
    return () => {
      s.disconnect();
      socketRef.current = null;
    };
  }, [id]);

  const save = useCallback(
    (charId: number, patch: Partial<CharacterData>) =>
      new Promise<CharacterReply>((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          return resolve({ ok: false, error: "Sem conexão com a mesa. Vou tentar de novo" });
        }
        socket.emit("character:patch", charId, patch, (reply) => {
          if (reply.ok) setCharacter(reply.character);
          resolve(reply);
        });
      }),
    [],
  );
  const roll = useCallback(
    (request: RollRequest) =>
      new Promise<RollReply>((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          return resolve({ ok: false, error: "Sem conexão com a mesa. Espere reconectar" });
        }
        socket.emit("dice:roll", request, resolve);
      }),
    [],
  );

  if (!character) {
    return (
      <div style={{ padding: 24 }}>
        <StateBox
          tone={ready ? undefined : "loading"}
          icon={ready ? "sheet" : "refresh"}
          title={ready ? "Ficha não encontrada" : "Carregando ficha…"}
          text={ready ? "Ela pode ter sido apagada ou não ser sua." : undefined}
        />
      </div>
    );
  }
  return (
    <SheetOverlay
      character={character}
      onSave={save}
      onRoll={roll}
      onClose={() => window.close()}
      closeLabel="Fechar janela"
    />
  );
}
