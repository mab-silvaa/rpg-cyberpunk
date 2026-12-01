import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiFailure, api } from "./api";
import { Icon } from "./icons";
import { Alert, Badge, Button, IconButton, type ToastOptions } from "./ui";

/* Peças da barra de cima da mesa: pranchas 37 (jogadores movem tokens) e 39 (Salvar, Ver como
   jogador, Esconder mapa). */

/* ---------- Jogadores movem tokens (prancha 37) ---------- */

export type MoveState = "idle" | "saving" | "error";

/** O ajuste "Jogadores movem tokens", como o mestre o usa. */
export interface PlayersMove {
  /** Valor que o servidor confirmou (o interruptor só muda depois da resposta). */
  allowed: boolean;
  state: MoveState;
  set: (next: boolean) => void;
  retry: () => void;
}

export function usePlayersMoveControl(allowed: boolean, apply: (next: boolean) => void) {
  const [state, setState] = useState<MoveState>("idle");
  const wanted = useRef(allowed);
  const set = useCallback(
    (next: boolean) => {
      wanted.current = next;
      setState("saving");
      api.setPlayersMove(next).then(
        (reply) => {
          apply(reply.allowed);
          setState("idle");
        },
        () => setState("error"),
      );
    },
    [apply],
  );
  const retry = useCallback(() => set(wanted.current), [set]);
  return { allowed, state, set, retry } satisfies PlayersMove;
}

const MOVE_HINT_OFF = "Os jogadores não podem mover os tokens. Clique para liberar.";

/**
 * Interruptor da barra do mestre: "Jogadores movem" (ligado), "Tokens travados" (âmbar, cadeado),
 * "Salvando…" ou "Não salvou" com "Tentar". Espaço e Enter alternam.
 */
export function MoveSwitchBar({ move }: { move: PlayersMove }) {
  const { allowed, state } = move;
  const saving = state === "saving";
  const error = state === "error";
  const label = saving
    ? "Salvando…"
    : error
      ? "Não salvou"
      : allowed
        ? "Jogadores movem"
        : "Tokens travados";
  return (
    <span className={`move-chip${allowed ? "" : " locked"}${error ? " error" : ""}`}>
      <button
        type="button"
        role="switch"
        aria-checked={allowed}
        aria-label={`Jogadores movem tokens, ${allowed ? "ligado" : "desligado"}`}
        title={
          allowed ? "Os jogadores movem os próprios tokens. Clique para travar." : MOVE_HINT_OFF
        }
        disabled={saving}
        onClick={() => move.set(!allowed)}
      >
        <Icon name={saving ? "refresh" : allowed ? "move" : "lock"} size={16} />
        <span className="move-label">{label}</span>
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
      </button>
      {error && (
        <Button size="sm" variant="ghost" onClick={move.retry}>
          Tentar
        </Button>
      )}
    </span>
  );
}

/* ---------- Visão automática (prancha 46) ---------- */

/** O ajuste "Visão automática da névoa", como o mestre o usa. */
export interface AutoVision {
  /** Valor que o servidor confirmou (o interruptor só muda depois da resposta). */
  enabled: boolean;
  state: MoveState;
  set: (next: boolean) => void;
  retry: () => void;
}

export function useAutoVisionControl(enabled: boolean, apply: (next: boolean) => void) {
  const [state, setState] = useState<MoveState>("idle");
  const wanted = useRef(enabled);
  const set = useCallback(
    (next: boolean) => {
      wanted.current = next;
      setState("saving");
      api.setAutoVision(next).then(
        (reply) => {
          apply(reply.enabled);
          setState("idle");
        },
        () => setState("error"),
      );
    },
    [apply],
  );
  const retry = useCallback(() => set(wanted.current), [set]);
  return { enabled, state, set, retry } satisfies AutoVision;
}

/**
 * Interruptor "Visão automática" da barra do mestre, ao lado de "Jogadores movem". Desligado, vale a
 * névoa manual. Espaço e Enter alternam.
 */
