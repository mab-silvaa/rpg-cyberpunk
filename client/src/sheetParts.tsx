import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import type { PresenceUser } from "@vtt/shared";
import { Badge, Button, IconButton } from "./ui";

/* Peças da ficha das pranchas 33 a 36: faixa de caminho, selo de ferimento, Role, Rank e número editável. */

/** Tira acentos e caixa, para "perícia" achar "pericia". */
export const fold = (text: string): string =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Onde o trecho aparece no texto original, ignorando acentos e caixa; null quando não aparece. */
export function matchRange(text: string, query: string): [number, number] | null {
  const q = fold(query.trim());
  if (!q) return null;
  let folded = "";
  const origin: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const piece = fold(text[i] ?? "");
    for (let k = 0; k < piece.length; k++) origin.push(i);
    folded += piece;
  }
  const at = folded.indexOf(q);
  if (at < 0) return null;
  const start = origin[at] ?? 0;
  const end = (origin[at + q.length - 1] ?? text.length - 1) + 1;
  return [start, end];
}

/** Nome da skill com o trecho encontrado destacado em ciano. */
export function Marked({ text, query }: { text: string; query: string }): ReactNode {
  const range = matchRange(text, query);
  if (!range) return text;
  return (
    <>
      {text.slice(0, range[0])}
      <mark>{text.slice(range[0], range[1])}</mark>
      {text.slice(range[1])}
    </>
  );
}

/** Acompanha uma media query (celular, janela estreita). */
export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export type SaveState = "salvo" | "salvando" | "erro";
export type Wound = "ok" | "serious" | "mortal";

/** Estado de ferimento em selo: em pé, gravemente ferido (âmbar) ou mortalmente ferido (vermelho). */
export function WoundBadge({ wound, compact }: { wound: Wound; compact?: boolean }) {
  if (wound === "mortal") {
    return (
      <Badge tone="danger" icon="skull">
        {compact ? "Mortal" : "Mortalmente ferido"}
      </Badge>
    );
  }
  if (wound === "serious") {
    return (
      <Badge tone="turn" icon="alert">
        {compact ? "Grave" : "Gravemente ferido"}
      </Badge>
    );
  }
  return <Badge tone="ok">Em pé</Badge>;
}

/**
 * Faixa de caminho (prancha 34): "Fichas › Nome", estado de salvamento e as ações da ponta.
 * "Fichas" é link para o mestre e texto para o jogador. No celular vira seta de voltar + caminho
 * + só o ícone do estado; o ícone de ferimento aparece quando o título rola para fora da tela.
 */
export function SheetTrail({
  name,
  status,
  hideStatus,
  onRetry,
  onBack,
  onFichas,
  actions,
  wound,
  titleHidden,
}: {
  name: string;
  status: SaveState;
  hideStatus?: boolean;
  onRetry: () => void;
  onBack: () => void;
  onFichas?: () => void;
  actions?: ReactNode;
  wound: Wound;
  titleHidden: boolean;
}) {
  return (
    <div className="sh-trail">
      <span className="sh-back">
        <IconButton icon="chevl" label="Voltar" variant="ghost" onClick={onBack} />
      </span>
      <nav className="sh-path" aria-label="Caminho">
        <span className="sh-path-icon">
          <Icon name="sheet" size={16} />
        </span>
        {onFichas ? (
          <button type="button" className="sh-path-link" onClick={onFichas}>
            Fichas
          </button>
        ) : (
          <span className="sh-path-text">Fichas</span>
        )}
        <Icon name="chevr" size={14} />
        <span className="sh-path-name" title={name}>
          {name}
        </span>
        {titleHidden && wound !== "ok" && (
          <span
            className={`sh-path-wound ${wound}`}
            role="img"
            aria-label={wound === "mortal" ? "Mortalmente ferido" : "Gravemente ferido"}
          >
            <Icon name={wound === "mortal" ? "skull" : "alert"} size={14} />
          </span>
        )}
      </nav>
      {!hideStatus && (
        <span className={`sh-save ${status}`} role="status">
          {status === "salvo" ? (
            <>
              <Icon name="check" size={14} />
              <span className="sh-save-text">Salvo</span>
            </>
          ) : status === "salvando" ? (
            <>
              <span className="spin">
                <Icon name="refresh" size={14} />
              </span>
              <span className="sh-save-text">Salvando…</span>
            </>
          ) : (
            <>
              <Icon name="alert" size={14} />
              <span className="sh-save-text">Não salvou</span>
              <button type="button" className="sh-retry" onClick={onRetry}>
                Tentar
              </button>
            </>
          )}
        </span>
      )}
      {actions && <div className="sh-actions">{actions}</div>}
    </div>
  );
}

