import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  checkExpression,
  CHARACTER_LIMITS,
  CHARACTER_NAME_FALLBACK,
  DEFAULT_SKILLS,
  deathSave,
  bookMaxHp,
  humanityMax,
  luckMax,
  parseVision,
  maxHp,
  seriouslyWoundedAt,
  skillTotal,
  STAT_KEYS,
  visionText,
  woundState,
  type CharacterData,
  type CharacterReply,
  type CharacterView,
  type RollReply,
  type RollRequest,
  type SkillEntry,
  type StatKey,
} from "@vtt/shared";

interface Props {
  character: CharacterView;
  onSave: (id: number, patch: Partial<CharacterData>) => Promise<CharacterReply>;
  onRoll: (request: RollRequest) => Promise<RollReply>;
  /** Somente leitura (ficha de outra pessoa). */
  readOnly?: boolean;
  /** Faixa de caminho (prancha 34): o que fica na ponta direita e para onde cada saída leva. */
  trail?: {
    /** Seta de voltar do celular e, no PC, o que o link "Fichas" faz (só o mestre tem o link). */
    onBack: () => void;
    onFichas?: () => void;
    actions?: ReactNode;
    /** Linha logo abaixo do caminho (seletor de dono do mestre no celular). */
    below?: ReactNode;
  };
}

import { Icon, type IconName } from "./icons";
import { useSkillCatalog } from "./skillCatalog";
import { InfoTip } from "./InfoTip";
import { SkillPicker } from "./SkillPicker";
import {
  InlineNum,
  Marked,
  matchRange,
  RankStepper,
  RoleMenu,
  SheetStrip,
  SheetTrail,
  WoundBadge,
  type SaveState,
} from "./sheetParts";
import {
  Badge,
  Button,
  ErrorText,
  IconButton,
  SegmentedFilter,
  Tabs,
  TextField,
  type TabItem,
} from "./ui";

type SheetTab = "ficha" | "cyberware" | "armas" | "equipamento";

/** Personagem na primeira aba; tudo que é item (implantes, armas, equipamento) em abas próprias. */
const SHEET_TABS: TabItem<SheetTab>[] = [
  { key: "ficha", label: "Ficha", icon: "sheet" },
  { key: "armas", label: "Armas", icon: "gun" },
  { key: "cyberware", label: "Cyberware", icon: "chip" },
  { key: "equipamento", label: "Equipamento", icon: "box" },
];

const SAVE_DELAY_MS = 600;

