# Comparação de impacto no Atlas

A comparação recebe duas revisões Git explícitas: **base** e **destino**. O escopo escolhe as origens da mudança; a busca por consumidores continua pelo repositório. Um consumidor fora da pasta selecionada pode aparecer no resultado, acompanhado de seu caminho de dependência.

Cada lado tem um manifesto próprio. O Atlas resolve a referência para o SHA completo, abre um checkout temporário dessa revisão e solicita ao host a indexação pelos extratores nativos configurados. O resultado de um indexador só participa do grafo após execução bem-sucedida e conferência de que os arquivos de origem permaneceram iguais aos arquivos capturados. Um índice solto do checkout atual não comprova o grafo de uma revisão histórica.

## Como interpretar as inclusões

| Causa                    | O que a evidência permite afirmar                                                                                                                                                                                             |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alteração direta         | O blob, modo do arquivo ou uma relação nativa mudou entre as duas revisões.                                                                                                                                                   |
| Remoção                  | O objeto existia na base e não existe no destino. A identidade e a evidência da base continuam disponíveis.                                                                                                                   |
| Dependência reversa      | Há um caminho de consumo de código no lado informado. Todas as arestas desse caminho pertencem ao mesmo manifesto.                                                                                                            |
| Mudança de conhecimento  | Uma versão de fato mudou ou foi removida da projeção histórica, ou um fato está ancorado em código alcançado que deve ser inspecionado. Isso não é um veredito automático de invalidação.                                     |
| Ancestral de composição  | A árvore espacial nativa contém o objeto afetado. Essa relação não transforma uma pasta em consumidora de código.                                                                                                             |
| Composição de orientação | Um pacote Own ou registro de memória capturado na revisão declara uma fonte, um fato, uma composição de pacotes ou uma referência estrutural alcançada pela mudança. O testemunho aponta a inclusão que motivou esse vínculo. |
| Entrega de contexto      | Um recibo local de entrega à sessão corresponde à preparação imutável que contém a versão relevante do pacote ou da memória. O testemunho liga a sessão à orientação afetada e conserva a operação original.                  |

Um objeto pode ter várias explicações. Ocultar uma categoria, selecionar um objeto ou paginar a apresentação não altera o cálculo. A origem de cada explicação continua fixa. Se `A → B` aparece apenas na base e `B → C` apenas no destino, a comparação não apresenta `A → B → C` como um caminho observado.

## Cobertura

O relatório conserva `primitiveCoverage`, o sinal recebido de `ownImpact`, e avalia separadamente universo, extração, travessia e apresentação. Um resultado nativo `COMPLETE` não basta para declarar completude do produto. Arquivos não extraídos, linguagens não suportadas, falhas de indexação e alvos não resolvidos fora do caminho conhecido podem esconder outros consumidores.

As contagens aparecem como **Totais conhecidos nesta leitura**. Quando a cobertura não é completa, o resumo informa que outros objetos afetados podem estar ausentes. **Valores completos dos campos** mostra os valores editáveis da próxima comparação; os SHAs completos do resultado capturado ficam nos detalhes de cobertura. Alterar um campo, inclusive para `HEAD`, não muda a revisão da comparação que já foi executada.

Pacotes de workspace instalados localmente são redirecionados para o checkout da revisão. Dependências de terceiros instaladas no host podem ser reutilizadas para a extração; esse ambiente não é considerado vinculado à revisão e a limitação permanece no relatório. O Atlas não altera lockfiles nem instala dependências do projeto como parte dessa comparação.

O conhecimento histórico vem da projeção promovida efetivamente versionada naquele commit. Projeção ausente, conteúdo ilegível e versões CAS ausentes são situações distintas de uma projeção conhecida e vazia. Os rascunhos atuais não se tornam fatos históricos.

## Orientações históricas

A leitura usa os bytes versionados em cada lado da comparação: o snapshot Own, o catálogo territorial, a cobertura e os arquivos `SKILL.md`, além dos registros nativos de memória e orientação. O Atlas não recompõe um pacote antigo usando o grafo atual. A versão de um pacote identifica o conteúdo integral do arquivo capturado; a versão de memória conserva a referência de evento e o hash de conteúdo nativos.

Uma referência de fonte, um ID de fato, um vínculo explícito entre pacotes ou uma referência estrutural de memória pode explicar uma inclusão. Texto livre e nomes semelhantes não estabelecem esse vínculo. Referências de memória opacas continuam visíveis como limitação; elas não se transformam em caminhos de código. A composição percorre somente vínculos do mesmo lado da comparação.

Cada orientação conserva os artefatos lidos, sua revisão, versão e limitações. **Interpretado** (`parsed`) significa que o registro foi lido; **verificado** (`verified`) exige as verificações nativas aplicáveis ao pacote; **retido** (`hold`) conserva uma fonte que não passou por elas. Esses estados não comprovam que o pacote foi publicado ou entregue a uma sessão. Divergência do código, arquivo de orientação alterado, versão de fato indisponível e composição truncada permanecem explícitos.

Os registros capturados podem existir sem terem sido afetados pela mudança. A lista de inclusões e a contagem de correspondências indicam os afetados; a presença de uma fonte no relatório não basta para incluí-la.

## Sessões que receberam contexto

O host enumera seu histórico local dentro do projeto e do contexto de acesso atuais. A leitura captura uma vez os bytes dos recibos e das preparações, verifica seus digests e os vínculos de identidade e cria um **manifesto separado do histórico do host**. Esse manifesto não recebe o SHA Git da base ou do destino e não transforma o histórico local em uma transação entre arquivos.

A captura do histórico tem limites de **5.000 operações e 64 MiB de bytes**, além dos limites por arquivo. Atingir um limite ou rejeitar um recibo ou preparação deixa a leitura parcial; não produz uma conclusão de ausência.

