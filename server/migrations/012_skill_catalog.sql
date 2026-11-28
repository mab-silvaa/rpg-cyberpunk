-- Catálogo de skills do mestre. Nasce vazio: o mestre cria, importa ou carrega o que quiser.
-- As skills das fichas continuam no JSON da ficha; ligam ao catálogo pelo nome.
CREATE TABLE skill_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  stat TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
