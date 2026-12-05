# Atlas 2.0 — contratos de execução AT2-R1

**Estado:** especificação aprovada para execução; implementações e evidências de produto PENDING. Base examinada: `b93b5163afa98296b3682cbdac7159d5cd2df70c`. Estes contratos descrevem capacidades a construir ou adaptar, não APIs existentes.

Leia [PLAN.md](PLAN.md) para produto, navegação, fontes e campanha; [acceptance.json](acceptance.json) para responsáveis funcionais, WPs e provas. Os três arquivos formam uma revisão única. Esta especificação não altera a autoridade dos dados ou dos mecanismos atuais do Atlas.

## 1. Identidade das leituras

### ReadManifest v1

O manifesto é um registro imutável das fontes **consumidas pela operação**. Referências a snapshots nativos são preservadas; um novo manifestId não substitui IDs de unidade, fato, âncora, evento ou snapshot.

| Campo | Conteúdo obrigatório quando a fonte é consumida |
| --- | --- |
| schemaVersion | Versão deste envelope; inicialmente 1. |
| projectId | Identidade nativa do projeto. |
| code | Revisão Git completa, identidade/digest da árvore e estado de trabalho adicional se efetivamente consumido. Uma leitura de working tree não se apresenta como leitura exclusiva de HEAD. |
| index | Digest do artefato, revisão de origem e versões/configurações dos extratores. |
| knowledge | Geração e digest da projeção; geração/digest de staging quando consumido. |
| ownership | Versão do catálogo, identificador nativo do snapshot, digests dos artefatos usados. |
| memory | Log/revisão ou conjunto de eventos consumidos, com conteúdo identificável. |
| policy | Digest das regras consumidas e identidade do contexto de acesso. |
| consistency | coherent ou mixed, fontes que compõem o resultado e limitações. |
| manifestId | Identidade calculada sobre representação canônica dos campos semânticos acima. |

Fontes não consumidas são omitidas. Fonte necessária indisponível produz indisponibilidade ou cobertura limitada; nunca um conjunto vazio apresentado como completo. Horário de leitura, título e preferências de apresentação ficam fora da identidade. A implementação usa a primitiva de identidade do Atlas e fixa a versão da canonicalização no contrato do adaptador.

Um manifesto mixed pode explicar composição de fontes, mas não provar caminho de uma única revisão. Operações com requisito de coerência recusam a combinação incompatível. A comparação base/destino mantém dois manifestos, um por lado; a comparação em si não autoriza misturar suas arestas.

### Operação e resultado

O cache usa `manifestId + normalizedOperationDigest`. A operação normalizada preserva escopo, granularidade, relação, direção, profundidade, quantificadores, predicados e políticas que afetam o cálculo. Mudanças de apresentação não mudam a conclusão analítica.

O envelope de resultado registra operation, manifestRefs, coverage, payload e evidenceRefs. Veredito de domínio, abstenção e erro de execução são estados distintos. “Nenhum consumidor encontrado” não implica “nenhum consumidor existe” quando a cobertura não permite a segunda afirmação.

Uma investigação salva conserva seu envelope e conteúdo. Reexecutar cria uma nova execução; não reescreve silenciosamente o resultado anterior. Indisponibilidade de uma fonte histórica é exibida como tal.

**Prova:** AT2-G01; contrato e identidade em AT2-BASE-READ, consumo integrado nos WPs dependentes.

## 2. Cobertura e explicação do impacto

### Coverage v1

A classificação `complete | partial | unknown` é relativa ao universo declarado, com quatro dimensões independentes:

| Dimensão | Campos e obrigação |
| --- | --- |
| Universo | Escopo, revisões, granularidade, relações admitidas e restrições de acesso; informar se foi enumerado. |
| Extração | Fontes elegíveis, indexadas, não suportadas, falhas e referências não resolvidas. |
| Travessia | Direção, limites aplicados, quantidade alcançada, término e razão de interrupção. |
| Apresentação | Retornados, agregados, omitidos e paginação; não altera o cálculo já concluído. |

