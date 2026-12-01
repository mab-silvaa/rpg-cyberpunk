import { useState } from "react";
import { createPortal } from "react-dom";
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
import { Button, ErrorText, type TabItem } from "./ui";

export type PlayerTab = "mapa" | "dados" | "ficha" | "notas" | "mesa" | "historico";

/** Celular: destinos embaixo (Mapa, Dados, Ficha, Notas, Mesa). */
export const PLAYER_TABS: TabItem<PlayerTab>[] = [
  { key: "mapa", label: "Mapa", icon: "map" },
  { key: "dados", label: "Dados", icon: "dice" },
  { key: "ficha", label: "Ficha", icon: "sheet" },
  { key: "notas", label: "Notas", icon: "note" },
  { key: "mesa", label: "Mesa", icon: "users" },
];

/** PC: menus da barra esquerda, na ordem das teclas 1 a 3 (prancha 44). */
export const PLAYER_MENUS: TabItem<PlayerTab>[] = [
  { key: "ficha", label: "Ficha", icon: "sheet" },
  { key: "notas", label: "Notas", icon: "note" },
  { key: "historico", label: "Histórico", icon: "history" },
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
  /** O jogador vai criar a própria ficha (o aviso de "o mestre ligou você" não vale para ela). */
  onCreatingSheet?: () => void;
  onCharacterRemoved: (id: number) => void;
  /** "Ver tudo" no bloco de combate da ficha: abre a aba Histórico. */
  onSeeHistory?: () => void;
}

/** Ficha resumida do jogador, ou "sem ficha" com a saída para criar uma. */
function MySheet({ props }: { props: Props }) {
  const { user, characters, mobile } = props;
  const mine = characters.find((c) => c.ownerId === user.id) ?? characters[0];
  const [open, setOpen] = useState(false);
  // Sem ficha (o mestre desvinculou) a folha fecha, e não reabre sozinha quando ligarem outra.
  if (!mine && open) setOpen(false);
  const [error, setError] = useState<string>();

  async function create() {
    setError(undefined);
    props.onCreatingSheet?.();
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
          text="O mestre escolhe qual ficha é sua. Quando ele vincular, ela abre aqui."
          action={
            <Button icon="plus" onClick={() => void create()}>
              Criar minha própria ficha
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
      {open &&
        // A folha abre sobre a mesa toda, e não presa ao popup que a chamou.
        createPortal(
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
          />,
          document.body,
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
