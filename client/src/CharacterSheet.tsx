import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  checkExpression,
  CHARACTER_LIMITS,
  DEFAULT_SKILLS,
  deathSave,
  bookMaxHp,
  humanityMax,
  luckMax,
  maxHp,
  seriouslyWoundedAt,
  skillTotal,
  STAT_KEYS,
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
}

import { Icon, type IconName } from "./icons";
import { useSkillCatalog } from "./skillCatalog";
import { InfoTip } from "./InfoTip";
import { SkillPicker } from "./SkillPicker";
import { Badge, Button, ErrorText, IconButton, Tabs, type TabItem } from "./ui";

type SheetTab = "ficha" | "cyberware" | "armas" | "equipamento";

/** Personagem na primeira aba; tudo que é item (implantes, armas, equipamento) em abas próprias. */
const SHEET_TABS: TabItem<SheetTab>[] = [
  { key: "ficha", label: "Ficha", icon: "sheet" },
  { key: "armas", label: "Armas", icon: "gun" },
  { key: "cyberware", label: "Cyberware", icon: "chip" },
  { key: "equipamento", label: "Equipamento", icon: "box" },
];

type SaveState = "salvo" | "salvando" | "erro";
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

export function CharacterSheet({ character, onSave, onRoll, readOnly }: Props) {
  const [data, setData] = useState<CharacterData>(character.data);
  const [syncedAt, setSyncedAt] = useState(character.updatedAt);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<SaveState>("salvo");
  const [message, setMessage] = useState<string>();
  const [tab, setTab] = useState<SheetTab>("ficha");
  const { isGm, find: findListed } = useSkillCatalog();
  const pending = useRef<Partial<CharacterData>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Muda a ficha por fora (mestre, ou o próprio save voltando): adota, se não há edição em curso.
  if (character.updatedAt !== syncedAt && !dirty) {
    setSyncedAt(character.updatedAt);
    setData(character.data);
  }

  useEffect(() => () => clearTimeout(timer.current), []);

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
      <div key={i}>
        <div className={`p-skill${removed ? " removed" : ""}`}>
          <span className="p-cell grow">
            {freeEdit ? (
              <input
                aria-label="Nome da skill"
                value={skill.name}
                maxLength={40}
                onChange={(e) => updateSkill(i, { name: e.target.value })}
              />
            ) : (
              <span className="skill-name" aria-label="Nome da skill">
                {skill.name}
              </span>
            )}
          </span>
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
            <InfoTip label={removed ? "Sobre esta skill" : `O que ${skill.name} faz`}>
              {removed
                ? `Esta skill foi removida do catálogo pelo mestre. Nível ${skill.level} e total ${total(skill)} estão guardados e voltam se ela for restaurada.`
                : listed.description || "O mestre ainda não escreveu a descrição."}
            </InfoTip>
          )}
          <span className="p-cell stat">
            <select
              aria-label="STAT da skill"
              value={skill.stat}
              disabled={!freeEdit}
              onChange={(e) => updateSkill(i, { stat: e.target.value as StatKey })}
            >
              {STAT_KEYS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </span>
          <span className="p-level">
            <button
              type="button"
              className="p-step only-mobile"
              aria-label={`Diminuir nível de ${skill.name}`}
              disabled={frozen || skill.level <= 0}
              onClick={() => updateSkill(i, { level: skill.level - 1 })}
            >
              <Icon name="minus" size={16} />
            </button>
            <span className="p-cell lvl">
              <input
                aria-label="Nível da skill"
                type="number"
                min={0}
                max={CHARACTER_LIMITS.skillLevel}
                value={skill.level}
                disabled={frozen}
                onChange={(e) => updateSkill(i, { level: Math.trunc(Number(e.target.value)) || 0 })}
              />
            </span>
            <button
              type="button"
              className="p-step only-mobile"
              aria-label={`Aumentar nível de ${skill.name}`}
              disabled={frozen || skill.level >= CHARACTER_LIMITS.skillLevel}
              onClick={() => updateSkill(i, { level: skill.level + 1 })}
            >
              <Icon name="plus" size={16} />
            </button>
          </span>
          <b className="p-total">{total(skill)}</b>
          <span className="p-actions">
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
      </div>
    );
  };
  const skillHead = (
    <div className="p-skill p-head">
      <span className="grow">Skill</span>
      <span className="stat">STAT</span>
      <span className="p-level">Nív.</span>
      <span className="p-total">Total</span>
      <span className="p-actions" />
    </div>
  );

  return (
    <div className="paper">
      <div className="p-band">
        <span className="p-brand">SALANDRA</span>
        <span className="p-title">Ficha de personagem</span>
        <span className="grow" />
        <span className="save-state" role="status">
          {ro ? (
            <Badge icon="lock">Somente leitura</Badge>
          ) : status === "salvo" ? (
            <Badge tone="ok" icon="check">
              Salvo
            </Badge>
          ) : status === "salvando" ? (
            <Badge tone="accent" icon="refresh">
              Salvando…
            </Badge>
          ) : (
            <Badge tone="danger" icon="alert">
              Não salvou
            </Badge>
          )}
        </span>
      </div>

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
        <div className="sheet-hp-strip" role="status" aria-label="Resumo de vida">
          <Vital icon="heart" label="HP" value={data.hpCurrent} max={hpMax} tone="ok" />
          <Vital icon="shield" label="SP" value={data.bodySp} max={data.bodySpMax} tone="accent" />
          <Vital
            icon="user"
            label="Humanity"
            value={data.humanityCurrent}
            max={humanityMax(data)}
            tone="turn"
          />
        </div>
      )}

      {tab === "ficha" && (
        <div role="tabpanel" aria-label="Ficha">
          <div className="p-grid id">
            <Box label="Nome" className="span2">
              <input
                value={data.handle}
                maxLength={40}
                disabled={ro}
                onChange={(e) => edit("handle", e.target.value)}
              />
            </Box>
            <Box label="Role" className="span2">
              <input
                value={data.role}
                maxLength={40}
                disabled={ro}
                onChange={(e) => edit("role", e.target.value)}
              />
            </Box>
            <Box label="Rank">
              <NumInput
                value={data.rank}
                min={0}
                max={10}
                disabled={ro}
                onValue={(n) => edit("rank", n)}
              />
            </Box>
            <div className="p-box p-roll">
              <Button
                size="sm"
                icon="dice"
                onClick={() => roll(`1d10+${data.stats.REF}`, "Iniciativa")}
              >
                Iniciativa 1d10+REF
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  roll("1d10", `Death Save (precisa tirar menos que ${deathSave(data)})`)
                }
              >
                Death Save
              </Button>
            </div>
          </div>

          <div className="p-grid stats">
            {STAT_KEYS.map((key: StatKey) => (
              <Box label={key} key={key} big>
                <input
                  type="number"
                  min={0}
                  max={CHARACTER_LIMITS.stat}
                  disabled={ro}
                  value={data.stats[key]}
                  onChange={(e) =>
                    edit("stats", { ...data.stats, [key]: Math.trunc(Number(e.target.value)) || 0 })
                  }
                />
              </Box>
            ))}
          </div>

          <div className="p-cols">
            <div className="p-col">
              <VitalsBlock data={data} readOnly={ro} edit={edit} />
            </div>

            <div className="p-col">
              <div className="p-strip-row">
                <h4 className="p-strip">Skills</h4>
                {!ro && (
                  <div className="p-strip-actions">
                    <SkillPicker
                      have={data.skills}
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
                    {isGm && (
                      <>
                        <Button
                          size="sm"
                          icon="plus"
                          onClick={() =>
                            edit("skills", [
                              ...data.skills,
                              { name: "Nova skill", stat: "INT", level: 0 },
                            ])
                          }
                        >
                          Nova skill (fora do catálogo)
                        </Button>
                        <Button size="sm" onClick={addDefaultSkills}>
                          Acrescentar as skills do jogo
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="p-table">
                {skillHead}
                {data.skills.map((skill, i) => skillRow(skill, i))}
              </div>
            </div>
          </div>

          <h4 className="p-strip">História e notas</h4>
          <div className="p-grid story">
            <Box label="Lifepath" area>
              <textarea
                rows={6}
                maxLength={CHARACTER_LIMITS.textLong}
                value={data.lifepath}
                disabled={ro}
                onChange={(e) => edit("lifepath", e.target.value)}
              />
            </Box>
            <Box label="Notas" area>
              <textarea
                rows={6}
                maxLength={CHARACTER_LIMITS.textLong}
                value={data.notes}
                disabled={ro}
                onChange={(e) => edit("notes", e.target.value)}
              />
            </Box>
          </div>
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
              <span className="w-skill">Skill</span>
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
                        ? "Essa skill foi removida. Escolha outra para rolar o ataque."
                        : undefined
                    }
                  >
                    <select
                      aria-label="Skill da arma"
                      aria-invalid={missingSkill || removedSkill || undefined}
                      value={missingSkill ? "" : weapon.skill}
                      disabled={ro}
                      onChange={(e) => update({ skill: e.target.value })}
                    >
                      <option value="">Escolher skill</option>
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
                      onChange={(e) => update({ ammo: Math.trunc(Number(e.target.value)) || 0 })}
                    />
                    <span>/</span>
                    <input
                      aria-label="Carregador"
                      type="number"
                      min={0}
                      max={999}
                      value={weapon.ammoMax}
                      disabled={ro}
                      onChange={(e) => update({ ammoMax: Math.trunc(Number(e.target.value)) || 0 })}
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
                      label={`Atacar com ${weapon.name || "arma"}${attack === null ? " (skill não encontrada: +0)" : ` (+${attack})`}`}
                      disabled={removedSkill}
                      onClick={() => roll(checkExpression(attack ?? 0), `Ataque: ${weapon.name}`)}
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
                      Escolha uma skill da ficha.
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

      {ro && (
        <p className="details p-foot">
          Somente leitura: outra pessoa edita ou é a ficha de outro jogador.
        </p>
      )}
      {!ro && <p className="details p-foot">Salva sozinha a cada mudança.</p>}
      <ErrorText>{message}</ErrorText>
    </div>
  );
}

function NumInput({
  value,
  min,
  max,
  disabled,
  onValue,
}: {
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onValue: (n: number) => void;
}) {
  return (
    <input
      type="number"
      min={min}
      max={max}
      value={value}
      disabled={disabled}
      onChange={(e) => onValue(Math.trunc(Number(e.target.value)) || 0)}
    />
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

/** Número grande e o máximo juntos, na mesma linha de base ("35 / 50"). */
function Pair({
  value,
  max,
  size,
  label,
  error,
  disabled,
  onValue,
}: {
  value: number;
  max: number;
  size: "xl" | "lg" | "md";
  label: string;
  error?: boolean;
  disabled: boolean;
  onValue?: (n: number) => void;
}) {
  return (
    <span className={`vt-pair ${size}${error ? " error" : ""}`}>
      {onValue ? (
        <input
          className="vt-num"
          type="number"
          aria-label={label}
          min={0}
          max={CHARACTER_LIMITS.hp}
          value={value}
          disabled={disabled}
          style={{ width: `${Math.max(1, String(value).length) + 0.6}ch` }}
          onChange={(e) => onValue(Math.max(0, Math.trunc(Number(e.target.value)) || 0))}
        />
      ) : (
        <b className="vt-num">{value}</b>
      )}
      <span className="vt-max">/ {max}</span>
    </span>
  );
}

type EditFn = <K extends keyof CharacterData>(key: K, value: CharacterData[K]) => void;

/**
 * Bloco "Vitais e armadura" (prancha 32, proposta A): cartões do tamanho do conteúdo, valor e
 * máximo juntos, HP em destaque com −5, −1, +1 e +5, e os máximos editados num modo à parte.
 */
function VitalsBlock({
  data,
  readOnly,
  edit,
}: {
  data: CharacterData;
  readOnly: boolean;
  edit: EditFn;
}) {
  const [editingMax, setEditingMax] = useState(false);
  const hpMax = maxHp(data);
  const humMax = humanityMax(data);
  const lkMax = luckMax(data);
  const wound = woundState(data);
  const serious = seriouslyWoundedAt(data);
  const hpOver = data.hpCurrent > hpMax;
  const ratio = (v: number, m: number) => (m > 0 ? Math.min(1, Math.max(0, v / m)) : 0);
  const hpTone = data.hpCurrent <= 0 ? "danger" : data.hpCurrent <= serious ? "turn" : "ok";
  const setHp = (n: number) => edit("hpCurrent", Math.max(0, n));
  const emp = Math.floor(data.humanityCurrent / 10);
  const ro = readOnly;
  return (
    <section className="vt" aria-label="Vitais e armadura">
      <div className="p-strip-row">
        <h4 className="p-strip">Vitais e armadura</h4>
        {!ro && !editingMax && (
          <div className="p-strip-actions">
            <Button size="sm" variant="ghost" icon="note" onClick={() => setEditingMax(true)}>
              Editar máximos
            </Button>
          </div>
        )}
      </div>
      {editingMax ? (
        <MaxEditor data={data} edit={edit} onClose={() => setEditingMax(false)} />
      ) : (
        <>
          <div className="vt-row">
            <div className={`vt-card vt-hp${ro ? " ro" : ""}`}>
              <div className="vt-head">
                <Icon name="heart" size={16} />
                <span className="t-label">HP</span>
                <span className="grow" />
                {wound === "mortal" ? (
                  <Badge tone="danger" icon="alert">
                    Mortalmente ferido
                  </Badge>
                ) : wound === "serious" ? (
                  <Badge tone="turn" icon="alert">
                    Gravemente ferido
                  </Badge>
                ) : (
                  <Badge tone="ok">Em pé</Badge>
                )}
              </div>
              <Pair
                value={data.hpCurrent}
                max={hpMax}
                size="xl"
                label="HP atual"
                error={hpOver}
                disabled={ro}
                onValue={setHp}
              />
              <div className="vt-bar hp" aria-hidden="true">
                <i className={hpTone} style={{ width: `${ratio(data.hpCurrent, hpMax) * 100}%` }} />
                <b style={{ left: `${ratio(serious, hpMax) * 100}%` }} />
              </div>
              {hpOver && (
                <span className="field-msg" role="alert">
                  <Icon name="alert" size={14} />
                  HP não pode passar do máximo ({hpMax}).
                </span>
              )}
              <div className="vt-steps">
                {[-5, -1, 1, 5].map((d) => (
                  <span key={d} className={Math.abs(d) === 5 ? "vt-step5" : ""}>
                    <Button
                      size="sm"
                      disabled={ro || (d < 0 && data.hpCurrent <= 0)}
                      aria-label={`${d < 0 ? "Tirar" : "Somar"} ${Math.abs(d)} de HP`}
                      onClick={() => setHp(Math.min(data.hpCurrent + d, d > 0 ? hpMax : Infinity))}
                    >
                      {d < 0 ? `−${-d}` : `+${d}`}
                    </Button>
                  </span>
                ))}
              </div>
            </div>
            <div className="vt-card vt-hum">
              <div className="vt-head">
                <Icon name="user" size={16} />
                <span className="t-label">Humanity</span>
              </div>
              <Pair
                value={data.humanityCurrent}
                max={humMax}
                size="lg"
                label="Humanity atual"
                disabled={ro}
                onValue={(n) => edit("humanityCurrent", Math.min(n, humMax))}
              />
              <div className="vt-bar hum" aria-hidden="true">
                <i style={{ width: `${ratio(data.humanityCurrent, humMax) * 100}%` }} />
              </div>
              <div className="vt-line">
                <span className="t-label dim">EMP atual</span>
                <span className="vt-chip">{emp}</span>
                <span className="grow" />
                <StepButton
                  dir="minus"
                  label="Diminuir EMP"
                  disabled={ro || data.humanityCurrent <= 0}
                  onClick={() => edit("humanityCurrent", Math.max(0, data.humanityCurrent - 10))}
                />
                <StepButton
                  dir="plus"
                  label="Aumentar EMP"
                  disabled={ro || data.humanityCurrent >= humMax}
                  onClick={() =>
                    edit("humanityCurrent", Math.min(humMax, data.humanityCurrent + 10))
                  }
                />
              </div>
            </div>
            <div className="vt-card vt-sp">
              <div className="vt-head">
                <Icon name="shield" size={16} />
                <span className="t-label">Armadura (SP)</span>
              </div>
              {(
                [
                  ["Cabeça", "headSp", "headSpMax"],
                  ["Corpo", "bodySp", "bodySpMax"],
                ] as const
              ).map(([label, key, maxKey]) => (
                <div className="vt-line" key={key}>
                  <Icon name="shield" size={16} />
                  <span className="vt-sp-label">{label}</span>
                  <Pair
                    value={data[key]}
                    max={data[maxKey]}
                    size="md"
                    label={`SP ${label}`}
                    disabled={ro}
                  />
                  <span className="grow" />
                  <StepButton
                    dir="minus"
                    label={`Diminuir SP ${label}`}
                    disabled={ro || data[key] <= 0}
                    onClick={() => edit(key, data[key] - 1)}
                  />
                  <StepButton
                    dir="plus"
                    label={`Aumentar SP ${label}`}
                    disabled={ro || data[key] >= data[maxKey]}
                    onClick={() => edit(key, data[key] + 1)}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="vt-row">
            <div className="vt-card vt-luck">
              <div className="vt-head">
                <span className="t-label">Luck</span>
                <span className="grow" />
                <span className="vt-small mono">
                  {data.luckCurrent} / {lkMax}
                </span>
              </div>
              <div className="vt-marks">
                {Array.from({ length: Math.min(lkMax, CHARACTER_LIMITS.stat) }, (_, n) => (
                  <button
                    key={n}
                    type="button"
                    className="vt-mark"
                    aria-label={`Sorte ${n + 1}`}
                    aria-pressed={n < data.luckCurrent}
                    disabled={ro}
                    onClick={() => edit("luckCurrent", data.luckCurrent === n + 1 ? n : n + 1)}
                  />
                ))}
              </div>
            </div>
            <div className="vt-card vt-ds">
              <span className="t-label">Death Save</span>
              <b className="vt-num lg">{deathSave(data)}</b>
            </div>
          </div>
        </>
      )}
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
    <Box label={label}>
      <NumInput value={value} min={0} max={max} disabled={false} onValue={set} />
    </Box>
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
    <div className="vt-maxes">
      <span className="t-label">Máximos</span>
      <div className="p-grid vt-max-grid">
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

/** Campo-caixa da folha: o rótulo fica impresso dentro, o valor embaixo. */
function Box({
  label,
  suffix,
  error,
  className = "",
  big,
  area,
  readOnly,
  children,
}: {
  label: string;
  suffix?: string;
  error?: string;
  className?: string;
  big?: boolean;
  area?: boolean;
  readOnly?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={`p-box ${className} ${big ? "big" : ""} ${area ? "area" : ""} ${error ? "error" : ""} ${readOnly ? "static" : ""}`}
    >
      <span className="t-label">{label}</span>
      <span className="p-box-in">
        {children}
        {suffix && <span className="p-suffix">{suffix}</span>}
      </span>
      {error && (
        <span className="field-msg" role="alert">
          <Icon name="alert" size={14} />
          {error}
        </span>
      )}
    </label>
  );
}
