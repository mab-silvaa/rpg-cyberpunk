import { useSkillCatalog } from "./skillCatalog";
import { usePlayerNotes } from "./playerNotes";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";
import {
  CHARACTER_NAME_FALLBACK,
  type CharacterData,
  type CharacterReply,
  type CharacterView,
  type CombatEvent,
  EVENT_HISTORY_LIMIT,
  isFogged,
  visionSourcesOf,
  type HistoryItem,
  type ClientToServerEvents,
  maxHp,
  type FogState,
  type VisionSource,
  type InitiativeView,
  PING_GM_MS,
  PING_GROUP_MS,
  type PingEvent,
  type PingLogEntry,
  type PingReply,
  type PingRequest,
  type PresenceUser,
  type RollReply,
  type RollRequest,
  type RollResult,
  type RulerLine,
  type RulerState,
  type SceneSummary,
  type SceneView,
  type ServerToClientEvents,
  type TokenMove,
  type TokenView,
  type TunnelInfo,
  type User,
} from "@vtt/shared";
import { ApiFailure, api } from "./api";
import { DiceBar, useDice } from "./DicePanel";
import {
  GM_TABS,
  GmMenu,
  GmPanel,
  GmSheetHost,
  type GmTab,
  type Props as GmProps,
} from "./GmPanel";
import { Icon } from "./icons";
import { InitiativeBar } from "./InitiativePanel";
import { MapView, type PointerProps } from "./MapView";
import { PointerOptionsDialog } from "./PointerOptions";
import { playPingSound, usePointerSettings, type CursorEntry, type PingEntry } from "./pointers";
import { TokenCard } from "./TokenCard";
import { useTokenMenu } from "./tokenMenu";
import { PLAYER_TABS, PLAYER_MENUS, PlayerContent, type PlayerTab } from "./PlayerPanel";
import { Rail, RailButton, type RailButtonProps } from "./Rail";
import { PopupLayer, usePopups, type PopupMeta } from "./Popups";
import { useUnseen } from "./useUnseen";
import { HistoryContext, type HistoryActions } from "./historyContext";
import { Vital } from "./CharacterSheet";
import { RenameDialog } from "./Rename";
import { PlayerRestoring, SavesPopup, takeRestoredNotice } from "./Saves";
import { useDockedScreen, useNarrowScreen } from "./useNarrow";
import { Alert, Badge, Button, IconButton, MoreMenu, useToast, type MenuItem } from "./ui";
import {
  BackupBanner,
  BarBadges,
  HiddenMapNotice,
  LockStrip,
  AutoVisionSwitchBar,
  MoveSwitchBar,
  PlayerViewStrip,
  SaveButton,
  useAutoVisionControl,
  usePlayersMoveControl,
  useSave,
} from "./TableBar";

type Status = "conectando" | "conectado" | "desconectado";
type VttSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Menus da barra esquerda e seus popups (prancha 44): tamanho da primeira abertura e se podem sair da mesa. */
const POPUP_METAS: Record<string, PopupMeta> = {
  cena: { key: "cena", title: "Cena", icon: "scene", size: { w: 400, h: 560 }, popout: false },
  tokens: { key: "tokens", title: "Tokens", icon: "users", size: { w: 380, h: 520 }, popout: true },
  combate: {
    key: "combate",
    title: "Combate",
    icon: "swords",
    size: { w: 380, h: 440 },
    popout: true,
  },
  notas: { key: "notas", title: "Notas", icon: "note", size: { w: 400, h: 520 }, popout: true },
  mesa: { key: "mesa", title: "Mesa", icon: "monitor", size: { w: 400, h: 560 }, popout: true },
  fichas: {
    key: "fichas",
    title: "Fichas",
    icon: "sheet",
    size: { w: 1000, h: 620 },
    popout: true,
  },
  skills: {
    key: "skills",
    title: "Perícias",
    icon: "chip",
    size: { w: 440, h: 560 },
    popout: true,
  },
  historico: {
    key: "historico",
    title: "Histórico",
    icon: "history",
    size: { w: 400, h: 520 },
    popout: true,
  },
  ficha: { key: "ficha", title: "Ficha", icon: "sheet", size: { w: 400, h: 560 }, popout: true },
  saves: {
    key: "saves",
    title: "Saves",
    icon: "save",
    size: { w: 560, h: 620 },
    popout: false,
    bare: true,
  },
};

