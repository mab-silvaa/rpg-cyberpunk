import type { Express, NextFunction, Request, Response } from "express";
import type Database from "better-sqlite3";
import {
  DEFAULT_SKILLS,
  SKILL_CATALOG_MAX,
  parseSkillInput,
  type ApiError,
  type SkillCatalogEntry,
  type SkillCatalogFile,
  type SkillCatalogInput,
  type SkillImportRequest,
  type SkillImportResult,
  type StatKey,
} from "@vtt/shared";

interface Row {
  id: number;
  name: string;
  stat: StatKey;
  category: string;
  description: string;
  updated_at: string;
}

const SELECT = "SELECT id, name, stat, category, description, updated_at FROM skill_catalog";

const toEntry = (row: Row): SkillCatalogEntry => ({
  id: row.id,
  name: row.name,
  stat: row.stat,
  category: row.category,
  description: row.description,
  updatedAt: row.updated_at,
});

/** Catálogo de skills pré-configuradas, mantido pelo mestre. Nasce vazio. */
export class SkillCatalog {
  constructor(private db: Database.Database) {}

  list(): SkillCatalogEntry[] {
    const rows = this.db.prepare(`${SELECT} ORDER BY category = '', category, name`).all() as Row[];
    return rows.map(toEntry);
  }

  byId(id: number): SkillCatalogEntry | null {
    const row = this.db.prepare(`${SELECT} WHERE id = ?`).get(id) as Row | undefined;
    return row ? toEntry(row) : null;
  }

  /** A comparação do nome ignora maiúsculas (coluna NOCASE). */
  byName(name: string): SkillCatalogEntry | null {
    const row = this.db.prepare(`${SELECT} WHERE name = ?`).get(name.trim()) as Row | undefined;
    return row ? toEntry(row) : null;
  }

  count(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM skill_catalog").get() as { n: number }).n;
  }

  /** Cria. Devolve "duplicate" se já existe uma skill com esse nome. */
  create(input: SkillCatalogInput): SkillCatalogEntry | "duplicate" {
    if (this.byName(input.name!)) return "duplicate";
    const result = this.db
      .prepare("INSERT INTO skill_catalog (name, stat, category, description) VALUES (?, ?, ?, ?)")
      .run(input.name, input.stat, input.category ?? "", input.description ?? "");
    return this.byId(Number(result.lastInsertRowid))!;
  }

  /** Muda campos. Devolve null se não existe e "duplicate" se o novo nome já é de outra skill. */
  update(id: number, input: SkillCatalogInput): SkillCatalogEntry | null | "duplicate" {
    const current = this.byId(id);
    if (!current) return null;
    if (input.name !== undefined) {
      const other = this.byName(input.name);
      if (other && other.id !== id) return "duplicate";
    }
    this.db
      .prepare(
        "UPDATE skill_catalog SET name = ?, stat = ?, category = ?, description = ?, updated_at = datetime('now') WHERE id = ?",
      )
      .run(
        input.name ?? current.name,
        input.stat ?? current.stat,
        input.category ?? current.category,
        input.description ?? current.description,
        id,
      );
    return this.byId(id);
  }

  delete(id: number): boolean {
    return this.db.prepare("DELETE FROM skill_catalog WHERE id = ?").run(id).changes > 0;
  }

  export(): SkillCatalogFile {
    return {
      format: "salandra-skills",
      version: 1,
      skills: this.list().map(({ name, stat, category, description }) => ({
        name,
        stat,
        category,
        description,
      })),
    };
  }

