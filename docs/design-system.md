# Sistema de design (Salandra · Neon Grid)

A interface segue o sistema de design feito no Claude Design:
https://claude.ai/artifact/5Vqt3uRxN7CXzJEvQAWbbe

**Regra:** não inventar estilos, componentes nem variações fora dele. Se faltar uma peça, um estado ou uma tela, pedir ao Claude Design e só depois implementar.

## Pendências para o Design

**Para o Claude Design: leia esta seção primeiro.** É a lista única do que ainda falta desenhar, confirmar ou aprovar. Cada item diz o que é, onde aparece no app, o que desenhar (estados e tamanhos) e o que o app faz hoje (o que já foi montado com peças existentes só para não travar o jogo; tudo isso pode mudar para o que você desenhar).

Como usar a lista:

- Quando uma peça for entregue e **validada no app**, a caixa vira `[x]` e o item é apagado desta seção numa próxima edição (o que foi aplicado passa para a seção "Peças entregues" correspondente).
- Quem está implementando: não invente a peça enquanto o item estiver aqui; use o que está descrito em "Hoje" e avise o Matheus.
- Tamanhos de janela de referência: **920** (ficha sobre a mesa no PC), **520** (janela solta 520 × 760 e limite do modo tela cheia) e **390** (celular).

### Ficha

- [ ] **a. Bloco Vitais preenchendo a linha nos 3 tamanhos (920, 520, 390)**
  - O quê: a prancha 32 deixa o bloco de vitais com cartões do tamanho do conteúdo (sobra vão à direita); o Matheus achou estranho e quer a linha cheia. Falta o Design desenhar e aprovar a variante.
  - Onde: aba Ficha, bloco "Vitais" (`CharacterSheet.tsx`).
  - Desenhar: os três tamanhos (920, 520, 390): HP (número grande, estado, barra, −5 −1 +1 +5), Humanity com EMP atual, SP de cabeça e de corpo, Luck e Death Save lado a lado na segunda linha; como quebra de linha quando a largura diminui; HP em zero e "Gravemente ferido"; "Editar máximos" aberto (grade de 3 colunas, 2 no celular).
  - Hoje: os cartões crescem para preencher a linha; Luck e Death Save repartem a segunda linha; no celular o HP põe o número à esquerda e só − e + à direita.
- [ ] **b. Barra de cima, título e abas fixos, só o conteúdo rola; faixa "Fichas › Nome"**
  - O quê: nas pranchas 21 e 31 a barra, o título e as abas ficam parados e só o conteúdo da ficha rola. No lugar da faixa "SALANDRA · Ficha de personagem · Salvo" entra o caminho "Fichas › Nome do personagem".
  - Onde: ficha sobre a mesa (janela de 920), ficha em tela cheia (< 520) e janela solta (`CharacterSheet.tsx`, `SheetWindow.tsx`).
  - Desenhar: a faixa de caminho (nome longo cortado, onde fica o estado "Salvo / Salvando / Erro", ação de voltar), o que fica fixo em cada tamanho (inclusive a faixa de HP, SP e Humanity nas abas de itens) e o estado "Gravemente ferido" no cabeçalho, que hoje só aparece no cartão de HP.
  - Hoje: tudo rola junto, com a faixa "SALANDRA · Ficha de personagem · Salvo".
- [ ] **c. Busca e filtro "Todas / Com nível" nas perícias da ficha**
  - O quê: campo de busca e filtro em grupo (como o `SegmentedFilter` do histórico) acima da lista de perícias da própria ficha.
  - Onde: aba Ficha, bloco Perícias (`CharacterSheet.tsx`, linhas de 52 px).
  - Desenhar: busca sem acento, filtro "Todas / Com nível", estado sem resultado ("nenhuma perícia encontrada", limpar busca), contador no cabeçalho do bloco, nos 3 tamanhos; como convive com o seletor do catálogo que acrescenta perícias.
  - Hoje: não existe; o seletor do catálogo (prancha 26) só serve para acrescentar.
- [ ] **d. Role e Rank: menu ou texto livre**
  - O quê: no design Role e Rank são botões de menu. Aqui o Role é livre (cada jogador escreve o seu) e o Rank é um número.
  - Onde: aba Ficha, linha logo abaixo do nome.
  - Desenhar: decidir se Role vira menu com a lista do livro e a opção "Outro" (texto livre) ou continua campo de texto com sugestões; o Rank como menu de 0 a 10 ou como número com − e +; estados fechado, aberto, desativado (ficha só de leitura), nos 3 tamanhos.
  - Hoje: `TextField` de texto (até 40 letras) para o Role e `TextField` numérico (0 a 10) para o Rank.

### Mesa do mestre

- [ ] **e. Interruptor "Jogadores movem tokens"**
  - **Desenhado (prancha 37) e montado no app; falta validar.** O que ficou diferente do desenho está em "Pranchas 37 a 43", abaixo.
  - O quê: liga e desliga se os jogadores podem arrastar o próprio token (para travar a mesa no meio de uma cena ou de um combate).
  - Onde: do mestre (barra de cima ou aba Cena); o jogador precisa de um aviso quando está desligado.
  - Desenhar: o interruptor (ligado, desligado, salvando, erro), o selo para o mestre lembrar que está desligado, o que o jogador vê ao tentar arrastar (cadeado, aviso rápido ou faixa) e o token no mapa (cursor, estado travado), no PC e no celular.
  - Hoje: não existe; cada jogador sempre move só o próprio token (o servidor confere o dono em `tokens.ts`) e o mestre move todos.
- [ ] **f. Detalhes da nota do mestre e do autor do dano**
  - **Desenhado (prancha 38) e montado no app; falta validar.** O que ficou diferente do desenho está em "Pranchas 37 a 43", abaixo.
  - Nota do mestre no token de NPC: hoje é uma caixa de texto no cartão do token (até 200 letras, Ctrl+Enter salva, só o mestre vê, nunca chega ao jogador). Falta: estado "sem nota" e "com nota" (indicador no cartão e na lista de tokens), contador de letras, erro ao salvar, nota longa (rolagem ou corte) e onde ela aparece para o mestre no celular.
  - Autor do dano no histórico: hoje é só texto ("Mestre ajustou o HP de X / Ajuste direto, sem rolagem", "Origem oculta", "X se feriu", "{nome} causou dano a X"). Falta: arma e dados do ataque (`source`, hoje vazio), quando a rolagem de ataque aplicar dano; selo "Desfeito pelo mestre" (hoje não existe desfazer); como o mestre distingue "Origem oculta" dos outros casos.
  - Onde: cartão do token (`TokenCard.tsx`) e cartão de dano do histórico (`EventCard`).