export function Vital({
  icon,
  label,
  value,
  max,
  tone,
}: {
  icon: IconName;
  label: string;
  value: number;
  max: number;
  tone: "ok" | "accent" | "turn";
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const barTone = tone === "ok" ? (value <= 0 ? "danger" : ratio <= 0.5 ? "turn" : "") : tone;
  return (
    <div className="vital">
      <div className="vital-head">
        <Icon name={icon} size={16} />
        {label}
        <b>
          {value}/{max}
        </b>
      </div>
      <div className={`bar ${barTone}`}>
        <i style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}

export function CharacterSheet({ character, onSave, onRoll, readOnly, trail }: Props) {
  const [data, setData] = useState<CharacterData>(character.data);
  const [syncedAt, setSyncedAt] = useState(character.updatedAt);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<SaveState>("salvo");
  const [message, setMessage] = useState<string>();
  const [tab, setTab] = useState<SheetTab>("ficha");
  const [query, setQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<"todas" | "nivel">("todas");
  const [seed, setSeed] = useState<{ text: string; n: number }>();
  const [titleHidden, setTitleHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { isGm, find: findListed } = useSkillCatalog();
  const pending = useRef<Partial<CharacterData>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);

  // Muda a ficha por fora (mestre, ou o próprio save voltando): adota, se não há edição em curso.
  if (character.updatedAt !== syncedAt && !dirty) {
    setSyncedAt(character.updatedAt);
    setData(character.data);
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  // No celular o título rola com o conteúdo: quando sai da tela, o ferimento passa para o caminho.
  useEffect(() => {
    const el = titleRef.current;
    const root = mainRef.current;
    if (!el || !root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setTitleHidden(!entry?.isIntersecting), {
      root,
      threshold: 0,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // "/" leva o foco para a busca de skills, como em outros campos de busca do sistema.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
          target.closest('[role="listbox"]'))
      ) {
        return;
      }
      e.preventDefault();
      setTab("ficha");
      requestAnimationFrame(() => searchRef.current?.focus());
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function flush() {
    const patch = pending.current;
    pending.current = {};
    setStatus("salvando");
    void onSave(character.id, patch).then((reply) => {
      if (reply.ok) {
        setStatus("salvo");
        setDirty(Object.keys(pending.current).length > 0);
      } else {
        // Devolve o que não foi salvo para tentar de novo junto com a próxima edição.
        pending.current = { ...patch, ...pending.current };
        setStatus("erro");
        setMessage(reply.error);
      }
    });
  }

  function edit<K extends keyof CharacterData>(key: K, value: CharacterData[K]) {
    setData((d) => ({ ...d, [key]: value }));
    pending.current = { ...pending.current, [key]: value };
    setDirty(true);
    setMessage(undefined);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  }

  const hpMax = maxHp(data);
  const total = (skill: SkillEntry) => skillTotal(data, skill);
  const roll = (expression: string, label: string) =>
    void onRoll({ expression, label }).then((reply) => {
      if (!reply.ok) setMessage(reply.error);
    });

  const updateSkill = (index: number, change: Partial<SkillEntry>) =>
    edit(
      "skills",
      data.skills.map((s, i) => (i === index ? { ...s, ...change } : s)),
    );

  function addDefaultSkills() {
    const have = new Set(data.skills.map((s) => s.name.toLowerCase()));
    edit(
      "skills",
      [...data.skills, ...DEFAULT_SKILLS.filter((s) => !have.has(s.name.toLowerCase()))].slice(
        0,
        CHARACTER_LIMITS.skills,
      ),
    );
  }

  const attackTotal = (skillName: string): number | null => {
    const skill = data.skills.find((s) => s.name.toLowerCase() === skillName.toLowerCase());
    return skill ? total(skill) : null;
  };

  const skillNames = data.skills.map((s) => s.name).filter(Boolean);
  const ro = readOnly === true;

  /** Lista de itens (armas, implantes, equipamento): editar, tirar e acrescentar. */
  const removeAt = <K extends "weapons" | "cyberware" | "gear">(key: K, i: number) =>
    edit(key, data[key].filter((_, j) => j !== i) as CharacterData[K]);

  const skillRow = (skill: SkillEntry, i: number) => {
    const listed = findListed(skill.name);
    // Removida pelo mestre (prancha 29): fica na ficha, riscada, com nível e total congelados.
    const removed = listed?.removed === true;
    const freeEdit = isGm && !ro && !removed;
    const frozen = ro || removed;
    return (
      <div key={i} className={`fh-skill${removed ? " removed" : ""}`}>
        <span className="fh-skill-name">
          {freeEdit ? (
            <input
              aria-label="Nome da perícia"
              value={skill.name}
              maxLength={40}
              onChange={(e) => updateSkill(i, { name: e.target.value })}
            />
          ) : (
            <span className="skill-name" aria-label="Nome da perícia" title={skill.name}>
              <Marked text={skill.name} query={query} />
            </span>
          )}
          {!listed && (
            <Badge tone="gm" icon="brush">
              Personalizada
            </Badge>
          )}
          {removed && (
            <Badge tone="muted" icon="trash">
              Removida
            </Badge>
          )}
          {listed && (
            <InfoTip label={removed ? "Sobre esta perícia" : `O que ${skill.name} faz`}>
              {removed
                ? `Esta perícia foi removida do catálogo pelo mestre. Nível ${skill.level} e total ${total(skill)} estão guardados e voltam se ela for restaurada.`
                : listed.description || "O mestre ainda não escreveu a descrição."}
            </InfoTip>
          )}
        </span>
        {freeEdit ? (
          <span className="fh-chip">
            <select
              aria-label="STAT da perícia"
              value={skill.stat}
              onChange={(e) => updateSkill(i, { stat: e.target.value as StatKey })}
            >
              {STAT_KEYS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </span>
        ) : (
          <span className="fh-chip" title="STAT da perícia">
            {skill.stat}
          </span>
        )}
        <span className="fh-level">
          <StepButton
            dir="minus"
            label={`Diminuir nível de ${skill.name}`}
            disabled={frozen || skill.level <= 0}
            onClick={() => updateSkill(i, { level: skill.level - 1 })}
          />
          <input
            aria-label="Nível da perícia"
            type="number"
            min={0}
            max={CHARACTER_LIMITS.skillLevel}
            value={skill.level}
            disabled={frozen}
            onChange={(e) => updateSkill(i, { level: Math.trunc(Number(e.target.value)) || 0 })}
          />
          <StepButton
            dir="plus"
            label={`Aumentar nível de ${skill.name}`}
            disabled={frozen || skill.level >= CHARACTER_LIMITS.skillLevel}
            onClick={() => updateSkill(i, { level: skill.level + 1 })}
          />
        </span>
        <b className="fh-total">{total(skill)}</b>
        <span className="fh-skill-actions">
          <IconButton
            icon="dice"
            size="sm"
            variant="ghost"
            label={`Rolar ${skill.name || "skill"}`}
            disabled={removed}
            onClick={() => roll(checkExpression(total(skill)), skill.name)}
          />
          {!ro && (
            <IconButton
              icon="trash"
              size="sm"
              variant="ghost"
              label={`Tirar ${skill.name || "skill"}`}
              onClick={() =>
                edit(
                  "skills",
                  data.skills.filter((_, j) => j !== i),
                )
              }
            />
          )}
        </span>
      </div>
    );
  };

  const wound = woundState(data);
  const q = query.trim();
  const withLevel = data.skills.filter((s) => s.level > 0).length;
  const shown = data.skills
    .map((skill, i) => ({ skill, i }))
    .filter(
      ({ skill }) =>
        (levelFilter === "todas" || skill.level > 0) && (!q || matchRange(skill.name, q)),
    );
  const filtered = q !== "" || levelFilter === "nivel";
  const foundInAll = data.skills.some((s) => !q || matchRange(s.name, q));
  const clearSearch = () => {
    setQuery("");
    searchRef.current?.focus();
  };
  // "Adicionar do catálogo" abre o seletor já com o texto digitado.
  const addFromCatalog = (empty = false) => {
    setSeed({ text: empty ? "" : q, n: (seed?.n ?? 0) + 1 });
    pickerRef.current?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className={`paper sh${scrolled ? " scrolled" : ""}`}>
      <SheetTrail
        name={data.handle || CHARACTER_NAME_FALLBACK}
        status={status}
        hideStatus={ro}
        onRetry={flush}
        onBack={trail?.onBack ?? (() => undefined)}
        onFichas={trail?.onFichas}
        actions={trail?.actions}
        wound={wound}
        titleHidden={titleHidden}
      />
      {trail?.below}
      <div
        className="sh-main"
        ref={mainRef}
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
      >
        <div className="sh-top">
          <div className="fh-id" ref={titleRef}>
            <span className="fh-avatar" aria-hidden="true">
              {initialsOf(data.handle)}
            </span>
            <div className="fh-who">
              <input
                className="fh-name"
                aria-label="Nome"
                placeholder="Nome"
                value={data.handle}
                maxLength={40}
                disabled={ro}
                onChange={(e) => edit("handle", e.target.value)}
              />
              <span className="fh-wound below">
                <WoundBadge wound={wound} />
              </span>
              <div className="fh-sub">
                <RoleMenu value={data.role} disabled={ro} onChange={(v) => edit("role", v)} />
                <RankStepper value={data.rank} disabled={ro} onChange={(v) => edit("rank", v)} />
                <span className="fh-wound inline">
                  <WoundBadge wound={wound} />
                </span>
              </div>
            </div>
            {!ro && (
              <div className="fh-actions">
                <Button
                  variant="primary"
                  icon="dice"
                  title="Rola 1d10 + REF"
                  onClick={() => roll(`1d10+${data.stats.REF}`, "Iniciativa")}
                >
                  Iniciativa
                </Button>
                <Button
                  variant="danger"
                  solid={wound === "mortal"}
                  title={`Rola 1d10 e precisa tirar menos que ${deathSave(data)}`}
                  onClick={() =>
                    roll("1d10", `Death Save (precisa tirar menos que ${deathSave(data)})`)
                  }
                >
                  Death Save
                </Button>
              </div>
            )}
          </div>
          {ro && (
            <div className="sh-ro" role="note">
              <Icon name="lock" size={16} />
              Somente leitura: só o dono da ficha e o mestre editam.
            </div>
          )}
          <Tabs
            tabs={SHEET_TABS.map((t) => ({
              ...t,
              total:
                t.key === "armas"
                  ? data.weapons.length
                  : t.key === "cyberware"
                    ? data.cyberware.length
                    : t.key === "equipamento"
                      ? data.gear.length
                      : undefined,
            }))}
            active={tab}
            onChange={setTab}
            label="Seções da ficha"
            row
            stack
          />
          {tab !== "ficha" && (
            <SheetStrip
              hp={data.hpCurrent}
              hpMax={hpMax}
              seriousAt={seriouslyWoundedAt(data)}
              wound={wound}
              headSp={data.headSp}
              bodySp={data.bodySp}
              humanity={data.humanityCurrent}
              humanityMax={humanityMax(data)}
            />
          )}
        </div>

        <div className="sh-scroll" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}>
          {tab === "ficha" && (
            <div className="fh" role="tabpanel" aria-label="Ficha">
              <section className="fh-sec" aria-label="Atributos">
                <SectionHead title="Atributos" />
                <div className="fh-stats">
                  {STAT_KEYS.map((key: StatKey) => (
                    <label className="fh-stat" key={key}>
                      <span>{key}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={CHARACTER_LIMITS.stat}
                        disabled={ro}
                        value={data.stats[key]}
                        onChange={(e) =>
                          edit("stats", {
                            ...data.stats,
                            [key]: Math.trunc(Number(e.target.value)) || 0,
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </section>

              <VitalsBlock
                data={data}
                readOnly={ro}
                edit={edit}
                saving={status === "salvando"}
                onRollDeathSave={() =>
                  roll("1d10", `Death Save (precisa tirar menos que ${deathSave(data)})`)
                }
              />

              <TableBlock
                meters={data.visionM}
                canEdit={isGm && !ro}
                onCommit={(meters) => edit("visionM", meters)}
              />

              <section className="fh-sec" aria-label="Perícias">
                <SectionHead
                  title="Perícias"
                  count={filtered ? `${shown.length} de ${data.skills.length}` : data.skills.length}
                >
                  {!ro && (
                    <Button
                      size="sm"
                      icon="plus"
                      aria-label="Adicionar perícia do catálogo"
                      onClick={() => addFromCatalog(true)}
                    >
                      Adicionar
                    </Button>
                  )}
                  {!ro && isGm && (
                    <>
                      <Button
                        size="sm"
                        title="Acrescentar as perícias do jogo que faltam"
                        onClick={addDefaultSkills}
                      >
                        Perícias do jogo
                      </Button>
                    </>
                  )}
                </SectionHead>
                {!ro && (
                  <div className="fh-picker" ref={pickerRef}>
                    <SkillPicker
                      have={data.skills}
                      seed={seed}
                      onAdd={(listed) =>
                        edit(
                          "skills",
                          [
                            ...data.skills,
                            { name: listed.name, stat: listed.stat, level: 0 },
                          ].slice(0, CHARACTER_LIMITS.skills),
                        )
                      }
                    />
                  </div>
                )}
                {data.skills.length === 0 ? (
                  <p className="details">Nenhuma perícia na ficha ainda.</p>
                ) : (
                  <>
                    <div className="fh-find">
                      <label className="fh-search">
                        <Icon name="search" size={18} />
                        <input
                          ref={searchRef}
                          aria-label="Buscar perícia na ficha"
                          placeholder="Buscar perícia"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          onKeyDown={(e) => {
                            // Esc limpa a busca; com ela vazia, o Esc segue e fecha a ficha.
                            if (e.key === "Escape" && query !== "") {
                              e.stopPropagation();
                              setQuery("");
                            }
                          }}
                        />
                        {query !== "" ? (
                          <button
                            type="button"
                            className="fh-search-x"
                            aria-label="Limpar busca"
                            onClick={clearSearch}
                          >
                            <Icon name="x" size={16} />
                          </button>
                        ) : (
                          <kbd aria-hidden="true">/</kbd>
                        )}
                      </label>
                      <SegmentedFilter
                        label="Filtro de perícias"
                        value={levelFilter}
                        onChange={setLevelFilter}
                        options={[
                          { key: "todas", label: "Todas", count: data.skills.length },
                          { key: "nivel", label: "Com nível", count: withLevel },
                        ]}
                      />
                    </div>
                    {shown.length === 0 ? (
                      <div className="fh-empty">
                        <p className="fh-empty-title">
                          <Icon name="search" size={18} />
                          {q && levelFilter === "nivel" && foundInAll
                            ? `Nenhuma perícia com nível para “${q}”.`
                            : q
                              ? `Nenhuma perícia encontrada para “${q}”.`
                              : "Nenhuma perícia com nível."}
                        </p>
                        <p className="details">
                          {q && levelFilter === "nivel" && foundInAll
                            ? "Há resultados em “Todas”, com nível 0."
                            : q
                              ? "A busca ignora acentos e maiúsculas. Talvez a perícia ainda não esteja na ficha."
                              : "Todas as perícias da ficha estão com nível 0."}
                        </p>
                        <div className="fh-empty-actions">
                          {levelFilter === "nivel" && (!q || foundInAll) && (
                            <Button size="sm" onClick={() => setLevelFilter("todas")}>
                              Ver em Todas
                            </Button>
                          )}
                          {q && (
                            <Button size="sm" icon="x" onClick={clearSearch}>
                              Limpar busca
                            </Button>
                          )}
                          {q && !ro && (
                            <Button
                              size="sm"
                              variant="ghost"
                              icon="plus"
                              onClick={() => addFromCatalog()}
                            >
                              Adicionar do catálogo
                            </Button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="fh-table">
                        {shown.map(({ skill, i }) => skillRow(skill, i))}
                      </div>
                    )}
                  </>
                )}
              </section>

              <section className="fh-sec" aria-label="História">
                <SectionHead title="História" />
                <div className="fh-table">
                  <Fold
                    label="Lifepath"
                    value={data.lifepath}
                    disabled={ro}
                    onValue={(v) => edit("lifepath", v)}
                  />
                  <Fold
                    label="Notas"
                    value={data.notes}
                    disabled={ro}
                    onValue={(v) => edit("notes", v)}
                  />
                </div>
              </section>
            </div>
          )}

          {tab === "cyberware" && (
            <div className="p-col sheet-tab" role="tabpanel" aria-label="Cyberware">
              <div className="p-strip-row">
                <h4 className="p-strip">Cyberware</h4>
                {!ro && (
                  <div className="p-strip-actions">
                    <Button
                      size="sm"
                      icon="plus"
                      onClick={() =>
                        edit("cyberware", [
                          ...data.cyberware,
                          { name: "Novo implante", humanityLoss: 0, notes: "" },
                        ])
                      }
                    >
                      Novo implante
                    </Button>
                  </div>
                )}
              </div>
              <div className="p-table">
                <div className="p-row p-head cyber">
                  <span className="grow">Implante</span>
                  <span className="w-loss">Perda de Humanity</span>
                  <span className="p-actions" />
                </div>
                {data.cyberware.map((item, i) => {
                  const update = (change: Partial<typeof item>) =>
                    edit(
                      "cyberware",
                      data.cyberware.map((c, j) => (j === i ? { ...c, ...change } : c)),
                    );
                  return (
                    <div className="p-row cyber" key={i}>
                      <span className="p-cell grow">
                        <input
                          aria-label="Implante"
                          value={item.name}
                          maxLength={40}
                          disabled={ro}
                          onChange={(e) => update({ name: e.target.value })}
                        />
                      </span>
                      <span className="p-cell w-loss mono">
                        <input
                          aria-label="Perda de Humanity"
                          type="number"
                          min={0}
                          max={99}
                          value={item.humanityLoss}
                          disabled={ro}
                          onChange={(e) =>
                            update({ humanityLoss: Math.trunc(Number(e.target.value)) || 0 })
                          }
                        />
                      </span>
                      <span className="p-actions">
                        {!ro && (
                          <IconButton
                            icon="trash"
                            size="sm"
                            variant="ghost"
                            label={`Tirar ${item.name || "implante"}`}
                            onClick={() => removeAt("cyberware", i)}
                          />
                        )}
                      </span>
                    </div>
                  );
                })}
                {Array.from({ length: Math.max(0, 2 - data.cyberware.length) }, (_, n) => (
                  <div className="p-row blank" key={`b${n}`} aria-hidden="true" />
                ))}
                <div className="p-row p-sum">
                  <span className="grow t-label">Perda total</span>
                  <b className="w-loss t-mono">
                    −{data.cyberware.reduce((sum, c) => sum + c.humanityLoss, 0)}
                  </b>
                  <span className="p-actions" />
                </div>
              </div>
            </div>
          )}

          {tab === "armas" && (
            <div className="p-col sheet-tab" role="tabpanel" aria-label="Armas">
              <div className="p-strip-row">
                <h4 className="p-strip">Armas</h4>
                {!ro && (
                  <div className="p-strip-actions">
                    <Button
                      size="sm"
                      icon="plus"
                      onClick={() =>
                        edit("weapons", [
                          ...data.weapons,
                          {
                            name: "Nova arma",
                            skill: "",
                            damage: "",
                            rof: 1,
                            ammo: 0,
                            ammoMax: 0,
                            notes: "",
                          },
                        ])
                      }
                    >
                      Nova arma
                    </Button>
                  </div>
                )}
              </div>
              <div className="p-table">
                <div className="p-row p-head weapons">
                  <span className="grow">Arma</span>
                  <span className="w-perícia">Perícia</span>
                  <span className="w-dmg">Dano</span>
                  <span className="w-rof">ROF</span>
                  <span className="w-ammo">Munição</span>
                  <span className="w-notes">Notas</span>
                  <span className="p-actions" />
                </div>
                {data.weapons.map((weapon, i) => {
                  const update = (change: Partial<typeof weapon>) =>
                    edit(
                      "weapons",
                      data.weapons.map((w, j) => (j === i ? { ...w, ...change } : w)),
                    );
                  const attack = attackTotal(weapon.skill);
                  // A skill foi apagada da ficha: a arma fica em erro até escolher outra.
                  const missingSkill = weapon.skill !== "" && !skillNames.includes(weapon.skill);
                  // A skill foi removida do catálogo: continua escolhida, mas não rola o ataque.
                  const removedSkill = !missingSkill && findListed(weapon.skill)?.removed === true;
                  return (
                    <div
                      className={`p-row weapons${missingSkill || removedSkill ? " invalid" : ""}`}
                      key={i}
                    >
                      <span className="p-cell grow w-name">
                        <input
                          aria-label="Arma"
                          placeholder="Arma"
                          value={weapon.name}
                          maxLength={40}
                          disabled={ro}
                          onChange={(e) => update({ name: e.target.value })}
                        />
                      </span>
                      <span
                        className={`p-cell w-skill${missingSkill || removedSkill ? " invalid" : ""}`}
                        title={
                          removedSkill
                            ? "Essa perícia foi removida. Escolha outra para rolar o ataque."
                            : undefined
                        }
                      >
                        <select
                          aria-label="Perícia da arma"
                          aria-invalid={missingSkill || removedSkill || undefined}
                          value={missingSkill ? "" : weapon.skill}
                          disabled={ro}
                          onChange={(e) => update({ skill: e.target.value })}
                        >
                          <option value="">Escolher perícia</option>
                          {skillNames.map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </span>
                      <span className="p-cell w-dmg mono">
                        <input
                          aria-label="Dano"
                          value={weapon.damage}
                          maxLength={30}
                          placeholder="3d6"
                          disabled={ro}
                          onChange={(e) => update({ damage: e.target.value })}
                        />
                      </span>
                      <span className="p-cell w-rof mono">
                        <input
                          aria-label="ROF"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={10}
                          step={1}
                          value={weapon.rof}
                          disabled={ro}
                          onChange={(e) => update({ rof: Math.trunc(Number(e.target.value)) || 0 })}
                        />
                      </span>
                      <span className="p-cell w-ammo mono ammo">
                        <input
                          aria-label="Munição"
                          type="number"
                          min={0}
                          max={999}
                          value={weapon.ammo}
                          disabled={ro}
                          onChange={(e) =>
                            update({ ammo: Math.trunc(Number(e.target.value)) || 0 })
                          }
                        />
                        <span>/</span>
                        <input
                          aria-label="Carregador"
                          type="number"
                          min={0}
                          max={999}
                          value={weapon.ammoMax}
                          disabled={ro}
                          onChange={(e) =>
                            update({ ammoMax: Math.trunc(Number(e.target.value)) || 0 })
                          }
                        />
                      </span>
                      <span className="p-cell w-notes">
                        <input
                          aria-label="Notas da arma"
                          placeholder="Notas"
                          value={weapon.notes}
                          maxLength={CHARACTER_LIMITS.textShort}
                          disabled={ro}
                          onChange={(e) => update({ notes: e.target.value })}
                        />
                      </span>
                      <span className="p-actions">
                        <IconButton
                          icon="dice"
                          size="sm"
                          variant="ghost"
                          label={`Atacar com ${weapon.name || "arma"}${attack === null ? " (perícia não encontrada: +0)" : ` (+${attack})`}`}
                          disabled={removedSkill}
                          onClick={() =>
                            roll(checkExpression(attack ?? 0), `Ataque: ${weapon.name}`)
                          }
                        />
                        <IconButton
                          icon="heart"
                          size="sm"
                          variant="ghost"
                          label={`Rolar dano de ${weapon.name || "arma"}`}
                          disabled={!weapon.damage}
                          onClick={() => roll(weapon.damage, `Dano: ${weapon.name}`)}
                        />
                        {!ro && (
                          <IconButton
                            icon="trash"
                            size="sm"
                            variant="ghost"
                            label={`Tirar ${weapon.name || "arma"}`}
                            onClick={() => removeAt("weapons", i)}
                          />
                        )}
                      </span>
                      {missingSkill && (
                        <span className="p-error" role="alert">
                          Escolha uma perícia da ficha.
                        </span>
                      )}
                    </div>
                  );
                })}
                {Array.from({ length: Math.max(0, 2 - data.weapons.length) }, (_, n) => (
                  <div className="p-row blank" key={`b${n}`} aria-hidden="true" />
                ))}
              </div>
            </div>
          )}

          {tab === "equipamento" && (
            <div className="p-col sheet-tab" role="tabpanel" aria-label="Equipamento">
              <div className="p-strip-row">
                <h4 className="p-strip">Equipamento</h4>
                {!ro && (
                  <div className="p-strip-actions">
                    <Button
                      size="sm"
                      icon="plus"
                      onClick={() =>
                        edit("gear", [...data.gear, { name: "Novo item", qty: 1, notes: "" }])
                      }
                    >
                      Novo item
                    </Button>
                  </div>
                )}
              </div>
              <div className="p-table">
                <div className="p-row p-head gear">
                  <span className="grow">Item</span>
                  <span className="w-qty">Qtd.</span>
                  <span className="p-actions" />
                </div>
                {data.gear.map((item, i) => {
                  const update = (change: Partial<typeof item>) =>
                    edit(
                      "gear",
                      data.gear.map((g, j) => (j === i ? { ...g, ...change } : g)),
                    );
                  return (
                    <div className="p-row gear" key={i}>
                      <span className="p-cell grow">
                        <input
                          aria-label="Item"
                          value={item.name}
                          maxLength={40}
                          disabled={ro}
                          onChange={(e) => update({ name: e.target.value })}
                        />
                      </span>
                      <span className="p-cell w-qty mono">
                        <input
                          aria-label="Quantidade"
                          type="number"
                          min={0}
                          max={9999}
                          value={item.qty}
                          disabled={ro}
                          onChange={(e) => update({ qty: Math.trunc(Number(e.target.value)) || 0 })}
                        />
                      </span>
                      <span className="p-actions">
                        {!ro && (
                          <IconButton
                            icon="trash"
                            size="sm"
                            variant="ghost"
                            label={`Tirar ${item.name || "item"}`}
                            onClick={() => removeAt("gear", i)}
                          />
                        )}
                      </span>
                    </div>
                  );
                })}
                {Array.from({ length: Math.max(0, 2 - data.gear.length) }, (_, n) => (
                  <div className="p-row blank" key={`b${n}`} aria-hidden="true" />
                ))}
                <div className="p-row p-sum">
                  <span className="grow t-label">Eurodólares</span>
                  <span className="p-cell w-eddies mono">
                    <input
                      aria-label="Eurodólares"
                      type="number"
                      min={0}
                      max={99_999_999}
                      value={data.eddies}
                      disabled={ro}
                      onChange={(e) => edit("eddies", Math.trunc(Number(e.target.value)) || 0)}
                    />
                  </span>
                  <span className="p-actions" />
                </div>
              </div>
            </div>
          )}

          {!ro && <p className="details p-foot">Salva sozinha a cada mudança.</p>}
          <ErrorText>{message}</ErrorText>
        </div>
      </div>
    </div>
  );
}

/** Cabeçalho de seção (prancha 21): marca, título, contador, linha fina e a ação na ponta direita. */
function SectionHead({
  title,
  count,
  children,
}: {
  title: string;
  count?: number | string;
  children?: ReactNode;
}) {
  return (
    <div className="fh-head">
      <i className="fh-mark" aria-hidden="true" />
      <h4 className="fh-title">{title}</h4>
      {count !== undefined && <Badge>{count}</Badge>}
      <span className="fh-rule" />
      {children}
    </div>
  );
}

/** Iniciais para o bloco de identificação: a primeira letra de até duas palavras do nome. */
function initialsOf(handle: string): string {
  const letters = handle
    .split(/\s+/)
    .map((w) => w.match(/\p{L}/u)?.[0] ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .join("");
  return (letters || "?").toUpperCase();
}

/** Linha que abre e fecha (prancha 21, "História"): rótulo, prévia e, aberta, o campo de texto. */
function Fold({
  label,
  value,
  disabled,
  onValue,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onValue: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const preview = value.trim().split("\n")[0];
  return (
    <div className={`fh-fold${open ? " open" : ""}`}>
      <button
        type="button"
        className="fh-fold-head"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="chevr" size={16} />
        <span className="t-label">{label}</span>
        <span className={`fh-fold-preview${preview ? "" : " empty"}`}>
          {preview || (disabled ? "Vazio" : "Toque para escrever")}
        </span>
      </button>
      {open && (
        <div className="field fh-fold-body">
          <textarea
            aria-label={label}
            rows={6}
            maxLength={CHARACTER_LIMITS.textLong}
            value={value}
            disabled={disabled}
            onChange={(e) => onValue(e.target.value)}
          />
        </div>
      )}
    </div>
  );
}

/** Botão − ou + de 36 px (prancha 32). */
function StepButton({
  dir,
  label,
  disabled,
  onClick,
}: {
  dir: "minus" | "plus";
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return <IconButton icon={dir} size="sm" label={label} disabled={disabled} onClick={onClick} />;
}

type EditFn = <K extends keyof CharacterData>(key: K, value: CharacterData[K]) => void;

/** Número atual e máximo juntos, na mesma linha de base ("35 / 50"). */
function Num({
  value,
  max,
  size,
  error,
}: {
  value: number;
  max?: number;
  size: "xl" | "lg" | "md";
  error?: boolean;
}) {
  return (
    <span className={`vs-pair ${size}${error ? " error" : ""}`}>
      <span className="vs-num">{value}</span>
      {max !== undefined && <span className="vs-max">/ {max}</span>}
    </span>
  );
}

/**
 * Bloco "Vitais" (pranchas 32 e 33): uma faixa de células divididas por linhas finas que
 * preenchem a linha. Cada célula tem largura-base e cresce; quem não cabe desce sozinho, pela
 * largura do bloco. HP é a única com − e + à mostra; os outros números se editam clicando.
 */
function VitalsBlock({
  data,
  readOnly,
  edit,
  saving,
  onRollDeathSave,
}: {
  data: CharacterData;
  readOnly: boolean;
  edit: EditFn;
  saving: boolean;
  onRollDeathSave: () => void;
}) {
  const [editingMax, setEditingMax] = useState(false);
  const hpMax = maxHp(data);
  const humMax = humanityMax(data);
  const lkMax = luckMax(data);
  const wound = woundState(data);
  const serious = seriouslyWoundedAt(data);
  const hpOver = data.hpCurrent > hpMax;
  const zero = wound === "mortal";
  const ratio = (v: number, m: number) => (m > 0 ? Math.min(1, Math.max(0, v / m)) : 0);
  const hpTone = zero ? "danger" : wound === "serious" ? "turn" : "ok";
  const setHp = (n: number) => edit("hpCurrent", Math.max(0, n));
  const emp = Math.floor(data.humanityCurrent / 10);
  const ro = readOnly;
  return (
    <section className={`fh-sec vs-sec${ro ? " ro" : ""}`} aria-label="Vitais e armadura">
      <SectionHead title="Vitais">
        {!ro && (
          <Button
            size="sm"
            variant={editingMax ? "primary" : "secondary"}
            icon="pencil"
            aria-pressed={editingMax}
            onClick={() => setEditingMax((v) => !v)}
          >
            Editar máximos
          </Button>
        )}
      </SectionHead>
      {editingMax && <MaxEditor data={data} edit={edit} onClose={() => setEditingMax(false)} />}
      <div className="vs-grid">
        <div className={`vs-cell vs-hp${zero ? " zero" : ""}`}>
          <div className="vs-top">
            <span className={`vs-ico ${hpTone}`}>
              <Icon name="heart" size={16} />
            </span>
            <span className="vs-label">HP</span>
            <InlineNum
              value={data.hpCurrent}
              label="HP atual"
              max={hpMax}
              disabled={ro}
              tone={zero || hpOver ? "danger" : undefined}
              width={56}
              after={<span className="vs-max">/ {hpMax}</span>}
              onCommit={setHp}
            >
              <Num value={data.hpCurrent} max={hpMax} size="xl" error={zero || hpOver} />
            </InlineNum>
            <WoundBadge wound={wound} />
            <span className="vs-spacer" />
            {saving ? (
              <span className="vs-saving" role="status">
                <span className="spin">
                  <Icon name="refresh" size={14} />
                </span>
                Salvando…
              </span>
            ) : (
              <span className="vs-steps">
                <IconButton
                  icon="minus"
                  size="sm"
                  label="Perder 1 de HP"
                  disabled={ro || data.hpCurrent <= 0}
                  onClick={() => setHp(data.hpCurrent - 1)}
                />
                <IconButton
                  icon="plus"
                  size="sm"
                  label="Ganhar 1 de HP"
                  disabled={ro || data.hpCurrent >= hpMax}
                  onClick={() => setHp(Math.min(data.hpCurrent + 1, hpMax))}
                />
              </span>
            )}
          </div>
          <div className="vs-bar hp" aria-hidden="true">
            <i className={hpTone} style={{ width: `${ratio(data.hpCurrent, hpMax) * 100}%` }} />
            <b style={{ left: `${ratio(serious, hpMax) * 100}%` }} />
          </div>
        </div>

        <div className="vs-cell vs-hum">
          <div className="vs-top">
            <span className="vs-ico hum">
              <Icon name="chip" size={16} />
            </span>
            <span className="vs-label">Humanity</span>
          </div>
          <div className="vs-line">
            <InlineNum
              value={data.humanityCurrent}
              label="Humanity atual"
              max={humMax}
              disabled={ro}
              onCommit={(n) => edit("humanityCurrent", n)}
            >
              <Num value={data.humanityCurrent} max={humMax} size="lg" />
            </InlineNum>
            <span className="vs-rule" aria-hidden="true" />
            <span className="vs-label dim">EMP</span>
            <InlineNum
              value={emp}
              label="EMP atual"
              max={Math.floor(humMax / 10)}
              disabled={ro}
              onCommit={(n) =>
                edit("humanityCurrent", Math.min(humMax, n * 10 + (data.humanityCurrent % 10)))
              }
            >
              <Num value={emp} size="lg" />
            </InlineNum>
          </div>
          <div className="vs-bar hum" aria-hidden="true">
            <i style={{ width: `${ratio(data.humanityCurrent, humMax) * 100}%` }} />
          </div>
        </div>

        <div className="vs-cell vs-sp">
          <div className="vs-top">
            <span className="vs-ico sp">
              <Icon name="shield" size={16} />
            </span>
            <span className="vs-label">Armadura (SP)</span>
          </div>
          <div className="vs-line">
            {(
              [
                ["Cabeça", "headSp", "headSpMax"],
                ["Corpo", "bodySp", "bodySpMax"],
              ] as const
            ).map(([label, key, maxKey], n) => (
              <span className="vs-sp-item" key={key}>
                {n > 0 && <span className="vs-gap" aria-hidden="true" />}
                <span className="vs-label dim">{label}</span>
                <InlineNum
                  value={data[key]}
                  label={`SP ${label.toLowerCase()}`}
                  max={data[maxKey]}
                  disabled={ro}
                  onCommit={(v) => edit(key, v)}
                >
                  <Num value={data[key]} max={data[maxKey]} size="lg" />
                </InlineNum>
              </span>
            ))}
          </div>
        </div>

        <div className="vs-cell vs-luck">
          <div className="vs-top">
            <span className="vs-ico luck">
              <Icon name="bolt" size={16} />
            </span>
            <span className="vs-label">Luck</span>
            <span className="vs-spacer" />
            <span className="vs-small">
              {data.luckCurrent} / {lkMax}
            </span>
          </div>
          <div className="vs-marks">
            {Array.from({ length: Math.min(lkMax, CHARACTER_LIMITS.stat) }, (_, n) => (
              <button
                key={n}
                type="button"
                className="vs-mark"
                aria-label={`Luck ${n + 1}`}
                aria-pressed={n < data.luckCurrent}
                disabled={ro}
                onClick={() => edit("luckCurrent", data.luckCurrent === n + 1 ? n : n + 1)}
              />
            ))}
          </div>
        </div>

        <div className={`vs-cell vs-ds${zero ? " zero" : ""}`}>
          <div className="vs-top">
            <span className={`vs-ico ${zero ? "danger" : "ds"}`}>
              <Icon name="skull" size={16} />
            </span>
            <span className="vs-label">Death Save</span>
          </div>
          <div className="vs-line">
            <InlineNum
              value={deathSave(data)}
              label="Death Save (é o BODY)"
              max={CHARACTER_LIMITS.stat}
              disabled={ro}
              onCommit={(n) => edit("stats", { ...data.stats, BODY: n })}
            >
              <Num value={deathSave(data)} size="lg" />
            </InlineNum>
            <span className="vs-spacer" />
            {!ro && (
              <Button
                size="sm"
                variant="danger"
                solid={zero}
                icon="dice"
                title={`Rola 1d10 e precisa tirar menos que ${deathSave(data)}`}
                onClick={onRollDeathSave}
              >
                Rolar
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/** O alcance como aparece no campo depois de salvo: "30 m". Vazio = sem visão. */
const visionField = (meters: number | null): string => (meters === null ? "" : `${meters} m`);

/**
 * Bloco "Na mesa" (prancha 46): o "Alcance de visão", que decide até onde a névoa abre em volta do
 * token com a visão automática ligada. Aceita metros ou casas e mostra a conversão; vazio quer dizer
 * "sem visão". Só o mestre edita; o jogador vê o valor como "Definido pelo mestre".
 */
function TableBlock({
  meters,
  canEdit,
  onCommit,
}: {
  meters: number | null;
  canEdit: boolean;
  onCommit: (meters: number | null) => void;
}) {
  const [text, setText] = useState(visionField(meters));
  const [seen, setSeen] = useState(meters);
  // Mudou por fora (outra aba, o próprio save voltando): o campo acompanha.
  if (meters !== seen) {
    setSeen(meters);
    setText(visionField(meters));
  }
  const parsed = parseVision(text);
  const error = parsed.ok ? undefined : parsed.error;
  const typed = parsed.ok && parsed.meters !== null ? visionText(parsed.meters) : null;
  // Mostra a conversão para a outra unidade: digitou casas, mostra metros; senão, mostra casas.
  const inSquares = parsed.ok && parsed.unit === "casas";
  const hint =
    typed && !canEdit
      ? `${typed.meters} · ${typed.squares}`
      : typed
        ? `= ${inSquares ? typed.meters : typed.squares}`
        : "Vazio quer dizer sem visão";
  const commit = () => {
    if (!parsed.ok) return;
    setText(visionField(parsed.meters));
    if (parsed.meters !== meters) onCommit(parsed.meters);
  };
  return (
    <section className="fh-sec" aria-label="Na mesa">
      <SectionHead title="Na mesa">
        {!canEdit && <Badge tone="gm">Definido pelo mestre</Badge>}
      </SectionHead>
      <TextField
        label="Alcance de visão"
        value={text}
        placeholder="Sem visão"
        inputMode="text"
        autoComplete="off"
        maxLength={16}
        disabled={!canEdit}
        error={error}
        hint={hint}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </section>
  );
}

/** "Editar máximos": todos os máximos num lugar só, em grade, com Cancelar e Salvar. */
function MaxEditor({
  data,
  edit,
  onClose,
}: {
  data: CharacterData;
  edit: EditFn;
  onClose: () => void;
}) {
  const [hp, setHp] = useState(maxHp(data));
  const [hum, setHum] = useState(humanityMax(data));
  const [luck, setLuck] = useState(luckMax(data));
  const [head, setHead] = useState(data.headSpMax);
  const [body, setBody] = useState(data.bodySpMax);
  const field = (label: string, value: number, set: (n: number) => void, max: number) => (
    <TextField
      label={label}
      type="number"
      mono
      min={0}
      max={max}
      value={value}
      onChange={(e) => set(Math.min(max, Math.max(0, Math.trunc(Number(e.target.value)) || 0)))}
    />
  );
  const save = () => {
    // Igual ao do livro volta a seguir os STATs.
    edit("maxOverrides", {
      hp: hp === bookMaxHp(data) ? null : hp,
      humanity: hum === data.stats.EMP * 10 ? null : hum,
      luck: luck === data.stats.LUCK ? null : luck,
    });
    edit("headSpMax", head);
    edit("bodySpMax", body);
    onClose();
  };
  return (
    <div className="vs-maxes">
      <div className="vs-maxes-head">
        <Icon name="pencil" size={16} />
        <span className="t-label">Máximos</span>
        <span className="grow" />
        <span className="details">Mudam pouco; ficam aqui.</span>
      </div>
      <div className="vs-max-grid">
        {field("HP máx.", hp, setHp, CHARACTER_LIMITS.hp)}
        {field("Humanity máx.", hum, setHum, 999)}
        {field("Luck máx.", luck, setLuck, CHARACTER_LIMITS.stat)}
        {field("SP cabeça máx.", head, setHead, 30)}
        {field("SP corpo máx.", body, setBody, 30)}
      </div>
      <div className="actions">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button variant="primary" onClick={save}>
          Salvar
        </Button>
      </div>
    </div>
  );
}
