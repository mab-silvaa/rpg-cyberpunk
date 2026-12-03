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

interface Props {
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

type GmTab = "cena" | "tokens" | "combate" | "notas" | "mesa" | "fichas" | "skills" | "historico";
const TABS: TabItem<GmTab>[] = [
  { key: "cena", label: "Cena", icon: "map" },
  { key: "tokens", label: "Tokens", icon: "dice" },
  { key: "combate", label: "Combate", icon: "order" },
  { key: "notas", label: "Notas", icon: "note" },
  { key: "mesa", label: "Mesa", icon: "users" },
  { key: "fichas", label: "Fichas", icon: "sheet" },
  { key: "skills", label: "Perícias", icon: "shield" },
  { key: "historico", label: "Histórico", icon: "clock" },
];

/** Painel do mestre: uma aba por vez, ao lado do mapa. */
export function GmPanel(props: Props) {
  const { self, tunnel } = props;
  const [tab, setTab] = useState<GmTab>("cena");
  const { openSheetId, onOpenSheet: setOpenSheetId } = props;
  const [sheetsError, setSheetsError] = useState<string>();
  // Depois de restaurar a página recarrega: o popup volta aberto com o aviso verde.
  const [restored] = useState(takeRestoredNotice);
  const [savesOpen, setSavesOpen] = useState(restored !== null);
  const unseenRolls = useUnseen(props.history, tab === "historico");
  const openSheet = props.characters.find((c) => c.id === openSheetId);

  return (
    <>
      <Tabs
        tabs={TABS.map((t) => (t.key === "historico" ? { ...t, count: unseenRolls } : t))}
        active={tab}
        onChange={setTab}
        gm
        iconOnly
        label="Painel do mestre"
      />
      <h2 className="side-title">{TABS.find((t) => t.key === tab)?.label}</h2>
      <div className="side-scroll" role="tabpanel">
        {tab === "cena" && (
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
                O link muda toda vez que o tunnel reinicia. Cole o link novo no Discord a cada
                sessão.
              </p>
            </Panel>
          </>
        )}
        {tab === "tokens" && (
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
        {tab === "combate" && (
          <InitiativeControls initiative={props.initiative} sceneTokens={props.tokens} />
        )}
        {tab === "notas" && (
          <>
            <NotesPanel />
            <SharedPlayerNotes />
          </>
        )}
        {tab === "mesa" && (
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
                <Button icon="restore" size="sm" onClick={() => setSavesOpen(true)}>
                  Abrir saves
                </Button>
              </div>
            </Panel>
          </>
        )}
        {tab === "fichas" && (
          <>
            <GmSheetsPanel
              characters={props.characters}
              players={props.players}
              onOpen={setOpenSheetId}
              onCreated={(c) => {
                props.onCharacterCreated(c);
                setOpenSheetId(c.id);
              }}
              onRemoved={props.onCharacterRemoved}
              onError={setSheetsError}
            />
            <ErrorText>{sheetsError}</ErrorText>
          </>
        )}
        {tab === "skills" && <SkillsPanel />}
        {tab === "historico" && <HistoryPanel items={props.history} selfId={self.id} isGm />}
      </div>
      {savesOpen && (
        <SavesPopup backup={props.backup} restored={restored} onClose={() => setSavesOpen(false)} />
      )}
      {openSheet && (
        <SheetOverlay
          character={openSheet}
          players={props.players}
          onAssign={(ownerId) =>
            void api
              .assignCharacter(openSheet.id, ownerId)
              .catch((e: unknown) =>
                setSheetsError(e instanceof Error ? e.message : "Algo deu errado"),
              )
          }
          onSave={props.onSaveCharacter}
          onRoll={props.onRoll}
          onClose={() => setOpenSheetId(null)}
          onFichas={() => {
            setTab("fichas");
            setOpenSheetId(null);
          }}
          onPopout={() => {
            const opened = openSheetWindow(openSheet.id);
            if (opened) setOpenSheetId(null);
            return opened;
          }}
        />
      )}
    </>
  );
}
