import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { CHARACTER_NAME_FALLBACK, type CharacterView, type PresenceUser } from "@vtt/shared";
import { api } from "./api";
import { Icon } from "./icons";
import { PLAYER_COLORS, userColor } from "./pointers";
import { StateBox } from "./Summary";
import { Alert, Badge, Button, IconButton, MoreMenu, SegmentedFilter, useConfirm } from "./ui";

const nameOf = (c: CharacterView): string => c.data.handle || CHARACTER_NAME_FALLBACK;
const initials = (name: string): string => name.replace(/\s+/g, "").slice(0, 2).toUpperCase();

type SheetFilter = "todas" | "sem" | "vinculadas";
type PlayerFilter = "online" | "todos";

/** O que o botão da linha do jogador faz com a ficha escolhida. */
type Action = "vincular" | "trocar" | "vinculado" | "none";

interface Failure {
  message: string;
  retry: () => void;
}

interface Props {
  characters: CharacterView[];
  players: PresenceUser[];
  /** Celular: uma lista por vez e folha de baixo "Vincular X a…" (prancha 45, seção 05). */
  mobile: boolean;
  onOpenSheet: (id: number) => void;
  /** Ficha criada ou mudada: entra na lista sem esperar o servidor avisar. */
  onChanged: (c: CharacterView) => void;
  onRemoved: (id: number) => void;
  onCopyLink: () => void;
}

const SELECT_HINT = "Escolha uma ficha à esquerda e depois o jogador à direita.";

/**
 * "Fichas e jogadores" (prancha 45): o mestre escolhe uma ficha e liga ao jogador. Vincular quem não
 * tem ficha é um clique; trocar a ficha de quem já tem e desvincular pedem confirmação.
 */
