import { useEffect, useId, useMemo, useRef, useState } from "react";
import { sameSkillName, type SkillCatalogEntry, type SkillEntry } from "@vtt/shared";
import { Icon } from "./icons";
import { useSkillCatalog } from "./skillCatalog";
import { fold } from "./sheetParts";
import { Alert, Badge, Button, IconButton } from "./ui";

const NARROW = "(max-width: 700px)";

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const media = window.matchMedia(NARROW);
    const update = () => setNarrow(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return narrow;
}

/** Selo de skill na lista: "Personalizada" não aparece aqui; "Removida" sim (apagada, sem escolha). */
function OptionBadge({ skill }: { skill: SkillCatalogEntry }) {
  return skill.removed ? (
    <Badge tone="muted" icon="trash">
      Removida
    </Badge>
  ) : null;
}

/**
 * Seletor de skill pesquisável (prancha 26). Digitar filtra; as setas movem o destaque; Enter
 * escolhe; Esc fecha. A descrição de quem está em destaque aparece embaixo da lista. No celular
 * (prancha 29) o seletor vira uma folha que sobe da base, com o botão "Escolher" fixo embaixo.
 */
export function SkillPicker({
  have,
  onAdd,
  seed,
}: {
  have: SkillEntry[];
  onAdd: (skill: SkillCatalogEntry) => void;
  /** Abre o seletor já com este texto (o "Adicionar do catálogo" da busca sem resultado). */
  seed?: { text: string; n: number };
}) {
  const { skills, failed, refresh } = useSkillCatalog();
  const narrow = useNarrow();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [chosen, setChosen] = useState<SkillCatalogEntry | null>(null);
  const [error, setError] = useState<string>();
  const wrap = useRef<HTMLDivElement>(null);
  const seedRef = useRef(seed?.n);
  const listId = useId();
  const labelId = useId();

  useEffect(() => {
    if (!seed || seed.n === seedRef.current) return;
    seedRef.current = seed.n;
    setQuery(seed.text);
    setChosen(null);
    setError(undefined);
    setActive(0);
    setOpen(true);
  }, [seed]);

  // As removidas aparecem apagadas e não dá para escolher; as que a ficha já tem não aparecem.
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
  const choosable = matches.filter((s) => !s.removed);
  const highlighted = open ? choosable[Math.min(active, choosable.length - 1)] : undefined;
  const described = highlighted ?? chosen;

  useEffect(() => {
    if (!open || narrow) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, narrow]);

  if (skills.length === 0 && !failed) {
    return <p className="details">O mestre ainda não cadastrou perícias para escolher.</p>;
  }
  if (available.every((s) => s.removed) && !failed) {
    return <p className="details">Você já tem todas as perícias do catálogo.</p>;
  }

  const pick = (skill: SkillCatalogEntry) => {
    if (skill.removed) return;
    setChosen(skill);
    setQuery(skill.name);
    setError(undefined);
    setOpen(false);
  };

  const keys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, choosable.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && open && highlighted) {
      e.preventDefault();
      if (narrow) {
        onAdd(highlighted);
        setOpen(false);
        setQuery("");
      } else pick(highlighted);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    }
  };

  const options = (
    <ul
      className={`skill-list${narrow ? " sheet" : ""}`}
      role="listbox"
      id={listId}
      aria-label="Perícias do catálogo"
    >
      {matches.length === 0 && (
        <li className="skill-empty">
          {narrow ? (
            <span>
              <b>Nenhuma perícia encontrada.</b>
              <br />
              Peça ao mestre para criar essa perícia no catálogo.
            </span>
          ) : (
            "Nenhuma perícia com esse nome."
          )}
        </li>
      )}
      {matches.map((s) => (
        <li
          key={s.id}
          id={`${listId}-${s.id}`}
          role="option"
          aria-selected={highlighted?.id === s.id}
          aria-disabled={s.removed || undefined}
          className={`${highlighted?.id === s.id ? "on" : ""} ${s.removed ? "removed" : ""}`}
          onMouseEnter={() => !s.removed && setActive(choosable.indexOf(s))}
          onMouseDown={(e) => {
            e.preventDefault();
            if (s.removed) return;
            if (narrow) setActive(choosable.indexOf(s));
            else pick(s);
          }}
        >
          <span className="skill-opt-name">{s.name}</span>
          <OptionBadge skill={s} />
          <span className="t-mono">{s.stat}</span>
          {s.category && !narrow && <span className="skill-opt-cat">{s.category}</span>}
        </li>
      ))}
    </ul>
  );

  const search = (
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
        placeholder={narrow ? "Buscar perícia" : "Escreva para procurar…"}
        autoFocus={narrow && open}
        onFocus={() => !narrow && setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setChosen(null);
          setError(undefined);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={keys}
      />
    </span>
  );

  if (narrow) {
    return (
      <div className="skill-picker">
        <Button size="sm" icon="plus" onClick={() => setOpen(true)}>
          Adicionar perícia
        </Button>
        {open && (
          <div
            className="scrim sheet skill-sheet-scrim"
            onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
          >
            <div
              className="skill-sheet"
              role="dialog"
              aria-modal="true"
              aria-labelledby={labelId}
              ref={wrap}
            >
              <div className="skill-sheet-head">
                <span className="t-label" id={labelId}>
                  Escolher perícia
                </span>
                <IconButton
                  icon="x"
                  label="Fechar"
                  variant="ghost"
                  onClick={() => setOpen(false)}
                />
              </div>
              {failed ? (
                <div className="skill-sheet-error">
                  <Alert tone="danger">
                    Não foi possível carregar as perícias. Verifique a conexão.
                  </Alert>
                  <Button icon="refresh" onClick={refresh}>
                    Tentar de novo
                  </Button>
                </div>
              ) : (
                <>
                  {search}
                  {options}
                  {highlighted && (
                    <div className="skill-sheet-foot">
                      <p className="details skill-desc" role="status">
                        <b>{highlighted.name}</b> <b className="t-mono">{highlighted.stat}</b>{" "}
                        {highlighted.description || "O mestre ainda não escreveu a descrição."}
                      </p>
                      <Button
                        variant="primary"
                        size="lg"
                        block
                        onClick={() => {
                          onAdd(highlighted);
                          setOpen(false);
                          setQuery("");
                        }}
                      >
                        Escolher {highlighted.name}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="skill-picker" ref={wrap}>
      <div className={`field ${error ? "error" : ""}`}>
        <span className="t-label" id={labelId}>
          Escolher uma perícia do catálogo
        </span>
        {search}
        {error && (
          <span className="field-msg" role="alert">
            <Icon name="alert" size={14} />
            {error}
          </span>
        )}
      </div>
      {open && options}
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
          if (!chosen) return setError("Escolha uma perícia da lista.");
          onAdd(chosen);
          setChosen(null);
          setQuery("");
        }}
      >
        Adicionar perícia
      </Button>
    </div>
  );
}