- [ ] **g. Peças do pacote de ajustes do mestre (pedem peça própria)** (detalhes do que o app faz hoje estão em "Pacote de ajustes do mestre", abaixo; o menu lateral minimizável continua pendente e é decidido no item **k**)
  - **Desenhado (pranchas 39 e 40) e montado no app; falta validar.** O que ficou diferente do desenho está em "Pranchas 37 a 43", abaixo.
  - **Botão "Salvar":** lugar e ícone na barra de cima do mestre (hoje usa o ícone de caixa); estados repouso, salvando, salvo (aviso com o nome do arquivo) e erro; relação com o aviso de "faz mais de 7 dias sem backup".
  - **"Ver como jogador":** como o mapa deve parecer (faixa, moldura, selo "Visão do jogador" e botão "Visão do mestre"), no PC e no celular. Hoje: selo e botão simples, só no navegador do mestre.
  - **"Esconder mapa":** desenho do botão e do selo "Mapa escondido" para o mestre, e **a tela do jogador com aviso próprio** ("o mestre está preparando o mapa"; hoje reaproveita "Nenhuma cena ativa"), no PC e no celular.
  - **Formas de token:** círculo (jogador), hexágono (NPC), quadrado, losango e triângulo. Falta desenhar e aprovar as formas, o seletor com ícones no formulário do token e como ficam, em **cada forma**, o anel hostil (hoje é sempre redondo), a foto, as iniciais, o selo de derrotado, o anel de seleção, a etiqueta, a pilha de tokens e a foto de 96 px do cartão (hoje só vira hexágono para o hexágono).
  - **Paleta de cores do token:** além das cores originais, entraram vermelho, magenta, menta e cinza (tiradas dos tokens `danger`, `gm`, `ok` e texto suave). Falta o Design aprovar a paleta completa e dizer quais combinam com o anel hostil e com o selo do mestre.
  - **Menu lateral minimizável:** deixou de existir com a prancha 44 (item **k**): a barra esquerda tem 56 px fixos e cada menu é um popup com o próprio botão de minimizar.

### Notas e fog

- [ ] **h. Modal central de notas com blur no fundo e barra de ferramentas de texto**
  - **Desenhado (prancha 41) e montado no app; falta validar.** O que ficou diferente do desenho está em "Pranchas 37 a 43", abaixo.
  - O quê: a nota (do mestre e do jogador) passa a ser editada num modal grande no centro da tela, com o fundo desfocado, e o texto ganha uma barra de ferramentas (negrito, itálico, título, lista com marcadores, lista numerada, citação, linha divisória, link; o Design decide o conjunto final).
  - Onde: aba Notas do mestre e do jogador (`NotesPanel.tsx`).
  - Desenhar: o modal (tamanho no PC, tela cheia no celular, fechar por ✕, Esc e clique no fundo, o que fazer se há texto não salvo), a barra de ferramentas (estados ativo, desativado, foco, atalhos), os estados salva / salvando / erro, a nota vazia, a lista de notas, o seletor **"Compartilhada com o mestre" ou "Privada"** do jogador (selo, cadeado, aviso de que o mestre nunca vê as privadas) e o selo na lista de notas.
  - Hoje: lista de notas e um editor de texto simples dentro do painel, com título, "Ver formatado" (markdown), salvamento automático depois de 0,8 s. A thread de notas dos jogadores está montando uma versão provisória do modal com as peças existentes; vale conferir e substituir.
- [ ] **i. Fog com blur alto nas bordas** (valor final e borda para fora: prancha 48, ver "Fog (42, 43 e 48)" abaixo)
  - **Desenhado (prancha 42) e montado no app; falta validar.** O que ficou diferente do desenho está em "Pranchas 37 a 43", abaixo.
  - O quê: as bordas da névoa ficam bem suavizadas (blur forte) em vez de corte seco.
  - Onde: camada de fog do mapa (`FogLayer.tsx`), vista do jogador, vista do mestre (névoa a 55 %) e a prévia "Ver como jogador".
  - Desenhar: o raio do blur (em px ou em quadrados da grade, e se acompanha o zoom), como a borda fica em revelar e cobrir com pincel e com retângulo, cena escura e clara, o contraste mínimo para o mestre enxergar o limite real, se o mestre ajusta o blur (ver item **j**, popover da ferramenta) e a miniatura de cena.
  - Hoje: a névoa tem borda dura (opacidade 1 sem desfoque); a thread de notas e ajustes está acrescentando um blur provisório, para ser substituído pelo valor do Design.

### Ferramentas e menus do mapa

- [ ] **j. Popover de configurações de uma ferramenta + slider do pincel**
  - **Desenhado (prancha 43) e montado no app; falta validar.** O que ficou diferente do desenho está em "Pranchas 37 a 43", abaixo.
  - O quê: clicar numa ferramenta do mapa que já está selecionada abre um popover com as configurações dela. O tamanho do pincel vira um slider e substitui a caixa de número.
  - Onde: barra de ferramentas do mapa do mestre (`MapView.tsx`): pincel revelar, pincel cobrir, retângulos, régua e ping.
  - Desenhar: o popover (ponta, posição acima ou abaixo da barra, fechar por Esc, clique fora ou novo clique), o slider (de 4 a 2000 px no código; o que mostrar: valor numérico editável, prévia do tamanho sobre o mapa, atalhos de tamanho em casas da grade), o que cada ferramenta tem dentro (ex.: blur das bordas da fog, ver item **i**), e o aspecto no celular se o mestre usar.
  - Hoje: uma caixa de número ("Tamanho do pincel (px)") ao lado dos botões de fog; a ferramenta selecionada não faz nada ao ser clicada de novo.
