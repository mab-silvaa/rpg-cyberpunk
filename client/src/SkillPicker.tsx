import { useEffect, useId, useMemo, useRef, useState } from "react";
import { sameSkillName, type SkillCatalogEntry, type SkillEntry } from "@vtt/shared";
import { Icon } from "./icons";
import { useSkillCatalog } from "./skillCatalog";
import { Button } from "./ui";

/** Tira acentos e caixa, para "perícia" achar "pericia". */
const fold = (text: string): string => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Seletor de skill pesquisável (prancha 26). Digitar filtra; as setas movem o destaque; Enter
 * escolhe; Esc fecha. A descrição de quem está em destaque aparece embaixo da lista.
 */
export function SkillPicker({
  have,
  onAdd,
}: {
  have: SkillEntry[];
  onAdd: (skill: SkillCatalogEntry) => void;
}) {
  const { skills } = useSkillCatalog();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [chosen, setChosen] = useState<SkillCatalogEntry | null>(null);
  const [error, setError] = useState<string>();
  const wrap = useRef<HTMLDivElement>(null);
  const listId = useId();
  const labelId = useId();

  const available = useMemo(
    () => skills.filter((s) => !have.some((h) => sameSkillName(h.name, s.name))),
    [skills, have],
  );
  const matches = useMemo(() => {
    const q = fold(query.trim());
    return q
      ? available.filter((s) => fold(`${s.name} ${s.stat} ${s.category}`).includes(q))
      : available;
  }, [available, query]);
  const highlighted = open ? matches[Math.min(active, matches.length - 1)] : undefined;
  const described = highlighted ?? chosen;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  if (skills.length === 0) {
    return <p className="details">O mestre ainda não cadastrou skills para escolher.</p>;
  }
  if (available.length === 0) {
    return <p className="details">Você já tem todas as skills do catálogo.</p>;
  }

  const pick = (skill: SkillCatalogEntry) => {
    setChosen(skill);
    setQuery(skill.name);
    setError(undefined);
    setOpen(false);
  };

  return (
    <div className="skill-picker" ref={wrap}>
      <div className={`field ${error ? "error" : ""}`}>
        <span className="t-label" id={labelId}>
          Escolher uma skill do catálogo
        </span>
        <span className="control skill-search">
          <Icon name="search" size={16} />
          <input
            role="combobox"
            aria-labelledby={labelId}
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={highlighted ? `${listId}-${highlighted.id}` : undefined}
            value={query}
            placeholder="Escreva para procurar…"
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setChosen(null);
              setError(undefined);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setOpen(true);
                setActive((i) => Math.min(i + 1, matches.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && open && highlighted) {
                e.preventDefault();
                pick(highlighted);
              } else if (e.key === "Escape" && open) {
                e.stopPropagation();
                setOpen(false);
              }
            }}
          />
        </span>
        {error && (
          <span className="field-msg" role="alert">
            <Icon name="alert" size={14} />
            {error}
          </span>
        )}
      </div>
      {open && (
        <ul className="skill-list" role="listbox" id={listId} aria-label="Skills do catálogo">
          {matches.length === 0 && <li className="skill-empty">Nenhuma skill com esse nome.</li>}
          {matches.map((s, i) => (
            <li
              key={s.id}
              id={`${listId}-${s.id}`}
              role="option"
              aria-selected={highlighted?.id === s.id}
              className={highlighted?.id === s.id ? "on" : ""}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
            >
              <span className="skill-opt-name">{s.name}</span>
              <span className="t-mono">{s.stat}</span>
              {s.category && <span className="skill-opt-cat">{s.category}</span>}
            </li>
          ))}
        </ul>
      )}
      {described && (
        <p className="details skill-desc" role="status">
          <b className="t-mono">{described.stat}</b>{" "}
          {described.description || "O mestre ainda não escreveu a descrição."}
        </p>
      )}
      <Button
        size="sm"
        icon="plus"
        onClick={() => {
          if (!chosen) return setError("Escolha uma skill da lista.");
          onAdd(chosen);
          setChosen(null);
          setQuery("");
        }}
      >
        Adicionar skill
      </Button>
    </div>
  );
}
