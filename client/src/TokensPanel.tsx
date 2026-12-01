import { useState, type FormEvent, type KeyboardEvent } from "react";
import {
  TOKEN_NAME_MAX_LENGTH,
  TOKEN_SIZE_MAX,
  TOKEN_SIZE_MIN,
  TOKEN_SHAPES,
  initials,
  tokenShapeOf,
  type CharacterData,
  type CharacterReply,
  type CharacterView,
  type ImageInfo,
  type PresenceUser,
  type SceneView,
  type TokenInput,
  type TokenShapeKind,
  type TokenView,
} from "@vtt/shared";
import { api } from "./api";
import { FileDrop } from "./FileDrop";
import { Icon } from "./icons";
import {
  Badge,
  Button,
  CheckField,
  ErrorText,
  Field,
  MoreMenu,
  Panel,
  SelectField,
  Stepper,
  TextField,
  useConfirm,
} from "./ui";

interface Props {
  scene: SceneView | null;
  tokens: TokenView[];
  players: PresenceUser[];
  characters: CharacterView[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  onChange: (token: TokenView) => void;
  onRemove: (id: number) => void;
  /** Grava na ficha (usado para o hostil voltar com 1 de HP ao ser revivido). */
  onSaveCharacter: (id: number, patch: Partial<CharacterData>) => Promise<CharacterReply>;
}

interface FormValues {
  name: string;
  size: number;
  color: string;
  /** null = a forma padrão (círculo de jogador, hexágono de NPC). */
  shape: TokenShapeKind | null;
  ownerId: number | null;
  characterId: number | null;
  hidden: boolean;
  hostile: boolean;
  /** undefined = não mexeu; null = removeu; senão a imagem enviada. */
  image: ImageInfo | null | undefined;
}

/**
 * As dez cores de token da prancha 48 (a 40 tinha onze): as seis dos jogadores (na ordem das cores
 * de cursor), o laranja padrão de NPC e magenta, menta e cinza. O vermelho saiu porque ficava a 9° do
 * anel hostil; para marcar um NPC como perigoso o caminho é o anel hostil. Âmbar fica de fora (é o
 * anel da vez) e o magenta do mestre (#FF4FA8) também.
 */
const OWNER_COLORS: { hex: string; name: string }[] = [
  { hex: "#22e5ff", name: "Ciano" },
  { hex: "#b4ff39", name: "Lima" },
  { hex: "#5c8dff", name: "Azul" },
  { hex: "#b197ff", name: "Violeta" },
  { hex: "#ff7a9c", name: "Rosa" },
  { hex: "#f2f6ff", name: "Branco" },
  { hex: "#ff7a59", name: "Laranja" },
  { hex: "#d65cff", name: "Magenta" },
  { hex: "#3ddcb0", name: "Menta" },
  { hex: "#8a93ad", name: "Cinza" },
];

const SHAPE_LABELS: Record<TokenShapeKind, string> = {
  circle: "Círculo",
  hexagon: "Hexágono",
  square: "Quadrado",
  diamond: "Losango",
  triangle: "Triângulo",
};

/** Pontos de cada forma no desenho de 28 px do seletor (prancha 40). */
const SHAPE_ICON_POINTS: Record<Exclude<TokenShapeKind, "circle">, string> = {
  hexagon: "14,23 6.2,18.5 6.2,9.5 14,5 21.8,9.5 21.8,18.5",
  square: "5.9,5.9 22.1,5.9 22.1,22.1 5.9,22.1",
  diamond: "14,3.9 24.1,14 14,24.1 3.9,14",
  triangle: "14,3.2 24.1,20.8 3.9,20.8",
};

/** Grupo de escolha única com as cinco formas; as setas movem entre elas. */
function ShapePicker({
  value,
  disabled,
  onChange,
}: {
  value: TokenShapeKind;
  disabled?: boolean;
  onChange: (shape: TokenShapeKind) => void;
}) {
  const move = (e: KeyboardEvent<HTMLButtonElement>, from: number) => {
    const delta =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!delta) return;
    e.preventDefault();
    const next = TOKEN_SHAPES[(from + delta + TOKEN_SHAPES.length) % TOKEN_SHAPES.length]!;
    onChange(next);
    const group = e.currentTarget.parentElement;
    requestAnimationFrame(() => group?.querySelector<HTMLElement>("[aria-checked=true]")?.focus());
  };
  return (
    <div className="field">
      <span className="shape-head">
        <span className="t-label">Forma</span>
        <span className="details">Hostil é o anel vermelho, não uma forma.</span>
      </span>
      <div className="shape-picker" role="radiogroup" aria-label="Forma do token">
        {TOKEN_SHAPES.map((k, i) => {
          const on = k === value;
          const stroke = on ? "var(--accent)" : "var(--text-dim)";
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={SHAPE_LABELS[k]}
              tabIndex={on ? 0 : -1}
              disabled={disabled}
              className="shape-btn"
              onClick={() => onChange(k)}
              onKeyDown={(e) => move(e, i)}
            >
              <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
                {k === "circle" ? (
                  <circle
                    cx="14"
                    cy="14"
                    r="9"
                    fill={on ? stroke : "none"}
                    stroke={stroke}
                    strokeWidth="2"
                  />
                ) : (
                  <polygon
                    points={SHAPE_ICON_POINTS[k]}
                    fill={on ? stroke : "none"}
                    stroke={stroke}
                    strokeWidth="2"
                  />
                )}
              </svg>
              <span>{SHAPE_LABELS[k]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Prévia do formulário: o token com a forma e a cor escolhidas (prancha 40). */
function TokenPreview({
  shape,
  color,
  name,
}: {
  shape: TokenShapeKind;
  color: string;
  name: string;
}) {
  const cx = 70;
  const cy = 52;
  const r = 27;
  const poly = (pts: [number, number][]) => pts.map(([x, y]) => `${cx + x},${cy + y}`).join(" ");
  const body =
    shape === "circle" ? (
      <circle cx={cx} cy={cy} r={r} fill={color} stroke="var(--bg)" strokeWidth="2.4" />
    ) : (
      <polygon
        points={poly(
          shape === "hexagon"
            ? Array.from({ length: 6 }, (_, i): [number, number] => [
                r * Math.cos(Math.PI / 6 + (i * Math.PI) / 3),
                r * Math.sin(Math.PI / 6 + (i * Math.PI) / 3),
              ])
            : shape === "square"
              ? [
                  [-r * 0.9, -r * 0.9],
                  [r * 0.9, -r * 0.9],
                  [r * 0.9, r * 0.9],
                  [-r * 0.9, r * 0.9],
                ]
              : shape === "diamond"
                ? [
                    [0, -r * 1.12],
                    [r * 1.12, 0],
                    [0, r * 1.12],
                    [-r * 1.12, 0],
                  ]
                : [
                    [0, -r * 1.15],
                    [r * 1.05, r * 0.7],
                    [-r * 1.05, r * 0.7],
                  ],
        )}
        fill={color}
        stroke="var(--bg)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    );
  const label = name.trim().split(/\s+/)[0]?.slice(0, 8) ?? "";
  return (
    <svg
      className="token-preview"
      width="140"
      height="120"
      viewBox="0 0 140 120"
      role="img"
      aria-label="Prévia do token"
    >
      {body}
      <text
        x={cx}
        y={shape === "triangle" ? cy + 16 : cy + 6}
        textAnchor="middle"
        fontFamily="Chakra Petch, sans-serif"
        fontWeight="700"
        fontSize="17"
        fill="var(--bg)"
      >
        {initials(name || "Token")}
      </text>
      {label && (
        <g>
          <rect x={cx - 25} y="99" width="50" height="20" fill="rgba(7,8,13,0.85)" />
          <text
            x={cx}
            y="113"
            textAnchor="middle"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
            fontSize="12"
            fill="var(--text)"
          >
            {label}
          </text>
        </g>
      )}
    </svg>
  );
}

function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const current = value.toLowerCase();
  // Cor antiga (de antes da paleta nova) continua escolhida até o mestre trocar.
  const known = OWNER_COLORS.some((c) => c.hex === current);
  const colors = known ? OWNER_COLORS : [{ hex: current, name: "Cor atual" }, ...OWNER_COLORS];
  return (
    <div className="field" role="radiogroup" aria-label="Cor do token">
      <span className="t-label">Cor</span>
      <div className="swatch-row">
        {colors.map((c) => {
          const on = current === c.hex;
          return (
            <button
              key={c.hex}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={c.name}
              title={c.name}
              className="swatch-btn"
              style={{ background: c.hex }}
              onClick={() => onChange(c.hex)}
            />
          );
        })}
      </div>
    </div>
  );
}

function TokenForm({
  initial,
  players,
  characters,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: TokenView;
  players: PresenceUser[];
  characters: CharacterView[];
  submitLabel: string;
  onSubmit: (values: FormValues) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [size, setSize] = useState(initial?.size ?? 1);
  const [color, setColor] = useState(initial?.color ?? OWNER_COLORS[0]!.hex);
  const [shape, setShape] = useState<TokenShapeKind | null>(initial?.shape ?? null);
  const [ownerId, setOwnerId] = useState<number | null>(initial?.ownerId ?? null);
  const [characterId, setCharacterId] = useState<number | null>(initial?.characterId ?? null);
  const [hidden, setHidden] = useState(initial?.hidden ?? false);
  const [hostile, setHostile] = useState(initial?.hostile ?? false);
  const [image, setImage] = useState<ImageInfo | null | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await onSubmit({ name, size, color, shape, ownerId, characterId, hidden, hostile, image });
      if (!initial) {
        setName("");
        setImage(undefined);
        setHostile(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form sub-form" onSubmit={(e) => void submit(e)}>
      <TextField
        label="Nome do token"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={TOKEN_NAME_MAX_LENGTH}
        required
      />
      <Field label="Tamanho (quadrados)" group>
        <Stepper
          label="Tamanho (quadrados)"
          min={TOKEN_SIZE_MIN}
          max={TOKEN_SIZE_MAX}
          step={0.5}
          value={size}
          onChange={setSize}
        />
      </Field>
      <ShapePicker value={tokenShapeOf({ shape, ownerId })} disabled={busy} onChange={setShape} />
      <ColorPicker value={color} onChange={setColor} />
      <div className="token-preview-row">
        <span className="t-label">Prévia</span>
        <TokenPreview shape={tokenShapeOf({ shape, ownerId })} color={color} name={name} />
      </div>
      <SelectField
        label="Quem move"
        value={ownerId ?? ""}
        onChange={(e) => setOwnerId(e.target.value === "" ? null : Number(e.target.value))}
      >
        <option value="">Só o mestre (NPC)</option>
        {players
          .filter((p) => !p.isGm)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </SelectField>
      <SelectField
        label="Ficha ligada (mostra a barra de HP no token)"
        value={characterId ?? ""}
        onChange={(e) => setCharacterId(e.target.value === "" ? null : Number(e.target.value))}
      >
        <option value="">Nenhuma</option>
        {characters.map((c) => (
          <option key={c.id} value={c.id}>
            {c.data.handle || "Sem nome"}
            {c.ownerId === null ? " (NPC)" : ""}
          </option>
        ))}
      </SelectField>
      <FileDrop
        key={initial ? `t${initial.id}` : "new"}
        kind="token"
        title="Imagem do token"
        currentUrl={initial?.imageUrl ?? null}
        shape={tokenShapeOf({ shape, ownerId })}
        onChange={setImage}
        onBusy={setUploading}
      />
      <CheckField
        label="Hostil (inimigo)"
        checked={hostile}
        onChange={(e) => setHostile(e.target.checked)}
      />
      <CheckField
        label="Escondido dos jogadores"
        gm
        checked={hidden}
        onChange={(e) => setHidden(e.target.checked)}
      />
      <ErrorText>{error}</ErrorText>
      <div className="actions">
        <Button type="submit" variant="primary" disabled={busy || uploading}>
          {busy ? "Salvando..." : submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}

export function TokensPanel({
  scene,
  tokens,
  players,
  characters,
  selectedId,
  onSelect,
  onChange,
  onRemove,
  onSaveCharacter,
}: Props) {
  const confirm = useConfirm();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();

  async function save(id: number | null, values: FormValues) {
    const imageId = values.image === undefined ? undefined : (values.image?.id ?? null);
    const input: TokenInput = {
      name: values.name,
      size: values.size,
      color: values.color,
      shape: values.shape,
      ownerId: values.ownerId,
      characterId: values.characterId,
      hidden: values.hidden,
      hostile: values.hostile,
      ...(imageId !== undefined ? { imageId } : {}),
    };
    if (id === null) {
      const created = await api.createToken({ ...input, sceneId: scene!.id });
      onChange(created);
      onSelect(created.id);
      setCreating(false);
    } else {
      onChange(await api.updateToken(id, input));
      setEditingId(null);
    }
  }

  async function remove(token: TokenView) {
    const ok = await confirm({
      title: `Excluir "${token.name}"?`,
      message: "O token sai do mapa agora.",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!ok) return;
    setError(undefined);
    try {
      await api.deleteToken(token.id);
      onRemove(token.id);
      if (selectedId === token.id) onSelect(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado");
    }
  }

  /** Marca ou desfaz "derrotado". Reviver um hostil que caiu por HP zero devolve 1 de HP à ficha. */
  async function setDefeated(token: TokenView, defeated: boolean) {
    setError(undefined);
    try {
      if (!defeated && token.hp !== null && token.hp.current <= 0 && token.characterId !== null) {
        const reply = await onSaveCharacter(token.characterId, { hpCurrent: 1 });
        if (!reply.ok) throw new Error(reply.error);
      }
      onChange(await api.updateToken(token.id, { defeated }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível reviver.");
    }
  }

  const ownerName = (token: TokenView): string | undefined =>
    players.find((p) => p.id === token.ownerId)?.name;

  return (
    <Panel title="Tokens da cena" gm count={tokens.length}>
      {!scene && <p className="details">Crie uma cena para poder colocar tokens nela.</p>}
      {scene && tokens.length === 0 && (
        <p className="details">Nenhum token nesta cena. Crie o primeiro abaixo.</p>
      )}
      <ul className="list">
        {tokens.map((token) => (
          <li key={token.id}>
            <div
              className={`row ${selectedId === token.id ? "selected" : ""} ${token.defeated ? "defeated" : ""}`}
            >
              <span className="row-name">
                <button
                  type="button"
                  aria-pressed={selectedId === token.id}
                  onClick={() => onSelect(selectedId === token.id ? null : token.id)}
                >
                  <span className="swatch" style={{ background: token.color }} />
                  {token.name}
                </button>
                {token.gmNote && (
                  <span className="note-mark">
                    <button
                      type="button"
                      aria-label={`Nota do mestre de ${token.name}`}
                      onClick={() => onSelect(token.id)}
                    >
                      <Icon name="note" size={16} color="var(--gm)" />
                    </button>
                    <span className="note-mark-tip" role="tooltip">
                      {token.gmNote}
                    </span>
                  </span>
                )}
                {token.hidden && (
                  <Badge tone="gm" icon="eyeoff">
                    Oculto
                  </Badge>
                )}
                {ownerName(token) && <Badge tone="accent">{ownerName(token)}</Badge>}
                {token.ownerId === null && <Badge>NPC</Badge>}
                {token.hostile && <Badge tone="danger">Hostil</Badge>}
                {token.defeated && <Badge tone="danger">Derrotado</Badge>}
              </span>
              {token.defeated && token.ownerId === null && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon="refresh"
                  onClick={() => void setDefeated(token, false)}
                >
                  Reviver
                </Button>
              )}
              <MoreMenu
                label={`Mais ações de ${token.name}`}
                items={[
                  ...(token.ownerId === null && !token.defeated
                    ? [
                        {
                          label: "Marcar derrotado",
                          icon: "x" as const,
                          onSelect: () => void setDefeated(token, true),
                        },
                      ]
                    : []),
                  {
                    label: "Editar",
                    icon: "note",
                    onSelect: () => setEditingId(editingId === token.id ? null : token.id),
                  },
                  {
                    label: "Excluir",
                    icon: "trash",
                    danger: true,
                    onSelect: () => void remove(token),
                  },
                ]}
              />
            </div>
            {editingId === token.id && (
              <TokenForm
                initial={token}
                players={players}
                characters={characters}
                submitLabel="Salvar"
                onSubmit={(values) => save(token.id, values)}
                onCancel={() => setEditingId(null)}
              />
            )}
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
      {scene &&
        (creating ? (
          <>
            <p className="details">
              O token aparece no centro do mapa; arraste para o lugar certo.
            </p>
            <TokenForm
              players={players}
              characters={characters}
              submitLabel="Criar token"
              onSubmit={(v) => save(null, v)}
              onCancel={() => setCreating(false)}
            />
          </>
        ) : (
          <div className="actions">
            <Button icon="plus" onClick={() => setCreating(true)}>
              Novo token
            </Button>
          </div>
        ))}
    </Panel>
  );
}
