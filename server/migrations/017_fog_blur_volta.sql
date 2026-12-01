-- Reversão do PR 38: a suavidade volta ao padrão de 0,5 quadrado. Bancos que já tinham passado
-- cenas para 2 ou 3 voltam para 0,5 (as opções válidas são 0, 0,25, 0,5, 1 e 2).
UPDATE scenes SET fog_blur = 0.5 WHERE fog_blur = 2 OR fog_blur = 3;
