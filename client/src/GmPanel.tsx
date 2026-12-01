import { useState } from "react";
import type {
  CharacterData,
  CharacterReply,
  CharacterView,
  FogState,
  InitiativeView,
  PresenceUser,
  RollReply,
  RollRequest,
  HistoryItem,
  SceneSummary,
  SceneView,
  TokenView,
  TunnelInfo,
  User,
} from "@vtt/shared";
import { api } from "./api";
import { type Dice } from "./DicePanel";
import { FogPanel } from "./FogPanel";
import { InitiativeControls } from "./InitiativePanel";
import { NotesPanel } from "./NotesPanel";
import { SharedPlayerNotes } from "./playerNotes";
import { SkillsPanel } from "./SkillsPanel";
import { NpcPanel } from "./NpcPanel";
import { PlayersPanel } from "./PlayersPanel";
import { ScenesPanel } from "./ScenesPanel";
import { TokensPanel } from "./TokensPanel";
import { GmSheetsPanel, HistoryPanel, SheetOverlay } from "./Summary";
import { Button, ErrorText, Panel, Tabs, type TabItem } from "./ui";
import { MoveSwitchRow, type Backup, type PlayersMove } from "./TableBar";
import { SavesPopup, takeRestoredNotice } from "./Saves";
import { openSheetWindow } from "./SheetWindow";
import { useUnseen } from "./useUnseen";

export interface Props {
  self: User;
  players: PresenceUser[];
  scenes: SceneSummary[];
  onScenes: (scenes: SceneSummary[]) => void;
  previewId: number | null;
  onPreview: (id: number | null) => void;
  shownScene: SceneView | null;
  tokens: TokenView[];
  fog: FogState | null;
  /** Visão automática ligada: a névoa manual fica de lado (prancha 46). */
  autoVision?: boolean;
  characters: CharacterView[];
  onCharacterCreated: (character: CharacterView) => void;
  onCharacterRemoved: (id: number) => void;
  onSaveCharacter: (id: number, patch: Partial<CharacterData>) => Promise<CharacterReply>;
  onRoll: (request: RollRequest) => Promise<RollReply>;
  history: HistoryItem[];
  dice: Dice;
  initiative: InitiativeView;
  selectedTokenId: number | null;
  onSelectToken: (id: number | null) => void;
  onTokenChange: (token: TokenView) => void;
  onTokenRemove: (id: number) => void;
  tunnel: TunnelInfo | undefined;
  onCopyLink: () => void;
  mutedPings: number[];
  onMutePings: (userId: number, muted: boolean) => void;
  /** Ficha aberta sobre a mesa (também pelo "Ver ficha" do cartão do token). */
  openSheetId: number | null;
  onOpenSheet: (id: number | null) => void;
  /** "Jogadores movem tokens": o mesmo ajuste da barra, aqui com a explicação completa. */
  playersMove: PlayersMove;
  /** O "Salvar" da barra de cima: a tela Saves usa o mesmo. */
  backup: Backup;
}

export type GmTab =
  "cena" | "tokens" | "combate" | "notas" | "mesa" | "fichas" | "skills" | "historico";
/** Os oito menus do mestre, na ordem da barra esquerda (prancha 44). */
export const GM_TABS: TabItem<GmTab>[] = [
  { key: "cena", label: "Cena", icon: "scene" },
  { key: "tokens", label: "Tokens", icon: "users" },
  { key: "combate", label: "Combate", icon: "swords" },
  { key: "notas", label: "Notas", icon: "note" },
  { key: "mesa", label: "Mesa", icon: "monitor" },
  { key: "fichas", label: "Fichas", icon: "sheet" },
  { key: "skills", label: "Skills", icon: "chip" },
  { key: "historico", label: "Histórico", icon: "history" },
];

