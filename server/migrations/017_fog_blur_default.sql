-- A suavidade provisória (0,5 quadrado) mal aparecia: o padrão agora é 2 quadrados, bem visível.
-- Cenas que ainda estavam no valor antigo passam para o novo; as outras opções antigas (0,25 e 1) ficam.
UPDATE scenes SET fog_blur = 2 WHERE fog_blur = 0.5 OR fog_blur = 0.25;
