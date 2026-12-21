# Atlas · revisão de sistema e acabamento · rodada 2

**5 de dezembro de 2026. Estudo de design; nenhuma alteração de produto.**

## Parecer

A direção visual pode ganhar presença e sofisticação usando a base do Orchestra. Ela precisa, antes, corrigir a proporção entre o espaço disponível e a informação que a pessoa consegue ler. As capturas mostram cartões pequenos dentro de uma área ampla, uma Lista que ainda funciona como um conjunto de cartões estreitos, controles que acompanham a redução da câmera e um leitor que chega a 264px de largura. Mudar a paleta ou acrescentar sombras não resolve essas relações.

A recomendação de sistema é **campo discreto, objetos sólidos, uma leitura contínua e ações com identidade explícita**. O refinamento deve aparecer no desenho das proporções, na qualidade da tipografia, no recorte das informações e na coerência entre estados. A beleza permanece um julgamento de design a ser registrado; os critérios abaixo tornam verificáveis as condições que a sustentam, sem fabricar uma nota de “sofisticação”.

A base permite volume local contido. O DESIGN exige chrome de vidro quieto, sem brilho de borda; também prevê superfícies densas para leitura e já documenta tratamentos locais mais sólidos em Inbox e Relay. Isso sustenta explorar faces tonais e sombra de contato nos objetos do Atlas. Não sustenta substituir o chrome por vidro brilhante, aplicar metal a toda a tela ou copiar as cores semânticas de execução do Relay para arquivos.

## 1. Escopo e prova disponível

**Fonte de produto examinada:** `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`. **Árvore:** `adfb16f4bd88f493bb5deb36465499c52214b8dc`. O merge documental posterior `95bfa44dd23ae88c73e32f0d4668734ddde99b1a` encerrou a primeira rodada; não é uma implementação desta proposta.

Foram lidos o DESIGN, os tokens de tema e chapter kit, os estilos do Atlas e do Explorer, o layout do grafo, o cartão, a composição SVG e a evidência de tokens da rodada 1. Os arquivos baixados para esta revisão foram normalizados ao conteúdo exato retornado pelo conector e conferidos por Git blob SHA. O inventário legível por máquina está em `review.json`; os papéis de sistema estão em `token-map.json`.

Sete PNGs originais da rodada 1 foram inspecionados individualmente:

| Evidência | O que foi examinado | Limite |
| --- | --- | --- |
| E02 · 1440 claro | Entrada nativa: nomes, finalidade de atlas-route.ts, grafo e relações. | Corpus derivado com onze fontes, não cobertura integral do repositório. |
| E08 · 1024 claro | Lista, largura dos itens, quebra do nome, relação entre seleção e leitor. | Cenário sintético; não mede compreensão de uma pessoa. |
| E09 · 1024 claro | Busca sem correspondência, consulta retida e recuperação disponível. | Zero para aquela consulta/escopo; não ausência no repositório. |
| E11 · 1440 claro | Leitor de afirmação, evidência, autoridade e prova. | Conteúdo sintético; dimensões não podem ser fundidas num selo. |
| E14 · 1024 claro | Alvo atlas.tsx junto da ação genérica “Reabrir prévia”, com prévia de atlas-route.ts. | Identidades confirmadas no percurso anterior. |
| E21 · 1440 escuro | Cartões, linhas, seleção, inspector de atlas-route.ts sem finalidade naquela leitura. | A imagem mostra 74%; não há registro individual de câmera desse PNG. |
| E22 · 390 escuro | Leitura estreita, cabeçalhos, ações e densidade. | Câmera não visível; não é ensaio de zoom 400%, teclado ou leitor de tela. |

**Diferença de conteúdo que deve sobreviver ao redesign:** E02 tem uma finalidade registrada para atlas-route.ts (“parseAtlasRoute devolve…”); E21/E22 são cenários sintéticos que exercitam a ausência de finalidade. Não reunir os dois em um diagnóstico inventado do arquivo. Os conceitos visuais devem dizer qual caso representam.

Esta rodada não executou runtime, navegador local, testes de produto, typecheck ou writes no repositório/GitHub. Nenhuma proposta abaixo está marcada como implementada, validada em interação ou aprovada visualmente pelo responsável.

## 2. Onde a regra documentada e a prática divergem

