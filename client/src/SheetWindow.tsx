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
import { Icon } from "./icons";
import { StateBox, SheetOverlay } from "./Summary";
import { Alert, Button } from "./ui";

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
  const [link, setLink] = useState<"ok" | "wait" | "lost">("wait");

  useEffect(() => {
    const s: VttSocket = io();
    const take = (list: CharacterView[]) => setCharacter(list.find((c) => c.id === id) ?? null);
    s.on("connect", () => setLink("ok"));
    s.on("disconnect", () => setLink("lost"));
    s.io.on("reconnect_attempt", () => setLink("wait"));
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
  // "Voltar à mesa" some se a janela da mesa foi fechada: aí só resta fechar esta.
  const opener = window.opener as Window | null;
  const canReturn = opener !== null && !opener.closed;
  return (
    <>
      <header className={`win-bar ${link}`}>
        <span className="logo-mark" />
        <span className="win-brand">SALANDRA</span>
        <span className="win-name">{character.data.handle || "Ficha"}</span>
        <span className="grow" />
        <span className={`conn ${link}`} role="status">
          {link === "ok" ? (
            <span className="dot" aria-hidden="true" />
          ) : (
            <Icon name={link === "lost" ? "alert" : "refresh"} size={14} />
          )}
          {link === "ok" ? "Conectado" : link === "lost" ? "Sem conexão" : "Reconectando…"}
        </span>
        <Button
          size="sm"
          variant="ghost"
          icon="map"
          disabled={!canReturn}
          onClick={() => opener?.focus()}
        >
          Voltar à mesa
        </Button>
      </header>
      {link === "lost" && (
        <div className="win-alert">
          <Alert tone="danger">
            Sem conexão com a mesa. O que você mudar fica guardado e é enviado quando voltar.
          </Alert>
        </div>
      )}
      <SheetOverlay
        character={character}
        onSave={save}
        onRoll={roll}
        onClose={() => window.close()}
        closeLabel="Fechar janela"
      />
    </>
  );
}