/**
 * Número que vira campo ao clicar (Enter confirma, Esc cancela). Sem edição, mostra o valor com um
 * sublinhado tracejado; somente leitura mostra só o valor.
 */
export function InlineNum({
  value,
  label,
  min = 0,
  max,
  disabled,
  tone,
  width = 44,
  after,
  onCommit,
  children,
}: {
  value: number;
  label: string;
  min?: number;
  max: number;
  disabled: boolean;
  tone?: "danger";
  width?: number;
  /** O que fica ao lado do campo enquanto se edita (o máximo, por exemplo). */
  after?: ReactNode;
  onCommit: (n: number) => void;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  if (disabled) return <span className={`vs-ro${tone ? ` ${tone}` : ""}`}>{children}</span>;
  const commit = () => {
    setEditing(false);
    const n = Math.trunc(Number(draft));
    if (draft.trim() !== "" && Number.isFinite(n)) onCommit(Math.min(max, Math.max(min, n)));
  };
  if (editing) {
    return (
      <span className="vs-editing">
        <input
          ref={input}
          className="vs-field"
          type="number"
          inputMode="numeric"
          aria-label={label}
          min={min}
          max={max}
          value={draft}
          style={{ width }}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape") {
              // Só cancela a edição: não fecha a ficha.
              e.stopPropagation();
              setEditing(false);
            }
          }}
        />
        {after}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`vs-edit${tone ? ` ${tone}` : ""}`}
      aria-label={`Editar ${label}`}
      title="Clique para editar"
      onClick={() => {
        setDraft(String(value));
        setEditing(true);
      }}
    >
      {children}
    </button>
  );
}

/** Os dez roles do livro (Cyberpunk RED). */
export const BOOK_ROLES = [
  "Rockerboy",
  "Solo",
  "Netrunner",
  "Tech",
  "Medtech",
  "Media",
  "Exec",
  "Lawman",
  "Fixer",
  "Nomad",
] as const;

const ROLE_MAX = 40;

/** O role do livro que o texto representa (sem acento e sem maiúscula), se houver. */
export function bookRole(text: string): string | undefined {
  const f = fold(text.trim());
  return BOOK_ROLES.find((r) => fold(r) === f);
}

/**
 * Role como menu (prancha 36): os dez do livro e "Outro…" para texto livre de até 40 letras.
 * No celular vira folha de baixo com linhas de 52 px.
 */