Somente o estado **entregue** (`delivered`) participa da correlação com sessões. Uma preparação, publicação de arquivos, operação bloqueada ou resultado desconhecido não comprova entrega. O vínculo exige a cadeia operação → digest da preparação → material capturado → versão histórica da orientação. A entrega de um pacote conserva seus apontadores para outros pacotes; não afirma que o conteúdo desses destinos também foi incorporado ao prompt.

Para memória, a leitura confere projeto, membro, tarefa, origem e referências do material preservado. Novas preparações de retomada conservam também o registro estrutural selecionado. Preparações antigas sem esse registro continuam legíveis, com a limitação de correlação explícita. O histórico atual da memória e o estado atual de uma sessão não substituem o conteúdo da preparação original.

O recibo demonstra a admissão durável do contexto à sessão. A indicação de início solicitado não comprova que um provedor executou ou concluiu a tarefa. Inspecionar o recibo na comparação não inicia outra sessão nem repete a operação.

### Estados da leitura

Orientações e contexto têm estados próprios, separados da cobertura do grafo de código. Cada leitura informa se a fonte foi enumerada, quantos registros foram examinados, quantos tiveram correspondência e quais limitações permaneceram.

| Estado       | Interpretação                                                                                             |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| Disponível   | A fonte foi lida; pode haver registros e nenhuma correspondência afetada.                                 |
| Ausente      | A enumeração foi concluída e não encontrou registros relevantes dessa camada.                             |
| Parcial      | Uma parte foi capturada, mas rejeições, limites ou vínculos insuficientes impedem uma conclusão completa. |
| Ilegível     | A leitura da fonte não pôde ser concluída. Não equivale a um histórico vazio.                             |
| Indisponível | A fonte necessária não foi fornecida ou não foi lida por essa execução.                                   |

O formato mantém compatibilidade com relatórios produzidos antes dessas camadas: os campos continuam ausentes e sua identidade anterior é preservada. A ausência desses campos não declara que nenhuma orientação ou sessão foi afetada. É necessária uma nova comparação explícita para capturar as novas fontes.

## Diff e preservação

Os patches são lidos do par de SHAs resolvidos, com `git diff --no-ext-diff --no-textconv --no-renames` e caminhos literais. O working tree do usuário não participa do diff. Remoção e adição permanecem identidades separadas quando não há prova de continuidade de uma renomeação.

A apresentação de patches tem limite de **100 arquivos e 200 KiB por relatório**. Cada patch informa se é binário e se foi truncado. `diffPresentation` informa totais, arquivos omitidos e bytes retornados. Esses limites não reduzem as mudanças ou inclusões analisadas.

O relatório conserva o conteúdo de seus caminhos, versões, relações, diffs e manifestos. Os artefatos SCIP temporários e seus checkouts são removidos após a leitura; essa ausência de retenção aparece nas limitações.

A exportação pela interface baixa um arquivo JSON da comparação. A tela de impacto conserva os resultados durante a sessão; ela ainda não implementa gravação ou abertura de comparações pela coleção de artefatos do workspace. Reexecutar cria outra execução e mantém as comparações anteriores enquanto estiverem retidas nessa sessão.

## Associar uma intenção declarada

Depois de comparar as revisões, **Associar campanha Atlas 2.0** lê a declaração de `docs/specs/atlas-2/execution/change-intent.json` na árvore de trabalho do projeto. A associação depende dessa ação explícita. O Atlas conserva o texto lido, seu digest SHA-256 e a identidade do resultado ao qual a pessoa decidiu associá-lo.

A declaração descreve a intenção de cada WP e seus escopos de implementação. A interface mostra quais objetos incluídos na comparação correspondem a esses escopos, com acesso à explicação ou ao diff preservado. Correspondência de caminho é uma associação declarada: não comprova que um commit implementou o WP, que os testes passaram ou que houve aceite. Os registros de execução e o contrato R1 continuam sendo referências separadas.

O digest da declaração identifica seu próprio texto da árvore de trabalho. A declaração não recebe o SHA da base ou do destino, e o Atlas não deduz a intenção de mensagens de commit. É possível remover a associação. A exportação da comparação inclui `declaredIntent` quando essa associação estiver ativa, conservando a fonte e as correspondências mostradas.

Dentro da sessão, voltar e avançar restaura comparações já capturadas sem reexecutar a análise. Se o resultado indicado pela URL não estiver mais disponível, a interface informa a ausência e exige uma nova execução explícita. As fontes abertas pela investigação mantêm a revisão de referência; ler um arquivo atual continua sendo uma ação distinguível de consultar o conteúdo retido no relatório.

## Validação da implementação

O corpus automatizado cobre isolamento das revisões, caminho que não existiu em nenhum dos lados, conhecimento removido, ancestral de composição, lacuna fora da closure, indexação ausente ou malsucedida, mutação da origem durante extração, diffs exatos, limites de apresentação e identidade independente de filtros visuais. Os testes de filesystem do host verificam que symlinks de pacotes locais apontam para a revisão analisada.

Os casos históricos exercitam a composição Own e a memória produzidas pelas APIs nativas, fontes alteradas ou de outro projeto, registros rejeitados, vínculos de entrega, preparações ausentes ou corrompidas e comparações antigas. A prova positiva de Own atravessa materialização, preparação, admissão real à sessão e comparação de revisões. As capturas da interface usam dados controlados para conferir a apresentação e a navegação dessas evidências; o alcance de cada execução fica registrado separadamente.

O registro de execução em `docs/specs/atlas-2/execution/work-packages/impact.json` indica separadamente revisão de fonte, integração, typecheck, CI e revisão visual. A existência dos testes não significa que o gate foi executado ou aceito.
