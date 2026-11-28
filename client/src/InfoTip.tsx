import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

/**
 * Ícone "i" com balão de descrição (prancha 26). Abre ao passar o mouse (400 ms), ao focar ou ao
 * tocar; fecha com Esc, ao tirar o mouse ou ao tocar fora.
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <span
      className="infotip"
      ref={wrap}
      onMouseEnter={() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setOpen(true), 400);
      }}
      onMouseLeave={() => {
        clearTimeout(timer.current);
        setOpen(false);
      }}
    >
      <button
        type="button"
        className="infotip-btn"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen((on) => !on)}
      >
        <Icon name="info" size={18} />
      </button>
      {open && (
        <span className="infotip-balloon" role="tooltip" id={id}>
          {children}
        </span>
      )}
    </span>
  );
}
