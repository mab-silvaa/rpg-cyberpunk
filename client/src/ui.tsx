import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type Ref,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./icons";

/* Peças do sistema de design "Salandra · Neon Grid". Nada aqui foge dele. */

type Variant = "primary" | "secondary" | "ghost" | "danger" | "gm";

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  variant?: Variant;
  /** Preenche o botão de perigo ou de mestre (ação final, como "Expulsar"). */
  solid?: boolean;
  size?: "sm" | "md" | "lg";
  block?: boolean;
  icon?: IconName;
}

/** Botão chanfrado com rótulo em Chakra Petch. Um primário por região. */
export function Button({
  variant = "secondary",
  solid,
  size = "md",
  block,
  icon,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const cls = [
    "btn",
    variant,
    solid ? "solid" : "",
    size === "sm" ? "sm" : size === "lg" ? "lg" : "",
    block ? "block" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={block ? "btn-wrap block" : "btn-wrap"}>
      <button type={type} className={cls} {...rest}>
        {icon && <Icon name={icon} size={size === "lg" ? 19 : 16} />}
        {children}
      </button>
    </span>
  );
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  icon: IconName;
  /** Todo botão de ícone tem rótulo. */
  label: string;
  variant?: Variant;
  size?: "sm" | "md";
}

/** Botão chanfrado de 44 × 44 só com ícone. */
export function IconButton({
  icon,
  label,
  variant = "secondary",
  size = "md",
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <span className="btn-wrap">
      <button
        type={type}
        className={`btn icon ${variant} ${size === "sm" ? "sm" : ""}`}
        aria-label={label}
        title={label}
        {...rest}
      >
        <Icon name={icon} size={size === "sm" ? 16 : 20} />
      </button>
    </span>
  );
}

/** Botão quadrado de barra (mapa, listas), com estado ligado/desligado. */
export function ToolButton({
  icon,
  label,
  pressed,
  gm,
  danger,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
  icon: IconName;
  label: string;
  pressed?: boolean;
  gm?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={`tool ${gm ? "gm" : ""} ${danger ? "danger" : ""}`}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      {...rest}
    >
      <Icon name={icon} size={22} />
    </button>
  );
}

export type BadgeTone = "muted" | "accent" | "gm" | "turn" | "ok" | "danger";

/** Selo: estado curto, sempre texto + cor. */
export function Badge({
  tone = "muted",
  icon,
  solid,
  children,
}: {
  tone?: BadgeTone;
  icon?: IconName;
  solid?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={`badge ${tone === "muted" ? "" : tone} ${solid ? "solid" : ""}`}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

interface FieldProps {
  label: string;
  error?: string;
  /** Texto de apoio abaixo do campo (some quando há erro). */
  hint?: string;
  /** Campo com vários botões (como o número com − e +): rótulo não pode ser um <label>. */
  group?: boolean;
  children: ReactNode;
}

/** Rótulo acima, campo de 44 px, erro com ícone e texto. */
export function Field({ label, error, hint, group, children }: FieldProps) {
  const inner = (
    <>
      <span className="t-label">{label}</span>
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && (
        <span className="field-msg" role="alert">
          <Icon name="alert" size={14} />
          {error}
        </span>
      )}
    </>
  );
  return group ? (
    <div className={`field ${error ? "error" : ""}`} role="group" aria-label={label}>
      {inner}
    </div>
  ) : (
    <label className={`field ${error ? "error" : ""}`}>{inner}</label>
  );
}

export function TextField({
  label,
  error,
  hint,
  mono,
  ref,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & {
  ref?: Ref<HTMLInputElement>;
  label: string;
  error?: string;
  hint?: string;
  mono?: boolean;
}) {
  return (
    <Field label={label} error={error} hint={hint}>
      <span className={`control ${mono ? "mono" : ""}`}>
        <input ref={ref} {...rest} />
      </span>
    </Field>
  );
}

export function SelectField({
  label,
  children,
  ...rest
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, "className"> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <Field label={label}>
      <span className="control">
        <select {...rest}>{children}</select>
      </span>
    </Field>
  );
}

export function TextArea({
  label,
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className"> & { label: string }) {
  return (
    <label className="field">
      <span className="t-label">{label}</span>
      <textarea {...rest} />
    </label>
  );
}

/** Caixa de marcar. `gm` pinta de magenta o que só o mestre vê. */
export function CheckField({
  label,
  gm,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type"> & {
  label: string;
  gm?: boolean;
}) {
  return (
    <label className={`check ${gm ? "gm" : ""}`}>
      <input type="checkbox" {...rest} />
      {label}
    </label>
  );
}

/** Número com − e +, em fonte monoespaçada. */
export function Stepper({
  label,
  value,
  min,
  max,
  step = 1,
  freeInput,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** Aceita qualquer valor digitado (sem exigir múltiplos do passo); o passo só vale para os botões. */
  freeInput?: boolean;
  onChange: (n: number) => void;
}) {
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  return (
    <div className="stepper">
      <button
        type="button"
        className="tool"
        aria-label={`Diminuir ${label}`}
        onClick={() => onChange(clamp(value - step))}
      >
        <Icon name="minus" size={16} />
      </button>
      <input
        type="number"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        step={freeInput ? "any" : step}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <button
        type="button"
        className="tool"
        aria-label={`Aumentar ${label}`}
        onClick={() => onChange(clamp(value + step))}
      >
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

/** Faixa de aviso: vermelho = problema, âmbar = atenção, verde = ok. */
export function Alert({
  tone = "danger",
  icon,
  children,
  action,
}: {
  tone?: "danger" | "warn" | "ok" | "info";
  icon?: IconName;
  children: ReactNode;
  action?: ReactNode;
}) {
  const name: IconName = icon ?? (tone === "ok" ? "check" : "alert");
  return (
    <div
      className={`alert ${tone === "danger" ? "" : tone}`}
      role={tone === "ok" || tone === "info" ? "status" : "alert"}
    >
      <Icon name={name} size={18} />
      <span>{children}</span>
      {action}
    </div>
  );
}

/** Erro de uma ação, com ícone e texto (cor nunca vem sozinha). */
export function ErrorText({ children }: { children?: string }) {
  if (!children) return null;
  return <Alert tone="danger">{children}</Alert>;
}

/** Cartão com chanfro no canto: a moldura de painéis, diálogos e entrada. */
export function Card({
  tone,
  className = "",
  children,
}: {
  tone?: "gm" | "turn" | "danger" | "warn";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`card ${tone ?? ""} ${className}`}>
      <div className="card-in">{children}</div>
    </div>
  );
}

/** Painel recolhível: marcador (magenta = só do mestre; ciano = de todos), contador e seta. */
export function Panel({
  title,
  gm,
  count,
  defaultOpen = true,
  children,
}: {
  title: string;
  gm?: boolean;
  count?: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <Card>
      <h3 style={{ margin: 0 }}>
        <button
          type="button"
          className="panel-head"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <span className={`panel-mark ${gm ? "gm" : ""}`} />
          {title}
          {count !== undefined && <Badge>{count}</Badge>}
          <span className="panel-chevron">
            <Icon name="chevd" size={20} />
          </span>
        </button>
      </h3>
      {open && (
        <div id={id} className="panel-body">
          {children}
        </div>
      )}
    </Card>
  );
}

export interface SegmentOption<K extends string> {
  key: K;
  label: string;
  /** Número ao lado do rótulo (opcional). */
  count?: number;
  icon?: IconName;
  disabled?: boolean;
}

/**
 * Grupo de botões segmentados (prancha 17): uma opção sempre ativa. Ciano para o que é de todos,
 * magenta nas telas do mestre. Setas movem o foco; Enter ou Espaço ativam.
 */
export function SegmentedFilter<K extends string>({
  options,
  value,
  onChange,
  gm,
  label,
  size = "md",
  disabled,
}: {
  options: SegmentOption<K>[];
  value: K;
  onChange: (key: K) => void;
  gm?: boolean;
  label: string;
  /** "sm" = 36 px (PC denso), "md" = 44 px, "lg" = 52 px (celular). */
  size?: "sm" | "md" | "lg";
  /** Desativa o grupo inteiro (por exemplo, enquanto carrega a lista). */
  disabled?: boolean;
}) {
  const group = useRef<HTMLDivElement>(null);
  function onKeyDown(e: React.KeyboardEvent) {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    const buttons = [
      ...(group.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0 || buttons.length === 0) return;
    e.preventDefault();
    buttons[(at + step + buttons.length) % buttons.length]?.focus();
  }
  return (
    <div
      ref={group}
      className={`segmented ${size} ${gm ? "gm" : ""} ${options.length > 3 ? "scroll" : ""}`}
      role="group"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          className="seg"
          aria-pressed={value === o.key}
          disabled={disabled || o.disabled}
          onClick={() => onChange(o.key)}
        >
          {o.icon && <Icon name={o.icon} size={16} />}
          {o.label}
          {o.count !== undefined && <span className="seg-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export interface TabItem<K extends string> {
  key: K;
  label: string;
  icon: IconName;
  /** Contador de novidades (por exemplo, nova rolagem no histórico). */
  count?: number;
  /** Quantidade de itens da aba (armas, implantes...), em cinza; some quando é zero. */
  total?: number;
  disabled?: boolean;
}

/** Abas com ícone e rótulo. Magenta marca "só o mestre vê". */
export function Tabs<K extends string>({
  tabs,
  active,
  onChange,
  gm,
  row,
  stack,
  iconOnly,
  label,
}: {
  tabs: TabItem<K>[];
  active: K;
  onChange: (key: K) => void;
  gm?: boolean;
  /** Abas em linha (ícone ao lado do rótulo), como nas abas da ficha. */
  row?: boolean;
  /** Em tela estreita o ícone vai em cima do nome e o contador vira bolinha no canto do ícone. */
  stack?: boolean;
  /** Só o ícone (o mestre tem sete abas); o nome vai no título e no aria-label. */
  iconOnly?: boolean;
  label: string;
}) {
  return (
    <div
      className={`tabs ${gm ? "gm" : ""} ${row ? "row" : ""} ${stack ? "stack" : ""}`}
      role="tablist"
      aria-label={label}
      onKeyDown={(e) => {
        // Setas trocam de aba; Home e End vão para a primeira e a última.
        const keys = tabs.filter((t) => !t.disabled).map((t) => t.key);
        const at = keys.indexOf(active);
        const next =
          e.key === "ArrowRight"
            ? keys[(at + 1) % keys.length]
            : e.key === "ArrowLeft"
              ? keys[(at - 1 + keys.length) % keys.length]
              : e.key === "Home"
                ? keys[0]
                : e.key === "End"
                  ? keys[keys.length - 1]
                  : undefined;
        if (next === undefined) return;
        e.preventDefault();
        onChange(next);
        requestAnimationFrame(() =>
          e.currentTarget.querySelector<HTMLButtonElement>("[aria-selected='true']")?.focus(),
        );
      }}
    >
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          className="tab"
          aria-selected={active === t.key}
          aria-label={iconOnly ? t.label : undefined}
          title={iconOnly ? t.label : undefined}
          disabled={t.disabled}
          onClick={() => onChange(t.key)}
        >
          <span className="tab-ico">
            <Icon name={t.icon} size={22} />
            {t.total !== undefined && t.total > 0 && (
              <span className="tab-dot" aria-hidden="true">
                {t.total}
              </span>
            )}
          </span>
          {!iconOnly && <span className="tab-name">{t.label}</span>}
          {t.total !== undefined && t.total > 0 && (
            <span className="tab-total" aria-label={`${t.total} itens`}>
              {t.total}
            </span>
          )}
          {t.count !== undefined && t.count > 0 && (
            <span className="tab-count" aria-label={`${t.count} novas`}>
              {t.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export interface MenuItem {
  label: string;
  icon: IconName;
  onSelect: () => void;
  danger?: boolean;
  /** Item apagado, com o motivo à direita (prancha 30: "já rolada"). */
  disabled?: boolean;
  reason?: string;
}

/** Menu "mais": ações pouco frequentes, com o perigo separado e em vermelho. */
export function MoreMenu({
  label,
  items,
  triggerText,
}: {
  label: string;
  items: MenuItem[];
  /** Em vez do botão "mais", mostra este texto com uma seta (menu do usuário). */
  triggerText?: string;
}) {
  const [pos, setPos] = useState<{ right: number; top?: number; bottom?: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = pos !== null;

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      const target = e.target as Node | null;
      if (
        e instanceof MouseEvent &&
        target &&
        (wrapRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }
      setPos(null);
    };
    const onScroll = () => setPos(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("resize", onScroll);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  function toggle() {
    if (open) return setPos(null);
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const right = window.innerWidth - rect.right;
    // Sem espaço embaixo: abre para cima. O menu sai do painel (que corta o que passa da borda).
    const below = window.innerHeight - rect.bottom;
    setPos(
      below < items.length * 44 + 24
        ? { right, bottom: window.innerHeight - rect.top + 4 }
        : { right, top: rect.bottom + 4 },
    );
  }

  const normal = items.filter((i) => !i.danger);
  const danger = items.filter((i) => i.danger);
  const pick = (item: MenuItem) => {
    if (item.disabled) return;
    setPos(null);
    item.onSelect();
  };
  // Ao abrir, o foco vai para o primeiro item; as setas movem entre os itens (prancha 30).
  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [open]);
  const onMenuKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const buttons = [
      ...(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = (at + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };
  const entry = (i: MenuItem) => (
    <button
      key={i.label}
      role="menuitem"
      type="button"
      className={i.danger ? "danger" : undefined}
      disabled={i.disabled}
      onClick={() => pick(i)}
    >
      <Icon name={i.icon} size={18} />
      {i.label}
      {i.disabled && i.reason && <span className="menu-reason">{i.reason}</span>}
    </button>
  );
  return (
    <div className="menu-wrap" ref={wrapRef}>
      {triggerText ? (
        <button
          type="button"
          className="user-trigger"
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
        >
          <Icon name="user" size={18} />
          <span>{triggerText}</span>
          <Icon name="chevd" size={16} />
        </button>
      ) : (
        <ToolButton
          icon="more"
          label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
        />
      )}
      {pos &&
        createPortal(
          <div className="menu" role="menu" ref={menuRef} style={pos} onKeyDown={onMenuKey}>
            {normal.map(entry)}
            {normal.length > 0 && danger.length > 0 && <hr />}
            {danger.map(entry)}
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ---------- Confirmação (substitui o confirm() do navegador) ---------- */

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  /** Texto do botão que volta atrás (padrão: "Cancelar"). */
  cancelLabel?: string;
  /** Ação destrutiva: borda e botão vermelhos. */
  danger?: boolean;
  /** Atenção sem apagar nada (trocar a ficha de alguém): borda e ícone âmbar, botão ciano. */
  warn?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<ConfirmFn>(() => Promise.resolve(false));

export const useConfirm = (): ConfirmFn => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<{
    options: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  const confirm = useCallback<ConfirmFn>(
    (options) => new Promise((resolve) => setPending({ options, resolve })),
    [],
  );

  const close = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };

  useEffect(() => {
    if (!pending) return;
    // Foco inicial em Cancelar.
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        pending.resolve(false);
        setPending(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pending]);

  const options = pending?.options;
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options && (
        <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close(false)}>
          <div
            className="dialog-box"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <Card
              tone={options.danger ? "danger" : options.warn ? "warn" : undefined}
              className="dialog"
            >
              <div className="dialog-body">
                <h2 id={titleId} className="dialog-title">
                  {(options.danger || options.warn) && <Icon name="alert" size={24} />}
                  {options.title}
                </h2>
                {options.message && (
                  <p className="details" style={{ fontSize: 14, lineHeight: "21px" }}>
                    {options.message}
                  </p>
                )}
                <div className="dialog-actions">
                  <span className="btn-wrap">
                    <button
                      ref={cancelRef}
                      type="button"
                      className="btn secondary"
                      onClick={() => close(false)}
                    >
                      {options.cancelLabel ?? "Cancelar"}
                    </button>
                  </span>
                  <Button
                    variant={options.danger ? "danger" : "primary"}
                    solid={options.danger}
                    onClick={() => close(true)}
                  >
                    {options.confirmLabel}
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

/* ---------- Confirmação rápida (some em 3 s) ---------- */

/** Aviso rápido (pranchas 37 e 39): título, linha de detalhe, cor e tempo na tela. */
export interface ToastOptions {
  tone?: "ok" | "warn" | "danger" | "info";
  /** Ícone no lugar do padrão da cor (o "ligou a ficha" usa o elo). */
  icon?: IconName;
  title: string;
  detail?: string;
  /** Botão na faixa (o "Abrir ficha" do vínculo); fecha o aviso ao ser tocado. */
  action?: { label: string; onClick: () => void };
  /** Milissegundos na tela; null fica até alguém fechar (erro do "Salvar"). Padrão: 3 s. */
  ms?: number | null;
}

export function useToast(): {
  toast: ReactNode;
  show: (message: string | ToastOptions) => void;
  hide: () => void;
} {
  const [message, setMessage] = useState<ToastOptions>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setMessage(undefined);
  }, []);
  const show = useCallback((input: string | ToastOptions) => {
    const options = typeof input === "string" ? { title: input } : input;
    setMessage(options);
    clearTimeout(timer.current);
    if (options.ms !== null) {
      timer.current = setTimeout(() => setMessage(undefined), options.ms ?? 3000);
    }
  }, []);
  const toast = message ? (
    <div className="toast">
      <Alert
        tone={message.tone ?? "ok"}
        icon={message.icon ?? (message.tone === "warn" ? "lock" : undefined)}
        action={
          message.action ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                hide();
                message.action?.onClick();
              }}
            >
              {message.action.label}
            </Button>
          ) : message.ms === null ? (
            <IconButton icon="x" label="Fechar o aviso" variant="ghost" size="sm" onClick={hide} />
          ) : undefined
        }
      >
        {message.detail ? (
          <>
            <b className="toast-title">{message.title}</b>
            <span className="toast-detail">{message.detail}</span>
          </>
        ) : (
          message.title
        )}
      </Alert>
    </div>
  ) : null;
  return { toast, show, hide };
}
