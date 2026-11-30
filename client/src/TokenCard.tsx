import { useEffect, useRef, useState } from "react";
import {
  initials,
  TOKEN_NOTE_MAX_LENGTH,
  tokenShapeOf,
  type TokenCondition,
  type TokenShapeKind,
  type TokenView,
} from "@vtt/shared";
import { Vital } from "./CharacterSheet";
import { Icon } from "./icons";
import { Badge, Button, Card, IconButton, MoreMenu, useConfirm, type MenuItem } from "./ui";

const CONDITION_LABEL: Record<TokenCondition, string> = {
  standing: "Em pé",
  hurt: "Ferido",
  down: "Caído",
};

/**
 * Nota do mestre (prancha 30, seção 02): bloco com faixa magenta e selo "Só mestre". Vazia mostra só
 * "Adicionar nota"; com texto, itálico com "Editar"; editando, campo com contador até 200,
 * Salvar e Cancelar (Ctrl+Enter salva). O jogador nunca recebe este bloco.
 */
function GmNote({ value, onSave }: { value: string; onSave: (text: string) => Promise<void> }) {
  const confirm = useConfirm();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);
  // "Ver tudo" só aparece quando o texto passa de três linhas.
  useEffect(() => {
    const el = textRef.current;
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1);
  }, [value, draft, open]);

  const save = async () => {
    if (draft === null) return;
    setSaving(true);
    setError(false);
    try {
      await onSave(draft.trim());
      setDraft(null);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };
  const cancel = async () => {
    if (draft !== null && draft.trim() !== value.trim()) {
      const ok = await confirm({
        title: "Descartar a nota?",
        message: "O texto que você escreveu não foi salvo.",
        confirmLabel: "Descartar",
      });
      if (!ok) return;
    }
    setError(false);
    setDraft(null);
  };
  const count = draft?.length ?? 0;
  const tone = count >= TOKEN_NOTE_MAX_LENGTH ? "full" : count >= 180 ? "near" : "";
  return (
    <div className={`gm-note${error ? " error" : ""}`}>
      <div className="gm-note-head">
        <Icon name="note" size={14} />
        <span className="gm-note-title">Nota do mestre</span>
        <span className="grow" />
        <Badge tone="gm" icon="eyeoff">
          Só mestre
        </Badge>
      </div>
      {draft !== null ? (
        <>
          <textarea
            className="gm-note-input"
            aria-label="Nota do mestre"
            rows={3}
            autoFocus
            maxLength={TOKEN_NOTE_MAX_LENGTH}
            value={draft}
            disabled={saving}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void save();
              if (e.key === "Escape") {
                e.stopPropagation();
                void cancel();
              }
            }}
          />
          <div className="gm-note-meta">
            <span className="details">Ctrl+Enter salva · Esc cancela</span>
            <span className={`mono gm-note-count ${tone}`} aria-live="polite">
              {count}/{TOKEN_NOTE_MAX_LENGTH}
            </span>
          </div>
          {error && (
            <span className="field-msg" role="alert">
              <Icon name="alert" size={14} />
              Não salvou. O texto continua aqui.
            </span>
          )}
          <div className="gm-note-foot">
            <span className="grow" />
            {saving ? (
              <span className="details">Salvando…</span>
            ) : (
              <>
                <Button size="sm" variant="ghost" onClick={() => void cancel()}>
                  Cancelar
                </Button>
                <Button size="sm" variant="primary" onClick={() => void save()}>
                  {error ? "Tentar" : "Salvar"}
                </Button>
              </>
            )}
          </div>
        </>
      ) : value ? (
        <>
          <p ref={textRef} className={`gm-note-text${open ? " open" : ""}`}>
            {value}
          </p>
          <div className="gm-note-foot">
            <span className="grow" />
            {(long || open) && (
              <Button
                size="sm"
                variant="ghost"
                icon={open ? "chevu" : "chevd"}
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
              >
                {open ? "Ver menos" : "Ver tudo"}
              </Button>
            )}
            <Button size="sm" variant="ghost" icon="note" onClick={() => setDraft(value)}>
              Editar
            </Button>
          </div>
        </>
      ) : (
        <div className="gm-note-foot">
          <Button size="sm" variant="ghost" icon="plus" onClick={() => setDraft("")}>
            Adicionar nota
          </Button>
        </div>
      )}
    </div>
  );
}

