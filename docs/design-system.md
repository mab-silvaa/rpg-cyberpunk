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
- **Histórico de combate (24):** `EventCard` achatado com faixa de cor, ícone, valor em mono, barra de HP antes e depois e hora relativa; filtro "Combate" (com divisória âmbar por turno, em ordem do começo ao fim); bloco compacto "Histórico de combate" na ficha do jogador (no lugar de "Na mesa agora") com "Ver tudo".
- **Ficha em abas (21):** ícones próprios (ficha, arma, chip, caixa), contador por aba, solução de celular (ícone em cima, contador vira bolinha), setas/Home/End trocam de aba, faixa fixa de HP, SP e Humanity nas abas de itens, cabeçalho de seção com botão "Novo" (`p-strip-row`).
- **Janela solta (22):** ícone de janela externa, barra de 48 px com conexão e "Voltar à mesa" (`SheetWindow.tsx`), faixa vermelha sem conexão e aviso âmbar quando o navegador bloqueia o popup.
- **Token: nome longo e zoom (25):** etiqueta curta (primeira palavra mais final curto como "A" ou "2", cortada em 16 letras), nome inteiro acima no hover e na seleção, etiqueta de 10 a 12 px, sem etiqueta abaixo de 50 % de zoom (exceto selecionado, vez e hover), token com mínimo de 15 px sem iniciais, token da vez por cima e selecionado logo abaixo, área de toque de 44 px.
- **Catálogo de skills (26):** seletor pesquisável (busca sem acento, setas, Enter, Esc, descrição embaixo), balão de info com atraso de 400 ms no hover, foco e toque (`InfoTip.tsx`), selo "Personalizada" magenta com pincel e busca na gestão do catálogo.
- **Cartão do token no PC (27):** popover de 300 px com ponta de 12 px, acima ou abaixo conforme couber, deslizando para dentro do mapa; foto de 96 px (hexágono para NPC); SP de personagem de jogador aparece para todos os jogadores (`sp` em `TokenView`, nunca de NPC); ações "Ver ficha" (cadeado se não for do jogador) e "Centralizar no mapa".

## O que ficou de fora ou difere das pranchas 19 a 27

1. **HP em número no cartão do token (27):** o design diz que o HP em número é só do dono e do mestre. O app segue a decisão anterior do Matheus (HP de personagem de jogador é público em números). Se quiser a regra do design, é mudar o `forUser` do servidor e o cartão.
2. **Cursor:** (entregue: "sem sinal" cinza que some em 3 s e prévia do mestre a 55 % quando os jogadores não o veem).
3. **Pings:** a roda não tem a lista de teclas em conflito além das reservadas; o "Som dos pings" é um bipe curto simples (sem arquivo de áudio).
4. **Rolagem:** a animação roda no cartão do histórico e também na "última rolagem" da barra de dados. O aviso de cartão novo com bolinha na aba já existia.
5. **Ficha (21):** foi mantida a folha atual (faixa, abas, blocos) com as abas, os ícones, os contadores e a faixa de vida do design; não foi refeito o layout de "página do Notion" com título grande, nem os estados de carregando e erro ao abrir, nem a lembrança da aba aberta entre aberturas.
6. **Skills (26):** o campo "Skill da arma" continua uma lista simples; não há o resumo de importação com conflitos (a importação tem somar ou substituir) nem a gestão do catálogo em tela cheia no celular.
7. **Opções:** as opções de cursor e ping ficam num diálogo "Opções do mapa", e não numa aba de ajustes (o painel não tem essa aba); as chaves não valem se houver outro diálogo aberto.

## Peças entregues pelo Design (pranchas 28 a 32)

Aplicadas no código num PR só:

- **Histórico (28):** cada ping vira uma linha de 48 px no histórico (quadrado na cor do jogador com o ícone do ping, "×N" quando o mesmo jogador pinga o mesmo tipo em 10 s, "Ir ao ponto" que centraliza o mapa e, no celular, volta para a aba do mapa; "Cena anterior" quando o ping foi em outra cena). Filtro "Pings" ao lado de "Combate", apagado quando a opção "Mostrar pings no histórico" (em "Opções do mapa") está desligada. Os pings do histórico ficam só na sessão do navegador (não vão para o banco). O cartão de dano mostra a origem: o servidor guarda quem mudou o HP (`combat_events.author`, `author_name`, `source`, migração 013). "Mestre ajustou o HP de X / Ajuste direto, sem rolagem" para o mestre, "Origem oculta" para os jogadores quando foi o mestre, "X se feriu" quando o dono mexe na própria ficha e "{nome} causou dano a X" quando outro jogador mexe.
- **Skills (29):** skills do jogo viram skills **do livro** (`skill_catalog.book`): selo "Livro", cadeado, editor só de leitura com aviso âmbar e "Duplicar para editar" (cria "X (cópia)" editável). Excluir uma skill agora **remove** (`skill_catalog.removed`): ela some da escolha, fica nas fichas com selo "Removida", riscada, com o nível congelado e o dado apagado; armas com essa skill aparecem inválidas. Aba "Removidas (N)" na gestão com "Restaurar" e "Excluir de vez" (recusado enquanto alguma ficha usa). No celular, escolher skill abre uma folha de baixo com busca de 52 px, erro com "Tentar de novo" e "Peça ao mestre" quando não acha.
- **Token (30):** botão "Mais" no cartão (mestre: rolar iniciativa, esconder ou mostrar, marcar derrotado ou reviver, duplicar, mudar foto, remover do mapa com confirmação; dono: rolar iniciativa, abrir ficha em janela solta, mudar foto), com setas no menu e motivo no item apagado. **Nota do mestre** no token de NPC (`tokens.gm_note`, até 200 letras, Ctrl+Enter salva, nunca chega ao jogador). O mestre agora também tem o cartão do token no PC, com HP e SP em número e selo "Oculto". **Pilha de tokens:** tokens a menos de 15 px na tela ganham um contador âmbar; passar o mouse, clicar ou Enter abre "N tokens aqui" (6 linhas visíveis, depois rola), com a vez primeiro, derrotados riscados, ocultos com olho magenta (só o mestre) e anel no token ao passar o mouse na linha. No celular vira folha de baixo com linhas de 56 px. Jogadores podem enviar imagens (para "Mudar foto" no próprio token).
- **Ficha (31):** a ficha sobre a mesa é uma janela de 920 px chanfrada que abre com escala em 150 ms, e encolhe por largura até tela cheia abaixo de 520 px. "Abrir em janela" abre uma janela do navegador de 520 × 760.
- **Vitais (32):** bloco novo de vitais: cartão de HP com número grande editável, estado, barra com a marca de ferimento sério e botões −5, −1, +1, +5 (com erro acima do máximo); Humanity com EMP atual; SP de cabeça e corpo com passos; marcadores de Luck; Death Save. "Editar máximos" abre uma grade com HP, Humanity, Luck e SP máximos (`maxOverrides` na ficha; o valor igual ao do livro volta a seguir a regra).
- **Roda de ping, teclado (20):** com a roda aberta no PC, setas ou 1 a 5 escolhem o item (contorno tracejado ciano por fora da fatia), Enter envia e Esc cancela.

## O que ficou de fora ou difere das pranchas 28 a 32

1. **Autor do dano:** não existe fluxo de ataque que aplica dano, então "quem causou" é quem editou a ficha; a arma e os dados do ataque (`source`) ficam vazios por enquanto. Não há o selo "Desfeito pelo mestre" (não existe desfazer).
2. **Pings no histórico:** valem só para a sessão aberta; quem entra depois não vê os pings antigos.
3. **Menu "Mais":** o erro aparece numa faixa no cartão, não no pé do menu; o menu não troca de lado quando falta espaço à direita; o dono não vê "Iniciativa já rolada" (o jogador não recebe os valores da iniciativa).
4. **Vitais:** Death Save não tem botões, porque o valor sai do BODY.
5. **Estados que dependem do socket:** os estados de carregando do cartão e da lista de skills seguem o padrão "salvando" que já existia.
6. **Interruptor "Jogadores movem tokens":** não existe peça de design para ele, então não entrou. Hoje cada jogador já move o próprio token.
7. **Pranchas 1 a 27:** o arquivo do design não guarda versões antigas, então não deu para comparar uma a uma se mudaram depois de aplicadas; a revisão foi por amostragem (a única diferença achada foi o foco do teclado na roda de ping, aplicado acima).

## Ajustes pedidos pelo Matheus depois das pranchas (sem prancha nova)

1. **Roda de ping:** as cinco fatias ficam encostadas, separadas só pelo contorno de 1 px (a prancha 20 tinha um vão entre elas).
2. **Atalho da roda:** além da tecla de ping e do botão Ping da barra, segurar **Alt e clicar no mapa** abre a roda no ponto do clique; soltar o mouse sobre o item envia, soltar no centro cancela. É o mesmo fluxo do botão, sem peça visual nova.
3. **Barra de dados:** até 720 px de largura (era 560), dados rápidos esticam para ocupar a linha, "Última rolagem" com 260 px e o dado da animação ao lado do total, na mesma linha. O dado some ao fim da animação de 1,2 s, como no cartão do histórico (antes ficava preso na barra e esticava a coluna da direita).

## Aba Ficha refeita nas medidas das pranchas 21, 31 e 32 (ajuste pedido pelo Matheus)