- [ ] **k. Barra esquerda com todos os ícones dos menus, popups arrastáveis e popout**
  - **Desenhado (prancha 44) e montado no app; falta validar.** O que ficou diferente do desenho está em "Prancha 44", abaixo.
  - O quê: os menus que hoje ficam no painel da direita (mestre: Cena, Tokens, Combate, Notas, Mesa, Fichas, Perícias, Histórico; jogador: Ficha, Histórico e, no celular, Mesa) passam a ser ícones numa barra à esquerda, junto das ferramentas do mapa. Cada ícone abre o menu num popup que o usuário arrasta, e que pode sair para uma janela do navegador como a ficha já faz (`SheetWindow.tsx`).
  - Onde: toda a mesa no PC (mestre e jogador).
  - Desenhar: a barra esquerda completa (ordem, grupos, divisórias, contadores e bolinhas de novidade que hoje ficam nas abas, selo "mapa escondido"), o chrome do popup (barra de título arrastável, fechar, minimizar, ícone de janela externa, tamanho mínimo e máximo, foco e ordem quando há vários abertos, encaixe nas bordas, o que acontece quando a tela diminui), o estado "em janela solta" (o ícone marcado), e o mapa ocupando a largura inteira. Define também o destino do item **g** (menu lateral minimizável) e do botão "Salvar" e dos selos que hoje ficam na barra de cima. Celular: provavelmente continua como está; confirmar.
  - Hoje: painel fixo à direita com abas só de ícones (`GmPanel.tsx`, `PlayerPanel.tsx`), minimizável; só a ficha abre sobre a mesa e em janela solta.

### Jogadores

- [ ] **l. Tela do mestre para vincular uma ficha a um usuário online**
  - **Desenhado (prancha 45) e montado no app; falta validar.** O que ficou diferente do desenho está em "Prancha 45", abaixo.
  - O quê: o mestre liga uma ficha a um usuário que está logado, e a ligação persiste (quem volta mantém a ficha). Decidido: o vínculo é sempre controlado pelo mestre.
  - Onde: nova tela ou aba do mestre (junto de Fichas e Mesa), possivelmente aberta a partir do item "Fichas" da barra esquerda (item **k**).
  - Desenhar: duas listas lado a lado (no celular, uma de cada vez): fichas (NPC, sem dono, vinculada) e usuários (online, offline, com ficha, sem ficha); ações vincular e desvincular (confirmação ao trocar a ficha de um jogador que já tem uma); arrastar ou escolher; estados vazios (nenhum usuário online, nenhuma ficha livre), erro, e o que o jogador vê ao ser vinculado ou desvinculado (aviso rápido e abrir a ficha).
  - Hoje: um campo de seleção "Dono de {ficha}" em `CharactersPanel.tsx` (lista todos os jogadores, sem mostrar quem está online) e o selo com o nome do dono em cada ficha.

### Itens menores já registrados (podem ficar para depois)

- [ ] Controles de zoom do mapa à esquerda para canhotos (sugestão do design, não implementada).
- [ ] Onde aparece o cartão do token do mestre no celular, se o mestre também for usar o celular.
- [ ] Gesto de arrastar o cartão do token para baixo para fechar (celular).
- [ ] Botão "Reviver" na iniciativa do mestre (hoje só na lista de tokens e no menu do token).
- [ ] Campo para notas de implantes e itens (hoje ficam na ficha sem campo; a prancha 18 só cobre armas).
- [ ] Resumo de importação de perícias com conflitos e gestão do catálogo em tela cheia no celular (prancha 26).
- [ ] Ficha como "página do Notion" (título grande), estados de carregando e erro ao abrir a ficha e lembrança da aba aberta (prancha 21).
- [ ] Menu "Mais" do token: erro no pé do menu, troca de lado quando falta espaço e "Iniciativa já rolada" para o dono.
- [ ] Death Save sem botões (o valor sai do BODY): confirmar que é isso mesmo.
- [ ] Regra do HP em número no cartão do token: o design diz só dono e mestre; o app mostra o HP de personagem de jogador para todos (decisão do Matheus). Confirmar com ele antes de desenhar.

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
- **Armas na ficha** (18): colunas Arma, Perícia (lista das perícias da ficha), Dano, ROF, Munição e Notas, na coluna da direita abaixo das perícias; no celular cada arma vira um cartão. Se a perícia da arma sai da ficha, a arma fica em erro até escolher outra.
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
- **Catálogo de perícias (26):** seletor pesquisável (busca sem acento, setas, Enter, Esc, descrição embaixo), balão de info com atraso de 400 ms no hover, foco e toque (`InfoTip.tsx`), selo "Personalizada" magenta com pincel e busca na gestão do catálogo.
- **Cartão do token no PC (27):** popover de 300 px com ponta de 12 px, acima ou abaixo conforme couber, deslizando para dentro do mapa; foto de 96 px (hexágono para NPC); SP de personagem de jogador aparece para todos os jogadores (`sp` em `TokenView`, nunca de NPC); ações "Ver ficha" (cadeado se não for do jogador) e "Centralizar no mapa".

## O que ficou de fora ou difere das pranchas 19 a 27

1. **HP em número no cartão do token (27):** o design diz que o HP em número é só do dono e do mestre. O app segue a decisão anterior do Matheus (HP de personagem de jogador é público em números). Se quiser a regra do design, é mudar o `forUser` do servidor e o cartão.
2. **Cursor:** (entregue: "sem sinal" cinza que some em 3 s e prévia do mestre a 55 % quando os jogadores não o veem).
3. **Pings:** a roda não tem a lista de teclas em conflito além das reservadas; o "Som dos pings" é um bipe curto simples (sem arquivo de áudio).
4. **Rolagem:** a animação roda no cartão do histórico e também na "última rolagem" da barra de dados. O aviso de cartão novo com bolinha na aba já existia.
5. **Ficha (21):** foi mantida a folha atual (faixa, abas, blocos) com as abas, os ícones, os contadores e a faixa de vida do design; não foi refeito o layout de "página do Notion" com título grande, nem os estados de carregando e erro ao abrir, nem a lembrança da aba aberta entre aberturas.
6. **Perícias (26):** o campo "Perícia da arma" continua uma lista simples; não há o resumo de importação com conflitos (a importação tem somar ou substituir) nem a gestão do catálogo em tela cheia no celular.
7. **Opções:** as opções de cursor e ping ficam num diálogo "Opções do mapa", e não numa aba de ajustes (o painel não tem essa aba); as chaves não valem se houver outro diálogo aberto.