export function LinkSheets({
  characters,
  players: everyone,
  mobile,
  onOpenSheet,
  onChanged,
  onRemoved,
  onCopyLink,
}: Props) {
  const confirm = useConfirm();
  const players = useMemo(() => everyone.filter((p) => !p.isGm), [everyone]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [sheetQuery, setSheetQuery] = useState("");
  const [playerQuery, setPlayerQuery] = useState("");
  const [sheetFilter, setSheetFilter] = useState<SheetFilter>("todas");
  const [playerFilter, setPlayerFilter] = useState<PlayerFilter>("todos");
  const [view, setView] = useState<"fichas" | "jogadores">("fichas");
  const [chooser, setChooser] = useState<CharacterView | null>(null);
  const [info, setInfo] = useState(SELECT_HINT);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);

  const selected = characters.find((c) => c.id === selectedId) ?? null;
  const playerOf = (c: CharacterView) =>
    c.ownerId === null ? undefined : players.find((p) => p.id === c.ownerId);
  const sheetOf = (playerId: number) => characters.find((c) => c.ownerId === playerId);
  const sheetColor = (c: CharacterView): string => {
    const owner = playerOf(c);
    if (owner) return userColor(owner.id, false, everyone);
    return PLAYER_COLORS[c.id % PLAYER_COLORS.length]!;
  };

  const sheetCounts = {
    todas: characters.length,
    sem: characters.filter((c) => c.ownerId === null).length,
    vinculadas: characters.filter((c) => c.ownerId !== null).length,
  };
  const online = players.filter((p) => p.online);
  const visibleSheets = characters.filter((c) => {
    if (sheetFilter === "sem" && c.ownerId !== null) return false;
    if (sheetFilter === "vinculadas" && c.ownerId === null) return false;
    return nameOf(c).toLowerCase().includes(sheetQuery.trim().toLowerCase());
  });
  const visiblePlayers = players.filter(
    (p) =>
      (playerFilter === "todos" || p.online) &&
      p.name.toLowerCase().includes(playerQuery.trim().toLowerCase()),
  );

  /** Roda uma ação do servidor; se falhar, a faixa vermelha oferece "Tentar de novo". */
  async function attempt(message: string, success: string, work: () => Promise<void>) {
    setBusy(true);
    setFailure(null);
    try {
      await work();
      setInfo(success);
    } catch {
      setFailure({ message, retry: () => void attempt(message, success, work) });
    } finally {
      setBusy(false);
    }
  }

  async function link(c: CharacterView, p: PresenceUser) {
    if (busy || c.ownerId === p.id) return;
    const current = sheetOf(p.id);
    const previous = playerOf(c);
    if (current) {
      const ok = await confirm({
        title: `Trocar a ficha de ${p.name}?`,
        message: `${p.name} hoje controla a ficha “${nameOf(current)}”. Se trocar, passa a controlar “${nameOf(c)}”, e a ficha “${nameOf(current)}” fica sem dono (só o mestre edita).`,
        confirmLabel: "Trocar",
        warn: true,
      });
      if (!ok) return;
    } else if (previous) {
      const ok = await confirm({
        title: `Tirar “${nameOf(c)}” de ${previous.name}?`,
        message: `${previous.name} deixa de controlar a ficha. Ela passa para ${p.name}.`,
        confirmLabel: "Vincular",
        warn: true,
      });
      if (!ok) return;
    }
    void attempt(
      `Não foi possível vincular ${nameOf(c)} a ${p.name}. Nada mudou.`,
      `${p.name} agora controla ${nameOf(c)}. Vê a ficha e move o token.`,
      async () => {
        onChanged(await api.assignCharacter(c.id, p.id));
        if (current && current.id !== c.id) onChanged(await api.assignCharacter(current.id, null));
      },
    );
  }

  async function unlink(c: CharacterView) {
    const owner = playerOf(c);
    if (!owner || busy) return;
    const ok = await confirm({
      title: `Desvincular ${nameOf(c)}?`,
      message: `${owner.name} deixa de ver e editar a ficha e de mover o token de ${nameOf(c)}. A ficha não é apagada.`,
      confirmLabel: "Desvincular",
      danger: true,
    });
    if (!ok) return;
    void attempt(
      `Não foi possível desvincular ${nameOf(c)}. Nada mudou.`,
      `${owner.name} deixou de controlar ${nameOf(c)}.`,
      async () => onChanged(await api.assignCharacter(c.id, null)),
    );
  }

  async function create() {
    void attempt(
      "Não foi possível criar a ficha.",
      "Ficha criada. Escolha o jogador à direita.",
      async () => {
        const created = await api.createCharacter({ ownerId: null });
        onChanged(created);
        setSelectedId(created.id);
      },
    );
  }

  async function remove(c: CharacterView) {
    const ok = await confirm({
      title: `Excluir a ficha "${nameOf(c)}"?`,
      message: "A ficha e o que está nela são apagados.",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!ok) return;
    void attempt(
      `Não foi possível excluir ${nameOf(c)}.`,
      `Ficha ${nameOf(c)} excluída.`,
      async () => {
        await api.deleteCharacter(c.id);
        onRemoved(c.id);
        if (selectedId === c.id) setSelectedId(null);
      },
    );
  }

  function actionFor(p: PresenceUser): Action {
    if (!selected) return "none";
    if (selected.ownerId === p.id) return "vinculado";
    return sheetOf(p.id) ? "trocar" : "vincular";
  }

  /* ---------- Lista de fichas ---------- */
  const sheetRows = (
    <ul className="lk-list" aria-label="Fichas">
      {visibleSheets.map((c) => {
        const owner = playerOf(c);
        const color = sheetColor(c);
        return (
          <li key={c.id} className={`lk-row ${selected?.id === c.id ? "on" : ""}`}>
            <button
              type="button"
              className="lk-pick"
              aria-pressed={selected?.id === c.id}
              onClick={() => {
                setSelectedId(c.id);
                setInfo(SELECT_HINT);
                if (mobile) setChooser(c);
              }}
            >
              <span className="lk-av" style={{ ["--c" as string]: color }} aria-hidden>
                {initials(nameOf(c))}
              </span>
              <span className="lk-text">
                <span className="lk-name">{nameOf(c)}</span>
                <span className="lk-sub">
                  {owner ? "Personagem de jogador" : "Ficha do mestre"}
                </span>
              </span>
              {owner ? (
                <span className="lk-owner" data-online={owner.online}>
                  <span className="lk-dot" aria-hidden />
                  <span className="sr-only">{owner.online ? "online" : "offline"}: </span>
                  {owner.name}
                </span>
              ) : (
                <span className="lk-free">Sem dono</span>
              )}
            </button>
            {owner && !mobile && selected?.id === c.id && (
              <Button
                variant="danger"
                size="sm"
                icon="unlink"
                disabled={busy}
                onClick={() => void unlink(c)}
              >
                Desvincular
              </Button>
            )}
            {!mobile && (
              <MoreMenu
                label={`Mais ações de ${nameOf(c)}`}
                items={[
                  { label: "Abrir ficha", icon: "sheet", onSelect: () => onOpenSheet(c.id) },
                  ...(owner
                    ? [
                        {
                          label: "Desvincular",
                          icon: "unlink" as const,
                          onSelect: () => void unlink(c),
                        },
                      ]
                    : []),
                  { label: "Excluir", icon: "trash", danger: true, onSelect: () => void remove(c) },
                ]}
              />
            )}
          </li>
        );
      })}
    </ul>
  );

  const sheetsColumn = (
    <section className="lk-col" aria-label="Fichas">
      <header className="lk-head">
        {!mobile && (
          <>
            <h3 className="t-block">Fichas</h3>
            <Badge>{characters.length}</Badge>
          </>
        )}
        <span className="grow" />
        <Button size="sm" icon="plus" disabled={busy} onClick={() => void create()}>
          Nova ficha
        </Button>
      </header>
      {characters.length === 0 ? (
        <StateBox
          icon="sheet"
          title="Nenhuma ficha"
          text="Crie a ficha do personagem e depois escolha o jogador."
          action={
            <Button variant="primary" icon="plus" onClick={() => void create()}>
              Nova ficha
            </Button>
          }
        />
      ) : (
        <>
          <label className="fh-search">
            <Icon name="search" size={16} />
            <input
              type="search"
              placeholder="Buscar ficha"
              aria-label="Buscar ficha"
              value={sheetQuery}
              onChange={(e) => setSheetQuery(e.target.value)}
            />
          </label>
          <SegmentedFilter
            label="Filtrar fichas"
            size={mobile ? "md" : "sm"}
            value={sheetFilter}
            onChange={setSheetFilter}
            options={[
              { key: "todas", label: "Todas", count: sheetCounts.todas },
              { key: "sem", label: "Sem dono", count: sheetCounts.sem },
              { key: "vinculadas", label: "Vinculadas", count: sheetCounts.vinculadas },
            ]}
          />
          {visibleSheets.length === 0 ? (
            <p className="details lk-none">Nenhuma ficha com esse filtro.</p>
          ) : (
            sheetRows
          )}
        </>
      )}
    </section>
  );

  /* ---------- Lista de jogadores ---------- */
  const playerRow = (p: PresenceUser) => {
    const mine = sheetOf(p.id);
    const action = mobile ? "none" : actionFor(p);
    const color = userColor(p.id, false, everyone);
    return (
      <li key={p.id} className="lk-row lk-player">
        <span className="lk-av square" style={{ ["--c" as string]: color }} aria-hidden>
          <Icon name="user" size={18} />
        </span>
        <span className="lk-text">
          <span className="lk-name">
            {p.name}
            <span className="lk-presence" data-online={p.online}>
              <span className="lk-dot" aria-hidden />
              {p.online ? "online" : "offline"}
            </span>
          </span>
          <span className={mine ? "lk-sub" : "lk-sub lk-warn"}>
            {mine ? `Ficha: ${nameOf(mine)}` : "Sem ficha"}
          </span>
        </span>
        {action === "vinculado" && (
          <span className="lk-linked">
            <Icon name="check" size={14} /> Vinculado
          </span>
        )}
        {(action === "vincular" || action === "trocar") && selected && (
          <Button
            variant={action === "trocar" || !p.online ? "secondary" : "primary"}
            size="sm"
            icon={action === "vincular" ? "link" : undefined}
            disabled={busy}
            onClick={() => void link(selected, p)}
          >
            {action === "vincular"
              ? `Vincular ${nameOf(selected)}`
              : `Trocar para ${nameOf(selected)}`}
          </Button>
        )}
      </li>
    );
  };

  const group = (title: string, list: PresenceUser[], on: boolean) =>
    list.length > 0 && (
      <li key={title} className="lk-group" data-online={on} aria-hidden>
        {title} · {list.length}
      </li>
    );

  const onlineList = visiblePlayers.filter((p) => p.online);
  const offlineList = visiblePlayers.filter((p) => !p.online);

  const playersColumn = (
    <section className="lk-col" aria-label="Jogadores">
      {!mobile && (
        <header className="lk-head">
          <h3 className="t-block">Jogadores</h3>
          <Badge>{players.length}</Badge>
        </header>
      )}
      {players.length === 0 ? (
        <StateBox
          icon="sheet"
          title="Nenhum jogador entrou ainda"
          text="Quem entrar pelo link da mesa aparece aqui, online ou não."
          action={
            <Button icon="link" onClick={onCopyLink}>
              Copiar link da mesa
            </Button>
          }
        />
      ) : (
        <>
          <label className="fh-search">
            <Icon name="search" size={16} />
            <input
              type="search"
              placeholder="Buscar jogador"
              aria-label="Buscar jogador"
              value={playerQuery}
              onChange={(e) => setPlayerQuery(e.target.value)}
            />
          </label>
          <SegmentedFilter
            label="Filtrar jogadores"
            size={mobile ? "md" : "sm"}
            value={playerFilter}
            onChange={setPlayerFilter}
            options={[
              { key: "online", label: "Online", count: online.length },
              { key: "todos", label: "Todos", count: players.length },
            ]}
          />
          {visiblePlayers.length === 0 ? (
            <p className="details lk-none">Nenhum jogador com esse filtro.</p>
          ) : (
            <ul className="lk-list" aria-label="Jogadores">
              {group("Online", onlineList, true)}
              {onlineList.map(playerRow)}
              {group("Offline", offlineList, false)}
              {offlineList.map(playerRow)}
            </ul>
          )}
        </>
      )}
    </section>
  );

  /* ---------- Faixas de baixo ---------- */
  const strip = failure ? (
    <Alert
      tone="danger"
      action={
        <Button size="sm" onClick={failure.retry} disabled={busy}>
          Tentar de novo
        </Button>
      }
    >
      {failure.message}
    </Alert>
  ) : (
    <Alert tone="info" icon="info">
      {info}
    </Alert>
  );

  /* ---------- Folha de baixo (celular): "Vincular Zeta a…" ---------- */
  const sheet =
    mobile && chooser
      ? createPortal(
          <div
            className="scrim sheet skill-sheet-scrim"
            onMouseDown={(e) => e.target === e.currentTarget && setChooser(null)}
          >
            <div
              className="skill-sheet"
              role="dialog"
              aria-modal="true"
              aria-label={`Vincular ${nameOf(chooser)} a…`}
            >
              <div className="skill-sheet-head">
                <h3 className="t-block">Vincular {nameOf(chooser)} a…</h3>
                <IconButton
                  icon="x"
                  label="Fechar"
                  variant="ghost"
                  onClick={() => setChooser(null)}
                />
              </div>
              <ul className="lk-list lk-sheet-list">
                {[...players]
                  .sort(
                    (a, b) =>
                      Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, "pt-BR"),
                  )
                  .map((p) => {
                    const mine = sheetOf(p.id);
                    const done = chooser.ownerId === p.id;
                    return (
                      <li key={p.id} className="lk-row lk-player">
                        <span
                          className="lk-av square"
                          style={{ ["--c" as string]: userColor(p.id, false, everyone) }}
                          aria-hidden
                        >
                          <Icon name="user" size={18} />
                        </span>
                        <span className="lk-text">
                          <span className="lk-name">
                            {p.name}
                            <span className="lk-presence" data-online={p.online}>
                              <span className="lk-dot" aria-hidden />
                              {p.online ? "online" : "offline"}
                            </span>
                          </span>
                          <span className={mine ? "lk-sub" : "lk-sub lk-warn"}>
                            {mine ? `Ficha: ${nameOf(mine)}` : "Sem ficha"}
                          </span>
                        </span>
                        {done ? (
                          <span className="lk-linked">
                            <Icon name="check" size={14} /> Vinculado
                          </span>
                        ) : (
                          <Button
                            size="lg"
                            variant={mine || !p.online ? "secondary" : "primary"}
                            disabled={busy}
                            onClick={() => {
                              setChooser(null);
                              void link(chooser, p);
                            }}
                          >
                            {mine ? "Trocar" : "Vincular"}
                          </Button>
                        )}
                      </li>
                    );
                  })}
              </ul>
              {chooser.ownerId !== null && (
                <Button
                  variant="danger"
                  size="lg"
                  block
                  icon="unlink"
                  onClick={() => {
                    setChooser(null);
                    void unlink(chooser);
                  }}
                >
                  Desvincular
                </Button>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  if (mobile) {
    return (
      <div className="lk lk-mobile">
        <SegmentedFilter
          label="Mostrar"
          size="lg"
          value={view}
          onChange={setView}
          options={[
            { key: "fichas", label: "Fichas", count: characters.length },
            { key: "jogadores", label: "Jogadores", count: players.length },
          ]}
        />
        {view === "fichas" ? sheetsColumn : playersColumn}
        {strip}
        {sheet}
      </div>
    );
  }
  return (
    <div className="lk">
      <div className="lk-cols">
        {sheetsColumn}
        {playersColumn}
      </div>
      {strip}
    </div>
  );
}
