import { useEffect, useState, type ReactNode } from "react";
import {
  CHARACTER_NAME_FALLBACK,
  deathSave,
  humanityMax,
  maxHp,
  checkExpression,
  skillTotal,
  STAT_KEYS,
  woundState,
  type CharacterData,
  type CharacterReply,
  type CharacterView,
  type CombatEvent,
  type HistoryItem,
  PING_LABELS,
  type PingLogEntry,
  type PresenceUser,
  type RollReply,
  type RollRequest,
} from "@vtt/shared";
import { api } from "./api";
import { CharacterSheet, Vital } from "./CharacterSheet";
import { OwnerRow } from "./sheetParts";
import { RollCard } from "./DicePanel";
import { useHistoryActions } from "./historyContext";
import { PING_ICONS, userColor } from "./pointers";
import { Icon, type IconName } from "./icons";
import {
  Badge,
  Button,
  Alert,
  Card,
  IconButton,
  MoreMenu,
  SegmentedFilter,
  useConfirm,
  type SegmentOption,
} from "./ui";

const name = (c: CharacterView): string => c.data.handle || CHARACTER_NAME_FALLBACK;

export function WoundBadge({ data }: { data: CharacterData }) {
  const wound = woundState(data);
  return wound === "mortal" ? (
    <Badge tone="danger" icon="alert">
      Mortalmente ferido
    </Badge>
  ) : wound === "serious" ? (
    <Badge tone="turn" icon="alert">
      Gravemente ferido
    </Badge>
  ) : (
    <Badge tone="ok">Em pé</Badge>
  );
}

/** Ficha resumida: o que se olha o tempo todo, com a rolagem a um toque. */
export function SheetSummary({
  character,
  onRoll,
  onOpen,
  mobile,
}: {
  character: CharacterView;
  onRoll: (request: RollRequest) => Promise<RollReply>;
  onOpen: () => void;
  mobile?: boolean;
}) {
  const data = character.data;
  const roll = (expression: string, label: string) => void onRoll({ expression, label });
  const top = [...data.skills]
    .filter((s) => s.level > 0)
    .sort((a, b) => skillTotal(data, b) - skillTotal(data, a))
    .slice(0, 3);
  return (
    <Card>
      <div className="card-body">
        <div className="summary-head">
          <h3>Minha ficha</h3>
          <Button size="sm" icon="sheet" onClick={onOpen}>
            {mobile ? "Abrir" : "Abrir ficha"}
          </Button>
        </div>
        <div>
          <div className="t-label">Nome</div>
          <div className="sheet-handle">{data.handle || "Sem nome"}</div>
          <div className="actions" style={{ marginTop: 4 }}>
            <WoundBadge data={data} />
            <span className="details">
              {data.role || "Sem role"} · Rank {data.rank}
            </span>
          </div>
        </div>
        <div className="vitals">
          <Vital icon="heart" label="HP" value={data.hpCurrent} max={maxHp(data)} tone="ok" />
          <Vital
            icon="shield"
            label="SP cabeça"
            value={data.headSp}
            max={data.headSpMax}
            tone="accent"
          />
          {!mobile && (
            <Vital
              icon="shield"
              label="SP corpo"
              value={data.bodySp}
              max={data.bodySpMax}
              tone="accent"
            />
          )}
          <Vital
            icon="user"
            label="Humanity"
            value={data.humanityCurrent}
            max={humanityMax(data)}
            tone="turn"
          />
        </div>
        <div className="stat-grid">
          {STAT_KEYS.map((key) => (
            <div className="stat-chip" key={key}>
              <span className="t-label">{key}</span>
              <b>{data.stats[key]}</b>
            </div>
          ))}
        </div>
        <div className="actions">
          <Button
            size="sm"
            icon="dice"
            onClick={() => roll(`1d10+${data.stats.REF}`, "Iniciativa")}
          >
            Iniciativa
          </Button>
          <Button
            size="sm"
            onClick={() => roll("1d10", `Death Save (precisa tirar menos que ${deathSave(data)})`)}
          >
            Death Save
          </Button>
        </div>
        {!mobile &&
          top.map((s) => (
            <div className="quick-skill" key={s.name}>
              <span>{s.name}</span>
              <b className="t-mono">{skillTotal(data, s)}</b>
              <IconButton
                icon="dice"
                size="sm"
                variant="ghost"
                label={`Rolar ${s.name}`}
                onClick={() => roll(checkExpression(skillTotal(data, s)), s.name)}
              />
            </div>
          ))}
      </div>
    </Card>
  );
}

