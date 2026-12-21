# Atlas — direção do redesenho após avaliação de primeiro uso

**Data:** 4 de dezembro de 2026. **Estado:** direção proposta para implementação; qualidade visual rejeitada pelo responsável, aceite de UX ainda não concedido. Nenhuma alteração de interface foi feita nesta rodada de diagnóstico.

Esta direção combina o [relatório independente de primeiro uso](UX-FIRST-USE.md), as capturas originais e uma revisão separada dos componentes montados. A inspeção de código não foi fornecida ao agente iniciante. Sua primeira impressão e suas interpretações permanecem registradas como foram produzidas.

## 1. Decisão de desenho

O próximo incremento precisa reorganizar a leitura e a ação das telas. O conteúdo principal deve aparecer cedo, o contexto precisa ser reconhecível e a evidência deve permanecer acessível sem competir com a decisão. Profundidade e sombra reforçam essa organização: pertencem à superfície de trabalho e ao objeto que a pessoa está usando.

O critério anterior de contenção — texto caber, não haver overflow e os percursos técnicos passarem — continua necessário, mas não certifica composição, compreensão ou satisfação. A aprovação visual anterior dos agentes fica limitada a esse recorte técnico. O feedback do responsável reabre o trabalho de qualidade de UI/UX.

## 2. Ordem de trabalho

| Ordem | Entrega finita | Resultado esperado | Dependência |
| --- | --- | --- | --- |
| 1 | Significados de entrada, confiança, escopo, contagem e recuperação | Resolver AT-01, AT-02, AT-03, AT-04 e AT-07 com rótulos e sínteses que correspondam aos dados e efeitos reais. | Conferir os contratos existentes antes de mudar a apresentação; não inventar categorias ou contagens. |
| 2 | Anatomia de Memória e Atividade | Reconhecer contexto, conteúdo principal, resultado, ação e evidência sem percorrer vários blocos de peso equivalente. | Aplicar os significados da primeira etapa e manter identidades, rotas e condições de execução. |
| 3 | Ownership e preparação | Distinguir leitura do documento, preparação de arquivos e preparação para agente; entender efeito e resultado antes de confirmar. | Reutilizar handlers e estados existentes; não unir operações distintas. |
| 4 | Mapa, Biblioteca e adaptação estreita | Dar área útil ao objeto central, tornar referências compreensíveis e manter continuidade entre lista, leitura e origem. | Aplicar a hierarquia estabelecida nas primeiras superfícies. |

As ordens indicam dependência de implementação, não uma escala de gravidade. A composição visual de Memória e Atividade pode ser preparada em paralelo à conferência dos significados, mas sua entrega precisa incorporar as correções pertinentes. As prioridades de risco permanecem no relatório. Um problema de confiança não pode ser declarado resolvido por uma melhoria estética.

## 3. Composição concreta

### Memória

Agrupar seleção de agente, escolha entre projeto e tarefa e conteúdo em uma superfície de trabalho. A seleção de agente pode ser compacta; o nome e o estado selecionado continuam legíveis. A identidade do agente permanece associada ao conteúdo.

No desktop, apresentar lista de tarefas e leitor lado a lado quando houver largura suficiente. O checkpoint selecionado começa por tarefa, agente, checkpoint e **Parou em**. Histórico, tentativa, falha e lição recebem grupos próprios. A ressalva de que se trata de um registro histórico acompanha o dado principal, com hierarquia secundária. A origem fica em uma seção identificada e expansível. As ações existentes de retomada permanecem próximas do resumo.

Na memória de projeto, separar regras, propostas e histórico de PR. Um histórico vazio ocupa um estado compacto; não compete com a regra principal. Em largura estreita, mostrar lista ou leitor conforme a rota, com retorno que preserve contexto e foco.

**Componentes:** `v2/memory-workspace.tsx`, `v2/memory-records.tsx`, `v2/knowledge-memory.css`.

### Atividade