## Peças entregues pelo Design (pranchas 28 a 32)

Aplicadas no código num PR só:

- **Histórico (28):** cada ping vira uma linha de 48 px no histórico (quadrado na cor do jogador com o ícone do ping, "×N" quando o mesmo jogador pinga o mesmo tipo em 10 s, "Ir ao ponto" que centraliza o mapa e, no celular, volta para a aba do mapa; "Cena anterior" quando o ping foi em outra cena). Filtro "Pings" ao lado de "Combate", apagado quando a opção "Mostrar pings no histórico" (em "Opções do mapa") está desligada. Os pings do histórico ficam só na sessão do navegador (não vão para o banco). O cartão de dano mostra a origem: o servidor guarda quem mudou o HP (`combat_events.author`, `author_name`, `source`, migração 013). "Mestre ajustou o HP de X / Ajuste direto, sem rolagem" para o mestre, "Origem oculta" para os jogadores quando foi o mestre, "X se feriu" quando o dono mexe na própria ficha e "{nome} causou dano a X" quando outro jogador mexe.
- **Perícias (29):** perícias do jogo viram perícias **do livro** (`skill_catalog.book`): selo "Livro", cadeado, editor só de leitura com aviso âmbar e "Duplicar para editar" (cria "X (cópia)" editável). Excluir uma perícia agora **remove** (`skill_catalog.removed`): ela some da escolha, fica nas fichas com selo "Removida", riscada, com o nível congelado e o dado apagado; armas com essa perícia aparecem inválidas. Aba "Removidas (N)" na gestão com "Restaurar" e "Excluir de vez" (recusado enquanto alguma ficha usa). No celular, escolher perícia abre uma folha de baixo com busca de 52 px, erro com "Tentar de novo" e "Peça ao mestre" quando não acha.
- **Token (30):** botão "Mais" no cartão (mestre: rolar iniciativa, esconder ou mostrar, marcar derrotado ou reviver, duplicar, mudar foto, remover do mapa com confirmação; dono: rolar iniciativa, abrir ficha em janela solta, mudar foto), com setas no menu e motivo no item apagado. **Nota do mestre** no token de NPC (`tokens.gm_note`, até 200 letras, Ctrl+Enter salva, nunca chega ao jogador). O mestre agora também tem o cartão do token no PC, com HP e SP em número e selo "Oculto". **Pilha de tokens:** tokens a menos de 15 px na tela ganham um contador âmbar; passar o mouse, clicar ou Enter abre "N tokens aqui" (6 linhas visíveis, depois rola), com a vez primeiro, derrotados riscados, ocultos com olho magenta (só o mestre) e anel no token ao passar o mouse na linha. No celular vira folha de baixo com linhas de 56 px. Jogadores podem enviar imagens (para "Mudar foto" no próprio token).
- **Ficha (31):** a ficha sobre a mesa é uma janela de 920 px chanfrada que abre com escala em 150 ms, e encolhe por largura até tela cheia abaixo de 520 px. "Abrir em janela" abre uma janela do navegador de 520 × 760.
- **Vitais (32):** bloco novo de vitais: cartão de HP com número grande editável, estado, barra com a marca de ferimento sério e botões −5, −1, +1, +5 (com erro acima do máximo); Humanity com EMP atual; SP de cabeça e corpo com passos; marcadores de Luck; Death Save. "Editar máximos" abre uma grade com HP, Humanity, Luck e SP máximos (`maxOverrides` na ficha; o valor igual ao do livro volta a seguir a regra).
- **Roda de ping, teclado (20):** com a roda aberta no PC, setas ou 1 a 5 escolhem o item (contorno tracejado ciano por fora da fatia), Enter envia e Esc cancela.

## O que ficou de fora ou difere das pranchas 28 a 32

1. **Autor do dano:** não existe fluxo de ataque que aplica dano, então "quem causou" é quem editou a ficha; a arma e os dados do ataque (`source`) ficam vazios por enquanto. Não há o selo "Desfeito pelo mestre" (não existe desfazer).
2. **Pings no histórico:** valem só para a sessão aberta; quem entra depois não vê os pings antigos.
3. **Menu "Mais":** o erro aparece numa faixa no cartão, não no pé do menu; o menu não troca de lado quando falta espaço à direita; o dono não vê "Iniciativa já rolada" (o jogador não recebe os valores da iniciativa).
4. **Vitais:** Death Save não tem botões, porque o valor sai do BODY.
5. **Estados que dependem do socket:** os estados de carregando do cartão e da lista de perícias seguem o padrão "salvando" que já existia.
6. **Interruptor "Jogadores movem tokens":** não existe peça de design para ele, então não entrou. Hoje cada jogador já move o próprio token.
7. **Pranchas 1 a 27:** o arquivo do design não guarda versões antigas, então não deu para comparar uma a uma se mudaram depois de aplicadas; a revisão foi por amostragem (a única diferença achada foi o foco do teclado na roda de ping, aplicado acima).

## Ajustes pedidos pelo Matheus depois das pranchas (sem prancha nova)

1. **Roda de ping:** as cinco fatias ficam encostadas, separadas só pelo contorno de 1 px (a prancha 20 tinha um vão entre elas).
2. **Atalho da roda:** além da tecla de ping e do botão Ping da barra, segurar **Alt e clicar no mapa** abre a roda no ponto do clique; soltar o mouse sobre o item envia, soltar no centro cancela. É o mesmo fluxo do botão, sem peça visual nova.
3. **Barra de dados:** até 720 px de largura (era 560), dados rápidos esticam para ocupar a linha, "Última rolagem" com 260 px e o dado da animação ao lado do total, na mesma linha. O dado some ao fim da animação de 1,2 s, como no cartão do histórico (antes ficava preso na barra e esticava a coluna da direita).

