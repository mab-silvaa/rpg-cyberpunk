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
import { Icon } from "./icons";
import {
  Alert,
  Badge,
  Button,
  ErrorText,
  IconButton,
  MoreMenu,
  Panel,
  SegmentedFilter,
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
  const [view, setView] = useState<"catalogo" | "removidas">("catalogo");
  const [rowError, setRowError] = useState<{ id: number; message: string }>();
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
      setNotice("Perícia salva");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function remove(skill: SkillCatalogEntry) {
    const ok = await confirm({
      title: `Remover "${skill.name}" do catálogo?`,
      message:
        "Quem já tem essa perícia continua com ela na ficha, apagada e com o selo Removida. Dá para restaurar na aba Removidas.",
      confirmLabel: "Remover",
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

  /** Restaurar traz a skill de volta para todas as fichas que a tinham (prancha 29). */
  async function restore(skill: SkillCatalogEntry) {
    setRowError(undefined);
    try {
      await api.restoreSkill(skill.id);
      refresh();
    } catch (e) {
      setRowError({ id: skill.id, message: e instanceof Error ? e.message : "Algo deu errado" });
    }
  }

  async function purge(skill: SkillCatalogEntry) {
    const ok = await confirm({
      title: `Excluir "${skill.name}" de vez?`,
      message: "Nenhuma ficha usa essa perícia. Ela sai do catálogo para sempre.",
      confirmLabel: "Excluir de vez",
      danger: true,
    });
    if (!ok) return;
    setRowError(undefined);
    try {
      await api.purgeSkill(skill.id);
      refresh();
    } catch (e) {
      setRowError({ id: skill.id, message: e instanceof Error ? e.message : "Algo deu errado" });
    }
  }

  /** Skill do livro: "Duplicar para editar" cria uma cópia editável e abre o editor nela. */
  async function duplicate(skill: SkillCatalogEntry) {
    setRowError(undefined);
    try {
      const copy = await api.duplicateSkill(skill.id);
      refresh();
      setDraft(draftOf(copy));
    } catch {
      setRowError({ id: skill.id, message: "Não foi possível duplicar. Tente de novo." });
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
        message:
          "Todas as perícias do catálogo são trocadas pelas do arquivo. As fichas não mudam.",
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
      setNotice(`${result.added} perícia(s) do jogo acrescentadas (só nome e STAT)`);
    } catch (e) {
      fail(e);
    }
  }

  const needle = search.trim().toLowerCase();
  const removed = skills.filter((s) => s.removed);
  const active = skills.filter((s) => !s.removed);
  const base = view === "removidas" ? removed : active;
  const shownSkills = needle
    ? base.filter((s) => `${s.name} ${s.stat} ${s.category}`.toLowerCase().includes(needle))
    : base;
  const editing = draft?.id != null ? skills.find((s) => s.id === draft.id) : undefined;
  const bookLocked = editing?.book === true;

  const exportFile = () => {
    const link = document.createElement("a");
    link.href = "/api/skills/export";
    link.download = "skills-salandra.json";
    link.click();
  };

  return (
    <Panel title="Catálogo de perícias" gm count={active.length}>
      <p className="details">
        As perícias que os jogadores podem escolher na ficha. Eles veem a descrição ao escolher.
      </p>
      <div className="actions">
        <Button icon="plus" onClick={() => setDraft(emptyDraft())}>
          Nova perícia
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
              label: "Acrescentar as perícias do jogo",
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
          aria-label="Arquivo de perícias"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importFile(file);
          }}
        />
      </div>
      {needle && shownSkills.length === 0 && (
        <p className="details">Nenhuma perícia com esse nome.</p>
      )}
      {skills.length === 0 && !draft && (
        <p className="details">
          O catálogo está vazio. Crie perícias, importe um arquivo ou acrescente as perícias do jogo
          (só nomes e STATs, sem descrição).
        </p>
      )}
      {removed.length > 0 && (
        <div className="filter-row">
          <span className="grow" />
          <SegmentedFilter
            label="Perícias do catálogo"
            options={[
              { key: "catalogo", label: "Catálogo" },
              { key: "removidas", label: `Removidas (${removed.length})` },
            ]}
            value={view}
            onChange={(v) => {
              setView(v);
              setDraft(null);
            }}
            gm
            size="sm"
          />
        </div>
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
          <li key={skill.id}>
            {rowError?.id === skill.id && view === "removidas" && (
              <Alert tone="danger">{rowError.message}</Alert>
            )}
            <div className={`row ${draft?.id === skill.id ? "selected" : ""}`}>
              <span className="row-name">
                {skill.removed ? (
                  <span className="skill-row-name">
                    {skill.name}
                    <Badge tone="muted" icon="trash">
                      Removida
                    </Badge>
                  </span>
                ) : (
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
                      {skill.book && <Badge tone="muted">Livro</Badge>}
                      <span className="row-sub t-mono">
                        {skill.stat}
                        {skill.category ? ` · ${skill.category}` : ""}
                        {skill.description ? "" : " · sem descrição"}
                      </span>
                    </span>
                  </button>
                )}
              </span>
              {skill.removed ? (
                <>
                  <span className="t-mono details">
                    {skill.usedBy ?? 0} {skill.usedBy === 1 ? "personagem" : "personagens"}
                  </span>
                  {(skill.usedBy ?? 0) > 0 ? (
                    <Button size="sm" icon="refresh" onClick={() => void restore(skill)}>
                      Restaurar
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="danger"
                      icon="trash"
                      onClick={() => void purge(skill)}
                    >
                      Excluir de vez
                    </Button>
                  )}
                </>
              ) : skill.book ? (
                <>
                  <IconButton
                    icon="eye"
                    size="sm"
                    variant="ghost"
                    label="Ver"
                    onClick={() => setDraft(draftOf(skill))}
                  />
                  <IconButton
                    icon="copy"
                    size="sm"
                    variant="ghost"
                    label="Duplicar para editar"
                    onClick={() => void duplicate(skill)}
                  />
                  <span
                    className="lock-btn"
                    role="img"
                    aria-label="Perícia do livro, não pode ser excluída"
                    title="Perícia do livro: não pode ser editada nem excluída. Duplique para fazer a sua."
                  >
                    <Icon name="lock" size={18} />
                  </span>
                </>
              ) : (
                <MoreMenu
                  label={`Mais ações de ${skill.name}`}
                  items={[
                    {
                      label: "Remover",
                      icon: "trash",
                      danger: true,
                      onSelect: () => void remove(skill),
                    },
                  ]}
                />
              )}
            </div>
            {rowError?.id === skill.id && view === "catalogo" && (
              <Alert tone="danger">{rowError.message}</Alert>
            )}
          </li>
        ))}
      </ul>
      {view === "removidas" && (
        <p className="details">
          Restaurar traz a perícia de volta para todas as fichas que a tinham. Sem ninguém usando,
          ela pode ser excluída de vez.
        </p>
      )}
      {draft && (
        <div className="form sub-form">
          {bookLocked && <Alert tone="warn">Perícias do livro não podem ser editadas.</Alert>}
          <TextField
            label="Nome da perícia"
            disabled={bookLocked}
            value={draft.name}
            maxLength={SKILL_NAME_MAX_LENGTH}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <SelectField
            label="STAT"
            disabled={bookLocked}
            value={draft.stat}
            onChange={(e) => setDraft({ ...draft, stat: e.target.value as StatKey })}
          >
            {STAT_KEYS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </SelectField>
          <TextField
            label="Grupo (opcional)"
            disabled={bookLocked}
            value={draft.category}
            maxLength={SKILL_CATEGORY_MAX_LENGTH}
            hint="Organiza a lista que o jogador vê."
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          />
          <TextArea
            label="O que a perícia faz"
            disabled={bookLocked}
            rows={5}
            value={draft.description}
            maxLength={SKILL_DESCRIPTION_MAX_LENGTH}
            placeholder="Escreva com as suas palavras: quando usar, o que o teste resolve."
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
          <div className="actions">
            {bookLocked && editing ? (
              <Button icon="copy" onClick={() => void duplicate(editing)}>
                Duplicar para editar
              </Button>
            ) : (
              <Button disabled={busy || !draft.name.trim()} onClick={() => void save()}>
                {draft.id === null ? "Criar perícia" : "Salvar"}
              </Button>
            )}
            <Button onClick={() => setDraft(null)}>Fechar</Button>
          </div>
        </div>
      )}
      {notice && <Alert tone="ok">{notice}</Alert>}
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}
