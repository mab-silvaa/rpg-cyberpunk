-- Prancha 48: o padrão da suavidade da borda passa a ser 0,25 quadrado, sempre para fora da área
-- revelada. Cenas que ainda estavam no padrão antigo (0,5) passam para o novo; as outras opções
-- (0, 0,25, 1 e 2) ficam como o mestre deixou.
UPDATE scenes SET fog_blur = 0.25 WHERE fog_blur = 0.5;