Complete exige universo enumerado, extração suficiente para a conclusão e cálculo concluído. Partial identifica lacuna ou interrupção conhecida. Unknown indica que a evidência disponível não permite caracterizar a cobertura. As razões e fontes ficam acessíveis ao usuário.

`ownImpact.COMPLETE` é preservado como primitiveCoverage. Ele não é promovido automaticamente a complete do produto. Uma referência de alvo desconhecido no universo elegível pode esconder um consumidor mesmo com origem fora da closure conhecida; a completude depende de demonstrar que ela não interfere na conclusão.

### ImpactInclusion v1

Cada causa de inclusão gera um registro com:

| Campo | Regra |
| --- | --- |
| subjectRef / originRef | Objeto incluído e origem fixa do cálculo, com referências nativas. |
| layer | Camada sustentada de PLAN §6: código alcançado, conhecimento a inspecionar, orientação afetada ou contexto/execução. Composição é uma causa, não prova de consumo de código. |
| cause | Causas iniciais do adaptador de ownImpact: direct-change, removal, reverse-dependency, knowledge-change ou composition-ancestor. Projeções adicionais declaram sua causa e fonte próprias. |
| manifestId / revisionSide | Fonte da prova e lado base/head; nenhuma prova de caminho usa uma união de revisões. |
| witness | Delta; caminho; fato com versão e âncora; ou vínculo de composição com a regra aplicada, conforme a causa. |
| coverageRef | Limites da operação que fundamentou a inclusão. |

Para reverse-dependency, witness contém pelo menos um caminho válido e suas arestas, todos no mesmo manifesto e revisão. Para alteração/remoção, aponta ao delta pertinente. Conhecimento aponta à versão do fato e à âncora; composição aponta ao filho e à regra. Enumerar todos os caminhos não é requisito.

As camadas de orientação e contexto exigem, respectivamente, regras/fontes de composição e recibos de entrega identificáveis da versão pertinente. A closure estrutural não produz sozinha uma afirmação sobre a sessão de um agente. Sem recibo, o histórico de entrega é indisponível; ele não é reconstruído a partir da preparação atual.

A UI pode apresentar um objeto uma vez e preservar múltiplas causas/testemunhos. Um ancestral estrutural não é rotulado como consumidor de código por esse único motivo. A visualização das arestas base/head nunca é usada como prova de um caminho que não existiu em nenhuma das revisões.

**Provas:** AT2-G02 e AT2-G03, integradas em AT2-INV-IMPACT.

## 3. Navegação e preparação de contexto

O estado de investigação separa scope, selection, impactOrigin, preparationTarget e manifestRefs. “Preparar contexto” é um comando visível na barra da investigação, com o alvo anunciado antes da ação.

Selecionar B ao inspecionar impacto de A não troca A, não altera o escopo nem muda preparationTarget. A ação “Usar este objeto como alvo” é explícita. A primeira abertura de preparação propõe o escopo principal e exige conferir a prévia. Se já houver preparação aberta, trocar escopo ou revisão preserva o rascunho com sua origem; atualizar sua composição exige ação explícita. Voltar/avançar restaura o estado registrado sem reexecutar consulta automaticamente. Referências incompatíveis são sinalizadas e revalidadas antes de uma nova entrega.

A prévia mostra alvo, fontes, manifesto, cobertura e destino. Preparar, validar e executar efeito são fases distintas. A autorização e as políticas pertencem à porta autoritativa existente. O resultado identifica a operação e diferencia sucesso confirmado, falha confirmada e resultado ainda desconhecido.

**Prova:** AT2-UX-TARGET; contrato de UX em AT2-BASE-UX, integração em AT2-ORQ-CONTEXT.

## 4. Retomada e recibos do host

### ResumeRequest v1

| Campo | Regra |
| --- | --- |
| operationId | Identidade idempotente da operação; reconciliação usa o mesmo identificador. |
| mode | origin-bound ou current-memory, escolhido e exibido explicitamente. |
| origin | Projeto, tarefa, seat por ID nativo, tentativa, sessão anterior, checkpoint, evento/revisão do fold e arquivo de contexto. Ausência é explícita. |
| memoryManifestId | Identifica a memória efetivamente entregue. |
| governanceManifestId | Identifica as regras atuais verificadas para a nova execução. |
| preparedDigest | Identifica o pacote anunciado na prévia e entregue ao host. |

