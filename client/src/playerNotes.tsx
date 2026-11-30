import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  applyFormat,
  continueList,
  NOTE_BODY_MAX_LENGTH,
  NOTE_TITLE_MAX_LENGTH,
  type Note,
  type NoteFormat,
  type PlayerNote,
  type User,
} from "@vtt/shared";
import { api } from "./api";
import { Icon, type IconName } from "./icons";
import { Markdown } from "./Markdown";
import {
  Badge,
  Button,
  ErrorText,
  IconButton,
  MoreMenu,
  Panel,
  SegmentedFilter,
  useConfirm,
} from "./ui";

/* ---------- Lista de notas (o servidor só manda o que esta pessoa pode ler) ---------- */

interface NotesValue {
  notes: PlayerNote[];
  loaded: boolean;
  failed: boolean;
  /** Busca de novo (o servidor avisa, sem conteúdo, quando alguma nota muda). */
  refresh: () => void;
  upsert: (note: PlayerNote) => void;
  remove: (id: number) => void;
}

const Context = createContext<NotesValue>({
  notes: [],
  loaded: false,
  failed: false,
  refresh: () => undefined,
  upsert: () => undefined,
  remove: () => undefined,
});

export const usePlayerNotes = (): NotesValue => useContext(Context);

export function PlayerNotesProvider({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<PlayerNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => {
    void api.playerNotes().then(
      (list) => {
        setNotes(list);
        setLoaded(true);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, []);
  useEffect(refresh, [refresh]);
  const value = useMemo<NotesValue>(
    () => ({
      notes,
      loaded,
      failed,
      refresh,
      upsert: (note) =>
        setNotes((list) =>
          list.some((n) => n.id === note.id)
            ? list.map((n) => (n.id === note.id ? note : n))
            : [note, ...list],
        ),
      remove: (id) => setNotes((list) => list.filter((n) => n.id !== id)),
    }),
    [notes, loaded, failed, refresh],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/* ---------- Ferramentas de texto (prancha 41) ---------- */

interface Tool {
  format: NoteFormat;
  name: string;
  /** Atalho mostrado no balão. */
  keys: string;
  icon: IconName;
}

/** Oito comandos em três grupos: texto, blocos e link. Sem sublinhado nem riscado. */
const TOOL_GROUPS: Tool[][] = [
  [
    { format: "bold", name: "Negrito", keys: "Ctrl+B", icon: "bold" },
    { format: "italic", name: "Itálico", keys: "Ctrl+I", icon: "italic" },
    { format: "heading", name: "Título", keys: "Ctrl+Alt+1", icon: "heading" },
  ],
  [
    { format: "bullets", name: "Lista com marcadores", keys: "Ctrl+Shift+8", icon: "list" },
    { format: "numbered", name: "Lista numerada", keys: "Ctrl+Shift+7", icon: "numbered" },
    { format: "quote", name: "Citação", keys: "Ctrl+Shift+9", icon: "quote" },
    { format: "rule", name: "Linha divisória", keys: "---", icon: "rule" },
  ],
  [{ format: "link", name: "Link", keys: "Ctrl+K", icon: "link" }],
];

/** O trecho "[texto](endereço)" que contém o cursor, se houver. */
function linkAround(text: string, at: number): { url: number; urlEnd: number } | null {
  const from = text.lastIndexOf("\n", at - 1) + 1;
  const nl = text.indexOf("\n", at);
  const row = text.slice(from, nl === -1 ? text.length : nl);
  for (const m of row.matchAll(/\[[^\]]*\]\(([^)\s]*)\)/g)) {
    const start = from + m.index;
    const end = start + m[0].length;
    if (at >= start && at <= end) {
      const url = start + m[0].lastIndexOf("(") + 1;
      return { url, urlEnd: end - 1 };
    }
  }
  return null;
}

/** Quais comandos estão valendo onde está o cursor (negrito, lista...). */
function activeFormats(text: string, start: number, end: number): Set<NoteFormat> {
  const on = new Set<NoteFormat>();
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const nl = text.indexOf("\n", start);
  const row = text.slice(from, nl === -1 ? text.length : nl);
  const before = text.slice(from, start);
  if ((before.split("**").length - 1) % 2 === 1) on.add("bold");
  if ((before.replaceAll("**", "").split("_").length - 1) % 2 === 1) on.add("italic");
  if (/^#{1,3}\s/.test(row)) on.add("heading");
  if (/^[-*]\s/.test(row)) on.add("bullets");
  if (/^\d+[.)]\s/.test(row)) on.add("numbered");
  if (/^>\s?/.test(row)) on.add("quote");
  if (linkAround(text, end)) on.add("link");
  return on;
}

/* ---------- Popup de edição ---------- */

const SAVE_DELAY_MS = 1000;
type SaveStatus = "salva" | "salvando" | "erro";

type ModalProps =
  | {
      note: PlayerNote;
      /** Nota de outra pessoa (ou o mestre lendo): só leitura. */
      readOnly: boolean;
      gm?: false;
      onSaved: (note: PlayerNote) => void;
      onClose: () => void;
    }
  | {
      /** Nota do próprio mestre: sem seletor de privacidade, com o selo "Nota do mestre". */
      note: Note;
      readOnly?: false;
      gm: true;
      onSaved: (note: Note) => void;
      onClose: () => void;
    };

const wordsOf = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;
const clock = (d: Date): string =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Menu "Compartilhada com o mestre / Privada" do topo do modal (prancha 41, seção 04). */
function PrivacyMenu({
  shared,
  onChange,
}: {
  shared: boolean;
  onChange: (shared: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const items = [
    {
      value: true,
      icon: "users" as const,
      label: "Compartilhada com o mestre",
      text: "O mestre pode ler. Só você edita.",
    },
    {
      value: false,
      icon: "lock" as const,
      label: "Privada",
      text: "Só você vê. O mestre nunca vê suas notas privadas.",
    },
  ];
  const current = items.find((i) => i.value === shared)!;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return (
    <div className="note-privacy-menu" ref={wrap}>
      <button
        type="button"
        className={`note-privacy-btn${shared ? " shared" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name={current.icon} size={16} />
        <span>{current.label}</span>
        <Icon name="chevd" size={16} />
      </button>
      {open && (
        <div className="note-privacy-list" role="menu" aria-label="Quem pode ler esta nota">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitemradio"
              aria-checked={item.value === shared}
              onClick={() => {
                setOpen(false);
                if (item.value !== shared) onChange(item.value);
              }}
            >
              <Icon name={item.icon} size={16} />
              <span className="note-privacy-text">
                <b>{item.label}</b>
                <span>{item.text}</span>
              </span>
              {item.value === shared && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Modal central de 760 px com o fundo desfocado (prancha 41). Escreve em Markdown, com a barra de
 * oito comandos que só insere as marcas; "Ver formatado" mostra o resultado. Salva sozinho 1 s
 * depois da última tecla.
 */
export function NoteModal(props: ModalProps) {
  const { note, onClose } = props;
  const gm = props.gm === true;
  const readOnly = props.readOnly === true;
  const confirm = useConfirm();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [shared, setShared] = useState("shared" in note ? note.shared : false);
  const [mode, setMode] = useState<"write" | "view">(readOnly ? "view" : "write");
  const [status, setStatus] = useState<SaveStatus>("salva");
  const [sel, setSel] = useState({ start: 0, end: 0 });
  const [failedAt, setFailedAt] = useState<Date | null>(null);
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inFlight = useRef(false);
  const again = useRef(false);
  const dirty = useRef(false);
  const latest = useRef({ title, body, shared });
  const onSavedRef = useRef(props.onSaved as (note: PlayerNote | Note) => void);
  useEffect(() => {
    onSavedRef.current = props.onSaved as (note: PlayerNote | Note) => void;
  });
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);
  // Sobe a cada edição das ferramentas: mover só o cursor (texto igual) também precisa reposicioná-lo.
  const [selectionTick, setSelectionTick] = useState(0);
  const opener = useRef<Element | null>(null);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    if (inFlight.current) {
      again.current = true;
      return;
    }
    const sent = latest.current;
    if (!sent.title.trim()) {
      setFailedAt((at) => at ?? new Date());
      return setStatus("erro");
    }
    inFlight.current = true;
    dirty.current = false;
    try {
      const saved = gm
        ? await api.updateNote(note.id, { title: sent.title, body: sent.body })
        : await api.updatePlayerNote(note.id, sent);
      onSavedRef.current(saved);
      setFailedAt(null);
      setStatus(dirty.current ? "salvando" : "salva");
    } catch {
      dirty.current = true;
      setFailedAt((at) => at ?? new Date());
      setStatus("erro");
    } finally {
      inFlight.current = false;
      if (again.current) {
        again.current = false;
        void save();
      }
    }
  }, [note.id, gm]);

  /** Muda o texto agora e salva depois de uma pausa; mudar a privacidade salva logo. */
  const change = useCallback(
    (next: Partial<typeof latest.current>, immediately = false) => {
      latest.current = { ...latest.current, ...next };
      dirty.current = true;
      setStatus("salvando");
      clearTimeout(timer.current);
      if (immediately) void save();
      else timer.current = setTimeout(() => void save(), SAVE_DELAY_MS);
    },
    [save],
  );

  const close = useCallback(async () => {
    await save();
    if (dirty.current && !readOnly) {
      // A última mudança não foi salva: pergunta antes de perder o texto.
      const leave = await confirm({
        title: "Fechar sem salvar?",
        message: `A última mudança não foi salva (falha de conexão). Se fechar agora, o que você escreveu depois das ${clock(failedAt ?? new Date())} se perde.`,
        confirmLabel: "Fechar sem salvar",
        cancelLabel: "Tentar de novo",
        danger: true,
      });
      if (!leave) {
        void save();
        return;
      }
    }
    onClose();
  }, [save, onClose, confirm, failedAt, readOnly]);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    opener.current = document.activeElement;
    return () => {
      clearTimeout(timer.current);
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, []);

  // Esc fecha; Tab fica dentro do popup.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (document.querySelector("[role=alertdialog]")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        void closeRef.current();
      } else if (e.key === "Tab") {
        const items = [
          ...(boxRef.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled):not([tabindex='-1']), input, textarea, [href], select",
          ) ?? []),
        ];
        if (items.length === 0) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (readOnly) return;
    // Nota recém-criada ("Nova nota"): o título já vem selecionado para trocar logo.
    const input = boxRef.current?.querySelector<HTMLInputElement>("input");
    input?.focus();
    input?.select();
  }, [readOnly]);

  useLayoutEffect(() => {
    const at = pendingSelection.current;
    if (!at || !area.current) return;
    pendingSelection.current = null;
    area.current.focus();
    area.current.setSelectionRange(at.start, at.end);
    setSel(at);
  }, [selectionTick]);

  function applyEdit(edit: { text: string; start: number; end: number }) {
    pendingSelection.current = { start: edit.start, end: edit.end };
    setSelectionTick((n) => n + 1);
    if (edit.text === body) return;
    setBody(edit.text);
    change({ body: edit.text });
  }

  const hasSelection = sel.start !== sel.end;
  const inLink = linkAround(body, sel.end) !== null;
  const linkEnabled = hasSelection || inLink;
  const active = activeFormats(body, sel.start, sel.end);

  function format(kind: NoteFormat) {
    const el = area.current;
    if (!el || readOnly || mode === "view") return;
    if (kind === "link") {
      const around = linkAround(body, el.selectionEnd);
      if (el.selectionStart === el.selectionEnd) {
        // Cursor dentro de um link: leva a seleção para o endereço, para trocar.
        if (around) applyEdit({ text: body, start: around.url, end: around.urlEnd });
        return;
      }
    }
    applyEdit(applyFormat(body, el.selectionStart, el.selectionEnd, kind));
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === "b" || key === "i" || key === "k") {
        e.preventDefault();
        if (key === "k" && !linkEnabled) return;
        format(key === "b" ? "bold" : key === "i" ? "italic" : "link");
      }
    } else if (mod && e.altKey && !e.shiftKey && e.code === "Digit1") {
      e.preventDefault();
      format("heading");
    } else if (mod && e.shiftKey && !e.altKey) {
      const map: Record<string, NoteFormat> = {
        Digit8: "bullets",
        Digit7: "numbered",
        Digit9: "quote",
      };
      const kind = map[e.code];
      if (kind) {
        e.preventDefault();
        format(kind);
      }
    } else if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const el = e.currentTarget;
      if (el.selectionStart !== el.selectionEnd || e.nativeEvent.isComposing) return;
      // "---" sozinho na linha + Enter vira linha divisória (com a linha em branco que o Markdown pede).
      const from = body.lastIndexOf("\n", el.selectionStart - 1) + 1;
      if (body.slice(from, el.selectionStart) === "---" && el.selectionStart === el.selectionEnd) {
        const prev = body.slice(0, from);
        if (prev === "" || prev.endsWith("\n\n")) {
          e.preventDefault();
          const out = `${body.slice(0, el.selectionStart)}\n${body.slice(el.selectionStart)}`;
          applyEdit({ text: out, start: el.selectionStart + 1, end: el.selectionStart + 1 });
          return;
        }
      }
      const edit = continueList(body, el.selectionStart);
      if (!edit) return;
      e.preventDefault();
      applyEdit(edit);
    }
  }

  const readSel = (el: HTMLTextAreaElement) =>
    setSel({ start: el.selectionStart, end: el.selectionEnd });

  /** Setas andam entre os botões da barra (um só entra na ordem do Tab). */
  const onToolbarKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const buttons = [
      ...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    buttons[(at + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length]!.focus();
  };

  const ownerName = "ownerName" in note ? note.ownerName : "";
  const privateNote = !gm && !readOnly && !shared;
  const stateLabel =
    status === "salva" ? "Salvo" : status === "salvando" ? "Salvando…" : "Não salvou";

  return createPortal(
    <div className="note-scrim" onMouseDown={(e) => e.target === e.currentTarget && void close()}>
      <div
        className={`note-modal${status === "erro" ? " error" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={boxRef}
      >
        <div className="note-modal-in">
          <div className="note-head">
            {readOnly ? (
              <div className="note-head-title">
                <h2 id={titleId} className="note-title-text">
                  {note.title}
                </h2>
                <span className="details">Escrita por {ownerName} · só leitura</span>
              </div>
            ) : (
              <div className="note-head-title">
                <label id={titleId} className="sr-only" htmlFor={`${titleId}-in`}>
                  Título da nota
                </label>
                <input
                  id={`${titleId}-in`}
                  className="note-title-input"
                  value={title}
                  maxLength={NOTE_TITLE_MAX_LENGTH}
                  placeholder="Nota sem título"
                  onChange={(e) => {
                    setTitle(e.target.value);
                    change({ title: e.target.value });
                  }}
                />
              </div>
            )}
            {gm && (
              <Badge tone="gm" icon="note">
                Nota do mestre
              </Badge>
            )}
            {!gm && !readOnly && (
              <PrivacyMenu
                shared={shared}
                onChange={(next) => {
                  setShared(next);
                  change({ shared: next }, true);
                }}
              />
            )}
            {!readOnly && (
              <span className={`note-state ${status}`} role="status">
                <Icon
                  name={status === "salva" ? "check" : status === "salvando" ? "refresh" : "alert"}
                  size={16}
                />
                <span className="note-state-text">{stateLabel}</span>
                {status === "erro" && (
                  <Button size="sm" variant="ghost" onClick={() => void save()}>
                    Tentar
                  </Button>
                )}
              </span>
            )}
            <kbd className="note-esc">Esc</kbd>
            <IconButton
              icon="x"
              label="Fechar a nota"
              variant="ghost"
              onClick={() => void close()}
            />
          </div>

          <div className="note-bar">
            <div
              className="note-tools"
              role="toolbar"
              aria-label="Formatar o texto"
              onKeyDown={onToolbarKey}
            >
              {TOOL_GROUPS.map((group, g) => (
                <span className="note-tool-group" key={g}>
                  {group.map((t) => {
                    const off =
                      readOnly || mode === "view" || (t.format === "link" && !linkEnabled);
                    return (
                      <button
                        key={t.format}
                        type="button"
                        className="note-tool"
                        aria-label={t.name}
                        aria-pressed={active.has(t.format)}
                        disabled={off}
                        title={`${t.name} (${t.keys})`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => format(t.format)}
                      >
                        <Icon name={t.icon} size={18} />
                      </button>
                    );
                  })}
                </span>
              ))}
            </div>
            {!readOnly && (
              <SegmentedFilter
                label="Modo da nota"
                size="sm"
                value={mode}
                options={[
                  { key: "write", label: "Escrever", icon: "note" },
                  { key: "view", label: "Ver formatado", icon: "eye" },
                ]}
                onChange={setMode}
              />
            )}
          </div>

          <div className="note-body">
            {mode === "view" ? (
              <div className="note-view">
                {body.trim() ? (
                  <Markdown source={body} hardBreaks />
                ) : (
                  <p className="details">Nada escrito ainda.</p>
                )}
              </div>
            ) : (
              <>
                <label className="sr-only" htmlFor={`${titleId}-body`}>
                  Texto da nota
                </label>
                <textarea
                  id={`${titleId}-body`}
                  ref={area}
                  className="note-area"
                  value={body}
                  maxLength={NOTE_BODY_MAX_LENGTH}
                  placeholder="Escreva aqui…"
                  onKeyDown={onKeyDown}
                  onKeyUp={(e) => readSel(e.currentTarget)}
                  onClick={(e) => readSel(e.currentTarget)}
                  onSelect={(e) => readSel(e.currentTarget)}
                  onChange={(e) => {
                    setBody(e.target.value);
                    readSel(e.target);
                    change({ body: e.target.value });
                  }}
                />
                {body === "" && (
                  <p className="note-tip details">
                    Dica: “# ” vira título, “- ” vira lista e “&gt; ” vira citação.
                  </p>
                )}
              </>
            )}
          </div>

          {privateNote && (
            <div className="note-private" role="note">
              <Icon name="lock" size={16} />
              Privada: o mestre nunca vê esta nota.
            </div>
          )}
          {!readOnly && (
            <div className="note-foot">
              <span className="details">Salva sozinha 1 s depois que você para de digitar.</span>
              <span className="mono details">
                {wordsOf(body)} {wordsOf(body) === 1 ? "palavra" : "palavras"}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Painéis ---------- */

function NoteRow({
  note,
  mine,
  onOpen,
  onRemove,
}: {
  note: PlayerNote;
  mine: boolean;
  onOpen: () => void;
  onRemove?: () => void;
}) {
  return (
    <li className="row">
      <span className="row-name">
        <button type="button" onClick={onOpen}>
          {note.title}
        </button>
        {mine ? (
          note.shared ? (
            <Badge tone="accent" icon="users">
              Compartilhada
            </Badge>
          ) : (
            <Badge icon="lock">Privada</Badge>
          )
        ) : (
          <Badge>{note.ownerName}</Badge>
        )}
      </span>
      {onRemove && (
        <MoreMenu
          label={`Mais ações de ${note.title}`}
          items={[{ label: "Apagar", icon: "trash", danger: true, onSelect: onRemove }]}
        />
      )}
    </li>
  );
}

/** Aba "Notas" do jogador: as próprias (privadas ou não) e as compartilhadas pelos outros. */
export function PlayerNotesPanel({ self }: { self: User }) {
  const confirm = useConfirm();
  const { notes, loaded, failed, refresh, upsert, remove } = usePlayerNotes();
  const [openId, setOpenId] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const mine = notes.filter((n) => n.ownerId === self.id);
  const others = notes.filter((n) => n.ownerId !== self.id);
  const open = notes.find((n) => n.id === openId);

  async function create() {
    setError(undefined);
    try {
      const note = await api.createPlayerNote({ title: "Nova nota" });
      upsert(note);
      setOpenId(note.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado");
    }
  }

  async function erase(note: PlayerNote) {
    const ok = await confirm({
      title: `Apagar "${note.title}"?`,
      message: note.shared
        ? "A nota some para você e para a mesa, para sempre."
        : "A nota some para sempre.",
      confirmLabel: "Apagar",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deletePlayerNote(note.id);
      remove(note.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado");
    }
  }

  return (
    <>
      <Panel title="Minhas notas" count={mine.length}>
        <p className="details">
          Cada nota nasce privada: só você vê, nem o mestre. Marque como compartilhada para a mesa
          ler.
        </p>
        <div className="actions">
          <Button variant="primary" icon="plus" onClick={() => void create()}>
            Nova nota
          </Button>
        </div>
        <ul className="list">
          {mine.map((n) => (
            <NoteRow
              key={n.id}
              note={n}
              mine
              onOpen={() => setOpenId(n.id)}
              onRemove={() => void erase(n)}
            />
          ))}
        </ul>
        {loaded && mine.length === 0 && <p className="details">Você ainda não escreveu nada.</p>}
        {failed && <ErrorText>Não consegui carregar as notas.</ErrorText>}
        {failed && (
          <div className="actions">
            <Button size="sm" icon="refresh" onClick={refresh}>
              Tentar de novo
            </Button>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </Panel>
      <Panel title="Compartilhadas pela mesa" count={others.length}>
        <ul className="list">
          {others.map((n) => (
            <NoteRow key={n.id} note={n} mine={false} onOpen={() => setOpenId(n.id)} />
          ))}
        </ul>
        {loaded && others.length === 0 && (
          <p className="details">Ninguém compartilhou nota ainda.</p>
        )}
      </Panel>
      {open && (
        <NoteModal
          key={open.id}
          note={open}
          readOnly={open.ownerId !== self.id}
          onSaved={upsert}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}

/** Mestre: só as notas que os jogadores compartilharam (as privadas nunca chegam aqui). */
export function SharedPlayerNotes() {
  const { notes, loaded } = usePlayerNotes();
  const [openId, setOpenId] = useState<number | null>(null);
  const open = notes.find((n) => n.id === openId);
  return (
    <>
      <Panel title="Notas dos jogadores" count={notes.length}>
        <p className="details">Só aparecem as que o jogador marcou como compartilhadas.</p>
        <ul className="list">
          {notes.map((n) => (
            <NoteRow key={n.id} note={n} mine={false} onOpen={() => setOpenId(n.id)} />
          ))}
        </ul>
        {loaded && notes.length === 0 && (
          <p className="details">Nenhum jogador compartilhou nota ainda.</p>
        )}
      </Panel>
      {open && (
        <NoteModal
          key={open.id}
          note={open}
          readOnly
          onSaved={() => undefined}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
