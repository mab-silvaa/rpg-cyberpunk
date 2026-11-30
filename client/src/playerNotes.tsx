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
  type NoteFormat,
  type PlayerNote,
  type User,
} from "@vtt/shared";
import { api } from "./api";
import { Markdown } from "./Markdown";
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Field,
  IconButton,
  MoreMenu,
  Panel,
  SegmentedFilter,
  TextField,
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

/* ---------- Ferramentas de texto ---------- */

interface Tool {
  format: NoteFormat;
  label: string;
  /** Texto curto do botão (as peças de ícone do sistema não têm negrito, itálico etc.). */
  text?: string;
  icon?: "list" | "link";
}

const TOOLS: Tool[] = [
  { format: "bold", label: "Negrito (Ctrl+B)", text: "B" },
  { format: "italic", label: "Itálico (Ctrl+I)", text: "I" },
  { format: "heading", label: "Título", text: "Título" },
  { format: "subheading", label: "Subtítulo", text: "Sub" },
  { format: "bullets", label: "Lista com marcadores", icon: "list" },
  { format: "numbered", label: "Lista numerada", text: "1." },
  { format: "quote", label: "Citação", text: "“ ”" },
  { format: "link", label: "Link", icon: "link" },
];

/* ---------- Popup de edição ---------- */

const SAVE_DELAY_MS = 800;
type SaveStatus = "salva" | "salvando" | "erro";

interface ModalProps {
  note: PlayerNote;
  /** Nota de outra pessoa (ou o mestre lendo): só leitura. */
  readOnly: boolean;
  onSaved: (note: PlayerNote) => void;
  onClose: () => void;
}

/**
 * Popup grande, centralizado, com o fundo desfocado. Escreve em Markdown com uma barra de
 * ferramentas que só insere as marcas; "Ver formatado" mostra o resultado. Salva sozinho.
 */