**Retomar deste checkpoint** usa origin-bound. Fold e arquivo de contexto devem estar comprovadamente vinculados à origem selecionada. Resolver só por seat+tarefa não comprova a tentativa. Referência ausente ou ambígua impede esse modo e explica o motivo.

**Iniciar com memória atual** usa current-memory e é uma ação distinta. Memória atual não é fallback silencioso de um checkpoint histórico. Políticas atuais da nova execução permanecem separadas da memória histórica e podem impedir a execução.

O host registra operationId, preparedDigest, nova sessão, entrega e resultado. Repetição do mesmo operationId com o mesmo pedido reconcilia o resultado; pedido diferente com a mesma identidade é conflito. Um resultado desconhecido deve ser reconciliado antes de criar outra sessão. Não se promete transação distribuída nova: o WP integra a autoridade e o mecanismo operacional do host, implementando somente a fronteira faltante.

**Prova:** AT2-G04; contrato em BASE, integração em AT2-ORQ-RESUME.

## 5. Artefatos e capacidades novas

O inventário de PLAN §21 cobre resultado de consulta, investigação/exportação, fluxo, tela/implementação, proposta/correspondência, mudança por intenção, finalidade de objetos, publicação e retomada. Cada linha tem produtor, armazenamento, autoridade e WP.

### ArtifactEnvelope v1

Campos mínimos: schemaVersion, kind, payload, sourceRefs, manifestRefs, normalizedOperation quando aplicável, provenance e artifactId. O identificador usa o conteúdo canônico; eventuais rótulos editáveis e índices de coleção ficam fora do objeto imutável. Provenance identifica autor ou produtor e origem dos dados; a UI não converte sugestão em fato ou observação.

O adaptador armazena objetos locais em `<host project data>/atlas-ui/v1/objects`, com namespace de projeto e schemaVersion. Índices e rótulos usam expectedRevision e atualização atômica. Não há sobrescrita silenciosa na concorrência; conflito retorna revisão atual e permite preparar novamente.

Artefatos de sessão não são enviados automaticamente ao Git. Declarações podem ser publicadas explicitamente em `.orchestra/atlas-design`, com diff revisável e política aplicável. Essa ação não ratifica fatos. Execução observada de um fluxo exige recibos; uma narrativa planejada conserva essa classificação.

Resultados salvos mantêm o conteúdo do resultado e indicam quais fontes não foram preservadas. Cache derivado pode ser reconstruído. Leitura, exportação e compartilhamento respeitam o contexto de acesso das fontes; persistir uma referência não concede acesso adicional.

Cada produtor valida seu envelope antes da escrita; cada consumidor valida schemaVersion e compatibilidade. Uma versão desconhecida é conservada e tratada como não suportada, sem “corrigir” o arquivo automaticamente.

## 6. Contrato de trabalho e autoridade

O contrato vigente é o conjunto PLAN.md, CONTRACTS.md e acceptance.json no commit que os contém. README é um índice e REVIEW registra o histórico. O SHA é obtido do Git e vinculado nos WPs; os arquivos não tentam conter seu próprio SHA.

Cada WP concreto, antes de iniciar, registra:

- id, objetivo, entradas, saídas e dependências por saída concreta;
- contractRevision, contractCommit e baseCommit;
- responsável funcional, executor e revisor por papel/ID;
- completeness criteria, success criteria, invariants, quality standards e DoD;
- critérios/gates aplicáveis, evidenceRefs e limites de escopo;
- format_change, condição de interrupção e condição de retomada.

O registro inicial em acceptance.json especifica os pacotes citados pelas correções; não declara sessões iniciadas nem substitui a decomposição restante dos sete épicos de PLAN §16. Executor/revisor null significa atribuição necessária antes de executar, não ambiguidade do responsável funcional.