A aba Ficha ainda usava a "folha" antiga (caixas coladas de 1 px, atributos em 10 colunas, campos de 100 % de largura). Agora segue as medidas do design:

- **Conteúdo:** padding de 24 px em cima e 28 px nos lados e embaixo (16 px na janela estreita, ≤ 700 px), 28 px entre blocos e 12 px dentro de cada bloco (24 px entre blocos no estreito).
- **Cabeçalho de seção (21):** quadrado ciano de 8 px, título em Chakra Petch, contador, linha fina que ocupa o resto e a ação sempre na ponta direita (`SectionHead`). "Editar máximos" e os botões do mestre nas skills ficam ali.
- **Identificação (21):** bloco de iniciais de 64 px, nome grande editável, Role e Rank logo abaixo e as duas ações do jogo (Iniciativa ciano, Death Save vermelho) à direita. No estreito: bloco de 44 px, nome de 26 px e as ações numa linha inteira embaixo.
- **Atributos (31):** grade de 5 fichinhas com 12 px de vão e filete ciano em cima (8 px e fonte menor no estreito).
- **Vitais (32):** cartões e botões já eram os da proposta A. O que mudou: os cartões agora **crescem para preencher a linha** (a largura da prancha vira a mínima), então não sobra vão à direita; Luck e Death Save repartem a segunda linha. No celular o HP põe o número à esquerda e só − e + à direita, como no desenho.
- **Máximos (32):** a grade usa o campo padrão (`TextField`) em 3 colunas (2 no celular).
- **Skills (21):** linhas de 52 px dentro de uma caixa só (nome, selo de STAT, − nível +, total, dado, lixeira), sem cabeçalho de tabela; o seletor do catálogo (26) ocupa a linha de cima com o botão "Adicionar skill" ao lado. Abaixo de 520 px o selo de STAT some.
- **História (21):** Lifepath e Notas viram linhas recolhíveis (seta, nome, prévia do texto); abertas, mostram o campo de texto.

Sai do código: `Box`, a grade `p-grid` e as classes de linha de skill da folha antiga.

### O que ainda difere ou depende do Design

1. **Cartões que crescem:** a prancha 32 diz "a direita pode sobrar espaço" (cartões do tamanho do conteúdo). O Matheus achou isso estranho, então aqui os cartões preenchem a linha. Falta o Design confirmar ou desenhar essa variante (principalmente Luck e Death Save lado a lado).
2. **Barra de cima, abas e cabeçalho fixos (21, 31):** no design a barra, o título e as abas ficam fixos e só o conteúdo rola; no app tudo rola junto e a faixa "SALANDRA · Ficha de personagem · Salvo" continua em vez do caminho "Fichas › Nome".
3. **Busca e filtro "Todas / Com nível" nas skills da ficha (21):** não existem; o seletor do catálogo serve só para acrescentar.
4. **Role e Rank:** no design são botões de menu; aqui são campos de texto/número, porque o Role é livre.
5. **Estado "Gravemente ferido" no cabeçalho:** fica só no cartão de HP.

## Pacote de ajustes do mestre (sem prancha nova)

Feitos só com peças que já existem (botão, botão de ícone, selo, menu "mais", campo de seleção, bolinhas de cor). Tudo abaixo **precisa de peça própria do Design** antes de ficar definitivo:

1. **Cartão do token só com duplo clique (PC):** o clique simples só seleciona (anel e lista de tokens); o duplo clique abre o cartão. Na pilha de tokens, escolher na lista abre o cartão. No celular continua o toque (o duplo toque já é zoom).
2. **Botão "Salvar" (barra de cima do mestre):** faz um backup manual agora (`POST /api/backup`), igual ao `npm run backup`, e mostra o nome do arquivo num aviso rápido. Falta definir o lugar e o ícone (usa o ícone de caixa).
3. **"Rodada" virou "Turno"** em tudo que aparece na tela (contador, títulos, divisória do histórico, mensagem de combate). Só texto: o campo `round` e os nomes internos não mudaram. O botão continua "Próxima vez".
4. **"Ver como jogador" (barra de cima):** o mapa mostra o que os jogadores recebem (sem tokens ocultos, sem o que está sob fog, fog opaca, sem ferramentas); selo "Visão do jogador" e botão "Visão do mestre" para voltar. É só do navegador do mestre. Falta definir como deve parecer (faixa, moldura, etc.).
5. **"Esconder mapa" (barra de cima):** os jogadores ficam como se não houvesse cena ativa (tela "Nenhuma cena ativa"), sem tokens, fog, régua e cursor do mestre; o servidor aplica (`PUT /api/map/hidden`) e a escolha fica salva no banco. Selo "Mapa escondido" para o mestre. Falta a tela do jogador com o aviso próprio ("o mestre está preparando o mapa") e o desenho do botão.
6. **Formas de token:** além de círculo (jogador) e hexágono (NPC), quadrado, losango e triângulo, escolhidas no formulário do token (campo `shape`, migração 014; vazio = a forma padrão). Falta o Design desenhar e aprovar as formas, a escolha com ícones e como o anel hostil e a foto ficam em cada uma (hoje o anel hostil é sempre redondo e a foto do cartão só vira hexágono para o hexágono).
7. **Mais cores de token:** quatro novas (vermelho, magenta, menta e cinza) tiradas dos tokens de cor do sistema (danger, gm, ok, texto suave). Falta o Design aprovar a paleta completa.
8. **"Editar ficha" no menu de três pontos de Fichas (mestre):** abre a ficha para edição, de NPC e de jogador. O servidor já só deixa o mestre mexer na ficha de NPC e o jogador só na própria.
9. **Minimizar o menu lateral (PC):** botão no fim da barra de cima (seta; ícone `chevl` novo, o espelho do `chevr`); o menu some, o mapa ocupa a largura toda, e a escolha fica lembrada neste navegador. Falta o Design desenhar a alça na borda do menu e a versão "recolhida em trilho de ícones".
10. **Iniciativa:** a entrada de um token oculto nunca vai ao jogador (antes dependia de a entrada ter sido marcada como oculta na hora de entrar).