## Aba Ficha refeita nas medidas das pranchas 21, 31 e 32 (ajuste pedido pelo Matheus)

A aba Ficha ainda usava a "folha" antiga (caixas coladas de 1 px, atributos em 10 colunas, campos de 100 % de largura). Agora segue as medidas do design:

- **Conteúdo:** padding de 24 px em cima e 28 px nos lados e embaixo (16 px na janela estreita, ≤ 700 px), 28 px entre blocos e 12 px dentro de cada bloco (24 px entre blocos no estreito).
- **Cabeçalho de seção (21):** quadrado ciano de 8 px, título em Chakra Petch, contador, linha fina que ocupa o resto e a ação sempre na ponta direita (`SectionHead`). "Editar máximos" e os botões do mestre nas perícias ficam ali.
- **Identificação (21):** bloco de iniciais de 64 px, nome grande editável, Role e Rank logo abaixo e as duas ações do jogo (Iniciativa ciano, Death Save vermelho) à direita. No estreito: bloco de 44 px, nome de 26 px e as ações numa linha inteira embaixo.
- **Atributos (31):** grade de 5 fichinhas com 12 px de vão e filete ciano em cima (8 px e fonte menor no estreito).
- **Vitais (32):** cartões e botões já eram os da proposta A. O que mudou: os cartões agora **crescem para preencher a linha** (a largura da prancha vira a mínima), então não sobra vão à direita; Luck e Death Save repartem a segunda linha. No celular o HP põe o número à esquerda e só − e + à direita, como no desenho.
- **Máximos (32):** a grade usa o campo padrão (`TextField`) em 3 colunas (2 no celular).
- **Perícias (21):** linhas de 52 px dentro de uma caixa só (nome, selo de STAT, − nível +, total, dado, lixeira), sem cabeçalho de tabela; o seletor do catálogo (26) ocupa a linha de cima com o botão "Adicionar perícia" ao lado. Abaixo de 520 px o selo de STAT some.
- **História (21):** Lifepath e Notas viram linhas recolhíveis (seta, nome, prévia do texto); abertas, mostram o campo de texto.

Sai do código: `Box`, a grade `p-grid` e as classes de linha de perícia da folha antiga.

### O que ainda difere ou depende do Design

1. **Cartões que crescem:** a prancha 32 diz "a direita pode sobrar espaço" (cartões do tamanho do conteúdo). O Matheus achou isso estranho, então aqui os cartões preenchem a linha. Falta o Design confirmar ou desenhar essa variante (principalmente Luck e Death Save lado a lado).
2. **Barra de cima, abas e cabeçalho fixos (21, 31):** no design a barra, o título e as abas ficam fixos e só o conteúdo rola; no app tudo rola junto e a faixa "SALANDRA · Ficha de personagem · Salvo" continua em vez do caminho "Fichas › Nome".
3. **Busca e filtro "Todas / Com nível" nas perícias da ficha (21):** não existem; o seletor do catálogo serve só para acrescentar.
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

## Pranchas 33 a 36 aplicadas na ficha (itens a, b, c, d; aguardando validação no app)

Aplicado nas medidas das pranchas 33 (vitais), 34 (barra fixa e faixa), 35 (busca e filtro) e 36 (Role e Rank) nos três tamanhos (920, 520, 390). Os itens **a** a **d** da seção "Pendências para o Design" continuam lá até o Matheus validar no app; depois passam para "Peças entregues".

O que foi feito, resumido: Vitais enchendo a linha (HP com − e + sempre à mostra, os outros números se editam clicando); barra, título e abas fixos com só o conteúdo rolando; faixa "Fichas › Nome" com Salvo/Salvando/Erro, ação de voltar e selo "Gravemente ferido" no cabeçalho; busca sem acento e filtro "Todas / Com nível" com contador e estado vazio; Role como menu com os 10 papéis do livro mais "Outro…" (texto livre até 40 letras) e Rank com − e +. Componentes novos em `client/src/sheetParts.tsx`.

O que difere ou ficou de fora (decidir com o Design ou com o Matheus):

1. **Seletor do catálogo de perícias:** o botão do cabeçalho do bloco passou a se chamar "Adicionar" (prancha 48) e abre o seletor do catálogo; o "Nova perícia" que criava uma perícia avulsa na ficha saiu (o mestre cria perícias no catálogo, aba Perícias). Ainda não é o popover do desenho (selos Livro/Personalizada, "Na ficha"): o seletor segue no lugar de antes.
2. **Janela solta:** a barra com a pílula de conexão saiu; a faixa de caminho a substitui. Só aparece aviso quando a conexão cai ou volta.
3. **Dono da ficha (mestre):** no PC o seletor fica nas ações da faixa; no celular há a linha "Dono" de 52 px logo abaixo do caminho, com a folha de baixo "Dono de …" (prancha 45, seção 05; prancha 48). A folha não tem o aviso "pede confirmação" para quem já tem ficha, porque o app não limita a uma ficha por jogador.
4. **Iniciativa e Death Save** ficam ocultos na ficha só de leitura, inclusive o botão "Rolar" do cartão de Death Save (prancha 48, decidido).
5. **Death Save** ao clicar edita o BODY; editar EMP muda a Humanity para EMP × 10 mais o resto, limitada ao máximo; o HP digitado é limitado ao máximo.
6. **− e +** substituem o −5 −1 +1 +5 do HP, como na prancha.
7. **Estado vazio do filtro "Com nível" sem busca:** o texto é meu; a prancha só mostra o caso com busca.

## Pranchas 37 a 43 (itens e a j)

Montadas no app, ainda para validar. O que o desenho pediu e o app não faz, ou faz diferente, vem primeiro.

**Não montado (precisa de recurso novo ou de decisão)**

