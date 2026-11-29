import { useEffect, useId, useState } from "react";
import {
  RESERVED_KEYS,
  keyLabel,
  updatePointerSettings,
  usePointerSettings,
  type PointerSettings,
} from "./pointers";
import { Card, ErrorText } from "./ui";

/** Interruptor de 48 × 26 px da prancha 19 (um botão com `role="switch"`). */
function Switch({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="switch-row">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className="switch"
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-label">{label}</span>
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
      </button>
      {hint && <p className="details">{hint}</p>}
    </div>
  );
}

/** Opções de cursor e ping. Valem só para a pessoa e ficam guardadas neste aparelho. */
export function PointerOptionsDialog({
  mobile,
  onClose,
}: {
  /** No celular não existe "Mostrar meu cursor" nem a tecla da roda. */
  mobile: boolean;
  onClose: () => void;
}) {
  const settings = usePointerSettings();
  const [error, setError] = useState<string>();
  const [capturing, setCapturing] = useState(false);
  const [keyError, setKeyError] = useState<string>();
  const titleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (capturing) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") return setCapturing(false);
        if (e.code === "") return;
        if (
          RESERVED_KEYS.has(e.code) ||
          e.key === "Shift" ||
          e.key === "Control" ||
          e.key === "Alt"
        ) {
          return setKeyError("Essa tecla já está em uso. Escolha outra.");
        }
        setKeyError(undefined);
        setCapturing(false);
        update({ pingKey: e.code });
        return;
      }
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [capturing, onClose]);

  function update(change: Partial<PointerSettings>) {
    // Se o aparelho não deixar guardar, a tela volta ao valor de antes.
    setError(
      updatePointerSettings(change)
        ? undefined
        : "Não foi possível salvar. Voltou ao valor anterior.",
    );
  }

  return (
    <div className="scrim sheet" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog-box" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <Card tone={error ? "danger" : undefined} className="dialog">
          <div className="dialog-body">
            <h2 id={titleId} className="dialog-title">
              Opções do mapa
            </h2>
            <Switch
              label="Ver cursores dos outros"
              hint="Ligado por padrão. Desligado, nenhum cursor aparece e os pings continuam."
              checked={settings.seeCursors}
              onChange={(v) => update({ seeCursors: v })}
            />
            {!mobile && (
              <Switch
                label="Mostrar meu cursor aos outros"
                checked={settings.showMyCursor}
                onChange={(v) => update({ showMyCursor: v })}
              />
            )}
            <Switch
              label="Ver pings dos outros"
              checked={settings.seePings}
              onChange={(v) => update({ seePings: v })}
            />
            <Switch
              label="Som dos pings"
              checked={settings.pingSound}
              onChange={(v) => update({ pingSound: v })}
            />
            <Switch
              label="Mostrar pings no histórico"
              checked={settings.pingHistory}
              onChange={(v) => update({ pingHistory: v })}
            />
            {!mobile && (
              <div className="switch-row">
                <button
                  type="button"
                  className={`keycap ${capturing ? "wait" : ""} ${keyError ? "bad" : ""}`}
                  onClick={() => {
                    setCapturing((on) => !on);
                    setKeyError(undefined);
                  }}
                >
                  <span className="switch-label">Tecla para abrir a roda</span>
                  <span className="keycap-key">
                    {capturing ? "Pressione uma tecla…" : keyLabel(settings.pingKey)}
                  </span>
                </button>
                <ErrorText>{keyError}</ErrorText>
                <p className="details">
                  Segure a tecla com o mouse sobre o mapa, mova na direção do item e solte. Também
                  dá para segurar Alt e clicar no mapa (solte o mouse sobre o item) ou usar o botão
                  Ping da barra do mapa.
                </p>
              </div>
            )}
            <ErrorText>{error}</ErrorText>
            <div className="dialog-actions">
              <button type="button" className="btn secondary" onClick={onClose}>
                Fechar
              </button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
