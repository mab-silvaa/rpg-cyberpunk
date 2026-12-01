import type {
  ApiError,
  InitiativeEntryInput,
  InitiativeView,
  Note,
  NoteInput,
  PlayerNote,
  PlayerNoteInput,
  CharacterView,
  FogShapeInput,
  FogState,
  ImageInfo,
  LoginRequest,
  LoginResponse,
  PresenceUser,
  SceneInput,
  SkillCatalogEntry,
  SkillCatalogInput,
  SkillImportMode,
  SkillImportResult,
  SceneSummary,
  TokenInput,
  TokenView,
  BackupSaved,
  BackupStatus,
  RestoreStarted,
  RestoreStatus,
  SavesList,
  TunnelInfo,
  User,
} from "@vtt/shared";

export class ApiFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(url, {
    method,
    headers: body === undefined || isForm ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as T & Partial<ApiError>;
  if (!res.ok) throw new ApiFailure(data.error ?? "Algo deu errado", res.status);
  return data;
}

/** Envio com progresso e cancelamento (o fetch não informa o andamento do envio). */
export function uploadImageWithProgress(
  file: File,
  onProgress: (percent: number) => void,
): { promise: Promise<ImageInfo>; cancel: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<ImageInfo>((resolve, reject) => {
    xhr.open("POST", "/api/images");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data: Partial<ApiError> & Partial<ImageInfo> = {};
      try {
        data = JSON.parse(xhr.responseText) as typeof data;
      } catch {
        /* resposta sem JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as ImageInfo);
      else reject(new ApiFailure(data.error ?? "Algo deu errado", xhr.status));
    };
    xhr.onerror = () => reject(new ApiFailure("Sem conexão com o servidor", 0));
    xhr.onabort = () => reject(new ApiFailure("Envio cancelado", 0));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
  return { promise, cancel: () => xhr.abort() };
}

export const api = {
  me: () => request<LoginResponse>("GET", "/api/me").then((r) => r.user),
  login: (body: LoginRequest) =>
    request<LoginResponse>("POST", "/api/login", body).then((r) => r.user),
  logout: () => request<void>("POST", "/api/logout"),
  users: () => request<PresenceUser[]>("GET", "/api/users"),
  rename: (id: number, name: string) =>
    request<PresenceUser[]>("PATCH", `/api/users/${id}`, { name }),
  kick: (id: number) => request<void>("DELETE", `/api/users/${id}`),
  /** "Salvar": faz um backup manual agora. */
  saveBackup: () => request<BackupSaved>("POST", "/api/backup"),
  setMapHidden: (hidden: boolean) =>
    request<{ hidden: boolean }>("PUT", "/api/map/hidden", { hidden }),
  /** "Jogadores movem tokens": trava ou libera o movimento dos jogadores (prancha 37). */
  setPlayersMove: (allowed: boolean) =>
    request<{ allowed: boolean }>("PUT", "/api/map/players-move", { allowed }),
  /** "Visão automática": a névoa dos jogadores abre em volta dos tokens com visão (prancha 46). */
  setAutoVision: (enabled: boolean) =>
    request<{ enabled: boolean }>("PUT", "/api/map/auto-vision", { enabled }),
  /** Tela "Saves" (prancha 47): lista os saves e restaura um. */
  saves: () => request<SavesList>("GET", "/api/saves").then((r) => r.saves),
  restoreSave: (id: string) =>
    request<RestoreStarted>("POST", `/api/saves/${encodeURIComponent(id)}/restore`),
  restoreStatus: () => request<RestoreStatus>("GET", "/api/saves/restore-status"),
  backupStatus: () => request<BackupStatus>("GET", "/api/backup-status"),
  tunnel: () => request<TunnelInfo>("GET", "/api/tunnel"),
  scenes: () => request<SceneSummary[]>("GET", "/api/scenes"),
  createScene: (input: SceneInput) => request<SceneSummary[]>("POST", "/api/scenes", input),
  updateScene: (id: number, input: SceneInput) =>
    request<SceneSummary[]>("PATCH", `/api/scenes/${id}`, input),
  activateScene: (id: number) => request<SceneSummary[]>("POST", `/api/scenes/${id}/activate`),
  deleteScene: (id: number) => request<SceneSummary[]>("DELETE", `/api/scenes/${id}`),
  createToken: (input: TokenInput) => request<TokenView>("POST", "/api/tokens", input),
  updateToken: (id: number, input: TokenInput) =>
    request<TokenView>("PATCH", `/api/tokens/${id}`, input),
  deleteToken: (id: number) => request<void>("DELETE", `/api/tokens/${id}`),
  duplicateToken: (id: number) => request<TokenView>("POST", `/api/tokens/${id}/duplicate`),
  /** "Mudar foto": o dono troca a foto do próprio token (o mestre, de qualquer um). */
  setTokenPhoto: (id: number, imageId: number | null) =>
    request<TokenView>("PATCH", `/api/tokens/${id}/photo`, { imageId }),
  fogEnabled: (sceneId: number, enabled: boolean) =>
    request<FogState>("PATCH", `/api/scenes/${sceneId}/fog`, { enabled }),
  /** Suavidade da borda da fog, em quadrados do grid (prancha 42). */
  fogBlur: (sceneId: number, blur: number) =>
    request<FogState>("PATCH", `/api/scenes/${sceneId}/fog`, { blur }),
  addFogShape: (sceneId: number, shape: FogShapeInput) =>
    request<unknown>("POST", `/api/scenes/${sceneId}/fog/shapes`, shape),
  undoFog: (sceneId: number) =>
    request<FogState>("DELETE", `/api/scenes/${sceneId}/fog/shapes/last`),
  coverAllFog: (sceneId: number) =>
    request<FogState>("POST", `/api/scenes/${sceneId}/fog/cover-all`),
  revealAllFog: (sceneId: number) =>
    request<FogState>("POST", `/api/scenes/${sceneId}/fog/reveal-all`),
  createCharacter: (body: { ownerId?: number | null; data?: unknown }) =>
    request<CharacterView>("POST", "/api/characters", body),
  assignCharacter: (id: number, ownerId: number | null) =>
    request<CharacterView>("PATCH", `/api/characters/${id}`, { ownerId }),
  deleteCharacter: (id: number) => request<void>("DELETE", `/api/characters/${id}`),
  notes: () => request<Note[]>("GET", "/api/notes"),
  createNote: (input: NoteInput) => request<Note>("POST", "/api/notes", input),
  updateNote: (id: number, input: NoteInput) => request<Note>("PATCH", `/api/notes/${id}`, input),
  deleteNote: (id: number) => request<void>("DELETE", `/api/notes/${id}`),
  /** Notas dos jogadores: as minhas e as compartilhadas (o servidor nunca manda a privada de outro). */
  playerNotes: () => request<PlayerNote[]>("GET", "/api/player-notes"),
  createPlayerNote: (input: PlayerNoteInput) =>
    request<PlayerNote>("POST", "/api/player-notes", input),
  updatePlayerNote: (id: number, input: PlayerNoteInput) =>
    request<PlayerNote>("PATCH", `/api/player-notes/${id}`, input),
  deletePlayerNote: (id: number) => request<void>("DELETE", `/api/player-notes/${id}`),
  skills: () => request<SkillCatalogEntry[]>("GET", "/api/skills"),
  createSkill: (input: SkillCatalogInput) =>
    request<SkillCatalogEntry>("POST", "/api/skills", input),
  updateSkill: (id: number, input: SkillCatalogInput) =>
    request<SkillCatalogEntry>("PATCH", `/api/skills/${id}`, input),
  /** Tira do seletor; a skill fica nas fichas como "Removida". */
  deleteSkill: (id: number) => request<void>("DELETE", `/api/skills/${id}`),
  purgeSkill: (id: number) => request<void>("DELETE", `/api/skills/${id}?purge=1`),
  restoreSkill: (id: number) => request<SkillCatalogEntry>("POST", `/api/skills/${id}/restore`),
  duplicateSkill: (id: number) => request<SkillCatalogEntry>("POST", `/api/skills/${id}/duplicate`),
  importSkills: (skills: unknown, mode: SkillImportMode) =>
    request<SkillImportResult>("POST", "/api/skills/import", { skills, mode }),
  importDefaultSkills: () => request<SkillImportResult>("POST", "/api/skills/import-defaults"),
  addInitiative: (input: InitiativeEntryInput) =>
    request<InitiativeView>("POST", "/api/initiative/entries", input),
  updateInitiative: (id: number, input: InitiativeEntryInput) =>
    request<InitiativeView>("PATCH", `/api/initiative/entries/${id}`, input),
  removeInitiative: (id: number) =>
    request<InitiativeView>("DELETE", `/api/initiative/entries/${id}`),
  initiativeFromTokens: (tokenIds: number[]) =>
    request<InitiativeView>("POST", "/api/initiative/from-tokens", { tokenIds }),
  rollInitiative: (entryIds?: number[]) =>
    request<InitiativeView>("POST", "/api/initiative/roll", entryIds ? { entryIds } : {}),
  startInitiative: () => request<InitiativeView>("POST", "/api/initiative/start"),
  nextInitiative: () => request<InitiativeView>("POST", "/api/initiative/next"),
  endInitiative: () => request<InitiativeView>("POST", "/api/initiative/end"),
  clearInitiative: () => request<InitiativeView>("POST", "/api/initiative/clear"),
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<ImageInfo>("POST", "/api/images", form);
  },
};

export type { User };