| Questão | Regra e situação atual | Decisão proposta |
| --- | --- | --- |
| Modelo espacial | DESIGN descreve um scroll comum, grupos e coluna única até 716px. O produto atual posiciona nós num mundo com câmera; o layout não depende do viewport ou do leitor. | Atualizar o contrato para a geometria atual. Largura estreita muda a composição da leitura, não reorganiza silenciosamente o grafo. |
| Ativação do objeto | DESIGN diz que selecionar abre o inspector. No cartão espacial, o corpo seleciona; olho inspeciona; Enter em diretório entra no escopo. | Incorporar a decisão da R1: clique/Enter/Espaço abrem o mesmo leitor; entrar no conteúdo é ação explícita. Não declarar isso comportamento já existente. |
| Lista | DESIGN chama a Lista de linhas comparáveis; E08 e a composição atual mantêm lanes/cartões e desperdiçam largura. | Definir linhas completas com identidade e finalidade, sem transpor a malha de cartões. |
| Tokens apenas | Há dimensões literais em estilos antigos e constantes geométricas em TypeScript. | Tokenizar os novos papéis locais tocados, manter um contrato entre geometria e CSS e documentar exceções algorítmicas. Não iniciar uma migração global de todos os literais. |
| Grade | A grade global é de 2px, com 2/6/10/14/20 frequentes. A R1 sugeriu uma cadência 4/8/12/16/24. | Tratar essa cadência como proposta de papéis locais, não como sistema global existente. Preservar 6, 14 e 20 onde cumprem funções claras. |
| Meio pixel | “No half pixels” está no capítulo de tipografia. Atlas tem linha ativa 2.5px e Relay 3.5px. | Manter tamanhos tipográficos e dimensões de layout inteiros; documentar espessuras fracionárias de traço como exceção ótica. Não arredondar todo SVG indiscriminadamente. |
| Vidro e leitor | Float glass é reservado a camadas breves; leitor persistente aparece sobre o canvas com superfície opaca. | Classificar leitor por sua função de conteúdo, não pela posição absoluta. Ele pode ser sólido; não aplicar blur/transparência ao texto longo. |
| Volume local | Chrome sem rim/sheen convive com exceções locais documentadas em Inbox/Relay. | Permitir estudo de volume local discreto no Atlas, sujeito a revisão visual própria. Não tratar a aprovação do Relay como aprovação do Atlas. |
| Uma cor saturada | O princípio fala em um elemento saturado, mas a regra de cor especifica **um preenchimento saturado**, a ação principal. | Seleção, foco e links podem usar o papel de acento. Não preencher seleção, estado, aviso e CTA como quatro focos concorrentes. |
| Wire e zoom | A linha visível já declara `vector-effect: non-scaling-stroke` em exploration.css. O hit stroke de 14px não o declara. | Medir a dimensão renderizada de ambos. Não vender a adição de uma propriedade existente como correção, nem presumir comportamento sob transform CSS apenas pela fonte. |
| Motion | Tokens de 120/180ms coexistem com a exceção explícita de diálogos/overlay sem animação. | Manter a exceção; não aplicar “entrada suave” global por estética. |
| Corte e fade | Há regras de fade para conteúdo rolável, mas o problema inclui controles e foco encobertos. | Fade não serve como solução de visibilidade de ação, identidade ou foco. Corrigir geometria e fluxo. |

Fontes: [DESIGN](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/DESIGN.md), [explorer-map.css](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css), [exploration.css](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.css), [cartão](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx), [layout](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-layout.ts).

## 3. Contrato de composição

### 3.1 A tela possui três pesos claros

1. **Orientação:** seção, escopo e busca. Discreta, constante, sem competir com o objeto.
2. **Objeto e leitura:** nome, caminho discriminador, finalidade e relações pertinentes. É a área que merece contraste e espaço.
3. **Decisão:** ação correspondente ao sujeito atual. Alvo e prévia existente devem estar nomeados antes de uma ação de preparação.

A superfície de trabalho não precisa de uma moldura diferente para cada bloco. Um leitor contém seções com ritmo e hairlines locais. Dados de evidência podem ocupar um rebaixo discreto. O mesmo tipo de informação recebe a mesma posição nas diferentes direções visuais.

