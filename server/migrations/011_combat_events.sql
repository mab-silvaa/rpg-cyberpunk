-- Histórico de combate: mudanças de HP, derrotado, turnos. Junto das rolagens, forma o histórico
-- da mesa. `secret` = só o mestre vê (NPC, token oculto). O nome fica copiado para o histórico
-- continuar legível se a ficha ou o token for apagado.
CREATE TABLE combat_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  actor TEXT,
  user_id INTEGER,
  from_value INTEGER,
  to_value INTEGER,
  max_value INTEGER,
  round INTEGER,
  secret INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