export function RoleMenu({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (role: string) => void;
}) {
  const sheet = useMedia("(max-width: 519px)");
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"list" | "other">("list");
  const [active, setActive] = useState(0);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  const current = bookRole(value);
  const custom = value.trim() !== "" && !current;
  const display = current ?? (custom ? `Outro: ${value.trim()}` : "Escolher");
  const options = [...BOOK_ROLES, "Outro…"];

  function show() {
    const at = current
      ? BOOK_ROLES.indexOf(current as (typeof BOOK_ROLES)[number])
      : custom
        ? 10
        : 0;
    setActive(Math.max(0, at));
    setMode("list");
    setError(false);
    setOpen(true);
  }
  function close(refocus = true) {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  }
  function choose(index: number) {
    if (index === 10) {
      setDraft(custom ? value.trim() : "");
      setError(false);
      setMode("other");
      return;
    }
    onChange(BOOK_ROLES[index] ?? "");
    close();
  }
  function confirmOther() {
    const text = draft.trim().slice(0, ROLE_MAX);
    if (!text) return setError(true);
    onChange(text);
    close();
  }

  useEffect(() => {
    if (!open || sheet) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, sheet]);
  useEffect(() => {
    if (open && mode === "list") list.current?.focus();
  }, [open, mode]);

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(options.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      setOpen(false);
    } else if (e.key.length === 1 && /\p{L}/u.test(e.key)) {
      // Letras pulam para o role que começa com ela (N: Netrunner, depois Nomad).
      const letter = fold(e.key);
      const from = (active + 1) % options.length;
      for (let step = 0; step < options.length; step++) {
        const at = (from + step) % options.length;
        if (fold(options[at] ?? "").startsWith(letter)) {
          setActive(at);
          break;
        }
      }
    }
  };

  const listView = (
    <ul
      ref={list}
      className="rm-list"
      role="listbox"
      tabIndex={0}
      aria-label="Roles do livro"
      aria-activedescendant={`${id}-${active}`}
      onKeyDown={onListKey}
    >
      {!sheet && (
        <li className="rm-head" role="presentation">
          Roles do livro
        </li>
      )}
      {options.map((label, i) => {
        const selected = i === 10 ? custom : current === label;
        return (
          <li
            key={label}
            id={`${id}-${i}`}
            role="option"
            aria-selected={selected}
            className={`${active === i ? "on" : ""}${i === 10 ? " other" : ""}`}
            onMouseEnter={() => setActive(i)}
            onMouseDown={(e) => {
              e.preventDefault();
              choose(i);
            }}
          >
            {i === 10 && <Icon name="pencil" size={14} />}
            <span>{label}</span>
            {selected && <Icon name="check" size={16} />}
          </li>
        );
      })}
    </ul>
  );

  const otherView = (
    <div className={`rm-other${error ? " error" : ""}`}>
      <div className="rm-other-head">
        <span className="t-label">Role · outro</span>
        <span className="t-mono">
          {draft.length}/{ROLE_MAX}
        </span>
      </div>
      <input
        className="rm-input"
        aria-label="Role"
        aria-invalid={error || undefined}
        value={draft}
        maxLength={ROLE_MAX}
        autoFocus
        onChange={(e) => {
          setDraft(e.target.value);
          setError(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            confirmOther();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setMode("list");
            setError(false);
          }
        }}
      />
      {error ? (
        <span className="field-msg" role="alert">
          <Icon name="alert" size={14} />
          Escreva o role ou escolha um da lista.
        </span>
      ) : (
        <span className="rm-hint">Enter confirma · Esc volta para a lista</span>
      )}
    </div>
  );

  return (
    <span className="rm" ref={wrap}>
      <button
        ref={trigger}
        type="button"
        className={`rm-btn${open ? " open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        title={custom ? value.trim() : undefined}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            show();
          }
        }}
      >
        <span className="rm-label">Role</span>
        <span className={`rm-value${!current && !custom ? " empty" : ""}`}>{display}</span>
        <Icon name={open ? "chevu" : "chevd"} size={16} />
      </button>
      {open && !sheet && <div className="rm-pop">{mode === "list" ? listView : otherView}</div>}
      {open &&
        sheet &&
        createPortal(
          <div
            className="scrim sheet rm-scrim"
            onMouseDown={(e) => e.target === e.currentTarget && close()}
          >
            <div className="rm-sheet" role="dialog" aria-modal="true" aria-label="Escolher role">
              <span className="rm-grip" aria-hidden="true" />
              <div className="rm-sheet-head">
                <span className="t-label">Escolher role</span>
                <IconButton icon="x" label="Fechar" variant="ghost" onClick={() => close()} />
              </div>
              {mode === "list" ? listView : otherView}
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}

/** Rank como número com − e + (0 a 10); o número também aceita digitação. */
export function RankStepper({
  value,
  disabled,
  onChange,
}: {
  value: number;
  disabled: boolean;
  onChange: (rank: number) => void;
}) {
  const max = 10;
  const set = (n: number) => onChange(Math.min(max, Math.max(0, Math.trunc(n) || 0)));
  return (
    <div className="rk" role="group" aria-label="Rank">
      <span className="rk-label">Rank</span>
      <button
        type="button"
        className="rk-step"
        aria-label="Diminuir Rank"
        disabled={disabled || value <= 0}
        onClick={() => set(value - 1)}
      >
        <Icon name="minus" size={16} />
      </button>
      <input
        className="rk-num"
        type="number"
        inputMode="numeric"
        aria-label="Rank"
        min={0}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => set(Number(e.target.value))}
      />
      <button
        type="button"
        className="rk-step"
        aria-label="Aumentar Rank"
        disabled={disabled || value >= max}
        onClick={() => set(value + 1)}
      >
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

/**
 * Resumo fixo de vida nas abas de itens (prancha 34): HP com barra e selo, SP e Humanity numa
 * linha só. Na janela estreita fica compacto (44 px), sem rótulos.
 */
export function SheetStrip({
  hp,
  hpMax,
  seriousAt,
  wound,
  headSp,
  bodySp,
  humanity,
  humanityMax,
}: {
  hp: number;
  hpMax: number;
  seriousAt: number;
  wound: Wound;
  headSp: number;
  bodySp: number;
  humanity: number;
  humanityMax: number;
}) {
  const ratio = hpMax > 0 ? Math.min(1, Math.max(0, hp / hpMax)) : 0;
  const tone = wound === "mortal" ? "danger" : wound === "serious" ? "turn" : "ok";
  return (
    <div className="sh-strip" role="status" aria-label="Resumo de vida">
      <span className="sh-strip-hp">
        <Icon name="heart" size={16} />
        <span className="sh-strip-label">HP</span>
        <b>
          {hp} / {hpMax}
        </b>
        <span className="sh-strip-bar" aria-hidden="true">
          <i className={tone} style={{ width: `${ratio * 100}%` }} />
          <u style={{ left: `${hpMax > 0 ? (seriousAt / hpMax) * 100 : 50}%` }} />
        </span>
        {wound !== "ok" && (
          <span className="sh-strip-wound">
            <WoundBadge wound={wound} />
          </span>
        )}
        {wound !== "ok" && (
          <span
            className={`sh-strip-wound-ico ${wound}`}
            role="img"
            aria-label={wound === "mortal" ? "Mortalmente ferido" : "Gravemente ferido"}
          >
            <Icon name={wound === "mortal" ? "skull" : "alert"} size={16} />
          </span>
        )}
      </span>
      <span className="grow" />
      <span className="sh-strip-sp">
        <Icon name="shield" size={16} />
        <span className="sh-strip-label">SP</span>
        <b>
          <span className="sh-strip-long">cabeça </span>
          {headSp}
          <span className="sh-strip-long"> · corpo </span>
          <span className="sh-strip-dot">·</span>
          {bodySp}
        </b>
      </span>
      <span className="sh-strip-rule" aria-hidden="true" />
      <span className="sh-strip-hum">
        <Icon name="chip" size={16} />
        <span className="sh-strip-label">Humanity</span>
        <b>
          {humanity} / {humanityMax}
        </b>
      </span>
    </div>
  );
}

/**
 * Dono da ficha no celular (prancha 45, seção 05): linha de 52 px logo abaixo do caminho, só para o
 * mestre. Abre uma folha de baixo com "Sem dono" no topo e os jogadores (online primeiro).
 * No PC o seletor continua nas ações da faixa; esta linha só aparece abaixo de 520 px.
 */
export function OwnerRow({
  characterName,
  ownerId,
  players,
  onAssign,
}: {
  characterName: string;
  ownerId: number | null;
  players: PresenceUser[];
  onAssign: (ownerId: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<number | null>(ownerId);
  const labelId = useId();
  const list = players
    .filter((p) => !p.isGm)
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, "pt-BR"));
  const owner = list.find((p) => p.id === ownerId);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  const options: { id: number | null; name: string; note: string; online?: boolean }[] = [
    { id: null, name: "Sem dono", note: "Só o mestre edita a ficha." },
    ...list.map((p) => ({
      id: p.id,
      name: p.name,
      note: p.id === ownerId ? "Dono atual" : p.online ? "Online" : "Offline",
      online: p.online,
    })),
  ];

  return (
    <div className="owner-row">
      <button
        type="button"
        className="owner-row-btn"
        aria-haspopup="dialog"
        onClick={() => {
          setChosen(ownerId);
          setOpen(true);
        }}
      >
        <span className="t-label">Dono</span>
        <span className="owner-row-name">{owner ? owner.name : "Sem dono"}</span>
        {owner && (
          <Badge tone={owner.online ? "ok" : "muted"}>{owner.online ? "online" : "offline"}</Badge>
        )}
        <Icon name="chevr" size={16} />
      </button>
      {open &&
        createPortal(
          <div
            className="scrim sheet skill-sheet-scrim"
            onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
          >
            <div className="skill-sheet" role="dialog" aria-modal="true" aria-labelledby={labelId}>
              <div className="skill-sheet-head">
                <span className="t-label" id={labelId}>
                  Dono de {characterName}
                </span>
                <IconButton
                  icon="x"
                  label="Fechar"
                  variant="ghost"
                  onClick={() => setOpen(false)}
                />
              </div>
              <ul className="skill-list sheet" role="listbox" aria-labelledby={labelId}>
                {options.map((o) => (
                  <li
                    key={o.id ?? "none"}
                    role="option"
                    aria-selected={chosen === o.id}
                    className={chosen === o.id ? "on" : ""}
                    tabIndex={0}
                    onClick={() => setChosen(o.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setChosen(o.id);
                      }
                    }}
                  >
                    <span className="skill-opt-name">{o.name}</span>
                    <span className="skill-opt-cat">{o.note}</span>
                  </li>
                ))}
              </ul>
              <div className="skill-sheet-foot">
                <Button
                  variant="primary"
                  size="lg"
                  block
                  onClick={() => {
                    if (chosen !== ownerId) onAssign(chosen);
                    setOpen(false);
                  }}
                >
                  Salvar
                </Button>
                <Button size="lg" block onClick={() => setOpen(false)}>
                  Cancelar
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