export function NoteModal({ note, readOnly, onSaved, onClose }: ModalProps) {
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [shared, setShared] = useState(note.shared);
  const [mode, setMode] = useState<"write" | "view">(readOnly ? "view" : "write");
  const [status, setStatus] = useState<SaveStatus>("salva");
  const [error, setError] = useState<string>();
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inFlight = useRef(false);
  const again = useRef(false);
  const dirty = useRef(false);
  const latest = useRef({ title, body, shared });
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
      setError("Dê um título à nota");
      return setStatus("erro");
    }
    inFlight.current = true;
    dirty.current = false;
    try {
      onSaved(await api.updatePlayerNote(note.id, sent));
      setError(undefined);
      setStatus(dirty.current ? "salvando" : "salva");
    } catch (e) {
      dirty.current = true;
      setError(e instanceof Error ? e.message : "Não consegui salvar");
      setStatus("erro");
    } finally {
      inFlight.current = false;
      if (again.current) {
        again.current = false;
        void save();
      }
    }
  }, [note.id, onSaved]);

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
    onClose();
  }, [save, onClose]);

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
      if (e.key === "Escape") {
        e.preventDefault();
        void close();
      } else if (e.key === "Tab") {
        const items = [
          ...(boxRef.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled), input, textarea, [href], select",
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
  }, [close]);

  useEffect(() => {
    if (readOnly) return;
    // Nota recém-criada ("Nova nota"): o título já vem selecionado para trocar logo.
    const input = boxRef.current?.querySelector<HTMLInputElement>("input");
    input?.focus();
    input?.select();
  }, [readOnly]);

  useLayoutEffect(() => {
    const sel = pendingSelection.current;
    if (!sel || !area.current) return;
    pendingSelection.current = null;
    area.current.focus();
    area.current.setSelectionRange(sel.start, sel.end);
  }, [selectionTick]);

  function format(kind: NoteFormat) {
    const el = area.current;
    if (!el || readOnly) return;
    const edit = applyFormat(body, el.selectionStart, el.selectionEnd, kind);
    applyEdit(edit);
  }

  function applyEdit(edit: { text: string; start: number; end: number }) {
    pendingSelection.current = { start: edit.start, end: edit.end };
    setSelectionTick((n) => n + 1);
    if (edit.text === body) return;
    setBody(edit.text);
    change({ body: edit.text });
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === "b" || key === "i") {
        e.preventDefault();
        format(key === "b" ? "bold" : "italic");
      }
    } else if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const el = e.currentTarget;
      if (el.selectionStart !== el.selectionEnd || e.nativeEvent.isComposing) return;
      const edit = continueList(body, el.selectionStart);
      if (!edit) return;
      e.preventDefault();
      applyEdit(edit);
    }
  }

  return createPortal(
    <div className="note-scrim" onMouseDown={(e) => e.target === e.currentTarget && void close()}>
      <div
        className="note-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={boxRef}
      >
        <Card className="note-modal-card">
          <div className="note-modal-in">
            <div className="note-head">
              {readOnly ? (
                <div className="note-head-title">
                  <h2 id={titleId} className="note-title-text">
                    {note.title}
                  </h2>
                  <span className="details">Escrita por {note.ownerName} · só leitura</span>
                </div>
              ) : (
                <div className="note-head-title">
                  <span id={titleId} className="sr-only">
                    Nota: {title || "sem título"}
                  </span>
                  <TextField
                    label="Título da nota"
                    value={title}
                    maxLength={NOTE_TITLE_MAX_LENGTH}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      change({ title: e.target.value });
                    }}
                  />
                </div>
              )}
              <IconButton
                icon="x"
                label="Fechar a nota"
                variant="ghost"
                onClick={() => void close()}
              />
            </div>

            {!readOnly && (
              <div className="note-privacy">
                <SegmentedFilter
                  label="Quem pode ler esta nota"
                  value={shared ? "shared" : "private"}
                  options={[
                    { key: "private", label: "Privada", icon: "lock" },
                    { key: "shared", label: "Compartilhada", icon: "users" },
                  ]}
                  onChange={(key) => {
                    setShared(key === "shared");
                    change({ shared: key === "shared" }, true);
                  }}
                />
                <span className="details" role="status">
                  {shared
                    ? "Todos os jogadores e o mestre leem. Só você edita."
                    : "Só você vê. Nem o mestre."}
                </span>
              </div>
            )}

            <div className="note-bar">
              {!readOnly && (
                <div className="note-tools" role="toolbar" aria-label="Formatar o texto">
                  {TOOLS.map((t) => (
                    <Button
                      key={t.format}
                      size="sm"
                      variant="ghost"
                      icon={t.icon}
                      title={t.label}
                      aria-label={t.label}
                      disabled={mode === "view"}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => format(t.format)}
                    >
                      {t.text}
                    </Button>
                  ))}
                </div>
              )}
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
                  {(readOnly ? note.body : body).trim() ? (
                    <Markdown source={readOnly ? note.body : body} hardBreaks />
                  ) : (
                    <p className="details">Nota vazia.</p>
                  )}
                </div>
              ) : (
                <Field label="Texto da nota">
                  <textarea
                    ref={area}
                    className="note-area"
                    value={body}
                    maxLength={NOTE_BODY_MAX_LENGTH}
                    placeholder="Escreva aqui. Use a barra acima para negrito, listas e títulos."
                    onKeyDown={onKeyDown}
                    onChange={(e) => {
                      setBody(e.target.value);
                      change({ body: e.target.value });
                    }}
                  />
                </Field>
              )}
            </div>

            {!readOnly && (
              <div className="note-foot">
                <span role="status">
                  {status === "salva" ? (
                    <Badge tone="ok" icon="check">
                      Salva
                    </Badge>
                  ) : status === "salvando" ? (
                    <Badge tone="accent" icon="refresh">
                      Salvando...
                    </Badge>
                  ) : (
                    <Badge tone="danger" icon="alert">
                      Não salvou
                    </Badge>
                  )}
                </span>
                <span className="mono details">
                  {body.length}/{NOTE_BODY_MAX_LENGTH}
                </span>
              </div>
            )}
            <ErrorText>{error}</ErrorText>
          </div>
        </Card>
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