No mapa, a relação entre objeto e fio deve permanecer evidente. O campo pode ser mais silencioso que os cartões; a grade pontilhada não pode virar o elemento de maior frequência visual. Uma tela de três objetos não deve parecer um pequeno conjunto perdido em uma prancha gigantesca. A solução é uma câmera inicial de leitura e um ponto de interesse claro, sem inventar nós para preencher espaço.

### 3.2 Largura deve proteger a leitura

O leitor atual usa 320px e cai para 264px na faixa intermediária. A proposta de referência é **360px**, revisando o token existente `--atmap-inspector-width`. Esse valor é um ponto de partida a validar com os textos reais, não uma “largura premium” universal.

O contrato de composição tem prioridade sobre esse número:

- O leitor mantém espaço útil para título, caminho, texto e ações sem esmagar o mapa até uma miniatura.
- Quando a área disponível não comporta mapa útil + leitor legível + separação, mostrar uma leitura por vez dentro da área do Atlas.
- A decisão usa a largura do container efetivo, depois de navegação e gutters, não a largura nominal da janela.
- Em 390px, abrir o leitor apresenta retorno contextual: “Voltar ao mapa”, “Voltar à lista” ou “Voltar aos resultados”.
- A volta conserva origem, consulta, posição e foco. Conteúdo coberto não permanece interativo.
- Título, tabs e rodapé podem aumentar de altura. Não fixar a composição a uma captura de 900px de altura.
- Em pouca altura, ações podem fluir ou recolher ações secundárias sob nome claro; nunca ocupar toda a área útil deixando só uma linha de texto.

Não preservar a largura de 264px por apego ao layout lado a lado. Também não criar uma nova navegação de “modo mapa / modo foco / modo leitura”: Mapa e Lista continuam sendo apresentações existentes, com o mesmo leitor.

### 3.3 Câmera: o mundo não é a unidade da interface

A largura nominal do nó é 240 unidades, com 112 de intervalo de colunas, 48 de linhas e 64 de margem. São os valores atuais do algoritmo, não alvos estéticos certificados. A sua revisão deve preservar coordenadas estáveis e a relação entre conteúdo, medidas de nós e roteamento.

Na composição de leitura, o nome usa 16px, a finalidade proposta 14px e metadados 12px **efetivos na tela**. Se todos esses conteúdos continuarem no elemento transformado com esses tamanhos nominais, a escala de leitura precisa ser pelo menos 1.0. Uma câmera de 0.65 produz, na fonte atual, título de 10.4px, finalidade de 8.45px e metadados de 7.8px; aumentar apenas o CSS do título não resolve o sistema.

“Ajustar mapa à tela” continua podendo oferecer visão geral. Ela não se torna a condição obrigatória de leitura. Ao voltar a ler, recuperar a última câmera legível ou revelar um objeto em escala de leitura por uma intenção explícita. Não refazer o fit de todo o grafo a cada abertura de painel.

**Ações essenciais ficam fora da escala do mundo.** O corpo do cartão abre a leitura; “Explorar conteúdo” e ações de fonte/contexto ficam no leitor ou em controles de tela. O olho e a seta minúsculos sobre o cartão não precisam sobreviver como controles redundantes. Foco e áreas interativas também são medidos depois do transform. Compensar `1/k` indiscriminadamente em todos os filhos produziria colisões e mudanças de proporção; essa não é a proposta.

## 4. Especificação visual por papel

Os valores são propostas internas de qualidade e pontos de partida para implementação; não equivalem a uma declaração de conformidade.

