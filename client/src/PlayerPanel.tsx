import { useState } from "react";
import type {
  CharacterData,
  CharacterReply,
  CharacterView,
  HistoryItem,
  InitiativeView,
  PresenceUser,
  RollReply,
  RollRequest,
  User,
} from "@vtt/shared";
import { api } from "./api";
import { openSheetWindow } from "./SheetWindow";
import { DiceTab, type Dice } from "./DicePanel";
import { InitiativeList } from "./InitiativePanel";
import { PlayersPanel } from "./PlayersPanel";
import { PlayerNotesPanel } from "./playerNotes";
import { CombatBlock, HistoryPanel, SheetOverlay, SheetSummary, StateBox } from "./Summary";
import { Button, ErrorText, Tabs, type TabItem } from "./ui";

export type PlayerTab = "mapa" | "dados" | "ficha" | "notas" | "mesa" | "historico";

/** Celular: destinos embaixo (Mapa, Dados, Ficha, Notas, Mesa). */
export const PLAYER_TABS: TabItem<PlayerTab>[] = [
  { key: "mapa", label: "Mapa", icon: "map" },
  { key: "dados", label: "Dados", icon: "dice" },
  { key: "ficha", label: "Ficha", icon: "sheet" },
  { key: "notas", label: "Notas", icon: "note" },
  { key: "mesa", label: "Mesa", icon: "users" },
];

/** PC: abas com rótulo ao lado do mapa (prancha 11). */
export const PLAYER_TABS_PC: TabItem<PlayerTab>[] = [
  { key: "ficha", label: "Ficha", icon: "sheet" },
  { key: "notas", label: "Notas", icon: "note" },
  { key: "historico", label: "Histórico", icon: "clock" },
];

interface Props {
  tab: PlayerTab;
  /** Celular: a barra de dados do mapa não existe, então a aba Dados traz tudo. */
  mobile: boolean;
  user: User;
  players: PresenceUser[];
  characters: CharacterView[];
  initiative: InitiativeView;
  history: HistoryItem[];
  loading?: boolean;
  dice: Dice;
  onSaveCharacter: (id: number, patch: Partial<CharacterData>) => Promise<CharacterReply>;
  onRoll: (request: RollRequest) => Promise<RollReply>;
  onCharacterCreated: (character: CharacterView) => void;
  onCharacterRemoved: (id: number) => void;
  /** "Ver tudo" no bloco de combate da ficha: abre a aba Histórico. */
  onSeeHistory?: () => void;
}

/** Ficha resumida do jogador, ou "sem ficha" com a saída para criar uma. */
function MySheet({ props }: { props: Props }) {
  const { user, characters, mobile } = props;
  const mine = characters.find((c) => c.ownerId === user.id) ?? characters[0];
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();

  async function create() {
    setError(undefined);
    try {
      props.onCharacterCreated(await api.createCharacter({}));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado");
    }
  }

  if (!mine) {
    return (
      <>
        <StateBox
          icon="sheet"
          title="Você ainda não tem ficha"
          text="O mestre ou você pode criar uma para começar."
          action={
            <Button variant="primary" icon="plus" onClick={() => void create()}>
              Criar ficha
            </Button>
          }
        />
        <ErrorText>{error}</ErrorText>
      </>
    );
  }
  return (
    <>
      <SheetSummary
        character={mine}
        mobile={mobile}
        onRoll={props.onRoll}
        onOpen={() => setOpen(true)}
      />
      {open && (
        <SheetOverlay
          character={mine}
          onSave={props.onSaveCharacter}
          onRoll={props.onRoll}
          onClose={() => setOpen(false)}
          onPopout={
            mobile
              ? undefined
              : () => {
                  // Na janela nova a ficha segue em tempo real; aqui a folha fecha para não duplicar.
                  const opened = openSheetWindow(mine.id);
                  if (opened) setOpen(false);
                  return opened;
                }
          }
        />
      )}
    </>
  );
}

/** Conteúdo da aba do jogador, no painel lateral (PC) ou abaixo do mapa (celular). */
export function PlayerContent(props: Props) {
  const { tab, mobile, user, history, dice } = props;
  switch (tab) {
    case "mapa":
      return (
        <>
          <InitiativeList initiative={props.initiative} />
          {props.initiative.entries.length === 0 && props.initiative.round === 0 && (
            <p className="details">Nenhum combate em andamento.</p>
          )}
        </>
      );
    case "dados":
      return (
        <>
          <DiceTab dice={dice} isGm={false} />
          <HistoryPanel items={history} selfId={user.id} isGm={false} loading={props.loading} />
        </>
      );
    case "historico":
      return <HistoryPanel items={history} selfId={user.id} isGm={false} loading={props.loading} />;
    case "ficha":
      return (
        <>
          <MySheet props={props} />
          {/* Abaixo da ficha: só o que aconteceu com você no combate (prancha 24). */}
          <section className="sheet-feed" aria-label="Combate">
            <CombatBlock
              items={history}
              selfId={user.id}
              loading={props.loading}
              onSeeAll={props.onSeeHistory}
            />
          </section>
        </>
      );
    case "notas":
      return <PlayerNotesPanel self={user} />;
    case "mesa":
      return <PlayersPanel self={user} players={props.players} />;
  }
  void mobile;
}

export function PlayerTabs({
  active,
  onChange,
  tabs = PLAYER_TABS,
  counts,
}: {
  active: PlayerTab;
  onChange: (tab: PlayerTab) => void;
  tabs?: TabItem<PlayerTab>[];
  counts?: Partial<Record<PlayerTab, number>>;
}) {
  return (
    <Tabs
      tabs={tabs.map((t) => ({ ...t, count: counts?.[t.key] }))}
      active={active}
      onChange={onChange}
      label="Mesa"
    />
  );
}