export function AutoVisionSwitchBar({ vision }: { vision: AutoVision }) {
  const { enabled, state } = vision;
  const saving = state === "saving";
  const error = state === "error";
  const label = saving ? "Salvando…" : error ? "Não salvou" : "Visão automática";
  return (
    <span className={`move-chip${error ? " error" : enabled ? "" : " off"}`}>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={`Visão automática da névoa, ${enabled ? "ligada" : "desligada"}`}
        title={
          enabled
            ? "A névoa dos jogadores abre em volta de cada token com visão. Clique para voltar à névoa manual."
            : "Liga a névoa que abre em volta de cada token com visão. Desligada, vale a névoa manual."
        }
        disabled={saving}
        onClick={() => vision.set(!enabled)}
      >
        <Icon name={saving ? "refresh" : "fog"} size={16} />
        <span className="bar-label">{label}</span>
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
      </button>
      {error && (
        <Button size="sm" variant="ghost" onClick={vision.retry}>
          Tentar
        </Button>
      )}
    </span>
  );
}

/** O mesmo ajuste com a explicação completa (aba Cena do mestre). */
export function MoveSwitchRow({ move }: { move: PlayersMove }) {
  const { allowed, state } = move;
  const saving = state === "saving";
  return (
    <div className="switch-row">
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={allowed}
        disabled={saving}
        onClick={() => move.set(!allowed)}
      >
        <span className="switch-label">
          Jogadores movem os próprios tokens
          {saving && <span className="details"> · Salvando…</span>}
        </span>
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
      </button>
      <p className="details">
        {allowed
          ? "Ligado: cada jogador arrasta o próprio token. Vale para a mesa toda, em todas as cenas."
          : "Desligado, só o mestre move tokens no mapa. Útil em cenas de corte, emboscada ou para pausar o combate."}
      </p>
      {state === "error" && (
        <Alert
          tone="danger"
          action={
            <Button size="sm" variant="ghost" onClick={move.retry}>
              Tentar
            </Button>
          }
        >
          Não salvou. O ajuste continua como estava.
        </Alert>
      )}
    </div>
  );
}

/** Faixa âmbar do jogador, embaixo da barra, enquanto o mestre trava os tokens. */
export function LockStrip({ children }: { children?: ReactNode }) {
  return (
    <div className="lock-strip" role="status">
      <Icon name="lock" size={16} />
      <span>{children ?? "O mestre travou os tokens. Você não pode mover o seu agora."}</span>
    </div>
  );
}

/* ---------- Salvar (prancha 39) ---------- */

export type SaveState = "idle" | "saving" | "saved" | "error";
const DISMISS_KEY = "salandra.backupDismissed";
const today = (): string => new Date().toISOString().slice(0, 10);
/** Há quantos dias foi o último backup (null = nunca). */
const ageOf = (at: string | null): { days: number | null } => ({
  days: at ? Math.floor((Date.now() - Date.parse(at)) / (24 * 60 * 60 * 1000)) : null,
});

/** O "Salvar" do mestre: estado do botão, aviso de backup antigo e o atalho Ctrl+S. */
export function useSave(show: (toast: ToastOptions) => void, active: boolean) {
  const [state, setState] = useState<SaveState>("idle");
  // undefined = ainda não sabemos; days null = nunca houve backup.
  const [age, setAge] = useState<{ days: number | null } | undefined>(undefined);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === today();
    } catch {
      return false;
    }
  });
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!active) return;
    void api.backupStatus().then(
      (s) => setAge(ageOf(s.lastBackupAt)),
      () => undefined,
    );
  }, [active]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const save = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    clearTimeout(timer.current);
    setState("saving");
    try {
      const saved = await api.saveBackup();
      setAge(ageOf(saved.at));
      setState("saved");
      show({
        title: "Mesa salva",
        detail: `Backup ${saved.file} na pasta de backups.`,
        ms: 5000,
      });
      timer.current = setTimeout(() => setState("idle"), 3000);
    } catch (err) {
      setState("error");
      // O servidor diz a causa (sem permissão, disco cheio); sem resposta dele, a dica genérica.
      show({
        tone: "danger",
        title: "Não foi possível salvar a mesa",
        detail:
          err instanceof ApiFailure && err.status === 500
            ? `Nada foi perdido. ${err.message}`
            : "Nada foi perdido. Tente de novo ou verifique o espaço no computador.",
        ms: null,
      });
    } finally {
      busy.current = false;
    }
  }, [show]);

  // Ctrl+S (⌘+S no Mac) salva a mesa em vez de abrir "Salvar página".
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, save]);

  const days = age?.days ?? null;
  const stale = age !== undefined && (days === null || days >= 7);
  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, today());
    } catch {
      /* sem armazenamento: o aviso volta na próxima visita */
    }
  }, []);
  return { state, save, stale, days, bannerOpen: stale && !dismissed, dismiss };
}