| Papel | Base real | Aplicação proposta e comportamento quando não cabe |
| --- | --- | --- |
| Família | `--mx-sans`, Inter local | Interface e nomes. Monospace `--mx-mono` só em caminho, código, revisão ou ID. Nenhuma nova fonte. |
| Nome de nó/linha | `--orchestra-font-size-xl` = 16px | Peso 600, linha 1.35–1.4. Permitir wrap. Em nomes repetidos, caminho discriminador sempre presente. |
| Título do leitor | `--orchestra-font-size-2xl` = 20px | Peso 600, sem tracking agressivo de título de marketing. Cresce em altura; Close mantém espaço próprio. |
| Texto de leitura | `--orchestra-font-size-lg` = 14px | Linha 1.5–1.6. Parágrafos alinhados à esquerda. Não reduzir para caber ao lado do mapa. |
| Finalidade no nó | Atual 13px; token 14px já existe | Propor 14px se a finalidade participa da leitura normal. Em overview, não fingir que texto microscópico é conteúdo legível. |
| Metadados | `--orchestra-font-size-sm` = 12px | Usar para tipo, contagem e proveniência secundária, em tamanho efetivo. Nunca mover sujeito da ação para microtexto. |
| Texto de ação/tab | Token 14px existente | Nomear o efeito. Se não cabe, quebrar composição antes de reduzir para 10/11px ou trocar tudo por ícones. |
| Ritmo local | `--atmap-tight/small/inline/content/inset/space` = 4/6/8/12/14/16 | 6 entre ícone/texto compacto; 8 entre ações; 12 entre unidades; 14/16 dentro de objetos. Se necessário, 20 para conteúdo do leitor e 24 para seções como novos papéis locais. |
| Cantos | 4/6/8/10/16 já disponíveis | Nó 8; pequeno agrupamento 6; leitor 10. Raio 16 permanece shell/dialog. Evitar uma camada de bordas arredondadas a cada parágrafo. |
| Hairline | `--atmap-line` = 1px; `--mx-line` | Separar áreas reais. Não exigir que todo contorno decorativo tenha o contraste de uma relação significativa. |
| Face de objeto | `--atmap-node-surface` = `--mx-modal` | Sólida e previsível. Tonalidade local pode ser estudada por mistura de tokens existentes. Sem fotografia dentro do cartão. |
| Campo | `--atmap-stage` e `--atmap-grid-dot` | Campo recua; grade 24 unidades é estrutura auxiliar. Ajustar opacidade/visibilidade de grade apenas após comparar com fios e conteúdo. |
| Elevação base | `--mx-card-shadow` | Contato curto + sombra ambiente já disponíveis. Não empilhar dois shadows de componente e um glow de seleção. |
| Elevação de hover | `--mx-pop-shadow` existente | Pode ser forte para nós próximos; testar antes de aplicar a todos os hover. Preferir borda firme como primeiro sinal. Cartão não salta nem cresce. |
| Leitor | `--mx-modal`, linha e raio 10 existentes | Conteúdo denso. Sem novo blur. Uma única separação do campo; footer pertence ao leitor e não parece outra janela. |
| Texto | `--mx-strong`, `--orchestra-body`, `--mx-dim` | Três pesos perceptivos claros, respeitando o tema. Não obter “elegância” reduzindo a opacidade de todo o texto auxiliar. |
| Acento | `--mx-blue`, `--mx-primary` e `--mx-primary-text` | Acento para foco/seleção/links; um preenchimento saturado para decisão principal. Sem cores novas por extensão de arquivo. |
| Aviso/erro | `--orchestra-warm`, `--mx-bad` | Ícone + texto + contexto. Cobertura parcial não é erro vermelho nem sucesso verde. |
| Ícones | `Icon` existente, SVG 16×16; `--atmap-icon` = 16px | Mesma família e peso. Ícone 16 em ação textual; área de clique é maior que o glyph. Não gerar pequenos ícones de UI com ImageGen. |
| Área de ação | Atual 36px de toolbar; 32px no nó | Preservar 36px em ação de desktop fora do mundo; propor 44px para toque/estreito. Label permanece visível nas ações cuja identidade importa. |
| Foco | `--atmap-focus` = 2px | Indicador visível em pixels de tela, com separação da borda selecionada. Avaliar 2px de offset usando papel existente; não confundir contorno selected com keyboard focus. |
| Movimento | 120/180ms e ease-out existentes | Cor/borda em hover; feedback de ação. Sem zoom ou deslocamento no hover. Mudanças de leitura não pedem slides decorativos. Redução de movimento respeita tokens 0ms e exceções existentes. |

### Cor e contraste: aproveitar os papéis, corrigir a relação necessária

A evidência da R1 calculou misturas sRGB dos tokens, assumindo a cascata do chapter kit. Texto forte sobre o nó teve cerca de 14.43:1 no escuro e 12.30:1 no claro; esses números não são medição de todos os pixels renderizados. A relação normal teve cerca de **3.87:1 no escuro e 2.52:1 no claro**, enquanto uma mistura candidata de 60% de `--mx-strong` resultou em 5.39:1 e 3.45:1.