/** Estado vazio / sem ficha / carregando / erro: nunca uma área em branco. */
export function StateBox({
  tone,
  icon,
  title,
  text,
  action,
}: {
  tone?: "error" | "loading";
  icon: "dice" | "sheet" | "alert" | "refresh";
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className={`state-box ${tone ?? ""}`} role={tone === "error" ? "alert" : "status"}>
      <Icon name={icon} size={28} />
      <strong>{title}</strong>
      {text && <span className="details">{text}</span>}
      {action}
    </div>
  );
}

export type HistoryFilter = "todas" | "minhas" | "combate" | "secretas" | "pings";

/** "agora", "há 40 s", "há 4 min", "há 2 h". */
export function relativeTime(at: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(at)) / 1000));
  if (seconds < 10) return "agora";
  if (seconds < 60) return `há ${seconds} s`;
  if (seconds < 3600) return `há ${Math.round(seconds / 60)} min`;
  return `há ${Math.round(seconds / 3600)} h`;
}

type EventLook = {
  tone: "dano" | "cura" | "derrotado" | "revivido" | "vez" | "faixa";
  icon: IconName;
  title: string;
  value?: string;
  detail?: string;
  /** Sublinha da origem (prancha 28): arma, "Ajuste direto", "Origem não registrada"... */
  origin?: string;
  /** Quem causou a mudança de HP: muda o ícone e o traço do cartão (prancha 38). */
  variant?: HpVariant;
};

type HpVariant = "attack" | "gm" | "self" | "hidden" | "unknown";

/** Frase, sublinha e tipo de quem causou uma mudança de HP (pranchas 28 e 38). */
function hpWording(
  e: CombatEvent,
  damage: boolean,
): { title: string; origin: string; variant: HpVariant } {
  const who = e.actor ?? "Alguém";
  switch (e.author) {
    case "gm":
      return {
        title: damage ? `Mestre ajustou o HP de ${who}` : `Mestre curou ${who}`,
        origin: "Sem rolagem. Ajuste direto na ficha.",
        variant: "gm",
      };
    case "user": {
      const by = e.authorName ?? "Alguém";
      return damage
        ? {
            title: `${by} acertou ${who}`,
            origin: e.source ? `${e.source} · ataque de ${by}` : `ataque de ${by}`,
            variant: "attack",
          }
        : { title: `${by} curou ${who}`, origin: e.source ?? "", variant: "attack" };
    }
    case "self":
      return {
        title: damage ? `${who} se feriu` : `${who} foi curado`,
        origin: e.authorName
          ? `Ajuste feito pelo dono da ficha (${e.authorName})`
          : (e.source ?? ""),
        variant: "self",
      };
    case "hidden":
      return {
        title: damage ? `${who} perdeu HP` : `${who} recuperou HP`,
        origin: "Origem oculta pelo mestre",
        variant: "hidden",
      };
    default:
      return {
        title: damage ? `${who} sofreu dano` : `${who} foi curado`,
        origin: "Origem não registrada",
        variant: "unknown",
      };
  }
}

/** Texto, ícone e cor de cada tipo de acontecimento (prancha 24). */
export function eventLook(e: CombatEvent): EventLook {
  const who = e.actor ?? "Alguém";
  switch (e.kind) {
    case "hp": {
      const from = e.from ?? 0;
      const to = e.to ?? 0;
      const max = e.max === null ? "" : `/${e.max}`;
      const damage = to < from;
      const wording = hpWording(e, damage);
      const byAuthor: Partial<Record<HpVariant, IconName>> = {
        gm: "shield",
        self: "user",
        hidden: "eyeoff",
      };
      return {
        tone: damage ? "dano" : "cura",
        icon: byAuthor[wording.variant] ?? (damage ? "bolt" : "heart"),
        variant: wording.variant,
        title: wording.title,
        origin: wording.origin || undefined,
        value: damage ? `−${from - to} HP` : `+${to - from} HP`,
        detail: `${from}→${to}${max}`,
      };
    }
    case "defeated":
      return {
        tone: "derrotado",
        icon: "skull",
        title: `${who} foi derrotado`,
        value: "DERROTADO",
      };
    case "revived":
      return { tone: "revivido", icon: "refresh", title: `${who} voltou ao combate` };
    case "turn":
      return {
        tone: "vez",
        icon: "play",
        title: `Vez de ${who}`,
        value: `R${e.round ?? "?"}`,
      };
    case "combat-start":
      return { tone: "faixa", icon: "list", title: "Combate iniciado", value: `R${e.round ?? 1}` };
    case "combat-end":
      return { tone: "faixa", icon: "check", title: "Combate encerrado", value: "fim" };
  }
}

