import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { sameSkillName, type SkillCatalogEntry } from "@vtt/shared";
import { api } from "./api";

interface CatalogValue {
  skills: SkillCatalogEntry[];
  /** Busca a lista de novo (o servidor avisa quando o mestre muda o catálogo). */
  refresh: () => void;
  /** Skill do catálogo com esse nome, se houver. Ficha com skill de fora do catálogo = personalizada. */
  find: (name: string) => SkillCatalogEntry | undefined;
  /** Só o mestre cria skills livres e muda nome e STAT na ficha. */
  isGm: boolean;
  /** A última busca do catálogo falhou (a folha de escolher mostra "Tentar de novo"). */
  failed: boolean;
}

const Context = createContext<CatalogValue>({
  skills: [],
  refresh: () => undefined,
  find: () => undefined,
  isGm: false,
  failed: false,
});

export const useSkillCatalog = (): CatalogValue => useContext(Context);

export function SkillCatalogProvider({ isGm, children }: { isGm: boolean; children: ReactNode }) {
  const [skills, setSkills] = useState<SkillCatalogEntry[]>([]);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => {
    void api.skills().then(
      (list) => {
        setSkills(list);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, []);
  useEffect(refresh, [refresh]);
  const value = useMemo<CatalogValue>(
    () => ({
      skills,
      refresh,
      isGm,
      failed,
      find: (name) => skills.find((s) => sameSkillName(s.name, name)),
    }),
    [skills, refresh, isGm, failed],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