Isso identifica um candidato local: revisar `--atmap-wire`, hoje 48%, em vez de trocar a paleta inteira. A proporção final deve ser conferida na superfície efetiva, com traço e antialiasing reais. Contraste de um hairline decorativo, que não é necessário para reconhecer o objeto, não tem automaticamente o mesmo critério do fio que comunica uma dependência.

### Linhas e direção

A direção deve continuar significando consumidor → dependência, com seta legível e portos coerentes. A seleção de uma relação destaca origem, destino e a relação textual correspondente; não converte todas as linhas em uma malha azul indistinta.

Manter os atuais 2px / 2.5px como ponto de partida visual. A fonte já declara non-scaling-stroke para a linha; é necessário medir sua aplicação na composição atual. O hit stroke de 14px é independente e fica pequeno com redução do mundo. A proposta é um papel local de hit em pixels de tela, inicialmente 24px para ponteiro preciso, sujeito à ambiguidade entre fios próximos. Em toque, a lista “Relações” com linhas de pelo menos 44px é o meio principal de escolher uma relação densa; não sobrepor corredores invisíveis gigantes e selecionar a relação errada.

Relações não podem atravessar nomes, ações ou faces de nós. Curvas e cotovelos precisam preservar continuidade e evitar cruzamentos evitáveis; quando a topologia exigir cruzamentos, o painel oferece nomes completos de origem/destino. Não acrescentar setas ou links no conceito que não correspondam ao corpus usado.

## 5. Estados: o acabamento precisa de gramática

| Estado | Aparência | Regra de significado e recuperação |
| --- | --- | --- |
| Normal | Face sólida, borda discreta, sombra base. | Toda a identidade necessária está legível; não depende de hover. |
| Hover | Borda firme e/ou preenchimento discreto. | Não move objeto, não muda seleção, alvo ou câmera. |
| Selected | Borda/acento e preenchimento de baixa intensidade. | Identifica o objeto ativo mesmo com leitor fechado. |
| Focus | Indicador distinto e visível além da borda do objeto. | Foco por setas não implica ativação. Nenhuma parada fica atrás do leitor. |
| Selected + focus | Os dois sinais coexistem. | Não substituir focus pela cor selected; verificar em escala real. |
| Related | Realce mais quieto que selected; direção visível. | Não parece outro objeto selecionado. |
| Fora do escopo | Texto/ícone “Fora deste escopo” junto da identidade quando pertinente. | Não inferir ausência, indisponibilidade ou falta de permissão somente pelo estilo. |
| Disabled | Controle estável, sem hover/press ativo; motivo com texto legível quando necessário. | Motivo não fica dentro de um botão a 35% de opacidade. O estudo não atribui requisito universal de contraste a controles inativos. |
| Loading | Estado local nomeado, região com dimensão estável quando previsível. | Não piscar todo o mapa nem produzir um segundo logo; não apagar leitura anterior válida sem explicar atualização. |
| Erro | Ícone e mensagem específica, ação de tentar novamente. | Retém consulta e contexto recuperáveis. Distingue falha de leitura de resultado zero. |
| Zero resultados | Consulta/escopo visíveis; mensagem curta; limpar ou ampliar busca. | Não diz “não existe” quando só aquela consulta não encontrou correspondência. |
| Sem corpus | Explica que a leitura necessária ainda não está disponível. | Ação correspondente ao estado real; não desenha nós fictícios de exemplo como dados do usuário. |
| Cobertura parcial | Rótulo discreto mas presente junto de contagens/conclusões. | Nenhum “0 dependências” pode soar como prova de ausência integral. |
| Finalidade ausente | Mensagem curta e honesta, sem bloco alarmista. | “Finalidade não encontrada nesta leitura”; ação de investigar na fonte quando disponível. |
| Cópia concluída | Feedback local e temporário, sem deslocar layout. | Refere-se ao caminho/ID copiado; não implica validação de evidência. |
| Prévia A preservada, alvo B | Dois sujeitos nomeados em lugares e ações explícitos. | Retomar A mantém sua leitura; preparar B não substitui A silenciosamente. |