Critério versionado → WP → commit de implementação → evidência é o vínculo de aceite. Uma revisão posterior identifica o que mudou e quais WPs a adotam. Edição editorial não invalida entrega aceita. BLOCKED registra motivo e condição objetiva para retomar.

## 7. Gates e evidência

### Saída de BASE

B01–B08 formam **um único gate de saída**. Todos iniciam PENDING com evidence vazio. Aceitar os contratos nesta revisão não aprova BASE. Há trabalho de implementação e validação em BASE, especialmente identidade de leitura, baseline e fatia vertical.

B08 exige a jornada real unidade → nó → inspector → fato/ownership → evidência → retorno e três referências: mapa/inspector, documento de ownership e quadro de resposta por leitura determinística existente. São seis capturas principais: três superfícies em 1440 e 1024 px, mais conferência transversal dos componentes no segundo tema. UX e revisor independente registram os defeitos e o aceite.

A referência do quadro não exige antecipar a linguagem natural. Experimentos para cumprir o gate são permitidos; replicar a fundação nas frentes dependentes exige as respectivas saídas aceitas.

### Encontrabilidade

**Revisão delimitada AT2-UX-FIND-R2.** Por instrução explícita do usuário,
cinco agentes distintos, com perfis diferentes, substituem a exigência de reunir
cinco humanos nesta rodada. A [revisão vigente](execution/UX-FIND.md) e sua
[síntese](execution/UX-AGENT-REVIEW.md) registram cinco pareceres concluídos
(**AGENT_REVIEW_COMPLETED / COMPLETE_WITH_FINDINGS**).
O uso de amostras estáticas é uma adaptação operacional desta execução às capturas
disponíveis; não é aprovação de T1/T2 pelo usuário nem alteração de sua meta técnica.
Os dez resultados T1/T2 são **NOT_VERIFIABLE_FROM_STATIC_SAMPLE**; não se infere
tempo, sucesso interativo ou aprovação por voto de quatro entre cinco agentes.
A meta técnica de objeto/evidência corretos, em até 240 s e sem orientação,
permanece aplicada ao desempenho individual dos agentes, ainda sem comprovação.
O corpus e o critério humano abaixo permanecem como histórico e referência
técnica, com 0/5 humanos; a coleta humana não é bloqueio ativo. Achados e aceite
visual de Gustavo continuam abertos, e o aceite global permanece NOT_GRANTED.

AT2-UX-FIND usa seis objetos reais heterogêneos e duas tarefas: localizar uma finalidade de produto e partir de uma tela reconhecível para sua implementação. Sem fornecer caminhos ou IDs. Cinco sessões formativas; pelo menos quatro pessoas concluem cada tarefa em até quatro minutos sem orientação, identificando objeto e evidência. Corpus/protocolo são fixados antes da avaliação. A amostra é formativa.

### Reversão após escrita

Cada WP declara `format_change: none` ou os formatos alterados. Sem mudança, registra compatibilidade e verifica um caso representativo da porta. Para cada formato alterado, AT2-MIG-WRITE escreve pela superfície nova, retorna à anterior e verifica leitura, IDs, navegação e preservação dos dados, sem efeito duplicado.

Formato novo sem consumidor anterior fica preservado e é ignorado com segurança. Formato existente exige leitor compatível, adaptador ou recuperação executável antes da ativação. Reversão de UI não desfaz eventos imutáveis.

### Estados

PENDING não é falha nem aprovação. PASS exige evidenceRefs com commit, corpus/ambiente, comando ou protocolo, resultado observado e revisor. FAIL registra resultado contrário ao critério. BLOCKED registra impedimento e condição de retomada. NOT_APPLICABLE exige justificativa concreta conforme escopo; não pode dispensar um gate de BASE obrigatório ou ocultar uma escrita afetada.

A revisão documental pode encerrar R01–R10 como RESOLVED_IN_PLAN. Seu estado de implementação permanece PENDING até a prova correspondente. Não há nova auditoria geral automática; reabre-se somente o compromisso afetado por uma contradição, regressão ou premissa nova demonstrada.

