# Sistema de design (Salandra · Neon Grid)

A interface segue o sistema de design feito no Claude Design:
https://claude.ai/artifact/5Vqt3uRxN7CXzJEvQAWbbe

**Regra:** não inventar estilos, componentes nem variações fora dele. Se faltar uma peça, um estado ou uma tela, pedir ao Claude Design e só depois implementar.

## Onde está cada parte

- `client/src/styles.css`: tokens (cores, fontes, espaço) e as classes de cada componente.
- `client/src/ui.tsx`: botão, botão de ícone, selo, campo, número com − e +, faixa de aviso, cartão, painel recolhível, abas, menu "mais", diálogo de confirmação e aviso rápido.
- `client/src/icons.tsx`: os ícones do sistema (traço de 1,75 px, grade de 24).
- Fontes: arquivos locais via `@fontsource` (Chakra Petch, IBM Plex Sans, JetBrains Mono), sem internet durante o jogo.
- Mapa (Konva): constantes da prancha 03 em `MapView.tsx`, `TokenShape.tsx` e `FogLayer.tsx`.

## Peças entregues pelo Design (pranchas 08 a 18)

Aplicadas no código:

- **Token hostil** (prancha 08): `TokenShape.tsx`, campo `hostile` no servidor.
- **Mudar o nome** (09): `Rename.tsx` e linha editável em `PlayersPanel.tsx`. O nome tem 2 a 24 caracteres (`NAME_MIN_LENGTH` e `NAME_MAX_LENGTH` em `shared`), no servidor e nos campos.
- **Painéis do jogador e do mestre** (10 e 11): `PlayerPanel.tsx`, `GmPanel.tsx`, `Summary.tsx`.
- **Ficha em folha única** (12): `CharacterSheet.tsx`.
- **Envio de arquivo** (13): `FileDrop.tsx`.
- **Zoom no celular** (14): `MapView.tsx`.
- **Cartão rápido do token no celular** (15): `TokenCard.tsx`, aberto ao tocar num token no celular do jogador. O dono vê HP e SP e abre a ficha; outro jogador vê a foto, o nome e o HP em números (HP de personagem de jogador é público); NPC mostra só o estado em palavras (Em pé, Ferido, Caído); hostil mostra "Hostil" sem números; derrotado e token sem ficha só informam. O estado em palavras vem do servidor (`condition` em `TokenView`), então o jogador não precisa receber o HP de NPCs. Token oculto nunca chega ao jogador.
- **Estado Derrotado** (16): campo `defeated` no token (migração 010). Hostil com HP zero cai sozinho, NPC aliado só pela marca do mestre ("Marcar derrotado" no menu do token), jogador nunca. No mapa o token apaga, fica abaixo dos vivos e não arrasta (`TokenShape.tsx`, `MapView.tsx`). Na iniciativa a entrada desce para "Derrotados" e a vez a pula (`Initiative.next` no servidor, `InitiativePanel.tsx`). Na lista de tokens do mestre a linha apaga e ganha "Reviver" (`TokensPanel.tsx`); reviver um hostil que caiu por HP zero devolve 1 de HP à ficha. Na lista de fichas a vida em zero fica vermelha.
- **Filtros em grupo** (17): `SegmentedFilter` em `ui.tsx`, usado no histórico (ciano para o jogador, magenta para o mestre) e na lista de fichas. Setas movem o foco.
- **Armas na ficha** (18): colunas Arma, Skill (lista das skills da ficha), Dano, ROF, Munição e Notas, na coluna da direita abaixo das skills; no celular cada arma vira um cartão. Se a skill da arma sai da ficha, a arma fica em erro até escolher outra.
- **Cartão do token no PC (jogador)**: o mesmo `TokenCard` (variante `popover`), ancorado no token clicado, acima dele ou abaixo se não couber, preso às bordas do mapa e acompanhando pan e zoom (`MapView.tsx`, prop `tokenPopover`). Mostra foto (ou miniatura com iniciais), nome, selos e HP/estado conforme as mesmas regras do celular. Fecha por ✕, Esc ou clique no mapa. Sem a alça de arrastar nem o botão de ficha (a ficha já fica ao lado).

## O que ainda falta ou difere do design