Animação contínua só descreve atividade real. Um arquivo indexado estático não ganha respiração, pulso luminoso ou “fio de dados” animado para parecer sofisticado. Movimento reduzido precisa de observação própria, não de inferência pela existência do token.

## 6. Aplicação aos conteúdos difíceis

### atlas-route.ts, caminho e arquivos homônimos

Nome do objeto primeiro. Em contexto onde o nome não é único, mostrar imediatamente o trecho de caminho que discrimina o objeto; o caminho completo permanece copiável e disponível na mesma leitura. Para `packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts`, uma linha de contexto pode mostrar `…/chapters/atlas` junto do nome; a expansão revela o valor inteiro.

O caminho deve quebrar em separadores e, em último caso, em segmentos longos; não provocar overflow da tela. Não usar uma sequência de `../../../` para explicar um objeto externo. Não depender de tooltip para a identidade em toque ou teclado. Em duas linhas, a extensão não pode ficar escondida enquanto um ícone redundante conserva espaço.

Na Lista, a linha ocupa a largura disponível, com nome e caminho alinhados; finalidade vem abaixo ou em coluna quando há largura. Contagens secundárias não empurram a identidade para uma coluna de 90px. No mapa, crescimento de altura do nó deve atualizar geometria e roteamento; proibir texto cortado por altura fixa.

### Finalidade ausente

Não preencher com uma descrição inventada. Usar uma frase curta no leitor: “Esta leitura não retornou uma finalidade para este objeto.” A ação “Investigar na fonte” é secundária e tem o objeto correto. No cartão, uma única linha discreta pode informar a ausência se a diferença entre cartões descritos e não descritos for útil; não criar um grande empty state em cada nó.

A ausência não precisa de triângulo de erro, sombra especial ou badge de qualidade. O arquivo não se torna inválido por não possuir essa declaração.

### Corpus parcial e prova

Manter perto da conclusão “Cobertura parcial” e acesso à explicação do que foi lido. Se os dados disponíveis não oferecem numerador/denominador confiáveis, não desenhar uma barra “78% verificado”. Autoridade, autoria, atualização da fonte e prova continuam campos independentes. Uma source atual não é uma prova histórica; badges verdes não podem esconder essa distinção.

No exemplo nativo, só o corpus derivado foi indexado; imports não copiados não autorizam afirmações de completude. Nos exemplos sintéticos, assumir apenas o estado declarado pela fixture.

### Zero resultados

Mensagem de referência: “Nenhum objeto encontrado neste escopo.” Mostrar consulta e escopo, conservar o texto digitado, oferecer “Limpar busca” e, quando o fluxo existir, “Buscar no repositório”. A ampliação é explícita e conserva uma volta para a busca anterior. Um ícone pequeno é suficiente; uma ilustração ornamental enorme deslocaria a ação útil.

Zero resultados, corpus ausente e erro têm composições relacionadas, mas textos e ações distintos. Uma tela sem dados não deve depender de uma nota técnica em cor quase invisível.

### Prévia A, alvo B, leitura C

O caso mínimo é A = `atlas-route.ts`, B = `atlas.tsx`. Se a leitura for outro objeto C, ele tem seu título no leitor e não altera automaticamente o alvo.

A ação diz **“Retomar prévia de atlas-route.ts”**. O alvo diz **“Alvo do contexto · atlas.tsx”**. Preparar B é outra intenção explícita. Preservar o fluxo de descarte/substituição já existente e um único rascunho, conforme R1; esta revisão não introduz múltiplas prévias. Em largura estreita, os sujeitos podem ocupar duas linhas ou uma área contextual expandível, mas o botão de retomar precisa continuar nomeando A. “Reabrir prévia” ao lado de B é insuficiente.

### 390px, 1024px e tela larga

Em 390px: uma leitura por vez, tipografia de leitura real, ações importantes com nomes, navegação contextual de volta e alvos de toque fora do transform. Em 1024px: medir o container após o shell; não presumir que duas colunas cabem porque a janela tem quatro dígitos. Em 1440px e acima: o espaço extra organiza conteúdo e relações; não reduz automaticamente todo o mundo para mostrar mais nós.

Conteúdo longo, pouco alto e ampliado precisa de casos próprios. A captura de 390px não demonstra zoom real a 400%, texto espaçado, navegação assistiva ou ausência de foco coberto.