/** Conteúdo de um menu do mestre. Os popups e o painel do celular mostram a mesma coisa. */
export function GmMenu({
  menu,
  onOpenSaves,
  ...props
}: Props & { menu: GmTab; onOpenSaves: () => void }) {
  const { self, tunnel } = props;
  const [sheetsError, setSheetsError] = useState<string>();
  return (
    <>
      {menu === "cena" && (
        <>
          <ScenesPanel
            scenes={props.scenes}
            onScenes={props.onScenes}
            previewId={props.previewId}
            onPreview={props.onPreview}
          />
          <FogPanel scene={props.shownScene} fog={props.fog} autoVision={props.autoVision} />
          <Panel title="Movimento dos tokens" gm>
            <MoveSwitchRow move={props.playersMove} />
          </Panel>
          <Panel title="Link para os jogadores" gm>
            {tunnel?.url ? (
              <div className="actions">
                <code style={{ wordBreak: "break-all", flex: 1 }}>{tunnel.url}</code>
                <Button icon="copy" size="sm" onClick={props.onCopyLink}>
                  Copiar link
                </Button>
              </div>
            ) : (
              <p className="details">
                {tunnel ? (tunnel.error ?? "Sem link ainda") : "Procurando o tunnel..."}
              </p>
            )}
            <p className="details">
              O link muda toda vez que o tunnel reinicia. Cole o link novo no Discord a cada sessão.
            </p>
          </Panel>
        </>
      )}
      {menu === "tokens" && (
        <>
          <TokensPanel
            scene={props.shownScene}
            tokens={props.tokens}
            players={props.players}
            characters={props.characters}
            selectedId={props.selectedTokenId}
            onSelect={props.onSelectToken}
            onChange={props.onTokenChange}
            onRemove={props.onTokenRemove}
            onSaveCharacter={props.onSaveCharacter}
          />
          <NpcPanel
            scene={props.shownScene}
            characters={props.characters}
            onCreated={props.onCharacterCreated}
          />
        </>
      )}
      {menu === "combate" && (
        <InitiativeControls initiative={props.initiative} sceneTokens={props.tokens} />
      )}
      {menu === "notas" && (
        <>
          <NotesPanel />
          <SharedPlayerNotes />
        </>
      )}
      {menu === "mesa" && (
        <>
          <PlayersPanel
            self={self}
            players={props.players}
            mutedPings={props.mutedPings}
            onMutePings={props.onMutePings}
          />
          <Panel title="Saves" gm>
            <p className="details">
              Os saves manuais e automáticos da mesa. Restaurar volta a mesa a um deles.
            </p>
            <div className="actions">
              <Button icon="restore" size="sm" onClick={onOpenSaves}>
                Abrir saves
              </Button>
            </div>
          </Panel>
        </>
      )}
      {menu === "fichas" && (
        <>
          <GmSheetsPanel
            characters={props.characters}
            players={props.players}
            onOpen={props.onOpenSheet}
            onCreated={(c) => {
              props.onCharacterCreated(c);
              props.onOpenSheet(c.id);
            }}
            onRemoved={props.onCharacterRemoved}
            onError={setSheetsError}
          />
          <ErrorText>{sheetsError}</ErrorText>
        </>
      )}
      {menu === "skills" && <SkillsPanel />}
      {menu === "historico" && <HistoryPanel items={props.history} selfId={self.id} isGm />}
    </>
  );
}

/** A ficha aberta sobre a mesa (do menu Fichas ou do cartão do token). */
export function GmSheetHost({
  characters,
  players,
  openSheetId,
  onOpenSheet,
  onSave,
  onRoll,
  onFichas,
  onError,
}: {
  characters: CharacterView[];
  players: PresenceUser[];
  openSheetId: number | null;
  onOpenSheet: (id: number | null) => void;
  onSave: Props["onSaveCharacter"];
  onRoll: Props["onRoll"];
  /** O link "Fichas" do caminho da ficha. */
  onFichas: () => void;
  onError: (message: string) => void;
}) {
  const openSheet = characters.find((c) => c.id === openSheetId);
  if (!openSheet) return null;
  return (
    <SheetOverlay
      character={openSheet}
      players={players}
      onAssign={(ownerId) =>
        void api
          .assignCharacter(openSheet.id, ownerId)
          .catch((e: unknown) => onError(e instanceof Error ? e.message : "Algo deu errado"))
      }
      onSave={onSave}
      onRoll={onRoll}
      onClose={() => onOpenSheet(null)}
      onFichas={() => {
        onFichas();
        onOpenSheet(null);
      }}
      onPopout={() => {
        const opened = openSheetWindow(openSheet.id);
        if (opened) onOpenSheet(null);
        return opened;
      }}
    />
  );
}

/** Painel do mestre no celular: uma aba por vez, abaixo do mapa (nos outros tamanhos: barra esquerda). */
export function GmPanel(props: Props & { restored: ReturnType<typeof takeRestoredNotice> }) {
  const [tab, setTab] = useState<GmTab>("cena");
  const [error, setError] = useState<string>();
  const [savesOpen, setSavesOpen] = useState(props.restored !== null);
  const unseenRolls = useUnseen(props.history, tab === "historico");

  return (
    <>
      <Tabs
        tabs={GM_TABS.map((t) => (t.key === "historico" ? { ...t, count: unseenRolls } : t))}
        active={tab}
        onChange={setTab}
        gm
        iconOnly
        label="Painel do mestre"
      />
      <h2 className="side-title">{GM_TABS.find((t) => t.key === tab)?.label}</h2>
      <div className="side-scroll" role="tabpanel">
        <GmMenu menu={tab} onOpenSaves={() => setSavesOpen(true)} {...props} />
        <ErrorText>{error}</ErrorText>
      </div>
      {savesOpen && (
        <SavesPopup
          backup={props.backup}
          restored={props.restored}
          onClose={() => setSavesOpen(false)}
        />
      )}
      <GmSheetHost
        characters={props.characters}
        players={props.players}
        openSheetId={props.openSheetId}
        onOpenSheet={props.onOpenSheet}
        onSave={props.onSaveCharacter}
        onRoll={props.onRoll}
        onFichas={() => setTab("fichas")}
        onError={setError}
      />
    </>
  );
}
