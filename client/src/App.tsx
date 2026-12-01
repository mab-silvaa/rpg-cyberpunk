import { useCallback, useEffect, useState } from "react";
import type { User } from "@vtt/shared";
import { api } from "./api";
import { Home } from "./Home";
import { Login } from "./Login";
import { SheetWindow } from "./SheetWindow";
import { PlayerNotesProvider } from "./playerNotes";
import { SkillCatalogProvider } from "./skillCatalog";
import { ConfirmProvider } from "./ui";

/** undefined = ainda verificando a sessão; null = sem sessão. */
export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    api.me().then(setUser, () => setUser(null));
  }, []);

  const query = new URLSearchParams(window.location.search);
  const sheetId = Number(query.get("ficha"));
  const menu = query.get("menu") ?? undefined;
  const logout = useCallback(() => setUser(null), []);

  if (user === undefined) return null;
  return (
    <ConfirmProvider>
      {user && Number.isInteger(sheetId) && sheetId > 0 ? (
        <SkillCatalogProvider isGm={user.isGm}>
          <SheetWindow id={sheetId} />
        </SkillCatalogProvider>
      ) : user ? (
        <SkillCatalogProvider isGm={user.isGm}>
          <PlayerNotesProvider>
            <Home user={user} onLogout={logout} popout={menu} />
          </PlayerNotesProvider>
        </SkillCatalogProvider>
      ) : (
        <Login onLogin={setUser} />
      )}
    </ConfirmProvider>
  );
}