## 7. Matriz formal de craft

**Método:** cada linha recebe “satisfaz”, “não satisfaz” ou “não observado”, com evidência específica. Não usar média, pontuação de beleza ou nota artificial de 9/10. Um bloqueio de identidade, leitura ou foco não pode ser compensado por uma paleta bonita.

| Dimensão | Regra | Critério de aceite | Como verificar |
| --- | --- | --- | --- |
| Hierarquia | Objeto e ação pertinente têm prioridade. | Em cada estado, título, sujeito da ação e próxima ação são localizáveis sem abrir tooltip. | Revisão da composição anotando os três elementos; registrar desacordo dos revisores, não porcentagem inventada de compreensão. |
| Tipografia | Escala vem dos tokens e permanece legível após câmera. | Leitor com corpo de pelo menos 14px; nome de nó de pelo menos 16px; metadados de pelo menos 12px efetivos na composição de leitura proposta. | Medidas computadas e transform real na futura implementação; conceito só confirma especificação visual. |
| Identidade | Nome e caminho discriminam homônimos. | atlas-route.ts e dois index.ts não se tornam indistinguíveis em Map/List/busca. | Fixture com nomes repetidos e path longo; abertura/cópia do caminho completo. |
| Wrap | Conteúdo cresce sem expulsar ações. | Nome, extensão, Close e ação principal permanecem acessíveis. | Capturas com texto longo nas larguras e alturas especificadas. |
| Ritmo | Distâncias correspondem a relações semânticas. | Elementos da mesma unidade ficam mais próximos que seções; nenhum padding arbitrário sem papel. | Overlay de medidas e mapa de tokens; registrar exceções. |
| Alinhamento | Eixos se repetem entre título, texto e ações. | Baselines e bordas de conteúdo têm alinhamento consistente; ícones não deslocam texto por estado. | Comparação em escala real e ampliada, sem editar PNG. |
| Densidade | A área disponível serve à tarefa. | Lista não concentra conteúdo em cartões estreitos com vazio lateral desproporcional; leitor não cai a 264px para preservar duas colunas. | Comparar E08 com o mesmo objeto e largura; verificar medidas futuras. |
| Material | Uma superfície de leitura, poucos níveis. | Sem vidro sobre vidro, blur no corpo, brilho cromado global ou quatro cards aninhados para uma informação. | Inventário de camadas/CSS + inspeção light/dark. |
| Elevação | Sombra separa objetos sem virar textura. | Seleção não soma glow, sombra de card e sombra de popover; hover não move o nó. | Estados lado a lado e inspeção de propriedades. |
| Cor | Papéis existentes, sem significado inventado. | Um preenchimento saturado principal; aviso, seleção e evidência distinguíveis por texto/forma. | Mapa de papéis e inspeção sem cor; aferição específica de contraste depois. |
| Contraste | Informação significativa não desaparece. | Texto e fios necessários satisfazem o critério aplicável à sua função; limites decorativos são classificados separadamente. | Medição renderizada por tema; cálculo de tokens é diagnóstico prévio, não laudo. |
| Ícones | Família e significado consistentes. | Glyphs existentes, alinhados e com rótulo acessível; ícone não substitui sujeito ambíguo. | Inventário de ícones; estados mouse/teclado/toque. |
| Wires | Direção e continuidade correspondem a dados. | Nenhuma relação fictícia; fios não cruzam faces; origem/destino legíveis na lista de relações. | Comparação com corpus e geometria; casos de ciclos e densidade. |
| Câmera | Leitura não piora a cada seleção. | Abrir/fechar leitor não refaz layout nem fit global; visão geral tem retorno à leitura. | Registrar coordenadas e câmera antes/depois; não inferir pela imagem. |
| Targets | Controles conservam área útil. | Ações essenciais fora do mundo; 36px desktop e 44px toque propostos; nenhum botão 20.8px da escala 0.65. | Retângulos após transform e interação real. |
| Focus | Foco existe além de selected. | Focus, selected e combinação identificáveis; nenhum foco encoberto pelo leitor. | Teclado do início ao retorno em cada origem; PNG apenas como apoio. |
| Estado ausente | Ausência informa com precisão. | Finalidade ausente não recebe texto inventado; zero/erro/sem corpus têm recuperação própria. | Fixture para cada estado e inspeção de copy/ação. |
| Cobertura | Limite acompanha conclusão. | Contagens/resultados não sugerem cobertura integral onde ela é parcial. | Revisão de dado → rótulo, inclusive quando a legenda é recolhida. |
| Prévia | A ação nomeia o sujeito real. | A, B e C permanecem distinguíveis; retomar A não aparenta preparar B. | Cenário R1 com nomes reais, incluindo largura estreita. |
| Responsividade | Conteúdo determina o fallback. | Uma leitura por vez quando necessário; volta conserva origem, consulta, posição e foco. | Fluxos Map/List/resultados em 390, 1024, 1440 e pouca altura. |
| Motion | Movimento explica mudança real. | Sem hover zoom, pulso estático ou diálogo animado; reduced motion respeitado. | Observação própria futura, incluindo preferências do sistema. |
| Locale | PT-BR e EN não sofrem corte estrutural. | Ações, tabs e nomes longos mantêm significado nas duas línguas. | Mesmas fixtures localizadas; IDs/fontes permanecem na língua original. |
| Assistivo | Cada capacidade tem prova própria. | Zoom 200%/400%, texto espaçado, leitor de tela e toque recebem registros separados. | Ensaios específicos futuros; 390px não substitui nenhum deles. |
| Autenticidade | Conceito e produto não se confundem. | Imagens de direção são rotuladas; dados fictícios/alterados não são apresentados como captura real. | Manifesto com origem, conteúdo e status de cada imagem. |