- **Nota do mestre (38):** clicar no ícone de nota da lista de tokens só seleciona o token; o cartão abre com duplo clique no token do mapa. "Fechar o cartão com texto não salvo pergunta 'Descartar a nota?'" só vale para Cancelar e Esc; fechar o cartão pelo ✕ ou clicando fora não pergunta.
- **Autor do dano (38):** "acertou", a arma e "ataque de {nome}" aparecem quando o servidor já guarda `source`, mas **dados da rolagem, o atalho "Ver rolagem" e o selo "Desfeito pelo mestre" não existem**: hoje uma rolagem de ataque não aplica dano nem liga a rolagem ao acontecimento, e não há desfazer. Também não existe "Origem oculta" com a origem real para o mestre (o app esconde a origem do ajuste do mestre para os jogadores, mas não deixa o mestre marcar "ocultar a origem" de propósito, como numa armadilha). Cada um desses é um recurso novo.
- **Notas (41):** o editor continua sendo uma caixa de texto em Markdown com a barra de oito comandos que insere as marcas (negrito, itálico, título, lista, lista numerada, citação, linha divisória, link), e o botão "Ver formatado" fica ao lado (não está no desenho, foi mantido para dar para ver o resultado). Um editor que mostra a formatação enquanto se digita (como o desenho) exigiria trocar a caixa de texto por um editor rico, o que é um trabalho à parte. No celular o modal é tela cheia, mas o menu "Mais" (excluir, privacidade) não foi montado: o seletor de privacidade fica no topo e excluir continua na lista.
- **Notas (41), lista:** a lista de notas segue como era (painéis "Minhas notas" e "Compartilhadas"); o desenho novo da lista (título, primeira linha, hora, selo) não foi montado.
- **Fog (42, 43 e 48):** o raio é medido em quadrados da grade (0, 0,25, 0,5, 1 ou 2; **padrão 0,25**) e vale para a cena inteira. A borda fica **sempre do lado de fora da área revelada**: o que o mestre revelou fica 100 % visível, e o degradê da névoa começa no limite e vai para fora ao longo do raio (a névoa só clareia no degradê). Com 0,5 ou mais a luz passa por paredes finas; o popover mostra a frase "Com 0,5 casa ou mais, a luz passa por paredes finas. Pinte rente à parede." com o estilo de dica existente (a prancha não desenha o aviso). Não foi feito o mínimo de 6 px na tela: o bitmap da névoa não depende do zoom. A linha de limite do mestre passa a marcar o limite revelado. Migração 018: cenas em 0,5 (padrão antigo) passam para 0,25.
- **Menu lateral minimizável (item g)** e o desenho do celular para as ferramentas do mapa seguem como estavam.

**Diferenças e decisões**

- **Paleta (40):** o app já tinha vermelho, magenta, menta e cinza, tirados de `danger`, `gm`, `ok` e do texto suave (`#FF5C6C`, `#FF4FA8`, `#3DDC97`, `#A3ACC7`). O Design propôs outros tons (`#E8453C`, `#D65CFF`, `#3DDCB0`, `#8A93AD`) justamente para não repetir as cores de estado; **o app adotou as onze cores do desenho**, incluindo Lima, Azul, Rosa e Branco no lugar dos tons antigos (a ordem segue as cores de cursor). Tokens que já existem com uma cor antiga mantêm a cor e aparecem como "Cor atual" no formulário até o mestre trocar. O Design avisou que o vermelho fica a 9° do anel hostil; foi mantido na lista, e o Matheus decide se tira. **Prancha 48: o vermelho saiu da paleta, ficam dez cores.** A migração 019 troca o vermelho `#e8453c` por laranja (`#ff7a59`) nos tokens que o usavam; para marcar um NPC como perigoso o caminho é o anel hostil.
- **Mapa escondido (39):** agora o jogador recebe `mapHidden` (antes só o mestre), para poder mostrar a tela "O mestre está preparando o mapa". O servidor continua sem mandar a cena, os tokens e a névoa para o jogador enquanto o mapa está escondido.
- **Trava de tokens (37):** o servidor recusa o movimento do jogador (`token:move` e a posição final) e devolve o token ao lugar. O mestre arrasta como sempre. O ajuste vale para a mesa inteira, em todas as cenas, e fica guardado no banco.
- **Ferramentas (43):** o segundo clique na ferramenta abre o popover (Esc, clique fora ou novo clique fecham). Pincel: régua logarítmica de 4 a 2000 px, valor editável, atalhos de 1, 2, 5 e 10 casas, suavidade da borda, prévia do tamanho sobre o mapa e as teclas `[` e `]` (e Shift + rolar) mudam o tamanho. Régua: metros ou casas. Ping: o tipo do ping de um clique (um clique rápido com o Ping armado ou Alt envia esse tipo, sem abrir a roda). Retângulo: revelar ou cobrir. Os valores ficam lembrados neste navegador.
- **Salvar (39):** Ctrl+S salva a mesa; o aviso de mais de 7 dias sem backup agora é uma faixa embaixo da barra, com "Salvar agora" e "Dispensar até amanhã", no lugar do aviso antigo da aba Cena. Na barra, os rótulos dos botões somem em janelas menores que 1500 px (ficam os ícones com o nome acessível).

## Prancha 46: visão automática da névoa

Montada no app, ainda para validar.

