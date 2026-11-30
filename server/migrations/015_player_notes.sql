-- Notas dos jogadores. `shared` = 0 é privada: só o autor recebe (nem o mestre).
-- Sem o autor a nota não tem para quem voltar, então sai junto com ele.
CREATE TABLE player_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  shared INTEGER NOT NULL DEFAULT 0 CHECK (shared IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX player_notes_owner ON player_notes (owner_id);