  /**
   * Importa uma lista de skills. "merge" soma as novas e atualiza as de mesmo nome; "replace" esvazia
   * o catálogo antes. Tudo ou nada: se a lista tem item inválido, nada muda.
   */
  import(raw: unknown, mode: "merge" | "replace"): SkillImportResult | { error: string } {
    const items = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object" && Array.isArray((raw as { skills?: unknown }).skills)
        ? (raw as { skills: unknown[] }).skills
        : null;
    if (!items) return { error: "O arquivo não tem uma lista de skills" };
    const parsed: SkillCatalogInput[] = [];
    for (const [i, item] of items.entries()) {
      const result = parseSkillInput(item, true);
      if (!result.ok) return { error: `Skill ${i + 1}: ${result.error}` };
      parsed.push(result.value);
    }
    let added = 0;
    let updated = 0;
    let skipped = 0;
    const limitMessage = `O catálogo aceita até ${SKILL_CATALOG_MAX} skills`;
    const run = this.db.transaction(() => {
      if (mode === "replace") this.db.prepare("DELETE FROM skill_catalog").run();
      const seen = new Set<string>();
      for (const input of parsed) {
        const key = input.name!.toLowerCase();
        if (seen.has(key)) {
          skipped++;
          continue;
        }
        seen.add(key);
        const existing = this.byName(input.name!);
        if (existing) {
          this.update(existing.id, input);
          updated++;
        } else {
          this.create(input);
          added++;
        }
      }
      // Estourou o limite: desfaz tudo.
      if (this.count() > SKILL_CATALOG_MAX) throw new Error(limitMessage);
    });
    try {
      run();
    } catch (e) {
      if (e instanceof Error && e.message === limitMessage) return { error: limitMessage };
      throw e;
    }
    return { added, updated, skipped, skills: this.list() };
  }

  /** Soma ao catálogo os nomes e STATs das skills do jogo (sem descrição). Não mexe no que existe. */
  addGameDefaults(): SkillImportResult | { error: string } {
    const skills = DEFAULT_SKILLS.filter((s) => !this.byName(s.name)).map((s) => ({
      name: s.name,
      stat: s.stat,
    }));
    if (this.count() + skills.length > SKILL_CATALOG_MAX) {
      return { error: `O catálogo aceita até ${SKILL_CATALOG_MAX} skills` };
    }
    return this.import(skills, "merge");
  }
}

type Middleware = (req: Request, res: Response, next: NextFunction) => void;

const fail = (res: Response, status: number, error: string): void => {
  const body: ApiError = { error };
  res.status(status).json(body);
};

export function registerSkillRoutes(deps: {
  app: Express;
  catalog: SkillCatalog;
  requireUser: Middleware;
  requireGm: Middleware;
  /** Avisa todo mundo que o catálogo mudou. */
  onChanged: () => void;
}): void {
  const { app, catalog, requireUser, requireGm, onChanged } = deps;

  // Todos leem (o jogador escolhe daqui); só o mestre muda.
  app.get("/api/skills", requireUser, (_req, res) => {
    res.json(catalog.list());
  });

  app.get("/api/skills/export", requireGm, (_req, res) => {
    res.setHeader("content-disposition", 'attachment; filename="skills-salandra.json"');
    res.json(catalog.export());
  });

  app.post("/api/skills", requireGm, (req, res) => {
    const parsed = parseSkillInput(req.body, true);
    if (!parsed.ok) return fail(res, 400, parsed.error);
    if (catalog.count() >= SKILL_CATALOG_MAX) {
      return fail(res, 409, `O catálogo aceita até ${SKILL_CATALOG_MAX} skills`);
    }
    const created = catalog.create(parsed.value);
    if (created === "duplicate") return fail(res, 409, "Já existe uma skill com esse nome");
    onChanged();
    res.status(201).json(created);
  });

  app.post("/api/skills/import", requireGm, (req, res) => {
    const body = (req.body ?? {}) as Partial<SkillImportRequest>;
    const mode = body.mode === "replace" ? "replace" : "merge";
    const result = catalog.import(body.skills, mode);
    if ("error" in result) return fail(res, 400, result.error);
    onChanged();
    res.json(result);
  });

  app.post("/api/skills/import-defaults", requireGm, (_req, res) => {
    const result = catalog.addGameDefaults();
    if ("error" in result) return fail(res, 409, result.error);
    onChanged();
    res.json(result);
  });

  app.patch("/api/skills/:id", requireGm, (req, res) => {
    const parsed = parseSkillInput(req.body, false);
    if (!parsed.ok) return fail(res, 400, parsed.error);
    const updated = catalog.update(Number(req.params.id), parsed.value);
    if (updated === null) return fail(res, 404, "Skill não encontrada");
    if (updated === "duplicate") return fail(res, 409, "Já existe uma skill com esse nome");
    onChanged();
    res.json(updated);
  });

  app.delete("/api/skills/:id", requireGm, (req, res) => {
    if (!catalog.delete(Number(req.params.id))) return fail(res, 404, "Skill não encontrada");
    onChanged();
    res.status(204).end();
  });
}