- **Campo (ficha):** "Alcance de visão" fica no bloco novo "Na mesa", logo abaixo dos vitais. Aceita metros ("30", "30 m") ou casas ("15 casas", "15c"), mostra a conversão (1 casa = 2 m, como nas regras) e vazio quer dizer "sem visão". Valem de 1 a 200 m ou de 1 a 100 casas (inteiros). Só o mestre edita; o jogador vê o valor desabilitado com o selo "Definido pelo mestre". O servidor ignora o campo vindo de um jogador (edição e ficha criada por ele). Guardado em metros na ficha (`visionM`); o raio no mapa é `visionM / metros por quadrado da cena × grid`.
- **Botão (barra do mestre):** "Visão automática", ao lado de "Jogadores movem", no mesmo interruptor de 36 px. Ligado (ciano) ou desligado (cinza, o `.move-chip.off`). O rótulo some em janelas menores que 1500 px, como os outros da barra. Vale para a mesa toda, fica guardado no banco e desligado volta à névoa manual de antes.
- **Jogador:** com a visão ligada, as formas da névoa manual são ignoradas: tudo fica coberto, menos um círculo em volta de cada token com visão (que não esteja oculto nem derrotado). O círculo acompanha o arrasto. O servidor aplica a mesma regra para os tokens (quem está fora de todos os círculos não chega ao jogador, exceto o dele), para os cursores e para os pings do mestre. O jogador nunca recebe o alcance dos tokens, só os círculos (sem nomes).
- **Mestre:** com a visão ligada ele não vê a névoa (nem hachura). Cada círculo vira um pontilhado na cor do token, com pontos pretos por baixo para ler em cena clara e escura, e uma etiqueta com nome e alcance ("Rita · 6 m"), colada ao ponto mais alto do contorno que cai dentro do mapa. As ferramentas da névoa manual ficam escondidas enquanto a visão está ligada. "Ver como jogador" mostra a névoa de visão como o jogador a vê.
- **Borda:** a suavidade da cena (blur da névoa) vale também aqui, sempre do lado de fora do círculo (o dobro do blur em pixels): dentro do alcance nada escurece.
- **Para o Design confirmar:** o cinza do interruptor desligado (`.move-chip.off`, texto suave) foi escolha minha; o interruptor ligado reusa o ciano de "Jogadores movem". Paredes bloqueando a visão ficam fora desta versão.

## Prancha 47: tela "Saves" do mestre (aguardando validação no app)

Lista de saves manuais e automáticos, restaurar com confirmação e a tela de espera do jogador. Código em `Saves.tsx` (cliente) e `saves.ts` + `runtime.ts` (servidor).

**Como funciona**

- Os saves são os backups da pasta de backups (manuais) e de `auto/` (autosaves e os "Antes de restaurar"). A lista vem de `GET /api/saves`; só o mestre acessa.
- Restaurar (`POST /api/saves/:id/restore`, só o mestre): confere o arquivo (save quebrado é recusado e ninguém cai), avisa e desconecta os jogadores, guarda o estado atual como `salandra-antes-restaurar-DATA.zip` em `auto/` (aparece como "Antes de restaurar", tipo Automático; ficam os 10 mais novos) e só então reinicia o app por dentro (fecha, troca `vtt.db` e `uploads/` e sobe de novo na mesma porta, sem derrubar o processo nem o Docker). Se a gravação do "Antes de restaurar" falhar, nada é restaurado.
- Enquanto restaura, `/api/*` responde 503 e o socket recusa conexões. O mestre acompanha por `GET /api/saves/restore-status` (o resultado fica em `restore-status.json` dentro de `data/`), recarrega a página ao terminar e o popup reabre com o aviso verde.
- O jogador recebe `table:restoring` e vê a tela de espera: tenta `/api/health` a cada 5 s e recarrega quando o app volta. Se o nome dele não existir no save restaurado, cai na entrada.
- A restauração usa a mesma lógica do `npm run restore` (`restoreBackup`), em modo "no lugar": não cria a pasta `data.before-restore-*` ao lado, porque o "Antes de restaurar" já é a volta.

**Diferenças em relação à prancha**

- **Onde abre:** a barra esquerda e o menu "Mesa do mestre" (prancha 44) ainda não existem. O popup abre pelo botão "Abrir saves" no painel "Saves" da aba Mesa. No celular ocupa a tela toda.
- **Janela:** o cabeçalho tem só o botão Fechar (sem minimizar nem janela solta, que dependem do sistema de popups da prancha 44). Esc fecha, menos durante a confirmação e a restauração.
- **Nomes:** o app não dá nome aos saves, então a lista mostra "Save manual", "Save automático" e "Antes de restaurar" (os nomes "Fim da sessão 12" do desenho exigiriam um campo de nome no "Salvar").
- **Barra de andamento:** o app não sabe o andamento, então a barra é indeterminada (com movimento reduzido fica parada em 62 %).
- **Hora:** vem do horário em que o arquivo foi gravado. O primeiro "Hoje" muda à meia-noite do navegador do mestre.
- **Filtro sem resultado:** não está no desenho; usa o mesmo bloco do vazio, com "Nenhum save desse tipo".
- **Celular:** o botão "Salvar agora" fica numa linha própria abaixo do filtro (o desenho o põe no cabeçalho).
- **Intervalo do autosave:** não aparece em nenhuma tela, como pedido.

## Prancha 44: barra esquerda e popups (aguardando validação no app)

Montada no app, ainda para validar. Código em `Rail.tsx` (barra), `Popups.tsx` (popups, encaixe e janela solta), `GmPanel.tsx` (`GmMenu` é o conteúdo de cada menu do mestre) e `Home.tsx` (monta tudo).

**Como funciona**

- **Barra de 56 px** à esquerda: ferramentas do mapa (Mover V, Régua R, Ping P; mestre com névoa: Revelar E, Cobrir C, Retângulo T; segundo clique abre o popover da prancha 43), uma linha, e os menus. Mestre: Cena, Tokens, Combate, Notas, Mesa, Fichas, Perícias, Histórico (teclas 1 a 8). Jogador: Ficha, Notas, Histórico (1 a 3). Dica com o nome e a tecla ao passar o mouse ou focar com o teclado.
- **Indicadores:** contador cinza em Tokens e Fichas, âmbar no Combate durante o combate, ponto ciano no Histórico quando chega novidade, quadrado magenta com olho riscado na Cena com o mapa escondido, seta no canto quando o menu está em janela solta, traço ciano cheio com o popup na frente e traço apagado com ele atrás.
- **Popup:** barra de título de 40 px que arrasta, minimizar, janela solta e fechar; canto de baixo à direita redimensiona (mínimo 320 × 240, máximo 90 % do mapa); clicar em qualquer ponto traz para a frente; Esc fecha o popup em foco (só com o teclado dentro dele; um campo ou menu aberto cuida do próprio Esc); até 4 abertos, o quinto fecha o mais antigo; posição e tamanho lembrados por menu neste navegador; a 16 px da borda do mapa ou de outro popup aparece uma guia ciana e ele gruda (Alt desliga). A primeira abertura procura um vão livre da direita para a esquerda.
- **Tela pequena (de 701 a 1100 px):** o menu abre encaixado à direita, com a altura toda, um por vez, sem arrastar.
- **Janela solta:** abre `/?menu=NOME` numa janela do navegador com a própria conexão com a mesa; o ícone da barra leva até ela (com o aviso "está em janela solta" e "Trazer de volta"); fechar a janela traz o popup de volta para o mesmo lugar.
- **Ver como jogador:** os ícones dos menus ficam desativados e os popups somem; ao voltar eles reaparecem como estavam.
- **Saves (prancha 47):** continua abrindo pelo botão "Abrir saves" do menu Mesa, agora como um popup de 560 px do mesmo sistema (arrasta, minimiza e fecha). Enquanto confirma ou restaura, não dá para fechar.
- **Celular:** o jogador mantém as abas embaixo e as folhas de baixo. O mestre num celular (até 700 px) mantém o painel de abas embaixo do mapa, como antes.

