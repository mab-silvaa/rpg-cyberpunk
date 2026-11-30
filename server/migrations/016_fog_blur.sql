-- Suavidade da borda da fog, em quadrados do grid (prancha 42). Vale para a cena inteira.
ALTER TABLE scenes ADD COLUMN fog_blur REAL NOT NULL DEFAULT 0.5;