/** Barra de HP antes e depois, só para dano, cura e revivido. */
function HpBar({ event }: { event: CombatEvent }) {
  if (event.kind !== "hp" || event.max === null || event.max <= 0) return null;
  const pct = (n: number | null) => `${Math.max(0, Math.min(100, ((n ?? 0) / event.max!) * 100))}%`;
  return (
    <span className="evt-bar" aria-hidden="true">
      <span className="evt-bar-before" style={{ width: pct(event.from) }} />
      <span className="evt-bar-now" style={{ width: pct(event.to) }} />
    </span>
  );
}

/**
 * Acontecimento de combate: cartão achatado com faixa de cor à esquerda, ícone, frase curta, valor
 * em mono e hora. Não tem dado nem número grande, para nunca ser confundido com uma rolagem.
 */
export function EventCard({ event, compact }: { event: CombatEvent; compact?: boolean }) {
  const look = eventLook(event);
  return (
    <li
      className={`evt ${look.tone} ${look.variant ? `v-${look.variant}` : ""} ${event.secret ? "secret" : ""} ${compact ? "compact" : ""}`}
    >
      <span className="evt-ico">
        <Icon name={look.icon} size={compact ? 18 : 22} />
      </span>
      <div className="evt-main">
        <div className="evt-title">
          {look.title}
          {event.secret && (
            <Badge tone="gm" icon="eyeoff">
              Secreta
            </Badge>
          )}
        </div>
        {!compact && look.origin && <div className="evt-origin">{look.origin}</div>}
        {!compact && (look.detail || event.kind === "hp") && (
          <div className="evt-sub">
            <span className="mono">{look.detail}</span>
            <HpBar event={event} />
          </div>
        )}
      </div>
      <div className="evt-side">
        {look.value && <span className="evt-val">{look.value}</span>}
        <span className="evt-time">{relativeTime(event.at)}</span>
      </div>
    </li>
  );
}

/**
 * Linha de ping no histórico (prancha 28, seção 02): 48 px, quadradinho na cor de quem pingou com o
 * ícone do tipo, "Fulano pingou · Tipo", "×N" quando agrupado e o botão "Ir ao ponto". Ping de outra
 * cena fica apagado, com "Cena anterior". Enter na linha faz o mesmo que o botão.
 */
export function PingRow({ ping }: { ping: PingLogEntry }) {
  const { activeSceneId, users, goToPing } = useHistoryActions();
  const other = ping.sceneId !== activeSceneId;
  const color = other ? "var(--surface-3)" : userColor(ping.userId, ping.gm, users);
  const go = () => {
    if (!other) goToPing(ping);
  };
  return (
    <li
      className={`ping-row ${ping.gm ? "gm" : ""} ${other ? "off" : ""}`}
      tabIndex={0}
      aria-label={`${ping.gm ? "Mestre" : ping.name} pingou ${PING_LABELS[ping.kind]}${other ? ", cena anterior" : ""}`}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === e.currentTarget) go();
      }}
    >
      <span className="ping-row-ico" style={{ background: color }} aria-hidden="true">
        <Icon
          name={PING_ICONS[ping.kind]}
          size={18}
          color={other ? "var(--text-dim)" : "var(--bg)"}
        />
      </span>
      <span className="ping-row-text">
        {ping.gm ? "Mestre" : ping.name} pingou · <b>{PING_LABELS[ping.kind]}</b>
      </span>
      {ping.count > 1 && <span className="ping-row-count">×{ping.count}</span>}
      <span className="grow" />
      {other && <span className="ping-row-off">Cena anterior</span>}
      <Button
        size="sm"
        variant={other ? "secondary" : "ghost"}
        icon="pin"
        disabled={other}
        onClick={go}
      >
        Ir ao ponto
      </Button>
      <span className="ping-row-time">{relativeTime(ping.at)}</span>
    </li>
  );
}

