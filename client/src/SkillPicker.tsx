import { useState } from "react";
import { sameSkillName, type SkillCatalogEntry, type SkillEntry } from "@vtt/shared";
import { useSkillCatalog } from "./skillCatalog";
import { Button, SelectField } from "./ui";

/** Lista de skills do catálogo que a ficha ainda não tem, com a descrição de quem está marcado. */
export function SkillPicker({
  have,
  onAdd,
}: {
  have: SkillEntry[];
  onAdd: (skill: SkillCatalogEntry) => void;
}) {
  const { skills } = useSkillCatalog();
  const [chosen, setChosen] = useState("");
  const available = skills.filter((s) => !have.some((h) => sameSkillName(h.name, s.name)));
  const selected = available.find((s) => String(s.id) === chosen);

  if (skills.length === 0) {
    return <p className="details">O mestre ainda não cadastrou skills para escolher.</p>;
  }
  if (available.length === 0) {
    return <p className="details">Você já tem todas as skills do catálogo.</p>;
  }

  const groups = new Map<string, SkillCatalogEntry[]>();
  for (const skill of available) {
    groups.set(skill.category, [...(groups.get(skill.category) ?? []), skill]);
  }
  const option = (s: SkillCatalogEntry) => (
    <option key={s.id} value={s.id}>
      {s.name} ({s.stat})
    </option>
  );

  return (
    <div className="skill-picker">
      <SelectField
        label="Escolher uma skill do catálogo"
        value={chosen}
        onChange={(e) => setChosen(e.target.value)}
      >
        <option value="">Escolha uma skill…</option>
        {[...groups].map(([category, list]) =>
          category ? (
            <optgroup key={category} label={category}>
              {list.map(option)}
            </optgroup>
          ) : (
            list.map(option)
          ),
        )}
      </SelectField>
      {selected && (
        <p className="details skill-desc" role="status">
          <b className="t-mono">{selected.stat}</b>{" "}
          {selected.description || "O mestre ainda não escreveu a descrição."}
        </p>
      )}
      <Button
        size="sm"
        icon="plus"
        disabled={!selected}
        onClick={() => {
          if (!selected) return;
          onAdd(selected);
          setChosen("");
        }}
      >
        Adicionar skill
      </Button>
    </div>
  );
}