**Diferenças e decisões**

1. **"R2" virou "T2":** o desenho escreve "R2 = rodada 2"; o app já trocou "Rodada" por "Turno" em tudo que aparece na tela.
2. **Janela solta sem Cena e sem Saves:** a janela solta é uma segunda página da mesa, com a própria conexão. A prévia de cena (Cena) e a lista de cenas moram na janela da mesa, então esses dois menus não têm o botão de janela solta. Nos outros, escolher um token na lista seleciona só naquela janela (a seleção não passa para o mapa da mesa); o que muda no servidor (fichas, tokens, notas, histórico) aparece nas duas.
3. **Cabeçalho da janela solta:** a prancha não desenha. Usei o nome do menu, a pílula de conexão e "Voltar à mesa" (as mesmas peças da janela solta da ficha, prancha 22).
4. **Dicas das ferramentas:** a dica agora é só "Nome · tecla", como no desenho; as frases longas de antes ("clique de novo para as configurações", "Alt + clique no mapa") ficam no desenho (legenda) e nesta nota.
5. **Contador no título do popup:** Tokens e Fichas mostram o número também ao lado do nome (como o selo "4" do desenho).
6. **Fichas:** o popup virou a tela "Fichas e jogadores" da prancha 45 (veja a seção dela).
7. **Tela estreita do mestre (701 a 1100 px):** a barra de cima fica apertada (o nome da cena é cortado); o desenho mostra os botões só com ícone nessa largura.

## Prancha 45: vincular ficha a jogador (aguardando validação no app)

Código em `LinkSheets.tsx` (a tela, no menu Fichas do mestre; popup de 1000 × 620), `Home.tsx` (avisos do jogador) e `PlayerPanel.tsx` (menu Ficha sem ficha).

**Como funciona**

- **Duas listas:** fichas à esquerda (busca, filtro Todas / Sem dono / Vinculadas com contador), jogadores à direita (busca, filtro Online / Todos, grupos "Online · N" e "Offline · N"). Escolhe-se a ficha primeiro; cada jogador mostra o botão que faz sentido: "Vincular X" (ciano, sem confirmação), "Trocar para X" (quem já tem ficha, com confirmação âmbar) ou "Vinculado". Offline também pode ser vinculado (botão secundário).
- **Desvincular:** botão vermelho na ficha escolhida (e no menu "Mais"), com confirmação vermelha; a ficha não é apagada.
- **Faixas:** a faixa de baixo diz o que aconteceu ("Ana agora controla Zeta. Vê a ficha e move o token."); se o servidor falha, faixa vermelha com "Tentar de novo" e a lista fica como estava.
- **Estados vazios:** sem jogadores ("Copiar link da mesa") e sem fichas ("Nova ficha").
- **Celular (até 700 px):** um filtro em grupo troca entre Fichas e Jogadores; tocar numa ficha abre a folha de baixo "Vincular X a…" com os jogadores (online primeiro), "Vincular" ou "Trocar", e "Desvincular" quando a ficha tem dono. A ficha aberta continua com o campo "Dono" logo abaixo do caminho (`OwnerRow`, online primeiro).
- **O que o jogador vê:** aviso verde "O mestre ligou você à ficha X" com "Abrir ficha" e ponto de novidade no ícone Ficha; aviso ciano "Você não controla mais a ficha X"; o menu Ficha volta a "Você ainda não tem ficha. O mestre escolhe qual ficha é sua. Quando ele vincular, ela abre aqui."
- **Regra no código:** o servidor já deixava o mestre mudar o dono; "trocar" faz duas chamadas seguidas (a ficha escolhida vai para o jogador e a antiga fica sem dono). Se a segunda falhar, a faixa vermelha oferece tentar de novo.

**Diferenças e decisões**

1. **NPC não existe como tipo:** o app guarda só "dono ou sem dono". A prancha separa "Sem dono" (personagem de jogador) de "NPC · só mestre" (apagado, sem botão). Aqui toda ficha sem dono aparece como "Sem dono" / "Ficha do mestre" e pode ser vinculada.
2. **Tirar a ficha de outro jogador:** ligar uma ficha que já é de outro jogador ao jogador novo pede uma confirmação âmbar parecida com a de trocar (o desenho não mostra esse caso).
3. **Criar, abrir e excluir ficha:** a prancha não tem. Pus "Nova ficha" no topo da lista (cria sem dono e já escolhe a ficha) e um menu "Mais" por linha com "Abrir ficha", "Desvincular" e "Excluir".
4. **Jogador cria a própria ficha:** o desenho só mostra o texto de espera. Mantive um botão secundário "Criar minha própria ficha" (hoje os jogadores preenchem a ficha sozinhos); o Design pode dizer se sai.
5. **Aviso do jogador:** o botão "Abrir ficha" dentro do aviso e o tom ciano do aviso "desvinculado" são peças novas do aviso rápido (`useToast`). Ficha apagada pelo mestre também mostra o aviso de "não controla mais".
6. **Cor do jogador:** o avatar da ficha usa a cor do dono (cores de jogador da prancha 19); fichas sem dono ganham uma cor da mesma paleta.