/** Bloco compacto dentro da ficha (prancha 24, seção 04): os últimos acontecimentos de combate. */
export function CombatBlock({
  items,
  selfId,
  onSeeAll,
  limit = 5,
  loading,
}: {
  items: HistoryItem[];
  selfId: number;
  onSeeAll?: () => void;
  limit?: number;
  loading?: boolean;
}) {
  // Os que tocam no jogador e os que marcam o combate (vez, início, fim).
  const mine = items.flatMap((i) =>
    i.type === "event" &&
    (i.event.userId === selfId || ["turn", "combat-start", "combat-end"].includes(i.event.kind))
      ? [i.event]
      : [],
  );
  const recent = mine.slice(-limit).reverse();
  return (
    <section className="combat-block" aria-label="Histórico de combate">
      <div className="p-strip-row">
        <h4 className="p-strip">Histórico de combate</h4>
        {mine.length > 0 && <Badge tone="muted">{mine.length}</Badge>}
        {onSeeAll && (
          <div className="p-strip-actions">
            <Button size="sm" variant="ghost" icon="chevr" onClick={onSeeAll}>
              Ver tudo
            </Button>
          </div>
        )}
      </div>
      {loading ? (
        <StateBox tone="loading" icon="refresh" title="Carregando…" />
      ) : recent.length === 0 ? (
        <p className="details">Nenhum acontecimento de combate com você ainda.</p>
      ) : (
        <ul className="rolls" aria-label="Últimos acontecimentos de combate">
          {recent.map((event) => (
            <EventCard key={event.id} event={event} compact />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Histórico unificado da mesa: rolagens e combate. Todas/Minhas (jogador) ou Todas/Secretas (mestre). */
export function HistoryPanel({
  items,
  selfId,
  isGm,
  loading,
  limit,
  title = "Últimas 100",
}: {
  items: HistoryItem[];
  selfId: number;
  isGm: boolean;
  loading?: boolean;
  /** Mostra só os N mais novos (a ficha mostra um trecho; a aba Histórico mostra tudo). */
  limit?: number;
  title?: string;
}) {
  const [filter, setFilter] = useState<HistoryFilter>("todas");
  // Só a rolagem mais nova que chegou depois da tela abrir anima; as outras entram prontas.
  const [seen] = useState(() => new Set(items.map((i) => i.key)));
  const newestRoll = [...items].reverse().find((i) => i.type === "roll");
  const animatedKey = newestRoll && !seen.has(newestRoll.key) ? newestRoll.key : null;
  const hasCombat = items.some((i) => i.type === "event");
  const { pingsOn } = useHistoryActions();
  // Com "Mostrar pings no histórico" desligado o filtro fica desativado e os pings somem da lista.
  const current: HistoryFilter = filter === "pings" && !pingsOn ? "todas" : filter;
  const filters: SegmentOption<HistoryFilter>[] = [
    { key: "todas", label: "Todas" },
    { key: "minhas", label: "Minhas" },
    { key: "combate", label: "Combate", disabled: !hasCombat && current !== "combate" },
    ...(isGm ? [{ key: "secretas" as const, label: "Secretas" }] : []),
    { key: "pings", label: "Pings", disabled: !pingsOn },
  ];
  const filtered = items.filter((item) => {
    if (item.type === "ping") {
      if (!pingsOn) return false;
      return (
        current === "todas" ||
        current === "pings" ||
        (current === "minhas" && item.ping.userId === selfId)
      );
    }
    if (current === "pings") return false;
    const secret = item.type === "roll" ? item.roll.secret : item.event.secret;
    const owner = item.type === "roll" ? item.roll.userId : item.event.userId;
    if (current === "combate") return item.type === "event";
    return current === "minhas" ? owner === selfId : current === "secretas" ? secret : true;
  });
  const shown = limit === undefined ? filtered : filtered.slice(-limit);
  // Combate lê-se do começo ao fim, com uma divisória âmbar a cada turno.
  const ordered = current === "combate" ? shown : [...shown].reverse();
  return (
    <>
      <div className="filter-row">
        <span className="t-label grow">{title}</span>
        <SegmentedFilter
          label="Filtrar histórico"
          options={filters}
          value={current}
          onChange={setFilter}
          gm={isGm}
          size="sm"
        />
      </div>
      {loading ? (
        <StateBox tone="loading" icon="refresh" title="Carregando histórico…" />
      ) : shown.length === 0 ? (
        <StateBox
          icon="dice"
          title="Nada por aqui ainda"
          text={
            current === "secretas"
              ? "Nenhum registro secreto."
              : current === "pings"
                ? "Nenhum ping ainda."
                : current === "combate"
                  ? "Nenhum acontecimento de combate ainda."
                  : "Role um dado ou comece um combate para ver aqui."
          }
        />
      ) : (
        <ul className="rolls" aria-label="Histórico da mesa">
          {ordered.map((item) => {
            if (item.type === "roll") {
              return (
                <RollCard key={item.key} roll={item.roll} animate={item.key === animatedKey} />
              );
            }
            if (item.type === "ping") return <PingRow key={item.key} ping={item.ping} />;
            const card = <EventCard key={item.key} event={item.event} />;
            return current === "combate" && item.event.kind === "turn"
              ? [
                  <li
                    key={`${item.key}-r`}
                    className="round-divider"
                    aria-label={`Turno ${item.event.round}`}
                  >
                    <span>TURNO {item.event.round}</span>
                  </li>,
                  card,
                ]
              : card;
          })}
        </ul>
      )}
      {isGm && <p className="details">Registros secretos só aparecem para o mestre.</p>}
    </>
  );
}

/**
 * Folha aberta sobre a mesa (Abrir ficha). A faixa de caminho da própria ficha traz o salvamento
 * e as saídas (prancha 34): janela solta, fechar e a dica Esc; na janela solta, "Voltar à mesa".
 */
export function SheetOverlay({
  character,
  readOnly,
  players,
  onAssign,
  onSave,
  onRoll,
  onClose,
  onPopout,
  onFichas,
  windowMode,
  closeLabel = "Fechar ficha",
}: {
  character: CharacterView;
  readOnly?: boolean;
  /** Abre a ficha numa janela própria; ausente no celular e dentro da própria janela. */
  onPopout?: () => boolean;
  closeLabel?: string;
  /** Mestre: troca o dono da ficha. */
  players?: PresenceUser[];
  onAssign?: (ownerId: number | null) => void;
  /** Mestre: o link "Fichas" do caminho fecha a folha e abre a lista. */
  onFichas?: () => void;
  /** Dentro da janela solta: ocupa a janela toda e a saída é "Voltar à mesa". */
  windowMode?: { canReturn: boolean; onReturn: () => void };
  onSave: (id: number, patch: Partial<CharacterData>) => Promise<CharacterReply>;
  onRoll: (request: RollRequest) => Promise<RollReply>;
  onClose: () => void;
}) {
  const [popoutBlocked, setPopoutBlocked] = useState(false);
  useEffect(() => {
    if (windowMode) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, windowMode]);
  const actions = (
    <>
      {onAssign && players && (
        <label className="owner-select">
          <span className="t-label">Dono</span>
          <span className="control">
            <select
              aria-label={`Dono de ${name(character)}`}
              value={character.ownerId ?? ""}
              onChange={(e) => onAssign(e.target.value === "" ? null : Number(e.target.value))}
            >
              <option value="">NPC (sem jogador)</option>
              {players
                .filter((p) => !p.isGm)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </span>
        </label>
      )}
      {windowMode ? (
        <Button
          size="sm"
          icon="monitor"
          disabled={!windowMode.canReturn}
          onClick={windowMode.onReturn}
        >
          Voltar à mesa
        </Button>
      ) : (
        <>
          {onPopout && (
            <IconButton
              icon="window"
              size="sm"
              variant="ghost"
              label="Abrir em janela solta"
              onClick={() => setPopoutBlocked(onPopout() === false)}
            />
          )}
          <IconButton icon="x" size="sm" variant="ghost" label={closeLabel} onClick={onClose} />
          <kbd className="sh-esc" aria-hidden="true">
            Esc
          </kbd>
        </>
      )}
    </>
  );
  return (
    <div
      className={`sheet-overlay${windowMode ? " win" : ""}`}
      onMouseDown={(e) => !windowMode && e.target === e.currentTarget && onClose()}
    >
      <div
        className="sheet-frame"
        role="dialog"
        aria-modal="true"
        aria-label={`Ficha de ${name(character)}`}
      >
        {popoutBlocked && (
          <Alert tone="warn">
            O navegador bloqueou a janela. Permita pop-ups para este site ou continue com a ficha
            aqui.
          </Alert>
        )}
        <div className="sheet-frame-body">
          <CharacterSheet
            key={character.id}
            character={character}
            readOnly={readOnly}
            onSave={onSave}
            onRoll={onRoll}
            trail={{
              onBack: windowMode ? windowMode.onReturn : onClose,
              onFichas,
              actions,
              below:
                onAssign && players ? (
                  <OwnerRow
                    characterName={name(character)}
                    ownerId={character.ownerId}
                    players={players}
                    onAssign={onAssign}
                  />
                ) : undefined,
            }}
          />
        </div>
      </div>
    </div>
  );
}

type SheetFilter = "todas" | "jogadores" | "npcs";

/** Aba Fichas do mestre: jogadores e NPCs, com HP e filtro. */
export function GmSheetsPanel({
  characters,
  players,
  onOpen,
  onCreated,
  onRemoved,
  onError,
}: {
  characters: CharacterView[];
  players: PresenceUser[];
  onOpen: (id: number) => void;
  onCreated: (c: CharacterView) => void;
  onRemoved: (id: number) => void;
  onError: (message: string) => void;
}) {
  const confirm = useConfirm();
  const [filter, setFilter] = useState<SheetFilter>("todas");
  const ownerName = (c: CharacterView) =>
    players.find((p) => p.id === c.ownerId)?.name ?? "jogador";

  async function create(ownerId: number | null) {
    try {
      const created = await api.createCharacter({ ownerId });
      onCreated(created);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Algo deu errado");
    }
  }

  async function remove(c: CharacterView) {
    const ok = await confirm({
      title: `Excluir a ficha "${name(c)}"?`,
      message: "A ficha e o que está nela são apagados.",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteCharacter(c.id);
      onRemoved(c.id);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Algo deu errado");
    }
  }

  const mine = characters.filter((c) => c.ownerId !== null);
  const npcs = characters.filter((c) => c.ownerId === null);
  const section = (title: string, list: CharacterView[]) =>
    list.length > 0 && (
      <>
        <h4 className="t-block">{title}</h4>
        <ul className="list">
          {list.map((c) => (
            <li key={c.id} className="row">
              <span className="row-name">
                <button type="button" onClick={() => onOpen(c.id)}>
                  {name(c)}
                </button>
                <Badge tone={c.ownerId === null ? "gm" : "accent"}>
                  {c.ownerId === null ? "NPC" : ownerName(c)}
                </Badge>
              </span>
              <span
                className="t-mono details"
                style={c.data.hpCurrent <= 0 ? { color: "var(--danger)" } : undefined}
              >
                {c.data.hpCurrent}/{maxHp(c.data)}
              </span>
              <IconButton
                icon="sheet"
                label={`Abrir ficha de ${name(c)}`}
                size="sm"
                variant="ghost"
                onClick={() => onOpen(c.id)}
              />
              <MoreMenu
                label={`Mais ações de ${name(c)}`}
                items={[
                  // Só o mestre vê esta aba; o servidor também só deixa o mestre mexer em ficha de NPC.
                  { label: "Editar ficha", icon: "sheet", onSelect: () => onOpen(c.id) },
                  { label: "Excluir", icon: "trash", danger: true, onSelect: () => void remove(c) },
                ]}
              />
            </li>
          ))}
        </ul>
      </>
    );

  const filters: { key: SheetFilter; label: string }[] = [
    { key: "todas", label: "Todas" },
    { key: "jogadores", label: "Jogadores" },
    { key: "npcs", label: "NPCs" },
  ];
  return (
    <>
      <div className="filter-row">
        <Badge>{characters.length}</Badge>
        <span className="grow" />
        <SegmentedFilter
          label="Filtrar fichas"
          options={filters}
          value={filter}
          onChange={setFilter}
          gm
          size="sm"
        />
      </div>
      {characters.length === 0 && (
        <StateBox
          icon="sheet"
          title="Nenhuma ficha ainda"
          text="Crie uma ficha de NPC ou para um jogador."
        />
      )}
      {filter !== "npcs" && section("Jogadores", mine)}
      {filter !== "jogadores" && section("NPCs", npcs)}
      <div className="actions">
        <Button icon="plus" onClick={() => void create(null)}>
          Nova ficha de NPC
        </Button>
      </div>
      <label className="field">
        <span className="t-label">Nova ficha para um jogador</span>
        <span className="control">
          <select value="" onChange={(e) => e.target.value && void create(Number(e.target.value))}>
            <option value="">Escolha o jogador...</option>
            {players
              .filter((p) => !p.isGm)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </span>
      </label>
    </>
  );
}