/** Pontos da forma na miniatura de 48 px (raio 15 em volta de 24, 24); o círculo não tem pontos. */
function thumbPoints(shape: TokenShapeKind): string | null {
  const at = (pts: number[]): string => {
    const out: string[] = [];
    for (let i = 0; i < pts.length; i += 2) {
      out.push(`${(24 + pts[i]!).toFixed(1)},${(24 + pts[i + 1]!).toFixed(1)}`);
    }
    return out.join(" ");
  };
  switch (shape) {
    case "hexagon":
      return at(
        Array.from({ length: 6 }, (_, i) => {
          const a = Math.PI / 6 + (i * Math.PI) / 3;
          return [15 * Math.cos(a), 15 * Math.sin(a)];
        }).flat(),
      );
    case "square":
      return at([-13.5, -13.5, 13.5, -13.5, 13.5, 13.5, -13.5, 13.5]);
    case "diamond":
      return at([0, -16.8, 16.8, 0, 0, 16.8, -16.8, 0]);
    case "triangle":
      return at([0, -17.9, 16.9, 11.3, -16.9, 11.3]);
    default:
      return null;
  }
}

/** Pontos de um anel que acompanha o contorno, a 1,3 vez o tamanho da forma (cabe no quadro de 48). */
function ringPoints(shape: TokenShapeKind): string | null {
  const points = thumbPoints(shape);
  if (!points) return null;
  return points
    .split(" ")
    .map((pair) => {
      const [x, y] = pair.split(",").map(Number) as [number, number];
      return `${(24 + (x - 24) * 1.3).toFixed(1)},${(24 + (y - 24) * 1.3).toFixed(1)}`;
    })
    .join(" ");
}

/**
 * Miniatura do token na forma dele (prancha 40), com o anel hostil na mesma forma e o X de
 * derrotado. A foto de 96 px do cartão usa o mesmo recorte; no losango e no triângulo ela perde
 * as pontas.
 */
export function Thumb({ token, size = 48 }: { token: TokenView; size?: number }) {
  const [broken, setBroken] = useState(false);
  const shape = tokenShapeOf(token);
  const fill = token.defeated ? "var(--surface-3)" : token.color;
  const polygon = thumbPoints(shape);
  if (token.imageUrl && !broken) {
    return (
      <span
        className={`token-photo ${shape} ${token.defeated ? "defeated" : ""}`}
        style={{ width: size, height: size }}
      >
        <img src={token.imageUrl} alt="" onError={() => setBroken(true)} />
      </span>
    );
  }
  const ring = ringPoints(shape);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      style={{ flex: "none", overflow: "visible" }}
    >
      {token.hostile &&
        (ring ? (
          <polygon
            points={ring}
            fill="none"
            stroke={token.defeated ? "var(--text-dim)" : "var(--danger)"}
            strokeWidth={2}
            strokeDasharray={token.defeated ? "4 3" : undefined}
          />
        ) : (
          <circle
            cx={24}
            cy={24}
            r={21}
            fill="none"
            stroke={token.defeated ? "var(--text-dim)" : "var(--danger)"}
            strokeWidth={2}
            strokeDasharray={token.defeated ? "4 3" : undefined}
          />
        ))}
      {polygon ? (
        <polygon points={polygon} fill={fill} stroke="var(--bg)" strokeWidth={2} />
      ) : (
        <circle cx={24} cy={24} r={15} fill={fill} stroke="var(--bg)" strokeWidth={2} />
      )}
      {token.defeated ? (
        <path
          d="M18 18l12 12M30 18L18 30"
          stroke="var(--text-dim)"
          strokeWidth={2}
          strokeLinecap="round"
        />
      ) : (
        <text
          x={24}
          y={24}
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="Chakra Petch, sans-serif"
          fontWeight={700}
          fontSize={13}
          fill="var(--bg)"
        >
          {initials(token.name)}
        </text>
      )}
    </svg>
  );
}

/**
 * Cartão rápido do token no celular (prancha 15, visão do jogador). Mostra só o que o papel de
 * quem toca pode ver: o dono vê os números e abre a ficha; os outros veem o estado em palavras;
 * token hostil mostra "Hostil" sem números; derrotado só informa.
 */