1. **Controles de zoom à esquerda** (canhotos): é só sugestão no design e não foi implementado.
2. **Cartão do token na visão do mestre** (criar ficha, vincular, ocultar, mostrar aos jogadores): o mestre não usa o layout de celular, então só a visão do jogador foi ligada. Se o mestre também for usar o celular, falta decidir onde o cartão aparece.
3. **Arrastar o cartão para baixo** para fechar: fecha pelo ✕, por Esc ou tocando no mapa, mas o gesto de arrastar não existe.
4. **Reviver** também aparece só na lista de tokens e no menu do token; na iniciativa do mestre não há botão de reviver.
5. **Notas de implantes e itens** continuam guardadas na ficha sem campo; o design (prancha 18) só cobre as armas.
6. **Erro e carregando dos filtros** ("Não foi possível filtrar", grupo desativado): os filtros são feitos na própria tela, sem chamada que falhe, então só os estados normal, ativo, foco e vazio existem.
7. **Painel do jogador no PC:** o design mostra só Ficha e Histórico. A lista "Na mesa" e os botões de teste/dano saíram do PC (continuam no celular, aba Mesa; as rolagens seguem pela barra de dados).
8. **Erro do histórico** ("Tentar de novo"): o histórico vem do socket, sem chamada que falhe.
9. **Nomes antigos:** quem já tinha nome com 1 caractere ou mais de 24 não consegue entrar de novo com ele; é só escolher um novo.

## Peças entregues pelo Design (pranchas 19 a 27)

Aplicadas no código (um PR só reuniu estas peças e os PRs 16 a 20):

- **Cursor de outro usuário (19):** `PointerLayer.tsx` (etiqueta chanfrada, ponteiro de 16 × 23, uma cor por jogador pela ordem de entrada, mestre magenta com escudo e losango, esmaece em 3 s e some em 6 s, etiqueta-seta na borda). O servidor (`pointers.ts`) repassa em tempo real por Socket.IO (`cursor:move`, `cursor:hide`). Privacidade: cursor de jogador chega a todos, até sobre a fog; o do mestre **não chega aos jogadores sobre a fog** nem fora da cena ativa. Opções "Ver cursores dos outros" e "Mostrar meu cursor aos outros" em "Opções do mapa" (menu do usuário; ícone de pino na barra do mestre), guardadas no aparelho (`pointers.ts`, `PointerOptions.tsx`).
- **Pings com roda (20):** cinco tipos (atenção, ir para cá, alvo, perigo, dúvida) com animação própria de 3 s (mestre 5 s, magenta), roda radial (`PingWheel.tsx`, 320 px no PC e 260 px no celular). PC: segurar a tecla (padrão Z, configurável) com o mouse no mapa, mover na direção do item e soltar; ou o botão de ping da barra do mapa. Celular: tocar e segurar 450 ms (anel de 12 px de tolerância, vibração curta), roda 90 px acima do dedo. Espera de 2 s entre pings (o servidor confere), "sem sinal" sem conexão, um ping novo do mesmo jogador troca o anterior, ping fora da tela vira etiqueta-seta que centraliza ao clicar. O mestre silencia jogadores no menu da lista "Na mesa"; o silenciado só vê o próprio ping (o mestre também vê). O ping aparece sobre a fog e só vale na cena ativa; não carrega token nem rolagem, então nada oculto vaza.
- **Animação de rolagem (23):** `RollCard` com dado de 56 px que gira por 1,2 s e só revela o resultado na revelação; crítico (âmbar, segundo dado), falha crítica (vermelho, treme) e secreta (magenta). Só a rolagem mais nova anima, e só em quem estava com o histórico aberto; as outras entram prontas.
- **Histórico de combate (24):** `EventCard` achatado com faixa de cor, ícone, valor em mono, barra de HP antes e depois e hora relativa; filtro "Combate" (com divisória âmbar por rodada, em ordem do começo ao fim); bloco compacto "Histórico de combate" na ficha do jogador (no lugar de "Na mesa agora") com "Ver tudo".
- **Ficha em abas (21):** ícones próprios (ficha, arma, chip, caixa), contador por aba, solução de celular (ícone em cima, contador vira bolinha), setas/Home/End trocam de aba, faixa fixa de HP, SP e Humanity nas abas de itens, cabeçalho de seção com botão "Novo" (`p-strip-row`).
- **Janela solta (22):** ícone de janela externa, barra de 48 px com conexão e "Voltar à mesa" (`SheetWindow.tsx`), faixa vermelha sem conexão e aviso âmbar quando o navegador bloqueia o popup.
- **Token: nome longo e zoom (25):** etiqueta curta (primeira palavra mais final curto como "A" ou "2", cortada em 16 letras), nome inteiro acima no hover e na seleção, etiqueta de 10 a 12 px, sem etiqueta abaixo de 50 % de zoom (exceto selecionado, vez e hover), token com mínimo de 15 px sem iniciais, token da vez por cima e selecionado logo abaixo, área de toque de 44 px.
- **Catálogo de skills (26):** seletor pesquisável (busca sem acento, setas, Enter, Esc, descrição embaixo), balão de info com atraso de 400 ms no hover, foco e toque (`InfoTip.tsx`), selo "Personalizada" magenta com pincel e busca na gestão do catálogo.
- **Cartão do token no PC (27):** popover de 300 px com ponta de 12 px, acima ou abaixo conforme couber, deslizando para dentro do mapa; foto de 96 px (hexágono para NPC); SP de personagem de jogador aparece para todos os jogadores (`sp` em `TokenView`, nunca de NPC); ações "Ver ficha" (cadeado se não for do jogador) e "Centralizar no mapa".