Manter o diário em uma coluna. Reunir categorias e filtros em uma área de ferramentas compacta. Cada registro forma uma unidade com a ordem **identidade e horário → resultado e razão → contexto → ações → evidência**.

A superfície elevada envolve o registro inteiro. IDs e recibos expandidos ficam em um plano interno mais discreto. Os campos de entregas nativas recebem rótulos correspondentes ao seu significado. Usar apenas informações realmente retornadas e preservar a ordem dos conjuntos; a apresentação não pode fabricar uma cronologia global entre fontes independentes.

**Componentes:** `v2/activity-workspace.tsx`, `v2/activity-receipts.tsx`, `v2/activity-history.tsx`, `v2/knowledge-operations.css`.

### Ownership

Organizar a leitura em **objeto e escopo → propósito e ação → documento → contexto complementar**. Responsabilidade e acesso continuam distintos, em resumos compactos com declarações e fontes alcançáveis. O documento deve ser o principal objeto de leitura.

Na tarefa de arquivos locais, destacar **Preparar arquivos locais**. A preparação de contexto para agente precisa conservar nome e efeito próprios. Quando uma preparação estiver aberta, sua decisão passa a comandar a hierarquia da vista. Gestão de território permanece condicionada à permissão existente.

**Componentes:** `v2/ownership-document.tsx`, `v2/ownership.css` e a composição da ação em `v2/workspace.tsx`.

### Preparação e resultado

Organizar o painel por **alvo e estado → conteúdo ou arquivos a revisar → limites relevantes → efeito e ação**. Em arquivos locais, distinguir criar e substituir. A representação bruta e os hashes completos continuam disponíveis em expansão própria, sem anteceder automaticamente todas as decisões.

Resultado incerto, recusa e possibilidade de reconciliação precisam aparecer perto da ação pertinente. Fechar e descartar continuam diferentes. Em 390 px, priorizar a preparação aberta e seu retorno, evitando depender de várias regiões roláveis concorrentes. Essa é a mudança de apresentação mais sensível: preservar rascunho montado, identidade, foco e estado pendente.

**Componentes:** `v2/host-preparation.tsx`, `v2/host-preparation.css`, composição existente do painel.

### Entrada e Biblioteca

O [adaptador de navegação](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/navigation-transition.ts) encaminha o link simples do Atlas à Biblioteca. A captura E01 usada para congelar a primeira impressão é uma visão geral escolhida para a avaliação; não demonstra a página de chegada natural. A [navegação atual](../../../../packages/app-shell/src/orchestra/chapters/atlas/v2/navigation.tsx) já oferece visão geral, percursos e ajuda em Ferramentas. A entrada pode expor uma ligação contextual para essa orientação existente.

A visão geral usa busca em Genesis quando esse conteúdo está disponível e busca no mapa no fallback. A promessa e os exemplos visíveis devem acompanhar a capacidade ativa. Não transformar a correção de texto em uma promessa de busca semântica que o mecanismo não oferece.

Na Biblioteca, mostrar o documento de origem da observação junto de seu texto. Tipo e caminho ocupam nível secundário. Preservar o leitor existente, referências exatas, busca, assuntos, abas e retorno. A implementação ativa é `reading/library.tsx` com `reading/reader.tsx`; a vista legada não é o alvo deste redesenho.

### Fatos e mapa

Apresentar autoridade, atualização e comprovação como dimensões nomeadas. Uma afirmação pode possuir um tipo ou estado sem possuir prova registrada; isso precisa ser compreensível nas coleções e nos detalhes. Contagens devem explicitar o objeto, escopo e filtro a que se referem. Antes de alterar números, conferir seus denominadores no modelo.

No mapa, reduzir a competição entre barras e conteúdo central. Inspeção lateral, seleção, legenda das relações e alternativas de lista/expansão continuam disponíveis. A revisão de área útil deve considerar o mapa com inspector aberto, não apenas uma tela vazia ou sem seleção.

## 4. Direção visual

Aplicar a escala e os materiais do [DESIGN](../../../../packages/app-shell/src/orchestra/DESIGN.md). O Atlas precisa de planos reconhecíveis em light e dark:

