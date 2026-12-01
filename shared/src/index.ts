import type { FogShape, FogState } from "./fog.js";
import type { CharacterData, CharacterView } from "./character.js";
import type { InitiativeView } from "./initiative.js";
import type { RollReply, RollRequest, RollResult } from "./dice.js";
import type { CombatEvent } from "./events.js";
import type { TokenMove, TokenView } from "./tokens.js";
import type { VisionSource } from "./vision.js";
import type { CursorPoint, PingEvent, PingReply, PingRequest } from "./pointers.js";

export const APP_NAME = "Salandra Cyberpunk";

export interface User {
  id: number;
  name: string;
  isGm: boolean;
}

/** Usuário da lista de presença: quem está conectado agora aparece com online = true. */
export interface PresenceUser extends User {
  online: boolean;
}

export interface LoginRequest {
  name: string;
  /** true para entrar como mestre; exige a senha. */
  gm?: boolean;
  password?: string;
}

export interface LoginResponse {
  user: User;
}

export interface ApiError {
  error: string;
}

export interface TunnelInfo {
  /** Link público atual do tunnel, ou null se ainda não existe. */
  url: string | null;
  error?: string;
}

/** Resposta do "Salvar" do mestre: o backup que acabou de ser feito. */
export interface BackupSaved {
  /** Nome do arquivo na pasta de backups. */
  file: string;
  at: string;
  uploads: number;
  bytes: number;
}

export interface BackupStatus {
  /** Quando foi feito o último backup (ISO), ou null se nunca. */
  lastBackupAt: string | null;
}

/** De onde veio um save: botão Salvar, autosave do app ou o estado guardado antes de uma restauração. */
export type SaveOrigin = "manual" | "auto" | "before-restore";

/** Um save da lista da tela "Saves" (prancha 47). */
export interface SaveEntry {
  /** Identificador estável para restaurar (nunca um caminho). */
  id: string;
  /** Manual (botão Salvar) ou automático (autosave e "Antes de restaurar"). */
  kind: "manual" | "auto";
  origin: SaveOrigin;
  /** Quando foi gravado (ISO). */
  at: string;
  bytes: number;
}

export interface SavesList {
  saves: SaveEntry[];
}

/** Resposta de "Restaurar": a restauração começou; o servidor reinicia sozinho em seguida. */
export interface RestoreStarted {
  restoreId: string;
  /** O save "Antes de restaurar" que guarda o estado de agora. */
  before: SaveEntry;
}

export interface RestoreStatus {
  /** idle = nenhuma restauração registrada. */
  state: "idle" | "restoring" | "done" | "error";
  restoreId?: string;
  /** Save que foi restaurado. */
  save?: SaveEntry;
  /** Motivo, quando deu erro. */
  error?: string;
}

export interface HealthResponse {
  status: "ok";
  version: string;
}

export interface EchoReply {
  message: string;
  receivedAt: number;
}

export interface ServerHello {
  version: string;
  user: User;
}

/** A cena como os jogadores a enxergam. Coordenadas do mapa são em pixels da imagem. */
export interface SceneView {
  id: number;
  name: string;
  imageUrl: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  gridPx: number;
  metersPerSquare: number;
  gridVisible: boolean;
}

/** A cena na lista do mestre. */
export interface SceneSummary extends SceneView {
  imageId: number | null;
  isActive: boolean;
}

/** Campos que o mestre pode mudar numa cena. */
export interface SceneInput {
  name?: string;
  imageId?: number | null;
  gridPx?: number;
  metersPerSquare?: number;
  gridVisible?: boolean;
}

export interface ImageInfo {
  id: number;
  url: string;
  width: number;
  height: number;
}

/** Régua arrastada no mapa, em pixels da imagem. */
export interface RulerLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RulerState extends RulerLine {
  userId: number;
  name: string;
}

export interface StateSnapshot {
  scene: SceneView | null;
  rulers: RulerState[];
  /** Mestre: tokens de todas as cenas. Jogador: só os visíveis da cena ativa. */
  tokens: TokenView[];
  /** Mestre: fog de todas as cenas. Jogador: só a da cena ativa. */
  fogs: FogState[];
  /** Histórico recente de rolagens; as secretas só vêm para o mestre. */
  rolls: RollResult[];
  /** Histórico recente de combate (HP, derrotado, turnos); os secretos só vêm para o mestre. */
  events: CombatEvent[];
  /** Mestre: todas as fichas. Jogador: as próprias. */
  characters: CharacterView[];
  initiative: InitiativeView;
  /**
   * O mapa está escondido dos jogadores? O jogador também recebe, para mostrar "o mestre está
   * preparando o mapa" (prancha 39) em vez de "Nenhuma cena ativa".
   */
  mapHidden: boolean;
  /** Os jogadores podem mover o próprio token? (Prancha 37: o mestre trava e libera.) */
  playersMove: boolean;
  /** Visão automática da névoa ligada? (Prancha 46: o mestre liga e desliga na barra de cima.) */
  autoVision: boolean;
  /**
   * Círculos de visão da cena que os jogadores veem (sem nomes). Só valem com a visão automática
   * ligada; o mestre os calcula no próprio navegador a partir dos tokens.
   */
  vision: VisionSource[];
}

