# Atlas — implementação do refinamento de UX

**Data:** 4 de dezembro de 2026. **Estado:** **INITIAL_UI_FAILED_FIXES_READY**.

Este registro descreve o incremento de interface implementado após a autorização da
[direção de desenho](UX-DESIGN-DIRECTION.md). A primeira fonte publicada é `d36b41f45a6ce76e95202003da6d859bb7dd885e` no [PR #1877](https://github.com/gustavomhss/hugr-orchestra/pull/1877). Ela inclui entrada e confiança, Memória, Atividade, Ownership/preparação, adaptação das asserções de identidade e a correção da troca de checkpoint pela lateral. O [recibo](evidence/ux-refinement/qualification.json) vincula cada qualificação à sua fonte exata. A documentação acompanha o código em commit próprio.

O [relatório de primeiro uso](UX-FIRST-USE.md), suas capturas e seus achados permanecem como diagnóstico do
baseline. Implementar uma intervenção não encerra o achado nem demonstra que uma pessoa compreendeu o fluxo.
Os resultados anteriores de testes e capturas não qualificam esta nova composição.

## 1. Estado dos gates

| Dimensão | Estado neste checkpoint |
| --- | --- |
| Código do refinamento | Componentes integrados; correções da primeira execução e do parecer de novato prontas para nova qualificação. |
| CI Linux inicial | UI **34/45**, com **11 falhas**; nativos **2/2**, tipos combinados e paletas **16/16** passaram na fonte inicial. Os ajustes posteriores precisam de nova execução. |
| Capturas e revisão visual inicial | Parecer independente sobre **20 PNGs**, mais inspeção técnica das capturas nativas. Relatório preservado em [NOVICE-REVIEW-INITIAL](evidence/ux-refinement/NOVICE-REVIEW-INITIAL.md); revisão final pendente. |
| Aceite visual pelo responsável | **USER_REJECTED / OPEN**, conforme [CURRENT](CURRENT.md), até uma nova decisão explícita. |
| Avaliação humana AT2-UX-FIND | **0/5 sessões**; aceite global **NOT_GRANTED**. O agente avaliador não conta como participante humano. |
| C05 e performance | C05 **CLOSED**; engenharia de performance **CLOSED / NOT_CERTIFIED**; meta de 2 s **PENDING_ACCEPTANCE**. Este incremento não reabre esses trabalhos nem concede seu aceite. |

Na etapa de documentação, a verificação local limita-se à leitura do código e dos guias e a `git diff --check`.
Não foram executados produto, testes, build, tipos, geração de paletas ou novas jornadas Desktop nesta etapa.
Publicação, CI e eventual aceite devem registrar a fonte e seus próprios resultados no checkpoint de integração.

## 2. Anatomia implementada

| Superfície | Ordem de leitura e ação | Continuidade preservada |
| --- | --- | --- |
| Memória | Agente e escolha Projeto/Tarefa compartilham o cabeçalho da superfície. Lista de tarefas e leitor ficam lado a lado quando há espaço. O registro começa por agente, tarefa, checkpoint e **Parou em**; retomada acompanha esse resumo. Tentativas, falhas e lição formam grupos próprios; histórico e origem têm expansões identificadas. | Busca mantém agente e registros carregados como escopo. Um resultado pode selecionar um checkpoint antigo. Histórico fecha após seleção e o foco acompanha o leitor. **Voltar** mantém o filtro e devolve foco à tarefa, ou à busca quando a tarefa não é mais um resultado disponível. Origem histórica e memória atual continuam escolhas distintas. |
| Memória vazia | Ausência de checkpoints oferece memória de projeto e troca de agente. Busca sem resultado oferece limpar a busca. Histórico de PR vazio ocupa uma área compacta. | Indisponível, vazio e filtro sem correspondência permanecem estados diferentes. Nenhuma ação de leitura promete criar um checkpoint. |
| Atividade | Ferramentas agrupam categorias e filtros. O registro completo reúne identidade/horário, resultado/razão, contexto, ações e evidência. Entregas nomeiam trabalho registrado, decisões, trade-offs, riscos e pendências quando fornecidos. | Cada fonte mantém sua ordem nativa. A página não fabrica uma cronologia global. Recibo e origem exatos continuam expansíveis. Abertura da operação lê seu registro; reconciliação exige ação explícita no painel. |
| Ownership | Objeto e escopo precedem propósito e **Preparar arquivos locais**. O documento é a superfície principal. Responsabilidade declarada, acesso da política e relações ficam no contexto complementar; evidência do documento vem abaixo. | Identidade completa permanece selecionável. A declaração de responsabilidade não concede permissão. Gestão de território conserva a condição de permissão existente. Escopo lido, seleção do mapa e alvo de contexto continuam independentes. |
| Preparação | Alvo e estado aparecem antes e depois do preview. Conteúdo/arquivos, limites e decisão formam a sequência principal. Cada arquivo informa criar/substituir; conteúdo antecede os hashes em expansão interna. Prompt integral e identidades ficam em expansões secundárias. | Preview conserva alvo, fontes e intenção originais. **Fechar** oculta e preserva o rascunho; **Descartar preview** remove seu vínculo. Recusa e resultado incerto continuam próximos da ação, com o efeito real da reconciliação explicado. |

As implementações estão em
[`memory-workspace.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/memory-workspace.tsx),
[`activity-workspace.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/activity-workspace.tsx),
[`activity-receipts.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/activity-receipts.tsx),
[`ownership-document.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx) e
[`host-preparation.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx).

## 3. Significados e orientação

A entrada simples do Atlas continua abrindo **Biblioteca**. **Visão geral** é um destino permanente da navegação
principal. O convite de primeiro uso também abre essa orientação, com objetivos e acesso aos percursos, inclusive
quando a Biblioteca está vazia ou indisponível.
Cada observação mostra o documento de origem próximo ao texto; tipo e caminho complementam essa identidade.

Na visão geral, a busca informa seu conjunto ativo: documentos, observações e caminhos de fontes da Biblioteca,
ou nomes, caminhos e finalidades registradas do código quando aquele conhecimento está indisponível. A capacidade
é busca textual. **Fazer uma pergunta** abre o compositor por intenção explícita, separadamente da busca, sem
herdar a seleção de uma investigação ou execução salva; o campo da pergunta recebe foco.

A barra de contexto distingue projeto, revisão e alvo de preparação. A expansão mostra o alvo completo e o
objeto em inspeção quando eles diferem. **Preparar contexto** mantém o nome completo no celular e antecipa a
prévia para uma nova sessão; na visão geral tem peso secundário. Ownership descreve a revisão de arquivos locais
junto de sua ação própria. O inspector explica que selecionar um objeto mantém o alvo; a ação de
alvo fornece confirmação e continuidade de foco. Um preview aberto conserva sua própria identidade.

A confiança dos fatos separa **autoridade T0/T1/T2**, **estado de autoria**, **atualização da fonte** e **prova
registrada**. Estados conhecidos de autoria têm descrição humana e código original visível; estado desconhecido
continua explícito. Um candidato continua identificado como candidato. Fonte em dia não significa prova. As contagens explicam seus conjuntos: cards contam fatos não
retirados; o inspector também pode listar candidatos e registros retirados do objeto ou de seus descendentes.
Relações incluem contenção e dependências; as contagens laterais representam objetos consumidores e dependências.

As fontes principais são
[`home-workspace.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/home-workspace.tsx),
[`reading/library.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/reading/library.tsx),
[`workspace.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx),
[`exploration-inspector.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx) e
[`fact-confidence.tsx`](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/fact-confidence.tsx).

## 4. Materiais e adaptação

O [DESIGN, seção 7.1](../../../../packages/app-shell/src/orchestra/DESIGN.md#71-atlas-reading-and-preparation)
registra valores, responsáveis e papéis dos tokens locais:

| Namespace | Responsabilidade |
| --- | --- |
| `--atm-*` | Superfície, lista, seleção de agente e ritmo de leitura de Memória. |
| `--atk-*` | Registro completo, ferramentas, contexto e evidência de Atividade. |
| `--ato-*` | Documento de Ownership e coluna de contexto complementar. |
| `--ath-*` | Alvo, revisão e decisão da preparação. |
| `--athome-*` | Objetivos, orientação e contexto da visão geral. |
| `--atr-*` | Convite de orientação e leitura da Biblioteca. |
| `--atw-*` | Geometria do workspace, barra de contexto e composição do painel. |

Os materiais derivam de `--mx-modal`, `--mx-raised` e `--mx-soft`. `--mx-card-shadow` dá volume ao objeto
inteiro; `--mx-pop-shadow` e `--mx-rim` reforçam o foco nos registros pertinentes. Contexto e evidência usam
preenchimento, espaçamento e hairlines internos. Não foi adicionada uma camada de blur ao conteúdo.

Memória passa a lista/leitor alternados em 760 px de container; Atividade organiza o registro em uma coluna em
600 px; Ownership coloca contexto abaixo do documento em 940 px e empilha suas seções em 620 px. Na preparação,
o workspace de até 700 px prioriza o painel e mantém a vista subjacente montada; em painel de até 400 px, conteúdo
expandido deixa de ter limite de altura interno. Essas regras implementadas ainda precisam de revisão visual e
de foco no ambiente real. Em particular, um documento longo pode afastar o contexto de Ownership em largura estreita.

## 5. Próxima qualificação

A CI de integração deve qualificar a fonte final em Linux, incluindo tipos e geração/verificação das paletas.
As jornadas relevantes cobrem Memória e retomada histórica, Atividade e recuperação, Ownership e escrita local,
além de continuidade, recusa e corrida entre leitura e operação. As asserções de preview agora conferem o alvo
completo em `.ath-target-path`; o título apresenta o nome curto. Os cenários ajustados constituem cobertura
planejada, sem resultado antecipado neste registro.

A revisão visual deve usar 1440, 1024 e 390 px, light/dark, conteúdo curto e longo, inspector aberto e expansões
de origem/recibo. Deve verificar ordem da leitura, área útil, contraste, profundidade, retorno e ação principal,
além de ausência de overflow. O estado de preparação deve cobrir preview, fechamento/reabertura, descarte,
recusa, erro de leitura, resultado incerto e resultado confirmado. Abertura do recibo e reconciliação precisam
ser compreendidas como ações de efeitos diferentes. Arquivos locais, publicação Git e entrega ao agente precisam
continuar reconhecíveis como resultados distintos.

Capturas e revisão técnica por agentes serão evidências da implementação; o aceite visual continua sendo uma
decisão do responsável. A validação humana segue o protocolo [AT2-UX-FIND](UX-FIND.md): cinco pessoas, duas tarefas,
pelo menos quatro sucessos por tarefa em até 240 segundos, sem orientação e com objeto/evidência corretos.
Nenhuma sessão humana foi realizada nesta etapa, e este registro não declara a experiência impecável.

## 6. Guias atualizados

- [Atlas](../../../guides/atlas.md): memória, autoridade, preparação retida e inspeção de resultados.
- [The Atlas screen](../../../guides/atlas-screen.md): entrada pela Biblioteca, busca com escopo, anatomia das telas e fluxo de recuperação.
- [Read ownership](../../../guides/atlas-ownership.md): documento, fontes, revisão de arquivos e efeitos das ações.

O [estado geral](CURRENT.md) permanece a referência para integração e aceite da campanha; este registro acrescenta
o inventário do novo incremento sem reescrever o diagnóstico original.