| Plano | Função | Tratamento |
| --- | --- | --- |
| Canvas | Orientação e espaço entre objetos | Base calma; não recebe a mesma ênfase de um registro selecionado. |
| Superfície principal | Documento, leitor ou registro em uso | Preenchimento de conteúdo mais denso, raio e sombra de contato/ambiente dos tokens existentes. |
| Contexto e seleção | Lista, filtros e identidade | Superfície secundária e seleção perceptível; densidade mais compacta. |
| Evidência detalhada | Origem, IDs e representação exata | Agrupamento interno discreto, com rótulos claros e expansão explícita. |
| Painel de decisão | Revisão, confirmação e resultado | Separação visual suficiente, ação principal identificável, conteúdo e retorno preservados. |

Usar `--mx-raised`, `--mx-modal`, `--mx-soft`, `--mx-card-shadow` e `--mx-pop-shadow` conforme a função; registrar qualquer token local na implementação. Sombras precisam de espaço para aparecer e devem dar volume ao objeto principal. Evitar uma coleção de caixas iguais dentro de caixas iguais. Não acrescentar outro filtro de vidro ao conteúdo.

Título, informação decisiva, corpo, metadados e origem recebem níveis distintos de tamanho, peso, espaçamento e contraste. Ícones indicam tipo ou ação; não substituem um rótulo necessário. Cor acompanha texto nos estados. Monoespaço permanece reservado a código, caminhos e identificadores.

## 5. Critérios para revisar a próxima versão

Os critérios abaixo são verificações propostas para o incremento; ainda não foram executados sobre uma nova interface.

- Na primeira área visível de Memória, reconhecer o agente, a tarefa/checkpoint selecionado, o estado histórico principal e a ação disponível. Em Atividade, reconhecer cada registro, seu resultado e sua próxima ação.
- Identificar o que a ação de preparação produzirá, para qual alvo e em qual destino. Diferenciar arquivos locais, publicação Git e entrega ao agente.
- Explicar autoridade, atualização e prova sem depender da leitura de código. A origem completa continua alcançável.
- Usar 1440, 1024 e 390 px em light/dark, com conteúdo curto e longo e com inspector aberto. Não considerar apenas ausência de overflow: julgar ordem, densidade, área útil, continuidade e destaque.
- Conferir foco, retorno, estados vazios, carregamento, recusa, falha e resultado incerto. Medições de contraste, alvos e navegação por teclado exigem interface executada; nenhuma captura estática certifica esses pontos.
- Reexecutar as jornadas relevantes e tipos no GitHub Actions Linux. Geração de paletas acompanha mudanças de material/cor conforme o processo do repositório. Não realizar testes/builds locais do produto.
- Apresentar capturas originais da nova composição, na mesma tarefa e largura do baseline. Registrar avaliação técnica, revisão visual por agente e decisão do responsável separadamente.

## 6. Validação humana já prevista

O protocolo [AT2-UX-FIND](UX-FIND.md) permanece com cinco pessoas e duas tarefas: encontrar uma parte pela finalidade e partir de uma tela até implementação/evidência. A meta continua sendo pelo menos quatro sucessos em cinco por tarefa, até 240 segundos, sem orientação e com objeto/evidência corretos. Há **zero sessões humanas realizadas**.

As tarefas e perguntas exploratórias deste relatório ajudam a observar confusões; não substituem nem ampliam automaticamente esse gate. O agente iniciante não é um participante humano. Nenhum convite foi enviado.

## 7. Limites da mudança

Preservar as regras já qualificadas de origem histórica, agente/projeto/tarefa, memória atual, operações incertas, persistência, permissão e execução explícita. Não reabrir C05 nem a engenharia de performance encerrada. As metas de performance que aguardam aceite mantêm seus estados.

A próxima versão deve ser julgada pelas telas reais e pelos resultados das tarefas. Esta direção define trabalho concreto; não declara a experiência impecável nem antecipa o aceite do responsável.
