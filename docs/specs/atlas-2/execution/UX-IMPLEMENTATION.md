# Atlas — implementação do refinamento de UX

**Data:** 4 de dezembro de 2026. **Estado:** **TECHNICALLY_QUALIFIED**.
Este é o checkpoint de evidências preparado para integração; o
[PR #1877](https://github.com/gustavomhss/hugr-orchestra/pull/1877)
é a referência para o resultado do merge.

O incremento implementa a [direção de desenho](UX-DESIGN-DIRECTION.md)
autorizada após o [relatório de primeiro uso](UX-FIRST-USE.md). A fonte
inicial foi `d36b41f45a6ce76e95202003da6d859bb7dd885e`; a fonte final de
interface qualificada é `4be7b70609c36b08948a16fb94bfd283a4f0dc1a`.
O [índice de evidências](evidence/ux-refinement/qualification.json)
separa a primeira rodada, o resultado final e a composição com dev.

Implementar uma intervenção não encerra automaticamente o achado de
usabilidade nem demonstra que uma pessoa compreendeu o fluxo.
O diagnóstico original e sua rejeição visual foram preservados.

## 1. Estado dos gates

| Dimensão | Estado neste checkpoint |
| --- | --- |
| Código do refinamento | Entrada, confiança, Memória, Atividade, Ownership, preparação e adaptação estreita implementadas e qualificadas. |
| CI Linux da fonte final | UI **45/45**, nativos **2/2**, tipos combinados de sete pacotes e paletas **16/16** passaram. [Recibo](evidence/ux-refinement/QUALIFICATION-FINAL-ROUND.md). |
| Histórico da qualificação | Primeira rodada **34/45**, com **11 falhas**, preservada integralmente em [qualification.initial.json](evidence/ux-refinement/qualification.initial.json). |
| Revisões | [Revisão adversarial de código](evidence/ux-refinement/PR-1877-ADVERSARIAL-REVIEW.md) e [nova revisão visual](evidence/ux-refinement/NOVICE-REVIEW-RESUME.md), cada uma com fonte e limites próprios. |
| Composição para integração | `aded2449` reúne o delta Atlas qualificado e o dev `ba79d1dd`, com [recibo próprio](evidence/ux-refinement/INTEGRATION-COMPOSITION.md). |
| Aceite visual pelo responsável | **USER_REJECTED / OPEN**, até nova decisão explícita. |
| Avaliação humana AT2-UX-FIND | **0/5 sessões**; aceite global **NOT_GRANTED**. Agente avaliador não conta como participante humano. |
| C05 e performance | C05 **CLOSED**; engenharia **CLOSED / NOT_CERTIFIED**; meta de 2 s **PENDING_ACCEPTANCE**. Nenhum desses trabalhos foi reaberto. |

Nenhum produto, teste, build, typecheck ou geração de paleta foi executado
localmente nesta retomada. A leitura e a preparação documental local não
substituem a qualificação de produto em Actions Linux.

## 2. Anatomia implementada

| Superfície | Ordem de leitura e ação | Continuidade preservada |
| --- | --- | --- |
| Memória | Agente e escolha Projeto/Tarefa compartilham o cabeçalho da superfície. Lista de tarefas e leitor ficam lado a lado quando há espaço. O registro começa por agente, tarefa, checkpoint e **Parou em**; retomada acompanha esse resumo. Tentativas, falhas e lição formam grupos próprios; histórico e origem têm expansões identificadas. | Busca mantém agente e registros carregados como escopo. Um resultado pode selecionar um checkpoint antigo. Histórico fecha após seleção e o foco acompanha o leitor. **Voltar** mantém o filtro e devolve foco à tarefa, ou à busca quando a tarefa não é mais um resultado disponível. Origem histórica e memória atual continuam escolhas distintas. |
| Memória vazia | Ausência de checkpoints oferece memória de projeto e troca de agente. Busca sem resultado oferece limpar a busca. Histórico de PR vazio ocupa uma área compacta. | Indisponível, vazio e filtro sem correspondência permanecem estados diferentes. Nenhuma ação de leitura promete criar um checkpoint. |
| Atividade | Ferramentas agrupam categorias e filtros. O registro completo reúne identidade/horário, resultado/razão, contexto, ações e evidência. Entregas nomeiam trabalho registrado, decisões, trade-offs, riscos e pendências quando fornecidos. | Cada fonte mantém sua ordem nativa. A página não fabrica uma cronologia global. Recibo e origem exatos continuam expansíveis. Abertura da operação lê seu registro; reconciliação exige ação explícita no painel. |
| Ownership | Objeto e escopo precedem propósito e **Preparar arquivos locais**. O documento é a superfície principal. Responsabilidade declarada, acesso da política e relações ficam no contexto complementar; evidência do documento vem abaixo. | Identidade completa permanece selecionável. A declaração de responsabilidade não concede permissão. Gestão de território conserva a condição de permissão existente. Escopo lido, seleção do mapa e alvo de contexto continuam independentes. |
| Preparação | Alvo e estado aparecem antes e depois do preview. Conteúdo/arquivos, limites e decisão formam a sequência principal. Cada arquivo informa criar/substituir; conteúdo antecede os hashes em expansão interna. Prompt integral e identidades ficam em expansões secundárias. | Preview conserva alvo, fontes e intenção originais. **Fechar** oculta e preserva o rascunho; **Descartar prévia** remove o rascunho ativo e seu vínculo. Recusa e resultado incerto continuam próximos da ação, com o efeito real da reconciliação explicado. |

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
expandido deixa de ter limite de altura interno. Essas regras receberam inspeção nas capturas finais e cobertura de foco nas jornadas Linux;
a avaliação de interação no ambiente real permanece separada. Em particular, um documento longo pode afastar o contexto de Ownership em largura estreita.

## 5. Qualificação final e continuidade da evidência

A [qualificação final](evidence/ux-refinement/QUALIFICATION-FINAL-ROUND.md)
vincula UI 45/45, nativos 2/2, tipos e paletas 16/16 à fonte
`4be7b70609c36b08948a16fb94bfd283a4f0dc1a`. Os quatro snapshots são filhos
diretos dessa fonte e acrescentam somente `.ci-run.json`.
As falhas da primeira rodada e suas identidades foram preservadas no
[recibo inicial](evidence/ux-refinement/qualification.initial.json).
A segunda rodada 44/45 e a correção de coleta de Memória continuam
identificadas no histórico do PR; não são reescritas como sucesso contínuo.

A [revisão visual da retomada](evidence/ux-refinement/NOVICE-REVIEW-RESUME.md)
é um novo parecer sobre capturas finais. Sua primeira impressão foi
congelada antes do conjunto restante. O inventário registra as imagens
efetivamente vistas, origens, dimensões e hashes; uma seleção permanece
no repositório para não depender da expiração dos artefatos de CI.
Essa inspeção não registra cliques, rolagem real ou participantes humanos.

A [revisão adversarial](evidence/ux-refinement/PR-1877-ADVERSARIAL-REVIEW.md)
não encontrou regressão concreta bloqueadora nos contratos examinados de
Memória, Atividade, Ownership, preparação e identidade. As verificações
de recibo, payload, histórico, quantidade de POSTs e visibilidade foram
preservadas. Novo código de produto exigiria revisão própria.

A [composição com dev](evidence/ux-refinement/INTEGRATION-COMPOSITION.md)
preserva os caminhos do Atlas e incorpora a integração independente do
Omni; os dois percursos nativos receberam execução própria nessa composição.
A comparação de árvores é prova de identidade do conteúdo, não de todos
os comportamentos do monorepo. O resultado de integração fica no recibo do PR.

A validação humana conserva o protocolo [AT2-UX-FIND](UX-FIND.md):
cinco pessoas, duas tarefas, pelo menos quatro sucessos por tarefa em
até 240 segundos, sem orientação, com objeto e evidência corretos.
Nenhuma sessão humana foi realizada nesta etapa. O aceite visual
continua sendo uma decisão do responsável.

## 6. Guias atualizados

- [Atlas](../../../guides/atlas.md): memória, autoridade, preparação retida e inspeção de resultados.
- [The Atlas screen](../../../guides/atlas-screen.md): entrada pela Biblioteca, busca com escopo, anatomia das telas e fluxo de recuperação.
- [Read ownership](../../../guides/atlas-ownership.md): documento, fontes, revisão de arquivos e efeitos das ações.

O [estado geral](CURRENT.md) permanece a referência para integração e aceite da campanha; este registro acrescenta
o inventário do novo incremento sem reescrever o diagnóstico original.
