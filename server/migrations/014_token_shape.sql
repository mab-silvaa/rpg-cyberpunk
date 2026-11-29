-- Forma do token no mapa. NULL = a padrão (círculo para jogador, hexágono para NPC).
ALTER TABLE tokens ADD COLUMN shape TEXT;