export function Home({
  user: sessionUser,
  onLogout,
  popout,
}: {
  user: User;
  onLogout: () => void;
  /** Menu aberto numa janela solta (`/?menu=tokens`): a página mostra só ele. */
  popout?: string;
}) {
  const [status, setStatus] = useState<Status>("conectando");
  const narrow = useNarrowScreen();
  const [players, setPlayers] = useState<PresenceUser[]>([]);
  const [renaming, setRenaming] = useState(false);
  // O nome muda ao vivo pela lista de presença (renomeio próprio ou feito pelo mestre).
  const liveName = players.find((p) => p.id === sessionUser.id)?.name;
  const user = useMemo<User>(
    () =>
      liveName && liveName !== sessionUser.name ? { ...sessionUser, name: liveName } : sessionUser,
    [sessionUser, liveName],
  );
  const socketRef = useRef<VttSocket>(null);
  const [activeScene, setActiveScene] = useState<SceneView | null>(null);
  const [rulers, setRulers] = useState<RulerState[]>([]);
  // Mestre: tokens de todas as cenas. Jogador: só os visíveis da cena ativa.
  const [tokens, setTokens] = useState<TokenView[]>([]);
  const [characters, setCharacters] = useState<CharacterView[]>([]);
  const [initiative, setInitiative] = useState<InitiativeView>({
    round: 0,
    activeId: null,
    entries: [],
  });
  const [rolls, setRolls] = useState<RollResult[]>([]);
  const [events, setEvents] = useState<CombatEvent[]>([]);
  const [fogs, setFogs] = useState<Record<number, FogState>>({});
  const [selectedTokenId, setSelectedTokenId] = useState<number | null>(null);
  // Só o mestre: mapa escondido dos jogadores, "ver como jogador" e o botão "Salvar".
  const [mapHidden, setMapHidden] = useState(false);
  const [playerView, setPlayerView] = useState(false);
  // Os jogadores podem mover o próprio token? O mestre trava e libera (prancha 37).
  // O mestre está restaurando um save: o jogador vê a tela de espera (prancha 47).
  const [restoring, setRestoring] = useState(false);
  const [playersMove, setPlayersMove] = useState(true);
  const playersMoveRef = useRef(true);
  // Visão automática da névoa (prancha 46) e, para o jogador, os círculos de visão que o servidor manda.
  const [autoVision, setAutoVision] = useState(false);
  const [serverVision, setServerVision] = useState<VisionSource[]>([]);
  // Token que este usuário está arrastando agora: o círculo de visão vai junto, sem esperar o servidor.
  const [liveDrag, setLiveDrag] = useState<{ id: number; x: number; y: number } | null>(null);
  const autoVisionRef = useRef(false);
  const draggingRef = useRef(false);
  // Só o mestre: lista de cenas e a cena que ele está olhando em prévia.
  const [scenes, setScenes] = useState<SceneSummary[]>([]);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [playerTab, setPlayerTab] = useState<PlayerTab>(narrow ? "mapa" : "ficha");
  const [tunnel, setTunnel] = useState<TunnelInfo>();
  const pointerSettings = usePointerSettings();
  const settingsRef = useRef(pointerSettings);
  useEffect(() => {
    settingsRef.current = pointerSettings;
  }, [pointerSettings]);
  const [cursors, setCursors] = useState<Record<number, CursorEntry>>({});
  const [pings, setPings] = useState<PingEntry[]>([]);
  // Pings desta sessão para o histórico (prancha 28). Ficam só no navegador, como os do mapa.
  const [pingLog, setPingLog] = useState<PingLogEntry[]>([]);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number; n: number } | null>(null);
  const [mutedPings, setMutedPings] = useState<number[]>([]);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const { toast, show } = useToast();
  const docked = useDockedScreen();
  // Depois de restaurar um save a página recarrega: o popup Saves volta aberto com o aviso verde.
  const [restored] = useState(() => (sessionUser.isGm ? takeRestoredNotice() : null));
  const popups = usePopups({
    metas: POPUP_METAS,
    docked,
    initial: restored && !narrow && !popout ? ["saves"] : [],
    onBlocked: () => show("O navegador bloqueou a janela. Permita pop-ups para este site."),
  });
  // A barra esquerda existe em tudo que não é celular; no celular o mestre segue com o painel de abas.
  const [toolsHost, setToolsHost] = useState<HTMLDivElement | null>(null);
  const [savesBusy, setSavesBusy] = useState(false);
  /** Avisa o jogador que o mestre travou ou liberou os tokens (prancha 37, seção 03). */
  const announceMove = useRef<(allowed: boolean) => void>(() => undefined);
  /** Avisa o jogador que o mestre ligou ou desligou uma ficha dele (prancha 45, seção 04). */
  const announceSheet = useRef<(kind: "linked" | "unlinked", c: CharacterView) => void>(
    () => undefined,
  );
  const charactersRef = useRef<CharacterView[]>([]);
  /** Quando foi criada a ficha do próprio jogador (não é um vínculo do mestre). */
  const ownCreateAt = useRef(0);
  const { refresh: refreshSkills } = useSkillCatalog();
  const { refresh: refreshNotes } = usePlayerNotes();

  useEffect(() => {
    const s: VttSocket = io();
    s.on("connect", () => setStatus("conectado"));
    s.on("disconnect", (reason) => {
      setStatus("desconectado");
      // O servidor fechou a conexão de propósito (por exemplo, o mestre expulsou este jogador).
      // Se a sessão não vale mais, volta para a entrada.
      if (reason === "io server disconnect") {
        api.me().catch((e: unknown) => {
          // 503: o mestre está restaurando um save (prancha 47); a tela de espera cuida do resto.
          if (e instanceof ApiFailure && e.status === 503) setRestoring(true);
          else onLogout();
        });
      }
    });
    s.on("connect_error", (error) => {
      if (error.message === "unauthorized") onLogout();
    });
    s.on("presence:update", setPlayers);
    s.on("state:snapshot", (snapshot) => {
      setActiveScene(snapshot.scene);
      setRulers(snapshot.rulers);
      setTokens(snapshot.tokens);
      setFogs(Object.fromEntries(snapshot.fogs.map((f) => [f.sceneId, f])));
      setRolls(snapshot.rolls);
      setEvents(snapshot.events);
      setCharacters(snapshot.characters);
      setInitiative(snapshot.initiative);
      setMapHidden(snapshot.mapHidden);
      playersMoveRef.current = snapshot.playersMove;
      setPlayersMove(snapshot.playersMove);
      autoVisionRef.current = snapshot.autoVision;
      setAutoVision(snapshot.autoVision);
      setServerVision(snapshot.vision);
    });
    s.on("table:auto-vision", (enabled) => {
      autoVisionRef.current = enabled;
      setAutoVision(enabled);
    });
    s.on("vision:set", setServerVision);
    s.on("map:hidden", setMapHidden);
    s.on("table:restoring", () => setRestoring(true));
    s.on("table:players-move", (allowed) => {
      const was = playersMoveRef.current;
      playersMoveRef.current = allowed;
      setPlayersMove(allowed);
      // Só o jogador recebe o aviso; o mestre já viu a própria mudança no interruptor.
      if (was !== allowed) announceMove.current(allowed);
    });
    s.on("initiative:set", setInitiative);
    s.on("skills:changed", refreshSkills);
    s.on("notes:changed", refreshNotes);
    s.on("character:update", (c) => {
      const known = charactersRef.current.some((x) => x.id === c.id);
      if (!sessionUser.isGm && !known && c.ownerId === sessionUser.id) {
        if (Date.now() - ownCreateAt.current > 2000) announceSheet.current("linked", c);
      }
      setCharacters((current) => upsertCharacter(current, c));
    });
    s.on("character:remove", (id) => {
      const gone = charactersRef.current.find((x) => x.id === id);
      if (!sessionUser.isGm && gone?.ownerId === sessionUser.id)
        announceSheet.current("unlinked", gone);
      setCharacters((current) => current.filter((c) => c.id !== id));
    });
    s.on("dice:result", (roll) => setRolls((current) => addRoll(current, roll)));
    s.on("log:event", (event) => setEvents((current) => addEvent(current, event)));
    s.on("fog:set", (fog) => setFogs((current) => ({ ...current, [fog.sceneId]: fog })));
    s.on("fog:add", (sceneId, shape) =>
      setFogs((current) => {
        const fog = current[sceneId];
        if (!fog || fog.shapes.some((x) => x.id === shape.id)) return current;
        return { ...current, [sceneId]: { ...fog, shapes: [...fog.shapes, shape] } };
      }),
    );
    s.on("tokens:set", setTokens);
    s.on("token:upsert", (token) => setTokens((current) => upsertToken(current, token)));
    s.on("token:remove", (id) => setTokens((current) => current.filter((t) => t.id !== id)));
    s.on("token:move", (id, x, y) =>
      setTokens((current) => current.map((t) => (t.id === id ? { ...t, x, y } : t))),
    );
    s.on("scene:update", (scene) => {
      setActiveScene(scene);
      setRulers([]);
      setCursors({});
      setPings([]);
    });
    s.on("cursor:move", (point) =>
      setCursors((current) => ({ ...current, [point.userId]: { point, at: Date.now() } })),
    );
    s.on("cursor:gone", (userId) =>
      setCursors((current) => {
        if (!(userId in current)) return current;
        const rest = { ...current };
        delete rest[userId];
        return rest;
      }),
    );
    s.on("cursor:lost", (userId) =>
      setCursors((current) => {
        const entry = current[userId];
        if (!entry || entry.lostAt) return current;
        return { ...current, [userId]: { ...entry, lostAt: Date.now() } };
      }),
    );
    s.on("ping:show", (ping) => {
      const now = Date.now();
      // Um ping novo do mesmo jogador substitui o anterior dele.
      setPings((current) => [
        ...current.filter((p) => p.userId !== ping.userId && now - p.at < PING_GM_MS),
        { ...ping, at: now },
      ]);
      setPingLog((current) => addPingLog(current, ping, now));
      if (settingsRef.current.seePings && settingsRef.current.pingSound) playPingSound(ping.kind);
    });
    s.on("ping:muted", setMutedPings);
    s.on("disconnect", () => {
      setCursors({});
    });
    s.on("ruler:update", (userId, ruler) => {
      setRulers((current) => {
        const others = current.filter((r) => r.userId !== userId);
        return ruler ? [...others, ruler] : others;
      });
    });
    socketRef.current = s;
    return () => {
      s.disconnect();
      socketRef.current = null;
    };
  }, [onLogout, refreshSkills, refreshNotes, sessionUser.id, sessionUser.isGm]);

  useEffect(() => {
    if (user.isGm) void api.scenes().then(setScenes, () => undefined);
  }, [user.isGm]);

  const sendRuler = useCallback(
    (line: RulerLine | null) => socketRef.current?.emit("ruler:update", line),
    [],
  );

  const sendCursor = useCallback(
    (sceneId: number, x: number, y: number) =>
      socketRef.current?.emit("cursor:move", sceneId, x, y),
    [],
  );
  const hideCursor = useCallback(() => socketRef.current?.emit("cursor:hide"), []);
  const sendPing = useCallback(
    (request: PingRequest) =>
      new Promise<PingReply>((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) return resolve({ ok: false, error: "Sem conexão com a mesa" });
        socket.emit("ping:send", request, resolve);
      }),
    [],
  );
  const mutePing = useCallback(
    (userId: number, muted: boolean) => socketRef.current?.emit("ping:mute", userId, muted),
    [],
  );

  const sendTokenMove = useCallback((move: TokenMove) => {
    socketRef.current?.emit("token:move", move);
    if (autoVisionRef.current) setLiveDrag(move.final ? null : move);
    // Ao soltar, a posição fica valendo aqui na hora; se o servidor recusar, ele corrige.
    if (move.final) {
      setTokens((current) =>
        current.map((t) => (t.id === move.id ? { ...t, x: move.x, y: move.y } : t)),
      );
    }
  }, []);
  const rollDice = useCallback(
    (request: RollRequest) =>
      new Promise<RollReply>((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          return resolve({ ok: false, error: "Sem conexão com a mesa. Espere reconectar" });
        }
        socket.emit("dice:roll", request, (reply) => {
          if (reply.ok) setRolls((current) => addRoll(current, reply.roll));
          resolve(reply);
        });
      }),
    [],
  );
  const saveCharacter = useCallback(
    (id: number, patch: Partial<CharacterData>) =>
      new Promise<CharacterReply>((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          return resolve({ ok: false, error: "Sem conexão com a mesa. Vou tentar de novo" });
        }
        socket.emit("character:patch", id, patch, (reply) => {
          if (reply.ok) setCharacters((current) => upsertCharacter(current, reply.character));
          resolve(reply);
        });
      }),
    [],
  );
  const addCharacter = useCallback(
    (c: CharacterView) => setCharacters((current) => upsertCharacter(current, c)),
    [],
  );
  const removeCharacter = useCallback(
    (id: number) => setCharacters((current) => current.filter((c) => c.id !== id)),
    [],
  );
  const changeToken = useCallback(
    (token: TokenView) => setTokens((current) => upsertToken(current, token)),
    [],
  );
  const removeToken = useCallback(
    (id: number) => setTokens((current) => current.filter((t) => t.id !== id)),
    [],
  );

  const preview = useMemo(
    () => (previewId === null ? undefined : scenes.find((s) => s.id === previewId)),
    [previewId, scenes],
  );
  const shown = preview ?? activeScene;
  const shownFog = shown ? (fogs[shown.id] ?? null) : null;
  const shownTokens = useMemo(
    () => (shown ? tokens.filter((t) => t.sceneId === shown.id) : []),
    [tokens, shown],
  );

  // "Ver como jogador" (só o mestre): o mapa mostra o que os jogadores recebem, na cena ativa.
  const asPlayer = user.isGm && playerView;
  const mapScene = asPlayer ? (mapHidden ? null : activeScene) : shown;
  const mapFog = asPlayer ? (mapScene ? (fogs[mapScene.id] ?? null) : null) : shownFog;
  // Visão automática: o jogador usa os círculos que o servidor manda (com a posição que ele já vê
  // do token, que acompanha o arrasto). O mestre, e a prévia "Ver como jogador", calculam dos tokens.
  const mapVision = useMemo<VisionSource[] | null>(() => {
    if (!autoVision) return null;
    const live = liveDrag ? new Map([[liveDrag.id, liveDrag]]) : undefined;
    if (user.isGm) return mapScene ? visionSourcesOf(tokens, mapScene, live) : [];
    return serverVision.map((s) => {
      const at = live?.get(s.tokenId) ?? tokens.find((token) => token.id === s.tokenId);
      return at ? { ...s, x: at.x, y: at.y } : s;
    });
  }, [autoVision, user.isGm, mapScene, tokens, serverVision, liveDrag]);
  const mapTokens = useMemo(() => {
    if (!asPlayer) return shownTokens;
    if (!mapScene) return [];
    const fog = autoVision
      ? { enabled: true, shapes: [], vision: mapVision ?? [] }
      : fogs[mapScene.id];
    return tokens.filter(
      (t) => t.sceneId === mapScene.id && !t.hidden && !(fog && isFogged(fog, t.x, t.y)),
    );
  }, [asPlayer, shownTokens, tokens, mapScene, fogs, autoVision, mapVision]);

  const backup = useSave(show, user.isGm);
  const moveControl = usePlayersMoveControl(playersMove, (allowed) => {
    playersMoveRef.current = allowed;
    setPlayersMove(allowed);
  });
  const visionControl = useAutoVisionControl(autoVision, setAutoVision);
  const ownsToken = tokens.some((t) => t.ownerId === user.id);
  useEffect(() => {
    announceMove.current = (allowed) => {
      if (user.isGm || !ownsToken) return;
      show(
        allowed
          ? { title: "O mestre liberou os tokens", ms: 3000 }
          : {
              tone: "warn",
              title: "O mestre travou os tokens",
              detail: draggingRef.current
                ? "Seu token voltou para onde estava."
                : "Você não pode mover o seu agora.",
              ms: 5000,
            },
      );
    };
  }, [user.isGm, ownsToken, show]);

  useEffect(() => {
    charactersRef.current = characters;
  }, [characters]);
  const [sheetNews, setSheetNews] = useState(0);
  const [sheetSeen, setSheetSeen] = useState(0);
  useEffect(() => {
    announceSheet.current = (kind, c) => {
      const sheetName = c.data.handle || CHARACTER_NAME_FALLBACK;
      setSheetNews((n) => n + 1);
      show(
        kind === "linked"
          ? {
              icon: "link",
              title: `O mestre ligou você à ficha ${sheetName}`,
              detail: "Agora você edita a ficha e move o token.",
              ms: 8000,
              action: { label: "Abrir ficha", onClick: () => popups.open("ficha") },
            }
          : {
              tone: "info",
              icon: "unlink",
              title: `Você não controla mais a ficha ${sheetName}`,
              detail: "O mestre desfez o vínculo. A ficha continua na mesa.",
              ms: 8000,
            },
      );
    };
  }, [show, popups]);

  // Esc sai da "Visão do jogador".
  useEffect(() => {
    if (!playerView) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[aria-modal='true']"))
        setPlayerView(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playerView]);

  async function toggleMapHidden() {
    const next = !mapHidden;
    try {
      await api.setMapHidden(next);
      setMapHidden(next);
      show(next ? "Mapa escondido dos jogadores." : "Mapa visível para todos de novo.");
    } catch (e) {
      show(e instanceof Error ? e.message : "Não consegui mudar o mapa.");
    }
  }

  async function leave() {
    await api.logout();
    onLogout();
  }

  const userMenu: MenuItem[] = [
    { label: "Mudar meu nome", icon: "note", onSelect: () => setRenaming(true) },
    { label: "Opções do mapa", icon: "pin", onSelect: () => setOptionsOpen(true) },
    { label: "Sair", icon: "logout", danger: true, onSelect: () => void leave() },
  ];
  const optionsDialog = optionsOpen ? (
    <PointerOptionsDialog mobile={narrow} onClose={() => setOptionsOpen(false)} />
  ) : null;
  const renameDialog = renaming ? (
    <RenameDialog
      name={user.name}
      onSave={async (name) => void (await api.rename(user.id, name))}
      onClose={() => setRenaming(false)}
    />
  ) : null;

  useEffect(() => {
    if (!user.isGm) return;
    void api
      .tunnel()
      .then(setTunnel, () => setTunnel({ url: null, error: "Falha ao ler o tunnel" }));
  }, [user.isGm]);

  async function copyLink() {
    if (!tunnel?.url) return;
    try {
      await navigator.clipboard.writeText(tunnel.url);
      show("Link copiado. Cole no Discord.");
    } catch {
      show("Não consegui copiar. Selecione o link e copie à mão.");
    }
  }

  const dice = useDice(rollDice, user.isGm);
  const [gmSheetId, setGmSheetId] = useState<number | null>(null);
  const tokenMenu = useTokenMenu({
    isGm: user.isGm,
    selfId: user.id,
    initiative,
    characters,
    onRoll: rollDice,
    onTokenChange: changeToken,
    onTokenRemove: (id) => {
      removeToken(id);
      setSelectedTokenId((cur) => (cur === id ? null : cur));
    },
    onSaveCharacter: saveCharacter,
  });
  const saveNote = useCallback(
    async (id: number, gmNote: string) => changeToken(await api.updateToken(id, { gmNote })),
    [changeToken],
  );
  const cardExtras = (token: TokenView) => ({
    isGm: user.isGm && !playerView,
    moreItems: asPlayer ? [] : tokenMenu.items(token),
    onSaveNote: user.isGm && !asPlayer ? (text: string) => saveNote(token.id, text) : undefined,
    actionError: tokenMenu.error?.tokenId === token.id ? tokenMenu.error.message : undefined,
  });

  // Teclas 1 a 8 abrem e fecham os menus da barra esquerda (1 a 3 para o jogador).
  const railOn = !narrow && !popout;
  const toggleMenu = popups.toggle;
  useEffect(() => {
    if (!railOn || asPlayer) return;
    const menuKeys: string[] = (user.isGm ? GM_TABS : PLAYER_MENUS).map((m) => m.key);
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented)
        return;
      if (!/^[1-9]$/.test(e.key)) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)))
        return;
      if (document.querySelector("[aria-modal='true'], .ping-wheel")) return;
      const key = menuKeys[Number(e.key) - 1];
      if (!key) return;
      e.preventDefault();
      toggleMenu(key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [railOn, asPlayer, user.isGm, toggleMenu]);

  const outsideActive = !asPlayer && preview !== undefined && preview.id !== activeScene?.id;
  const activeEntry = initiative.entries.find((e) => e.id === initiative.activeId);
  const turnTokenId = activeEntry?.tokenId ?? null;
  const myCharacter = characters.find((c) => c.ownerId === user.id);
  const isMyTurn =
    !user.isGm &&
    activeEntry !== undefined &&
    ((turnTokenId !== null && tokens.some((t) => t.id === turnTokenId && t.ownerId === user.id)) ||
      activeEntry.name === user.name ||
      (myCharacter !== undefined && activeEntry.name === myCharacter.data.handle));
  const selectedToken = shownTokens.find((t) => t.id === selectedTokenId) ?? null;
  const hasInitiative = initiative.entries.length > 0 || initiative.round > 0;

  const connection = (
    <span
      className={`conn ${status === "conectado" ? "ok" : status === "desconectado" ? "lost" : "wait"}`}
      role="status"
    >
      {status === "conectado" ? (
        <span className="dot" aria-hidden="true" />
      ) : (
        <Icon name={status === "desconectado" ? "alert" : "refresh"} size={14} />
      )}
      {status === "conectado"
        ? "Conectado"
        : status === "desconectado"
          ? "Sem conexão"
          : "Reconectando"}
    </span>
  );

  const pointerProps: PointerProps = {
    users: players,
    cursors,
    pings,
    settings: pointerSettings,
    connected: status === "conectado",
    onCursor: sendCursor,
    onCursorHide: hideCursor,
    onPing: sendPing,
  };

  const map = (
    <MapView
      viewOnly={narrow || asPlayer}
      toolsHost={toolsHost}
      scene={mapScene}
      preview={outsideActive}
      // Na prévia as réguas da cena ativa não fazem sentido, e a régua do mestre não deve vazar.
      rulers={outsideActive ? [] : rulers}
      isGm={user.isGm && !asPlayer}
      selfId={user.id}
      tokens={mapTokens}
      fog={mapFog}
      autoVision={autoVision}
      vision={mapVision}
      onFogShape={(shape) => {
        if (shown) void api.addFogShape(shown.id, shape).catch(() => undefined);
      }}
      selectedTokenId={selectedTokenId}
      onSelectToken={setSelectedTokenId}
      tokenPopover={
        narrow
          ? undefined
          : (token, { center }) => (
              <TokenCard
                popover
                onCenter={center}
                token={token}
                selfId={user.id}
                {...cardExtras(token)}
                onOpenSheet={() =>
                  asPlayer
                    ? undefined
                    : user.isGm
                      ? setGmSheetId(token.characterId)
                      : popups.open("ficha")
                }
                onClose={() => setSelectedTokenId(null)}
              />
            )
      }
      onMoveToken={sendTokenMove}
      onFogBlur={(blur) => {
        if (shown) void api.fogBlur(shown.id, blur).catch(() => undefined);
      }}
      playersMove={playersMove}
      onDragActive={(on) => {
        draggingRef.current = on;
      }}
      preparing={mapHidden && (asPlayer || !user.isGm)}
      pointers={pointerProps}
      focusPoint={focusPoint}
      onRuler={outsideActive ? noRuler : sendRuler}
      onLeavePreview={() => setPreviewId(null)}
      turnTokenId={turnTokenId}
      hasInitiativeBar={hasInitiative && !narrow}
    />
  );

  // "Ver como jogador": as rolagens e os acontecimentos secretos não aparecem (prancha 39).
  const history = useMemo(
    () =>
      mergeHistory(
        asPlayer ? rolls.filter((r) => !r.secret) : rolls,
        asPlayer ? events.filter((e) => !e.secret) : events,
        pointerSettings.pingHistory ? pingLog : [],
      ),
    [rolls, events, pingLog, pointerSettings.pingHistory, asPlayer],
  );
  const historyActions = useMemo<HistoryActions>(
    () => ({
      activeSceneId: activeScene?.id ?? null,
      users: players,
      pingsOn: pointerSettings.pingHistory,
      goToPing: (ping) => {
        // O mestre em prévia volta à cena ativa, onde o ponto está.
        setPreviewId(null);
        setFocusPoint((f) => ({ x: ping.x, y: ping.y, n: (f?.n ?? 0) + 1 }));
        if (narrow) setPlayerTab("mapa");
      },
    }),
    [activeScene?.id, players, pointerSettings.pingHistory, narrow],
  );
  // O histórico conta como visto com o popup na frente (ou na janela solta).
  const historyState = popups.stateOf("historico");
  const unseenHistory = useUnseen(history, historyState === "front" || historyState === "popped");
  const sheetState = popups.stateOf("ficha");
  const sheetViewing = sheetState === "front" || sheetState === "popped";
  if (sheetViewing && sheetSeen !== sheetNews) setSheetSeen(sheetNews);
  const lastRoll = user.isGm
    ? rolls.at(-1)
    : [...rolls].reverse().find((r) => r.userId === user.id);

  const playerProps = {
    user,
    players,
    characters,
    initiative,
    history,
    loading: status === "conectando",
    dice,
    onSaveCharacter: saveCharacter,
    onRoll: rollDice,
    onCharacterCreated: (c: CharacterView) => {
      ownCreateAt.current = 0;
      addCharacter(c);
    },
    onCreatingSheet: () => {
      ownCreateAt.current = Date.now();
    },
    onCharacterRemoved: removeCharacter,
    onSeeHistory: () => (narrow ? setPlayerTab("historico") : popups.open("historico")),
  };

  if (restoring && !user.isGm) return <PlayerRestoring />;

  const gmProps: GmProps = {
    self: user,
    players,
    scenes,
    onScenes: setScenes,
    previewId,
    onPreview: setPreviewId,
    shownScene: shown,
    tokens: shownTokens,
    fog: shownFog,
    autoVision,
    characters,
    onCharacterCreated: addCharacter,
    onCharacterRemoved: removeCharacter,
    onSaveCharacter: saveCharacter,
    onRoll: rollDice,
    history,
    dice,
    initiative,
    selectedTokenId,
    onSelectToken: setSelectedTokenId,
    onTokenChange: changeToken,
    onTokenRemove: removeToken,
    tunnel,
    onCopyLink: () => void copyLink(),
    mutedPings,
    onMutePings: mutePing,
    openSheetId: gmSheetId,
    onOpenSheet: setGmSheetId,
    playersMove: moveControl,
    backup,
  };
  const gmSheetHost = (onFichas: () => void) =>
    user.isGm ? (
      <GmSheetHost
        characters={characters}
        players={players}
        openSheetId={gmSheetId}
        onOpenSheet={setGmSheetId}
        onSave={saveCharacter}
        onRoll={rollDice}
        onFichas={onFichas}
        onError={show}
      />
    ) : null;
  /** O conteúdo de um menu, igual no popup, encaixado e na janela solta. */
  const renderMenu = (key: string): ReactNode => {
    if (user.isGm) {
      if (key === "saves") {
        return (
          <SavesPopup
            bare
            backup={backup}
            restored={restored}
            onClose={() => popups.close("saves")}
            onBusy={setSavesBusy}
          />
        );
      }
      return <GmMenu menu={key as GmTab} onOpenSaves={() => popups.open("saves")} {...gmProps} />;
    }
    return <PlayerContent {...playerProps} tab={key as PlayerTab} mobile={false} />;
  };

  // Janela solta (segundo monitor): só o menu, com a própria conexão com a mesa.
  const popoutMeta = popout ? POPUP_METAS[popout] : undefined;
  if (popoutMeta && popout && !narrow) {
    const opener = window.opener as Window | null;
    return (
      <HistoryContext.Provider value={historyActions}>
        <div className="popout">
          <header className="popout-head">
            <span className="logo-mark" />
            <h1 className="popout-title">{popoutMeta.title}</h1>
            {connection}
            <span className="grow" />
            <Button
              size="sm"
              icon="monitor"
              disabled={opener === null || opener.closed}
              onClick={() => opener?.focus()}
            >
              Voltar à mesa
            </Button>
          </header>
          {status === "desconectado" && (
            <Alert tone="danger">Sem conexão com a mesa. Reconectando…</Alert>
          )}
          <div className={`popout-body${popoutMeta.bare ? " bare" : ""}`}>{renderMenu(popout)}</div>
          {gmSheetHost(() => undefined)}
          {toast}
        </div>
      </HistoryContext.Provider>
    );
  }

  // Celular do jogador: mapa em cima, conteúdo no meio, quatro destinos embaixo.
  if (narrow && !user.isGm) {
    return (
      <HistoryContext.Provider value={historyActions}>
        <div className="m-table">
          <header className="m-top">
            <span className="logo-mark" />
            <h1 className="logo-name">Salandra</h1>
            <span className="grow" />
            {connection}
            <MoreMenu label="Menu do usuário" triggerText={user.name} items={userMenu} />
          </header>
          {status === "desconectado" && <Alert tone="danger">Conexão perdida. Reconectando…</Alert>}
          {!playersMove && ownsToken && <LockStrip />}
          {isMyTurn && (
            <div className="turn-strip" role="status">
              <Icon name="play" size={18} />
              Sua vez, {user.name}
              <span className="mono">TURNO {initiative.round}</span>
            </div>
          )}
          <div className="m-map">
            {map}
            {selectedToken && (
              <TokenCard
                token={selectedToken}
                selfId={user.id}
                {...cardExtras(selectedToken)}
                onOpenSheet={() => {
                  setSelectedTokenId(null);
                  setPlayerTab("ficha");
                }}
                onClose={() => setSelectedTokenId(null)}
              />
            )}
          </div>
          {myCharacter && (
            <div className="m-vitals">
              <div style={{ width: 56 }}>
                <div className="t-label" style={{ fontSize: 10, letterSpacing: "0.14em" }}>
                  {(myCharacter.data.handle || "ficha").toUpperCase()}
                </div>
                <div className="t-block" style={{ fontSize: 15, lineHeight: "18px" }}>
                  Ficha
                </div>
              </div>
              <Vital
                icon="heart"
                label="HP"
                value={myCharacter.data.hpCurrent}
                max={maxHp(myCharacter.data)}
                tone="ok"
              />
              <Vital
                icon="shield"
                label="SP"
                value={myCharacter.data.bodySp}
                max={myCharacter.data.bodySpMax}
                tone="accent"
              />
            </div>
          )}
          <div className="m-content" role="tabpanel">
            <PlayerContent {...playerProps} tab={playerTab} mobile />
          </div>
          <nav className="m-nav" aria-label="Mesa">
            {PLAYER_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                className="tab"
                aria-selected={playerTab === t.key}
                onClick={() => setPlayerTab(t.key)}
              >
                <Icon name={t.icon} size={22} />
                {t.label}
              </button>
            ))}
          </nav>
          {toast}
          {renameDialog}
          {optionsDialog}
          {tokenMenu.input}
        </div>
      </HistoryContext.Provider>
    );
  }

  const popupLayer = (dock: boolean) => (
    <PopupLayer
      manager={popups}
      metas={POPUP_METAS}
      docked={dock}
      render={renderMenu}
      locked={savesBusy ? ["saves"] : []}
      countOf={(key) =>
        key === "tokens" && shownTokens.length > 0
          ? shownTokens.length
          : key === "fichas" && characters.length > 0
            ? characters.length
            : undefined
      }
    />
  );
  // Ícones da barra esquerda: o contador, a bolinha de novidade e o selo de "mapa escondido".
  const railItems = user.isGm ? GM_TABS : PLAYER_MENUS;
  const railExtras = (key: string): Partial<RailButtonProps> => {
    switch (key) {
      case "tokens":
        return shownTokens.length > 0 ? { count: { text: String(shownTokens.length) } } : {};
      case "fichas":
        return characters.length > 0 ? { count: { text: String(characters.length) } } : {};
      case "combate":
        return initiative.round > 0
          ? { count: { text: `T${initiative.round}`, tone: "turn" } }
          : {};
      case "cena":
        return { hiddenMark: mapHidden };
      case "historico":
        return { dot: unseenHistory > 0 && popups.stateOf("historico") !== "front" };
      case "ficha":
        return { dot: !sheetViewing && sheetNews > sheetSeen };
      default:
        return {};
    }
  };

  return (
    <HistoryContext.Provider value={historyActions}>
      <div className="table">
        <header className="topbar">
          <div className="logo">
            <span className="logo-mark" />
            <h1 className="logo-name">Salandra</h1>
          </div>
          <span className="sep" />
          <div className="scene-name">
            <Icon name="map" size={18} />
            <span>
              {shown ? `${shown.name} · ${shown.metersPerSquare} m por quadrado` : "Sem cena"}
            </span>
          </div>
          {connection}
          <span className="grow" />
          {user.isGm && <MoveSwitchBar move={moveControl} />}
          {user.isGm && <AutoVisionSwitchBar vision={visionControl} />}
          {user.isGm && (
            <>
              <BarBadges hidden={mapHidden} playerView={asPlayer} />
              <SaveButton backup={backup} />
              <Button
                variant="ghost"
                size="sm"
                icon={playerView ? "eyeoff" : "eye"}
                aria-pressed={playerView}
                aria-label={playerView ? "Voltar à visão do mestre" : "Ver como jogador"}
                title={
                  playerView ? "Voltar à visão do mestre" : "Ver o mapa como os jogadores veem"
                }
                onClick={() => {
                  setPlayerView((on) => !on);
                  setSelectedTokenId(null);
                }}
              >
                <span className="bar-label">
                  {playerView ? "Visão do mestre" : "Ver como jogador"}
                </span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={mapHidden ? "eye" : "eyeoff"}
                aria-pressed={mapHidden}
                aria-label={mapHidden ? "Mostrar mapa" : "Esconder mapa"}
                title={
                  mapHidden
                    ? "Os jogadores não veem o mapa. Clique para mostrar de novo."
                    : "Esconde o mapa dos jogadores enquanto você prepara a cena."
                }
                onClick={() => void toggleMapHidden()}
              >
                <span className="bar-label">{mapHidden ? "Mostrar mapa" : "Esconder mapa"}</span>
              </Button>
            </>
          )}
          {user.isGm && tunnel?.url && (
            <Button variant="ghost" size="sm" icon="copy" onClick={() => void copyLink()}>
              Copiar link
            </Button>
          )}
          {user.isGm ? (
            <Badge tone="gm" icon="lock">
              Mestre
            </Badge>
          ) : (
            <Badge tone="accent">Jogador</Badge>
          )}
          {user.isGm ? (
            <>
              <span className="who">{user.name}</span>
              <IconButton
                icon="pin"
                label="Opções do mapa"
                variant="ghost"
                size="sm"
                onClick={() => setOptionsOpen(true)}
              />
              <IconButton
                icon="logout"
                label="Sair"
                variant="ghost"
                size="sm"
                onClick={() => void leave()}
              />
            </>
          ) : (
            <span className="who">
              <MoreMenu label="Menu do usuário" triggerText={user.name} items={userMenu} />
            </span>
          )}
        </header>

        {status === "desconectado" && (
          <div style={{ padding: "8px 16px" }}>
            <Alert tone="danger">
              Conexão perdida. Reconectando… O mapa volta ao estado atual assim que reconectar.
            </Alert>
          </div>
        )}

        {user.isGm && !asPlayer && <BackupBanner backup={backup} />}
        {!user.isGm && !playersMove && ownsToken && <LockStrip />}

        <div className="body">
          {railOn && (
            <Rail
              toolsHost={setToolsHost}
              label={user.isGm ? "Menus do mestre" : "Menus do jogador"}
            >
              {railItems.map((m, i) => (
                <RailButton
                  key={m.key}
                  icon={m.icon}
                  label={m.label}
                  shortcut={String(i + 1)}
                  state={popups.stateOf(m.key)}
                  disabled={asPlayer}
                  onClick={() => popups.toggle(m.key)}
                  {...railExtras(m.key)}
                />
              ))}
            </Rail>
          )}
          <div
            className={`stage${asPlayer ? " view-player" : ""}${user.isGm && mapHidden && !asPlayer ? " map-hidden" : ""}`}
          >
            {asPlayer && <PlayerViewStrip onExit={() => setPlayerView(false)} />}
            {user.isGm && mapHidden && !asPlayer && (
              <HiddenMapNotice onShow={() => void toggleMapHidden()} />
            )}
            {map}
            <InitiativeBar initiative={initiative} isGm={user.isGm} />
            {!narrow && <DiceBar dice={dice} isGm={user.isGm} last={lastRoll} />}
            {railOn && !asPlayer && !docked && popupLayer(false)}
          </div>
          {railOn && !asPlayer && docked && popupLayer(true)}
          {!railOn && user.isGm && (
            <aside className="side" aria-label="Painel do mestre">
              <GmPanel {...gmProps} restored={restored} />
            </aside>
          )}
        </div>
        {railOn && gmSheetHost(() => popups.open("fichas"))}
        {toast}
        {renameDialog}
        {optionsDialog}
        {tokenMenu.input}
      </div>
    </HistoryContext.Provider>
  );
}

