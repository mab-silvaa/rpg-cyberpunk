import { useRef, useState } from "react";
import {
  SKILL_CATEGORY_MAX_LENGTH,
  SKILL_DESCRIPTION_MAX_LENGTH,
  SKILL_NAME_MAX_LENGTH,
  STAT_KEYS,
  type SkillCatalogEntry,
  type SkillImportMode,
  type StatKey,
} from "@vtt/shared";
import { api } from "./api";
import { useSkillCatalog } from "./skillCatalog";
import {
  Alert,
  Button,
  ErrorText,
  MoreMenu,
  Panel,
  SelectField,
  TextArea,
  TextField,
  useConfirm,
} from "./ui";

interface Draft {
  id: number | null;
  name: string;
  stat: StatKey;
  category: string;
  description: string;
}

const emptyDraft = (): Draft => ({
  id: null,
  name: "",
  stat: "INT",
  category: "",
  description: "",
});
const draftOf = (s: SkillCatalogEntry): Draft => ({
  id: s.id,
  name: s.name,
  stat: s.stat,
  category: s.category,
  description: s.description,
});

/** Catálogo de skills do mestre: o que os jogadores podem escolher na ficha. */
export function SkillsPanel() {
  const confirm = useConfirm();
  const { skills, refresh } = useSkillCatalog();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const importMode = useRef<SkillImportMode>("merge");

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Algo deu errado");

  async function save() {
    if (!draft) return;
    setError(undefined);
    setBusy(true);
    const body = {
      name: draft.name,
      stat: draft.stat,
      category: draft.category,
      description: draft.description,
    };
    try {
      const saved =
        draft.id === null ? await api.createSkill(body) : await api.updateSkill(draft.id, body);
      refresh();
      setDraft(draftOf(saved));
      setNotice("Skill salva");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function remove(skill: SkillCatalogEntry) {
    const ok = await confirm({
      title: `Apagar "${skill.name}" do catálogo?`,
      message:
        "Quem já tem essa skill na ficha continua com ela, como skill personalizada. Só deixa de aparecer na lista para escolher.",
      confirmLabel: "Apagar",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteSkill(skill.id);
      refresh();
      if (draft?.id === skill.id) setDraft(null);
    } catch (e) {
      fail(e);
    }
  }

  async function importFile(file: File) {
    setError(undefined);
    setNotice(undefined);
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return setError("Esse arquivo não é um JSON válido");
    }
    const mode = importMode.current;
    if (mode === "replace") {
      const ok = await confirm({
        title: "Substituir o catálogo inteiro?",
        message: "Todas as skills do catálogo são trocadas pelas do arquivo. As fichas não mudam.",
        confirmLabel: "Substituir",
        danger: true,
      });
      if (!ok) return;
    }
    try {
      const result = await api.importSkills(
        (parsed as { skills?: unknown })?.skills ?? parsed,
        mode,
      );
      refresh();
      setDraft(null);
      setNotice(
        `Importado: ${result.added} nova(s), ${result.updated} atualizada(s)` +
          (result.skipped ? `, ${result.skipped} repetida(s) no arquivo ignorada(s)` : ""),
      );
    } catch (e) {
      fail(e);
    }
  }

  function pickFile(mode: SkillImportMode) {
    importMode.current = mode;
    fileInput.current?.click();
  }

  async function loadDefaults() {
    setError(undefined);
    try {
      const result = await api.importDefaultSkills();
      refresh();
      setNotice(`${result.added} skill(s) do jogo acrescentadas (só nome e STAT)`);
    } catch (e) {
      fail(e);
    }
  }

  const needle = search.trim().toLowerCase();
  const shownSkills = needle
    ? skills.filter((s) => `${s.name} ${s.stat} ${s.category}`.toLowerCase().includes(needle))
    : skills;

  const exportFile = () => {
    const link = document.createElement("a");
    link.href = "/api/skills/export";
    link.download = "skills-salandra.json";
    link.click();
  };

  return (
    <Panel title="Catálogo de skills" gm count={skills.length}>
      <p className="details">
        As skills que os jogadores podem escolher na ficha. Eles veem a descrição ao escolher.
      </p>
      <div className="actions">
        <Button icon="plus" onClick={() => setDraft(emptyDraft())}>
          Nova skill
        </Button>
        <MoreMenu
          label="Mais ações do catálogo"
          items={[
            {
              label: "Importar arquivo (somar)",
              icon: "upload",
              onSelect: () => pickFile("merge"),
            },
            {
              label: "Importar arquivo (substituir tudo)",
              icon: "upload",
              danger: true,
              onSelect: () => pickFile("replace"),
            },
            { label: "Exportar em JSON", icon: "copy", onSelect: exportFile },
            {
              label: "Acrescentar as skills do jogo",
              icon: "plus",
              onSelect: () => void loadDefaults(),
            },
          ]}
        />
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Arquivo de skills"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importFile(file);
          }}
        />
      </div>
      {needle && shownSkills.length === 0 && (
        <p className="details">Nenhuma skill com esse nome.</p>
      )}
      {skills.length === 0 && !draft && (
        <p className="details">
          O catálogo está vazio. Crie skills, importe um arquivo ou acrescente as skills do jogo (só
          nomes e STATs, sem descrição).
        </p>
      )}
      {skills.length > 8 && (
        <TextField
          label="Buscar no catálogo"
          value={search}
          placeholder="Nome, STAT ou grupo"
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <ul className="list">
        {shownSkills.map((skill) => (
          <li key={skill.id} className={`row ${draft?.id === skill.id ? "selected" : ""}`}>
            <span className="row-name">
              <button
                type="button"
                aria-pressed={draft?.id === skill.id}
                onClick={() => {
                  setNotice(undefined);
                  setError(undefined);
                  setDraft(draft?.id === skill.id ? null : draftOf(skill));
                }}
              >
                <span>
                  {skill.name}
                  <span className="row-sub t-mono">
                    {skill.stat}
                    {skill.category ? ` · ${skill.category}` : ""}
                    {skill.description ? "" : " · sem descrição"}
                  </span>
                </span>
              </button>
            </span>
            <MoreMenu
              label={`Mais ações de ${skill.name}`}
              items={[
                {
                  label: "Apagar",
                  icon: "trash",
                  danger: true,
                  onSelect: () => void remove(skill),
                },
              ]}
            />
          </li>
        ))}
      </ul>
      {draft && (
        <div className="form sub-form">
          <TextField
            label="Nome da skill"
            value={draft.name}
            maxLength={SKILL_NAME_MAX_LENGTH}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <SelectField
            label="STAT"
            value={draft.stat}
            onChange={(e) => setDraft({ ...draft, stat: e.target.value as StatKey })}
          >
            {STAT_KEYS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </SelectField>
          <TextField
            label="Grupo (opcional)"
            value={draft.category}
            maxLength={SKILL_CATEGORY_MAX_LENGTH}
            hint="Organiza a lista que o jogador vê."
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          />
          <TextArea
            label="O que a skill faz"
            rows={5}
            value={draft.description}
            maxLength={SKILL_DESCRIPTION_MAX_LENGTH}
            placeholder="Escreva com as suas palavras: quando usar, o que o teste resolve."
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
          <div className="actions">
            <Button disabled={busy || !draft.name.trim()} onClick={() => void save()}>
              {draft.id === null ? "Criar skill" : "Salvar"}
            </Button>
            <Button onClick={() => setDraft(null)}>Fechar</Button>
          </div>
        </div>
      )}
      {notice && <Alert tone="ok">{notice}</Alert>}
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}