export type Backup = ReturnType<typeof useSave>;

/** Botão "Salvar": repouso, salvando, salvo (3 s), erro com "Tentar" e o ponto âmbar de atrasado. */
export function SaveButton({ backup }: { backup: Backup }) {
  const { state } = backup;
  const label =
    state === "saving"
      ? "Salvando…"
      : state === "saved"
        ? "Salvo"
        : state === "error"
          ? "Não salvou"
          : "Salvar";
  return (
    <span className="save-wrap">
      <Button
        variant={state === "error" ? "danger" : "ghost"}
        size="sm"
        icon={state === "saving" ? "refresh" : state === "saved" ? "check" : "save"}
        disabled={state === "saving"}
        title="Salvar a mesa (Ctrl+S)"
        aria-label={label === "Salvar" ? "Salvar a mesa" : label}
        onClick={() => void backup.save()}
      >
        <span className="bar-label">{state === "error" ? "Tentar" : label}</span>
      </Button>
      {state === "idle" && backup.stale && <span className="save-dot" aria-hidden="true" />}
    </span>
  );
}

/** Aviso âmbar embaixo da barra: mais de 7 dias sem backup. "Dispensar" some até o dia seguinte. */
export function BackupBanner({ backup }: { backup: Backup }) {
  if (!backup.bannerOpen) return null;
  return (
    <div className="bar-banner">
      <Alert
        tone="warn"
        icon="alert"
        action={
          <>
            <Button size="sm" variant="primary" icon="save" onClick={() => void backup.save()}>
              Salvar agora
            </Button>
            <IconButton
              icon="x"
              label="Dispensar até amanhã"
              variant="ghost"
              size="sm"
              onClick={backup.dismiss}
            />
          </>
        }
      >
        <b className="toast-title">
          {backup.days === null
            ? "Você ainda não fez nenhum backup."
            : `Último backup há ${backup.days} dias.`}
        </b>
        <span className="toast-detail">Salve a mesa para não perder o que mudou.</span>
      </Alert>
    </div>
  );
}

/* ---------- Ver como jogador e Esconder mapa (prancha 39) ---------- */

/** Faixa no topo do mapa da prévia "Ver como jogador". */
export function PlayerViewStrip({ onExit }: { onExit: () => void }) {
  return (
    <div className="view-strip" role="status">
      <Icon name="eye" size={18} />
      <span className="view-strip-text">
        <b>Visão do jogador</b>
        <span>Você vê o que os jogadores veem: névoa fechada e sem tokens ocultos.</span>
      </span>
      <Button size="sm" onClick={onExit}>
        Visão do mestre
      </Button>
    </div>
  );
}

/** Aviso sobre o mapa do mestre enquanto o mapa está escondido dos jogadores. */
export function HiddenMapNotice({ onShow }: { onShow: () => void }) {
  return (
    <div className="hidden-notice" role="status">
      <Icon name="eyeoff" size={18} color="var(--gm)" />
      <span>Os jogadores não veem o mapa. Mexa à vontade.</span>
      <Button size="sm" variant="gm" icon="eye" onClick={onShow}>
        Mostrar mapa
      </Button>
    </div>
  );
}

/** Selo "Mapa escondido" / "Visão do jogador" da barra. */
export function BarBadges({ hidden, playerView }: { hidden: boolean; playerView: boolean }) {
  return (
    <>
      {hidden && (
        <Badge tone="gm" icon="eyeoff">
          Mapa escondido
        </Badge>
      )}
      {playerView && (
        <Badge tone="accent" icon="eye">
          Visão do jogador
        </Badge>
      )}
    </>
  );
}