const noRuler = (): void => undefined;

function upsertCharacter(list: CharacterView[], c: CharacterView): CharacterView[] {
  return list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c];
}

/** Acrescenta a rolagem ao histórico (sem repetir) e mantém só as últimas 100. */
function addRoll(list: RollResult[], roll: RollResult): RollResult[] {
  if (list.some((r) => r.id === roll.id)) return list;
  return [...list, roll].slice(-100);
}

function upsertToken(list: TokenView[], token: TokenView): TokenView[] {
  return list.some((t) => t.id === token.id)
    ? list.map((t) => (t.id === token.id ? token : t))
    : [...list, token];
}

/** Acrescenta o acontecimento ao histórico (sem repetir) e mantém só os últimos. */
function addEvent(list: CombatEvent[], event: CombatEvent): CombatEvent[] {
  if (list.some((e) => e.id === event.id)) return list;
  return [...list, event].slice(-EVENT_HISTORY_LIMIT);
}

/** Ping novo no histórico: o mesmo jogador e tipo em até 10 s soma "×N" na linha anterior. */
function addPingLog(list: PingLogEntry[], ping: PingEvent, now: number): PingLogEntry[] {
  const last = list.at(-1);
  if (
    last &&
    last.userId === ping.userId &&
    last.kind === ping.kind &&
    now - Date.parse(last.at) <= PING_GROUP_MS
  ) {
    return [
      ...list.slice(0, -1),
      { ...ping, at: new Date(now).toISOString(), count: last.count + 1 },
    ];
  }
  return [...list, { ...ping, at: new Date(now).toISOString(), count: 1 }].slice(-100);
}

/** Rolagens, combate e pings numa linha do tempo só, do mais antigo ao mais novo. */
function mergeHistory(
  rolls: RollResult[],
  events: CombatEvent[],
  pings: PingLogEntry[],
): HistoryItem[] {
  const items: HistoryItem[] = [
    ...pings.map((ping): HistoryItem => ({
      type: "ping",
      key: `p${ping.id}`,
      at: ping.at,
      ping,
    })),
    ...rolls.map((roll): HistoryItem => ({ type: "roll", key: `r${roll.id}`, at: roll.at, roll })),
    ...events.map((event): HistoryItem => ({
      type: "event",
      key: `e${event.id}`,
      at: event.at,
      event,
    })),
  ];
  // Mesmo instante: a ordem de gravação (rolagem antes do acontecimento) já vale pelo id.
  return items.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1));
}