/** Eventos que o cliente envia ao servidor. */
export interface ClientToServerEvents {
  "echo:ping": (message: string, ack: (reply: EchoReply) => void) => void;
  /** null quando o jogador solta a régua. */
  "ruler:update": (line: RulerLine | null) => void;
  /** Arrasto de token. O servidor confere dono e papel; se recusar, devolve o token como está. */
  "token:move": (move: TokenMove) => void;
  /** Posição do mouse no mapa (só PC). */
  "cursor:move": (sceneId: number, x: number, y: number) => void;
  /** O mouse saiu do mapa ou o cursor foi desligado. */
  "cursor:hide": () => void;
  /** Ping no mapa. */
  "ping:send": (request: PingRequest, ack: (reply: PingReply) => void) => void;
  /** Só o mestre: silencia ou reativa os pings de um jogador. */
  "ping:mute": (userId: number, muted: boolean) => void;
  /** Rola dados no servidor; a resposta traz o resultado ou o erro. */
  "dice:roll": (request: RollRequest, ack: (reply: RollReply) => void) => void;
  /** Salva campos da ficha (autosave). O dono ou o mestre; a resposta traz a ficha como ficou. */
  "character:patch": (
    id: number,
    patch: Partial<CharacterData>,
    ack: (reply: CharacterReply) => void,
  ) => void;
}

/** Eventos que o servidor envia ao cliente. */
export interface ServerToClientEvents {
  "server:hello": (info: ServerHello) => void;
  "presence:update": (users: PresenceUser[]) => void;
  /** Estado da mesa, enviado ao conectar. */
  "state:snapshot": (snapshot: StateSnapshot) => void;
  /** A cena ativa mudou (ou ficou sem cena, com null). */
  "scene:update": (scene: SceneView | null) => void;
  /** O mapa foi escondido ou mostrado aos jogadores. */
  "map:hidden": (hidden: boolean) => void;
  /** O mestre travou ou liberou o movimento dos tokens dos jogadores. */
  "table:players-move": (allowed: boolean) => void;
  /** O mestre ligou ou desligou a visão automática da névoa. */
  "table:auto-vision": (enabled: boolean) => void;
  /** Os círculos de visão mudaram (um token se moveu, ganhou ou perdeu visão). Só jogadores. */
  "vision:set": (sources: VisionSource[]) => void;
  /** O mestre está restaurando um save: o servidor desconecta os jogadores em seguida. */
  "table:restoring": () => void;
  /** Régua de outro jogador; null quando ele a solta. */
  "ruler:update": (userId: number, ruler: RulerState | null) => void;
  /** Token novo ou alterado. */
  "token:upsert": (token: TokenView) => void;
  "token:remove": (id: number) => void;
  /** Cursor de outro usuário. */
  "cursor:move": (cursor: CursorPoint) => void;
  /** O cursor de alguém sumiu (saiu do mapa, desligou, desconectou). */
  "cursor:gone": (userId: number) => void;
  /** A conexão de alguém caiu: o cursor congela em cinza e some em 3 s. */
  "cursor:lost": (userId: number) => void;
  /** Ping de alguém. */
  "ping:show": (ping: PingEvent) => void;
  /** Só o mestre: quem está silenciado. */
  "ping:muted": (userIds: number[]) => void;
  /** Outro usuário está arrastando (ou soltou) um token. */
  "token:move": (id: number, x: number, y: number) => void;
  /** Troca a lista inteira de tokens (cena mudou, por exemplo). */
  "tokens:set": (tokens: TokenView[]) => void;
  /** Fog inteira de uma cena (ligar, desligar, desfazer, cobrir ou revelar tudo, trocar de cena). */
  "fog:set": (fog: FogState) => void;
  /** Uma forma nova de fog. */
  "fog:add": (sceneId: number, shape: FogShape) => void;
  /** Rolagem nova (as secretas só chegam ao mestre). */
  "dice:result": (roll: RollResult) => void;
  /** Acontecimento novo de combate (os secretos só chegam ao mestre). */
  "log:event": (event: CombatEvent) => void;
  /** Ficha nova ou alterada (só para o mestre e o dono). */
  "character:update": (character: CharacterView) => void;
  "character:remove": (id: number) => void;
  /** Iniciativa inteira (o mestre recebe os valores e as entradas ocultas; jogadores, só a ordem). */
  "initiative:set": (initiative: InitiativeView) => void;
  /** O catálogo de skills mudou: buscar a lista de novo. */
  "skills:changed": () => void;
  /**
   * Alguma nota de jogador mudou: buscar a lista de novo. Não leva conteúdo: o texto só sai
   * pela API, que confere quem pode ler. Nota privada só avisa o dono.
   */
  "notes:changed": () => void;
}

export type CharacterReply = { ok: true; character: CharacterView } | { ok: false; error: string };

export interface SocketData {
  user: User;
}

export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 24;
export const SESSION_DAYS = 30;

export const GRID_PX_MIN = 10;
export const GRID_PX_MAX = 500;
export const SCENE_NAME_MAX_LENGTH = 60;
/** Lado máximo de uma imagem de mapa; acima disso muitos navegadores não desenham. */
export const MAX_IMAGE_SIDE = 8192;
export * from "./measure.js";
export * from "./tokens.js";
export * from "./fog.js";
export * from "./vision.js";
export * from "./dice.js";
export * from "./events.js";
export * from "./character.js";
export * from "./initiative.js";
export * from "./notes.js";
export * from "./noteFormat.js";
export * from "./markdown.js";
export * from "./skills.js";
export * from "./pointers.js";