## O que ficou de fora ou difere das pranchas 19 a 27

1. **HP em número no cartão do token (27):** o design diz que o HP em número é só do dono e do mestre. O app segue a decisão anterior do Matheus (HP de personagem de jogador é público em números). Se quiser a regra do design, é mudar o `forUser` do servidor e o cartão.
2. **Cursor:** não há o estado "sem sinal" (cinza, congela e some em 3 s); quem perde a conexão some na hora. Não existe a prévia do mestre a 55 % sobre a fog (o mestre não vê o próprio cursor).
3. **Pings:** não há registro de cada ping no histórico do mestre (a prancha só sugere); o ícone do ping de "Atenção" e os demais saem de `icons.tsx`; a roda não tem o estado de foco do teclado nem a lista de teclas em conflito além das reservadas; o "Som dos pings" é um bipe curto simples (sem arquivo de áudio).
4. **Rolagem:** a animação roda só no cartão do histórico (painel lateral); a barra de dados sobre o mapa continua mostrando a última rolagem sem animar. O aviso de cartão novo com bolinha na aba já existia.
5. **Combate:** o servidor não registra quem causou o dano, a arma, os dados nem o SP absorvido, então o cartão mostra só "sofreu dano", valor e HP antes e depois; falta o selo "Desfeito pelo mestre" e o estado de erro do cartão. Os outros jogadores veem o dano de NPC como secreto (só mestre), como antes, e não a palavra "ficou ferido".
6. **Ficha (21):** foi mantida a folha atual (faixa, abas, blocos) com as abas, os ícones, os contadores e a faixa de vida do design; não foi refeito o layout de "página do Notion" de 920 px com título grande, nem os estados de carregando e erro ao abrir, nem a lembrança da aba aberta entre aberturas, nem a aba apagada quando o recurso não existe.
7. **Janela solta (22):** o menu "Abrir em janela" abre uma janela do navegador de 1100 × 900 (o design pede 520 px, mínimo 420); "Abrir aqui" no aviso de bloqueio é só continuar com a ficha aberta, e o botão da janela solta não vira ciano nem traz a janela para a frente.
8. **Skills (26):** o seletor pesquisável só vale para escolher skill do catálogo; o campo "Skill da arma" continua uma lista simples. Não existe a folha de baixo no celular, o cadeado das skills do livro (o catálogo não distingue livro de personalizada), o selo "Removida", a duplicação, o resumo de importação com conflitos (a importação tem somar ou substituir) nem a gestão em tela cheia no celular. "Personalizada" marca a skill da ficha que não está no catálogo.
9. **Token (25):** a lista de nomes ao passar o mouse sobre uma pilha de tokens muito juntos não existe (só a ordem das camadas).
10. **Cartão do token (27):** falta o botão "Mais" (rolar iniciativa, esconder, remover), a nota do mestre em NPC (não existe campo de nota no token) e os estados de carregando e erro do cartão. O mestre continua sem popover.
11. **Opções:** as opções de cursor e ping ficam num diálogo "Opções do mapa", e não numa aba de ajustes (o painel não tem essa aba); as chaves não valem se houver outro diálogo aberto.

Itens das listas antigas (histórico unificado, popout, nome no token, ficha em abas, catálogo de skills, popover no PC) estão entregues pelo Design e foram aplicados acima.
