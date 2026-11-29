-- Pranchas 28 a 32 do design.
-- 28: quem causou cada acontecimento de combate e a origem (arma). Opcionais: eventos antigos ficam sem.
ALTER TABLE combat_events ADD COLUMN author TEXT;
ALTER TABLE combat_events ADD COLUMN author_name TEXT;
ALTER TABLE combat_events ADD COLUMN source TEXT;
-- 30: nota do mestre no token (só o mestre recebe).
ALTER TABLE tokens ADD COLUMN gm_note TEXT NOT NULL DEFAULT '';
-- 29: skills do livro (as do jogo, não editáveis) e skills removidas (continuam nas fichas, apagadas).
ALTER TABLE skill_catalog ADD COLUMN book INTEGER NOT NULL DEFAULT 0;
ALTER TABLE skill_catalog ADD COLUMN removed INTEGER NOT NULL DEFAULT 0;
-- As skills do jogo que ainda estão como vieram (sem descrição) passam a ser do livro.
UPDATE skill_catalog SET book = 1 WHERE description = '' AND name IN ('Concentration', 'Conceal/Reveal Object', 'Lip Reading', 'Perception', 'Tracking', 'Athletics', 'Contortionist', 'Dance', 'Endurance', 'Resist Torture/Drugs', 'Stealth', 'Drive Land Vehicle', 'Pilot Air Vehicle', 'Pilot Sea Vehicle', 'Riding', 'Accounting', 'Animal Handling', 'Bureaucracy', 'Business', 'Composition', 'Criminology', 'Cryptography', 'Deduction', 'Education', 'Gamble', 'Library Search', 'Local Expert', 'Science', 'Tactics', 'Wilderness Survival', 'Brawling', 'Evasion', 'Martial Arts', 'Acting', 'Play Instrument', 'Archery', 'Autofire', 'Handgun', 'Heavy Weapons', 'Shoulder Arms', 'Melee Weapon', 'Bribery', 'Conversation', 'Human Perception', 'Interrogation', 'Persuasion', 'Personal Grooming', 'Streetwise', 'Trading', 'Wardrobe & Style', 'Air Vehicle Tech', 'Basic Tech', 'Cybertech', 'Demolitions', 'Electronics/Security Tech', 'First Aid', 'Forgery', 'Land Vehicle Tech', 'Paint/Draw/Sculpt', 'Paramedic', 'Photography/Film', 'Pick Lock', 'Pick Pocket', 'Sea Vehicle Tech', 'Weaponstech');