export function TokenCard({
  token,
  selfId,
  onOpenSheet,
  onCenter,
  onClose,
  popover = false,
  isGm = false,
  moreItems,
  onSaveNote,
  actionError,
}: {
  token: TokenView;
  selfId: number;
  /** Abre a ficha (celular: "Abrir ficha"; PC: "Ver ficha", só do dono). */
  onOpenSheet: () => void;
  /** PC: leva o mapa até o token. */
  onCenter?: () => void;
  onClose: () => void;
  /** PC: cartão solto sobre o mapa, ancorado no token (sem a alça de arrastar nem o botão de ficha). */
  popover?: boolean;
  /** Mestre: vê os números de todos e abre qualquer ficha. */
  isGm?: boolean;
  /** Itens do botão "Mais" (prancha 30). Sem itens, o botão não aparece. */
  moreItems?: MenuItem[];
  /** Mestre: nota do token de NPC com ficha. */
  onSaveNote?: (text: string) => Promise<void>;
  /** Erro de uma ação do menu "Mais" (faixa vermelha no pé). */
  actionError?: string;
}) {
  const mine = token.ownerId === selfId;
  const isPlayerToken = token.ownerId !== null;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("button")?.focus();
  }, [token.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const state = token.defeated ? null : token.condition;
  const noSheet = token.characterId === null && !token.hostile;
  // O HP de personagem de jogador é público (o servidor já não envia o de NPC); hostil nunca.
  const numbers =
    (isGm || mine || (isPlayerToken && !token.hostile)) &&
    token.hp !== null &&
    token.hp.max > 0 &&
    !token.defeated;
  // SP dos personagens de jogador aparece para todos os jogadores; o de NPC e hostil só para o mestre.
  const sp = (isGm || (!token.hostile && isPlayerToken)) && !token.defeated ? token.sp : null;
  const canOpenSheet = token.characterId !== null && (isGm || mine);
  const showNote = isGm && onSaveNote && token.ownerId === null;
  // Nome comprido ("Guarda Corporativo Sênior da Arasaka") não cabe na coluna estreita do cartão
  // solto: a fonte e a foto diminuem para nenhuma palavra ser cortada no meio.
  const longName = Array.from(token.name).length > 14;

  return (
    <div
      className={popover ? "token-card pop" : "token-card"}
      role="dialog"
      aria-label={`Token ${token.name}`}
      ref={ref}
    >
      <Card className="token-card-in">
        {!popover && <div className="token-card-grab" aria-hidden="true" />}
        <div className="token-card-head">
          <Thumb token={token} size={popover ? (longName ? 72 : 96) : 48} />
          <div className="token-card-id">
            <h2
              className={longName ? "token-card-name long" : "token-card-name"}
              title={token.name}
            >
              {token.name}
              {showNote && token.gmNote && (
                <span className="gm-note-mark" title="Tem nota do mestre">
                  <Icon name="note" size={16} color="var(--gm)" />
                  <span className="sr-only">Tem nota do mestre</span>
                </span>
              )}
            </h2>
            <div className="token-card-badges">
              {token.defeated && <Badge tone="danger">Derrotado</Badge>}
              {mine && <Badge tone="accent">Você</Badge>}
              {token.hostile && <Badge tone="danger">Hostil</Badge>}
              {isGm && token.hidden && (
                <Badge tone="gm" icon="eyeoff">
                  Oculto
                </Badge>
              )}
              {noSheet && !token.defeated && <Badge>Sem ficha</Badge>}
              <Badge tone={isPlayerToken ? "muted" : "gm"}>
                {isPlayerToken ? "Jogador" : "NPC"}
              </Badge>
            </div>
          </div>
          <IconButton icon="x" label="Fechar" variant="ghost" onClick={onClose} />
        </div>
        {numbers && token.hp && (
          <div className="token-card-stats">
            <Vital icon="heart" label="HP" value={token.hp.current} max={token.hp.max} tone="ok" />
          </div>
        )}
        {sp && (
          <div className="token-card-sp">
            <span className="t-label">SP</span>
            <span className="mono">
              Cabeça {sp.head} · Corpo {sp.body}
            </span>
          </div>
        )}
        {!numbers && state && (
          <div className="token-card-state">
            <span className="t-label">Estado</span>
            <b>{CONDITION_LABEL[state]}</b>
          </div>
        )}
        {showNote && <GmNote value={token.gmNote} onSave={onSaveNote} />}
        {noSheet && !token.defeated && (
          <p className="details">
            {mine
              ? "Este token ainda não tem ficha."
              : isGm
                ? "Este token não tem ficha. Crie uma na aba Fichas."
                : "Este token não tem ficha."}
          </p>
        )}
        {popover && (
          <div className="token-card-actions">
            <Button
              variant="primary"
              size="sm"
              icon={canOpenSheet ? "sheet" : "lock"}
              disabled={!canOpenSheet}
              onClick={onOpenSheet}
            >
              Ver ficha
            </Button>
            {onCenter && (
              <Button variant="ghost" size="sm" icon="fit" onClick={onCenter}>
                Centralizar
              </Button>
            )}
            {moreItems && moreItems.length > 0 && (
              <span className="token-card-more">
                <MoreMenu label="Mais ações" items={moreItems} />
              </span>
            )}
          </div>
        )}
        {!popover && (canOpenSheet || (moreItems && moreItems.length > 0)) && (
          <div className="token-card-actions mobile">
            {canOpenSheet && (
              <Button variant="primary" size="lg" block icon="sheet" onClick={onOpenSheet}>
                Abrir ficha
              </Button>
            )}
            {moreItems && moreItems.length > 0 && <MoreMenu label="Mais ações" items={moreItems} />}
          </div>
        )}
        {actionError && (
          <div className="token-card-error" role="alert">
            <Icon name="alert" size={14} />
            {actionError}
          </div>
        )}
      </Card>
    </div>
  );
}
