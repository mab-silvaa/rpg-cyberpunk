import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { SaveEntry } from "@vtt/shared";
import { ApiFailure, api } from "./api";
import { Icon } from "./icons";
import type { Backup } from "./TableBar";
import { useNarrowScreen } from "./useNarrow";
import { Alert, Badge, Button, Card, IconButton, SegmentedFilter } from "./ui";

/* Tela "Saves" do mestre e a tela do jogador durante a restauração (prancha 47). */

type Filter = "todos" | "manual" | "auto";
type Phase =
  | { kind: "idle" }
  | { kind: "confirm"; save: SaveEntry }
  | { kind: "restoring"; save: SaveEntry }
  | { kind: "done"; save: SaveEntry; at: string }
  | { kind: "error"; save: SaveEntry | null; message?: string };

/** O mestre recarrega a página depois de restaurar; este aviso sobrevive ao recarregamento. */
const DONE_KEY = "salandra.restored";
/** Quanto esperar o servidor voltar antes de desistir (ele reinicia em segundos). */
const WAIT_MS = 120_000;

const NAMES: Record<SaveEntry["origin"], string> = {
  manual: "Save manual",
  auto: "Save automático",
  "before-restore": "Antes de restaurar",
};

const two = (n: number): string => String(n).padStart(2, "0");
const hhmm = (d: Date): string => `${two(d.getHours())}:${two(d.getMinutes())}`;
const dayKey = (d: Date): string => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Hoje, Ontem ou a data curta ("22/11"). */
function dayLabel(d: Date, now = new Date()): string {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return "Hoje";
  if (dayKey(d) === dayKey(yesterday)) return "Ontem";
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}`;
}

const fullDate = (d: Date): string =>
  `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;