## Pacote 2: notas dos jogadores, fog borrada e cartão do token (sem prancha nova)

Feito só com peças que já existem (botão, botão de ícone, selo, filtro segmentado, painel, linha de lista, menu "mais", cartão chanfrado, campo e área de texto). Tudo abaixo **precisa de peça própria do Design** antes de ficar definitivo:

1. **Notas dos jogadores (aba "Notas"):** cada jogador cria notas **privadas** (só ele vê, nem o mestre; o servidor nunca as envia) ou **compartilhadas** (todos os jogadores e o mestre leem, só o autor edita). PC: terceira aba ao lado de Ficha e Histórico. Celular: quinto destino na barra de baixo (a prancha 11 tem quatro). O mestre vê as compartilhadas na aba "Notas" dele, em "Notas dos jogadores". As notas do painel do mestre continuam separadas. Falta desenhar: a aba/destino, as linhas da lista (hoje `row` com selo "Privada" ou "Compartilhada" e, nas dos outros, o nome do autor) e o estado vazio.
2. **Popup do editor de nota:** `NoteModal` abre grande (920 × 780 px) e centralizado, com o fundo desfocado (`backdrop-filter: blur(10px)` sobre a cor do fundo a 55 %); no celular ocupa a tela toda. Esc ou clicar fora fecha e salva; salva sozinho a cada 0,8 s. Dentro: título, filtro "Privada / Compartilhada" com a frase do que isso significa, barra de ferramentas, alternância "Escrever / Ver formatado", texto e selo "Salva". Falta o Design desenhar o popup (moldura, tamanho, desfoque, animação de entrada) e o estado "só leitura" das notas dos outros.
3. **Barra de ferramentas de texto:** negrito (Ctrl+B), itálico (Ctrl+I), título, subtítulo, lista com marcadores, lista numerada, citação e link. Como não há ícones de negrito, itálico etc. no sistema, os botões usam texto curto ("B", "I", "Título", "Sub", "1.", "“ ”") e os ícones `list` e `link`, em botões `ghost` pequenos. Enter dentro de uma lista abre o próximo item; Enter num item vazio fecha a lista. Falta o Design desenhar a barra (ícones próprios, separadores, estado ligado).
4. **Fog com borda borrada (jogador):** a borda da fog que o jogador vê agora é macia, com desvio padrão de 0,4 quadrado do grid, só do lado revelado: a área coberta continua 100 % opaca (conferido por pixel) e traços finos de fog coberta não somem. Navegador sem `ctx.filter` (Safari) mantém a borda dura. Hachura do mestre inalterada. Corredores de 1 quadrado ficam mais escuros no meio. Falta o Design aprovar a força do desfoque (hoje a constante `FOG_BLUR_SQUARES` em `fogBitmap.ts`) e dizer se o mestre deve ver o mesmo desfoque.
5. **Cartão do token (jogador), nome comprido:** no cartão solto do PC o nome quebrava no meio da palavra ("CORPORA / TIVO") porque a coluna do nome é estreita. Agora o nome nunca é cortado no meio de uma palavra, vai até 4 linhas, e nomes com mais de 14 letras usam fonte de 16 px e foto de 72 px (em vez de 20 px e 96 px). O texto de "token sem ficha" deixou de dizer ao jogador que "o mestre pode criar uma". Falta o Design dizer como o cartão deve tratar nomes longos (largura maior, nome acima da foto, etc.).
