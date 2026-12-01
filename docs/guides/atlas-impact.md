# Comparação de impacto no Atlas

A comparação recebe duas revisões Git explícitas: **base** e **destino**. O escopo escolhe as origens da mudança; a busca por consumidores continua pelo repositório. Um consumidor fora da pasta selecionada pode aparecer no resultado, acompanhado de seu caminho de dependência.

Cada lado tem um manifesto próprio. O Atlas resolve a referência para o SHA completo, abre um checkout temporário dessa revisão e solicita ao host a indexação pelos extratores nativos configurados. O resultado de um indexador só participa do grafo após execução bem-sucedida e conferência de que os arquivos de origem permaneceram iguais aos arquivos capturados. Um índice solto do checkout atual não comprova o grafo de uma revisão histórica.

## Como interpretar as inclusões

| Causa                   | O que a evidência permite afirmar                                                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alteração direta        | O blob, modo do arquivo ou uma relação nativa mudou entre as duas revisões.                                                                                                               |
| Remoção                 | O objeto existia na base e não existe no destino. A identidade e a evidência da base continuam disponíveis.                                                                               |
| Dependência reversa     | Há um caminho de consumo de código no lado informado. Todas as arestas desse caminho pertencem ao mesmo manifesto.                                                                        |
| Mudança de conhecimento | Uma versão de fato mudou ou foi removida da projeção histórica, ou um fato está ancorado em código alcançado que deve ser inspecionado. Isso não é um veredito automático de invalidação. |
| Ancestral de composição | A árvore espacial nativa contém o objeto afetado. Essa relação não transforma uma pasta em consumidora de código.                                                                         |

Um objeto pode ter várias explicações. Ocultar uma categoria, selecionar um objeto ou paginar a apresentação não altera o cálculo. A origem de cada explicação continua fixa. Se `A → B` aparece apenas na base e `B → C` apenas no destino, a comparação não apresenta `A → B → C` como um caminho observado.

## Cobertura

O relatório conserva `primitiveCoverage`, o sinal recebido de `ownImpact`, e avalia separadamente universo, extração, travessia e apresentação. Um resultado nativo `COMPLETE` não basta para declarar completude do produto. Arquivos não extraídos, linguagens não suportadas, falhas de indexação e alvos não resolvidos fora do caminho conhecido podem esconder outros consumidores.

Pacotes de workspace instalados localmente são redirecionados para o checkout da revisão. Dependências de terceiros instaladas no host podem ser reutilizadas para a extração; esse ambiente não é considerado vinculado à revisão e a limitação permanece no relatório. O Atlas não altera lockfiles nem instala dependências do projeto como parte dessa comparação.

O conhecimento histórico vem da projeção promovida efetivamente versionada naquele commit. Projeção ausente, conteúdo ilegível e versões CAS ausentes são situações distintas de uma projeção conhecida e vazia. Os rascunhos atuais não se tornam fatos históricos. Histórico de composição de orientação e recibos de entrega de contexto não são reconstruídos a partir do grafo; essas camadas aparecem indisponíveis quando não há fonte vinculada.

## Diff e preservação

Os patches são lidos do par de SHAs resolvidos, com `git diff --no-ext-diff --no-textconv --no-renames` e caminhos literais. O working tree do usuário não participa do diff. Remoção e adição permanecem identidades separadas quando não há prova de continuidade de uma renomeação.

A apresentação de patches tem limite de **100 arquivos e 200 KiB por relatório**. Cada patch informa se é binário e se foi truncado. `diffPresentation` informa totais, arquivos omitidos e bytes retornados. Esses limites não reduzem as mudanças ou inclusões analisadas.

O relatório conserva o conteúdo de seus caminhos, versões, relações, diffs e manifestos. Os artefatos SCIP temporários e seus checkouts são removidos após a leitura; essa ausência de retenção aparece nas limitações. Salvar o relatório usa a porta existente de artefatos do workspace. Reexecutar cria uma execução nova e não substitui o conteúdo de uma investigação salva.

## Associar uma intenção declarada

Depois de comparar as revisões, **Associar campanha Atlas 2.0** lê a declaração de `docs/specs/atlas-2/execution/change-intent.json` na árvore de trabalho do projeto. A associação depende dessa ação explícita. O Atlas conserva o texto lido, seu digest SHA-256 e a identidade do resultado ao qual a pessoa decidiu associá-lo.

A declaração descreve a intenção de cada WP e seus escopos de implementação. A interface mostra quais objetos incluídos na comparação correspondem a esses escopos, com acesso à explicação ou ao diff preservado. Correspondência de caminho é uma associação declarada: não comprova que um commit implementou o WP, que os testes passaram ou que houve aceite. Os registros de execução e o contrato R1 continuam sendo referências separadas.

O digest da declaração identifica seu próprio texto da árvore de trabalho. A declaração não recebe o SHA da base ou do destino, e o Atlas não deduz a intenção de mensagens de commit. É possível remover a associação. A exportação da comparação inclui `declaredIntent` quando essa associação estiver ativa, conservando a fonte e as correspondências mostradas.

Dentro da sessão, voltar e avançar restaura comparações já capturadas sem reexecutar a análise. Se o resultado indicado pela URL não estiver mais disponível, a interface informa a ausência e exige uma nova execução explícita. As fontes abertas pela investigação mantêm a revisão de referência; ler um arquivo atual continua sendo uma ação distinguível de consultar o conteúdo retido no relatório.

## Validação da implementação

O corpus automatizado cobre isolamento das revisões, caminho que não existiu em nenhum dos lados, conhecimento removido, ancestral de composição, lacuna fora da closure, indexação ausente ou malsucedida, mutação da origem durante extração, diffs exatos, limites de apresentação e identidade independente de filtros visuais. Os testes de filesystem do host verificam que symlinks de pacotes locais apontam para a revisão analisada.

O registro de execução em `docs/specs/atlas-2/execution/work-packages/impact.json` indica separadamente revisão de fonte, integração, typecheck, CI e revisão visual. A existência dos testes não significa que o gate foi executado ou aceito.
