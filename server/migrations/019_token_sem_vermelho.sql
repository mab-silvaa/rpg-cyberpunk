-- Prancha 48: o vermelho (#e8453c) saiu da paleta de cores do token (ficava a 9° da matiz do anel
-- hostil e escondia o anel). Tokens que o usavam passam para o laranja da paleta (#ff7a59);
-- para marcar um NPC como perigoso o caminho é o anel hostil.
UPDATE tokens SET color = '#ff7a59' WHERE lower(color) = '#e8453c';