export function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 0.1) return `${mb.toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Agrupa por dia: Hoje, Ontem e "Mais antigos" (que mostram a data na hora). */
export function groupSaves(
  saves: SaveEntry[],
  now = new Date(),
): { label: string; items: SaveEntry[] }[] {
  const groups: { label: string; items: SaveEntry[] }[] = [];
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  for (const save of saves) {
    const d = new Date(save.at);
    const key = dayKey(d);
    const label =
      key === dayKey(now) ? "Hoje" : key === dayKey(yesterday) ? "Ontem" : "Mais antigos";
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(save);
    else groups.push({ label, items: [save] });
  }
  return groups;
}

/** "Hoje, 21:40" / "Ontem, 23:58" / "22/11, 23:45". */
function whenLabel(save: SaveEntry, now = new Date()): string {
  const d = new Date(save.at);
  return `${dayLabel(d, now)}, ${hhmm(d)}`;
}

const KindBadge = ({ save }: { save: SaveEntry }) =>
  save.kind === "manual" ? (
    <Badge tone="accent" icon="save">
      Manual
    </Badge>
  ) : (
    <Badge icon="restore">Automático</Badge>
  );

function SaveRow({
  save,
  mobile,
  disabled,
  onRestore,
}: {
  save: SaveEntry;
  mobile: boolean;
  disabled: boolean;
  onRestore: () => void;
}) {
  const d = new Date(save.at);
  const label = `Restaurar ${NAMES[save.origin]} de ${whenLabel(save)}`;
  return (
    <li className={`sv-row${save.kind === "manual" ? "" : " auto"}`}>
      <div className="sv-main">
        <div className="sv-name">
          <span className="sv-title">{NAMES[save.origin]}</span>
          <KindBadge save={save} />
        </div>
        <div className="sv-meta">
          <span className="sv-when">{whenLabel(save)}</span>
          {!mobile && <span className="sv-date">{fullDate(d)}</span>}
          {!mobile && <span className="sv-date">·</span>}
          <span className="sv-size">{formatSize(save.bytes)}</span>
        </div>
      </div>
      {mobile ? (
        <IconButton icon="restore" label={label} disabled={disabled} onClick={onRestore} />
      ) : (
        <Button size="sm" icon="restore" aria-label={label} disabled={disabled} onClick={onRestore}>
          Restaurar
        </Button>
      )}
    </li>
  );
}

function ConfirmDialog({
  save,
  onCancel,
  onConfirm,
}: {
  save: SaveEntry;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const d = new Date(save.at);
  useEffect(() => {
    // O foco começa em Cancelar: Enter nunca restaura sozinho.
    box.current?.querySelector<HTMLButtonElement>(".sv-dialog-actions button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onCancel]);
  return (
    <div className="sv-scrim">
      <div
        ref={box}
        className="sv-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <Card tone="turn" className="dialog">
          <div className="sv-dialog-body">
            <h2 id={titleId} className="sv-dialog-title amber">
              <Icon name="alert" size={22} />
              Restaurar o save de {dayLabel(d).toLowerCase()}, {hhmm(d)}?
            </h2>
            <div className="sv-warn">
              <p>
                <Icon name="users" size={18} />
                Todos os jogadores serão desconectados e precisarão entrar de novo pelo link.
              </p>
              <p>
                <Icon name="save" size={18} />O estado atual da mesa fica guardado como um save
                “Antes de restaurar”, então dá para voltar.
              </p>
            </div>
            <div className="sv-chosen">
              <strong>{NAMES[save.origin]}</strong>
              <KindBadge save={save} />
              <span>
                {fullDate(d)} · {formatSize(save.bytes)}
              </span>
            </div>
            <div className="sv-dialog-actions">
              <Button size="lg" onClick={onCancel}>
                Cancelar
              </Button>
              <Button variant="primary" size="lg" icon="restore" onClick={onConfirm}>
                Restaurar
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function RestoringDialog() {
  const titleId = useId();
  return (
    <div className="sv-scrim">
      <div className="sv-dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
        <Card className="dialog">
          <div className="sv-dialog-body">
            <h2 id={titleId} className="sv-dialog-title">
              <Icon name="refresh" size={22} />
              Restaurando…
            </h2>
            <div
              className="sv-progress"
              role="progressbar"
              aria-busy="true"
              aria-labelledby={titleId}
            >
              <span />
            </div>
            <p className="sv-dialog-text">
              Não feche esta aba. Os jogadores já foram desconectados.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

/** Lê o aviso "Mesa restaurada" deixado antes do recarregamento (vale por 5 minutos). */
export function takeRestoredNotice(): { save: SaveEntry; at: string } | null {
  try {
    const raw = sessionStorage.getItem(DONE_KEY);
    sessionStorage.removeItem(DONE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { save: SaveEntry; at: string };
    return Date.now() - Date.parse(parsed.at) < 5 * 60_000 ? parsed : null;
  } catch {
    return null;
  }
}

type Outcome =
  | { state: "done" }
  | { state: "login" }
  | { state: "error"; error?: string }
  | { state: "timeout"; error: string };

/** Espera o servidor reiniciar e contar como terminou. Erro de rede só quer dizer "ainda não voltou". */
async function waitForRestore(restoreId: string): Promise<Outcome> {
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      const status = await api.restoreStatus();
      if (status.restoreId !== restoreId || status.state === "restoring") continue;
      return status.state === "done" ? { state: "done" } : { state: "error", error: status.error };
    } catch (e) {
      // 401: a sessão não existe no save restaurado; a página recarrega e pede o login.
      if (e instanceof ApiFailure && e.status === 401) return { state: "login" };
    }
  }
  return {
    state: "timeout",
    error: "O app não voltou a tempo. Veja se o computador e o Docker estão rodando.",
  };
}

/** Popup "Saves" (prancha 47): lista, filtro, "Salvar agora" e restaurar com confirmação. */
export function SavesPopup({
  backup,
  restored,
  onClose,
  bare,
  onBusy,
}: {
  backup: Backup;
  /** Restauração que acabou de terminar (a página recarregou): mostra o aviso verde. */
  restored: { save: SaveEntry; at: string } | null;
  onClose: () => void;
  /** Dentro de um popup da mesa (prancha 44): o título, fechar e Esc ficam por conta do popup. */
  bare?: boolean;
  /** Confirmando ou restaurando: o popup não pode ser fechado agora. */
  onBusy?: (busy: boolean) => void;
}) {
  const mobile = useNarrowScreen();
  const [saves, setSaves] = useState<SaveEntry[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState<Filter>("todos");
  const [phase, setPhase] = useState<Phase>(
    restored ? { kind: "done", save: restored.save, at: restored.at } : { kind: "idle" },
  );
  const titleId = useId();

  // `tick` muda quando a lista precisa ser lida de novo.
  const [tick, setTick] = useState(0);
  const load = useCallback(() => {
    setLoadError(false);
    setTick((t) => t + 1);
  }, []);
  useEffect(() => {
    let alive = true;
    api.saves().then(
      (list) => alive && setSaves(list),
      () => alive && setLoadError(true),
    );
    return () => {
      alive = false;
    };
  }, [tick]);
  // "Salvar agora": o save novo entra na lista.
  const saveNow = async () => {
    await backup.save();
    load();
  };

  const busy = phase.kind === "restoring" || phase.kind === "confirm";
  useEffect(() => {
    onBusy?.(busy);
  }, [busy, onBusy]);
  useEffect(() => {
    if (bare) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busy, bare]);

  const counts = useMemo(
    () => ({
      todos: saves?.length ?? 0,
      manual: saves?.filter((s) => s.kind === "manual").length ?? 0,
      auto: saves?.filter((s) => s.kind === "auto").length ?? 0,
    }),
    [saves],
  );
  const shown = useMemo(
    () => (saves ?? []).filter((s) => filter === "todos" || s.kind === filter),
    [saves, filter],
  );
  const groups = useMemo(() => groupSaves(shown), [shown]);

  const confirmRestore = async (save: SaveEntry) => {
    setPhase({ kind: "restoring", save });
    try {
      const started = await api.restoreSave(save.id);
      const outcome = await waitForRestore(started.restoreId);
      if (outcome.state === "done" || outcome.state === "login") return finishRestore(save);
      setPhase({ kind: "error", save, message: outcome.error });
      if (outcome.state === "error") load();
    } catch (e) {
      // Recusada antes de começar (save quebrado, sem espaço, outra restauração): ninguém caiu.
      setPhase({ kind: "error", save, message: e instanceof Error ? e.message : undefined });
    }
  };

  const finishRestore = (save: SaveEntry) => {
    try {
      sessionStorage.setItem(DONE_KEY, JSON.stringify({ save, at: new Date().toISOString() }));
    } catch {
      /* sem armazenamento: recarrega sem o aviso */
    }
    // A mesa inteira (cena, fichas, notas) mudou: recarregar é o jeito de ver tudo atualizado.
    window.location.reload();
  };

  const saving = backup.state === "saving";
  const lockRows = saving || phase.kind === "restoring";
  const loading = saves === null && !loadError;
  const empty = saves !== null && saves.length === 0;

  const content = (
    <>
      <div className="sv-tools">
        <SegmentedFilter
          label="Tipo de save"
          size={mobile ? "md" : "sm"}
          value={filter}
          onChange={setFilter}
          disabled={loading || loadError}
          options={[
            {
              key: "todos",
              label: "Todos",
              count: loading || loadError ? undefined : counts.todos,
            },
            {
              key: "manual",
              label: "Manuais",
              count: loading || loadError ? undefined : counts.manual,
            },
            {
              key: "auto",
              label: mobile ? "Auto" : "Automáticos",
              count: loading || loadError ? undefined : counts.auto,
            },
          ]}
        />
        <span className="sv-grow" />
        <Button
          variant="primary"
          size={mobile ? "md" : "sm"}
          icon={saving ? "refresh" : "save"}
          disabled={saving || loading || phase.kind === "restoring"}
          onClick={() => void saveNow()}
        >
          Salvar agora
        </Button>
      </div>

      <div className="sv-body">
        {phase.kind === "done" && (
          <div className="sv-notice">
            <Alert tone="ok">
              <b className="toast-title">Mesa restaurada</b>
              <span className="toast-detail">
                {phase.save.origin === "before-restore"
                  ? "Save “Antes de restaurar”"
                  : NAMES[phase.save.origin]}{" "}
                ({dayLabel(new Date(phase.save.at)).toLowerCase()}, {hhmm(new Date(phase.save.at))}
                ). O estado anterior foi guardado como “Antes de restaurar”.
              </span>
            </Alert>
          </div>
        )}
        {phase.kind === "error" && (
          <div className="sv-notice">
            <Alert tone="danger">
              <b className="toast-title">Não foi possível restaurar</b>
              <span className="toast-detail">
                A mesa continua como estava. Os jogadores podem entrar de novo.
                {phase.message ? ` ${phase.message}` : ""}
              </span>
            </Alert>
          </div>
        )}
        {saving && (
          <div className="sv-saving" role="status">
            <Icon name="refresh" size={14} />
            Salvando agora…
          </div>
        )}

        {loading && (
          <ul className="sv-list" aria-busy="true" aria-label="Carregando os saves">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="sv-row skel" aria-hidden="true">
                <div className="sv-main">
                  <span className="sv-bar" style={{ width: i % 2 ? "34%" : "46%" }} />
                  <span className="sv-bar thin" style={{ width: "58%" }} />
                </div>
                <span className="sv-bar btn" />
              </li>
            ))}
          </ul>
        )}
        {loadError && (
          <div className="sv-notice">
            <Alert
              tone="danger"
              action={
                <Button size="sm" icon="refresh" onClick={load}>
                  Tentar de novo
                </Button>
              }
            >
              <b className="toast-title">Não foi possível carregar os saves.</b>
              <span className="toast-detail">Verifique a conexão. Nenhum save foi apagado.</span>
            </Alert>
          </div>
        )}
        {empty && (
          <div className="sv-empty">
            <Icon name="save" size={28} />
            <h3>Nenhum save ainda</h3>
            <p>
              Os automáticos aparecem aqui durante a sessão. Para guardar agora, use “Salvar agora”.
            </p>
            <Button variant="primary" icon="save" disabled={saving} onClick={() => void saveNow()}>
              Salvar agora
            </Button>
          </div>
        )}
        {saves && saves.length > 0 && shown.length === 0 && (
          <div className="sv-empty">
            <Icon name="save" size={28} />
            <h3>Nenhum save desse tipo</h3>
            <p>Troque o filtro para ver os outros saves.</p>
          </div>
        )}
        {groups.map((group) => (
          <section key={group.label} aria-label={group.label}>
            <h3 className="sv-group">{group.label}</h3>
            <ul className="sv-list">
              {group.items.map((save) => (
                <SaveRow
                  key={save.id}
                  save={save}
                  mobile={mobile}
                  disabled={lockRows}
                  onRestore={() => setPhase({ kind: "confirm", save })}
                />
              ))}
            </ul>
          </section>
        ))}
        {saves && saves.length > 0 && (
          <p className="sv-foot">
            Os automáticos são criados pelo app durante a sessão; os manuais são os do botão Salvar.
          </p>
        )}
      </div>

      {phase.kind === "confirm" && (
        <ConfirmDialog
          save={phase.save}
          onCancel={() => setPhase({ kind: "idle" })}
          onConfirm={() => void confirmRestore(phase.save)}
        />
      )}
      {phase.kind === "restoring" && <RestoringDialog />}
    </>
  );

  if (bare) {
    return (
      <div
        className="sv-frame bare"
        onKeyDown={(e) => {
          // Confirmando ou restaurando, Esc não fecha nada.
          if (busy && e.key === "Escape") e.stopPropagation();
        }}
      >
        {content}
      </div>
    );
  }
  return (
    <div className="sv-overlay">
      <div className="sv-frame" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="sv-head">
          <h2 id={titleId} className="sv-head-title">
            Saves
          </h2>
          {saves && saves.length > 0 && <Badge>{saves.length}</Badge>}
          <span className="sv-grow" />
          <IconButton
            icon="x"
            label="Fechar"
            variant="ghost"
            size="sm"
            disabled={phase.kind === "restoring"}
            onClick={onClose}
          />
        </div>
        {content}
      </div>
    </div>
  );
}

/** Tela do jogador enquanto o mestre restaura um save: tenta entrar de novo a cada 5 s. */
export function PlayerRestoring() {
  const [seconds, setSeconds] = useState(5);
  const [trying, setTrying] = useState(false);
  const busy = useRef(false);
  const left = useRef(5);

  const tryNow = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setTrying(true);
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      // Voltou: recarrega e a entrada (ou a mesa, se a sessão ainda vale) aparece.
      if (res.ok) return window.location.reload();
    } catch {
      /* ainda reiniciando */
    }
    busy.current = false;
    left.current = 5;
    setTrying(false);
    setSeconds(5);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (busy.current) return;
      left.current -= 1;
      setSeconds(left.current);
      if (left.current <= 0) void tryNow();
    }, 1000);
    return () => clearInterval(timer);
  }, [tryNow]);

  return (
    <div
      className="sv-player"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="sv-player-title"
    >
      <Icon name="restore" size={30} />
      <h1 id="sv-player-title">O mestre está restaurando a mesa</h1>
      <p>Você foi desconectado. A página tenta entrar de novo sozinha.</p>
      <p className="sv-retry" role="status">
        <Icon name="refresh" size={14} />
        {trying ? "Reconectando…" : `Reconectando em ${seconds} s…`}
      </p>
      <Button onClick={() => void tryNow()} disabled={trying}>
        Entrar agora
      </Button>
    </div>
  );
}
