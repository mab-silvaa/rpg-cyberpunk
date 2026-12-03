import { STAT_KEYS, type StatKey } from "./character.js";

/** Skill do catálogo do mestre: o que o jogador pode escolher na ficha. */
export interface SkillCatalogEntry {
  id: number;
  name: string;
  stat: StatKey;
  /** Grupo para organizar a lista (vazio = sem grupo). */
  category: string;
  /** O que a skill faz. Texto do mestre, mostrado a quem escolhe. */
  description: string;
  /** Skill do livro (as oficiais do jogo): dá para ver e duplicar, mas não editar nem excluir. */
  book: boolean;
  /**
   * Removida pelo mestre (prancha 29): some do seletor, mas fica nas fichas que já a tinham,
   * apagada e com o selo "Removida", até o mestre restaurar ou excluir de vez.
   */
  removed: boolean;
  /** Só para o mestre: quantas fichas usam a skill. */
  usedBy?: number;
  updatedAt: string;
}

export interface SkillCatalogInput {
  name?: string;
  stat?: StatKey;
  category?: string;
  description?: string;
}

/** Arquivo de exportação e importação do catálogo (JSON). */
export interface SkillCatalogFile {
  format: "salandra-skills";
  version: 1;
  skills: { name: string; stat: StatKey; category: string; description: string }[];
}

export type SkillImportMode = "merge" | "replace";

export interface SkillImportRequest {
  skills: unknown;
  /** merge: soma e atualiza pelo nome. replace: troca o catálogo inteiro. */
  mode?: SkillImportMode;
}

export interface SkillImportResult {
  added: number;
  updated: number;
  skipped: number;
  skills: SkillCatalogEntry[];
}

export const SKILL_NAME_MAX_LENGTH = 40;
export const SKILL_CATEGORY_MAX_LENGTH = 30;
export const SKILL_DESCRIPTION_MAX_LENGTH = 500;
export const SKILL_CATALOG_MAX = 300;

const stripControl = (value: string, multiline: boolean): string =>
  Array.from(value)
    .filter((ch) => {
      const code = ch.codePointAt(0)!;
      if (multiline && (code === 10 || code === 9)) return true;
      return !(code < 32 || (code >= 127 && code <= 159));
    })
    .join("");

export type SkillParse = { ok: true; value: SkillCatalogInput } | { ok: false; error: string };

/** Valida os campos de uma skill do catálogo. `creating` exige nome. */
export function parseSkillInput(body: unknown, creating: boolean): SkillParse {
  const raw = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const value: SkillCatalogInput = {};
  if (raw.name !== undefined || creating) {
    const name = typeof raw.name === "string" ? stripControl(raw.name, false).trim() : "";
    if (name.length < 1 || name.length > SKILL_NAME_MAX_LENGTH) {
      return { ok: false, error: `Dê um nome à perícia (até ${SKILL_NAME_MAX_LENGTH} caracteres)` };
    }
    value.name = name;
  }
  if (raw.stat !== undefined || creating) {
    if (!(STAT_KEYS as readonly unknown[]).includes(raw.stat)) {
      return { ok: false, error: "Escolha o STAT da perícia" };
    }
    value.stat = raw.stat as StatKey;
  }
  if (raw.category !== undefined) {
    if (typeof raw.category !== "string") return { ok: false, error: "Grupo inválido" };
    const category = stripControl(raw.category, false).trim();
    if (category.length > SKILL_CATEGORY_MAX_LENGTH) {
      return { ok: false, error: `O grupo pode ter até ${SKILL_CATEGORY_MAX_LENGTH} caracteres` };
    }
    value.category = category;
  }
  if (raw.description !== undefined) {
    if (typeof raw.description !== "string") return { ok: false, error: "Descrição inválida" };
    const description = stripControl(raw.description, true).trim();
    if (description.length > SKILL_DESCRIPTION_MAX_LENGTH) {
      return {
        ok: false,
        error: `A descrição pode ter até ${SKILL_DESCRIPTION_MAX_LENGTH} caracteres`,
      };
    }
    value.description = description;
  }
  return { ok: true, value };
}

export const sameSkillName = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