### Gates para as três direções visuais

Reprovar uma direção como candidata à implementação se ela exigir ler texto reduzido para apreciar a composição, esconder o sujeito da preparação, eliminar a cobertura parcial para “limpar” a tela, inventar relações ou depender de controles microscópicos. Isso é um bloqueio concreto de design.

Entre candidatas que respeitem esses gates, comparar: clareza de hierarquia, qualidade da silhueta dos objetos, relação entre campo e material, disciplina de alinhamento, ritmo, tratamento de nomes e equilíbrio light/dark. Cada parecer deve citar uma região e explicar o efeito percebido. “Mais sofisticada” sem mecanismo ou exemplo não encerra a revisão.

Um conceito pode ter uma boa direção artística e ainda estar “não observado” para foco, teclado, contrastes renderizados ou fluxo de retorno. A implementação precisa herdar a especificação e comprovar esses aspectos depois. A imagem gerada não certifica o produto.

## 8. Mudanças de tokens: custo controlado

**Reutilização direta:** fontes, tamanhos 14/16/20/12, famílias, cores por papel, raios 8/10, shadows, easing e 120/180ms. Não é necessária outra paleta, família de fonte ou catálogo de ícones.

**Revisão de papel existente:** `--atmap-inspector-width` de 320 para 360 na referência, remoção da redução automática para 264 quando ferir a leitura; `--atmap-wire` a partir da evidência de contraste; finalidade aplicando token 14 já existente; estados reutilizando selected/focus com semântica melhor definida.

**Novos papéis locais somente se a direção os usar:** altura 44 para controle de toque no Explorer, hit de relação em pixels de tela, inset 20/intervalo 24 do leitor se a anatomia exigir, e eventual face tonal de nó. São papéis locais de geometria/material; não um sistema paralelo.

O tokenmap registra propostas condicionais separadamente de valores existentes. Se a direção escolhida consegue o resultado com 16px de inset e a face atual, não criar aliases extras. Se uma nova largura de nó for necessária, atualizar o contrato compartilhado de medidas/roteamento e a documentação; não mudar apenas o cartão CSS.

## 9. O que esta revisão autoriza concluir

Há um caminho implementável para elevar o refinamento sem romper o Orchestra: tipografia em escala de leitura, composição que respeita espaço disponível, objetos sólidos com profundidade discreta, linhas significativas e estados precisos. Os problemas de proporção e identidade são demonstrados pela base; a aparência final ainda deve ser escolhida entre propostas concretas.

A rodada entrega contrato, rastreabilidade e critérios de decisão. Não entrega um produto alterado, uma nota de beleza, uma certificação de acessibilidade ou aprovação do responsável.
