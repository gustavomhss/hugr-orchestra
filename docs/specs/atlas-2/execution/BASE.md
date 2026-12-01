# Atlas 2.0 — execução de BASE

**Contrato:** AT2-R1, commit `5feb6851cada9e1a763cb6cb4c71c99bd8339391`. **Base examinada:** `b93b5163afa98296b3682cbdac7159d5cd2df70c`. **Data de corte:** 1 de dezembro de 2026.

**Estado: execução em andamento. B01, B02, B04 e B05 aceitos documentalmente; B03 aceito na fronteira de leitura; B07 aceito como protocolo/corpus; B06 e B08 pendentes de conclusão.** A jornada automatizada de quatro variantes passou e há 14 PNGs recuperados; o aceite visual continua pendente pela hierarquia de Consultas. O contrato R1 e seu acceptance.json permanecem imutáveis; os commits, runs e estados correntes estão em [base-status.json](base-status.json).

## Perfil observado

O recorte é o próprio Orchestra, servido pelo host V2 no contexto de Location. O caminho de produção existente é cliente gerado → `/api/atlas/*` → `AtlasHandler` → `Atlas.open` → superfície Atlas. Leituras, decisões e gravações aproveitam essas portas. Preparar Own ou um briefing de retomada não comprova publicação nem criação de sessão.

A inspeção de Git contou **16.991 arquivos rastreados** no commit de partida: 6.652 TS, 725 TSX, 37 JS, 170 MJS, 14 CJS, 206 Python, 2 Go e 251 Rust. É dimensão de corpus, não medida de desempenho. O seletor configura `scip-typescript@0.4.0` e `scip-python@0.6.6`; Go e Rust presentes são lacunas declaradas. O AST de detalhe suporta TS/TSX/MTS/CTS. O índice distingue eixos spatial/territory/dependency e arestas resolved/unresolved/dynamic. A superfície atual de dependentes expõe somente relações resolvidas; o contrato R1 exige preservar as limitações.

Neste checkout não há OWN-SNAPSHOT.json, TERRITORY-CATALOG.json, projection/staging, índice SCIP nem OWN-COVERAGE.json. Os arquivos de orientação/log existentes não substituem essas fontes. O catálogo de arquivos reais pode ser demonstrado; um estado vazio ou degradado não comprova o percurso completo de fato e ownership. Nenhuma sessão, fato ratificado, índice ou publicação foi inventada para preencher essa lacuna.

### Corpus de integração permitido

A prova pode usar um **store nativo isolado, derivado de código real do checkout**, além da leitura do checkout original. Copiar arquivos preservando caminhos, registrar commit/blobs, conferir a claim no código, executar install → draft → emit pelas portas nativas e declarar território de teste explicitamente. `own(scope)` deve produzir o briefing; o navegador recebe resultados do adaptador por HTTP, sem snapshot JSON fabricado. Esse corpus é evidência de integração controlada e é identificado como tal, separado de store do usuário e de produção. Dados de teste não ratificam políticas do projeto real.

## Gate único de BASE

| Item | Preparação atual                  | Evidência produzida                                                 | O que falta para o aceite                                                                           |
| ---- | --------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| B01  | PASS documental                   | SRC-PROFILE, SRC-PORTS; revisão independente                        | Perfil e limites aceitos.                                                                           |
| B02  | PASS documental                   | SRC-ROUTES, SRC-PORTS, SRC-GAPS; revisão independente               | Matrizes aceitas; portas futuras continuam atribuídas.                                              |
| B03  | PASS fronteira de leitura         | READ-IDENTITY; CI boundary com 5 casos e 149 asserções.             | Contrato e identidade aceitos; persistência/consumidores ficam nos WPs dependentes.                 |
| B04  | PASS documental                   | SRC-PORTS, SRC-GAPS; revisão independente                           | Autoridade e persistência delimitadas; `format_change: none` nesta fatia.                           |
| B05  | PASS documental                   | SRC-HOST; revisão independente                                      | Contrato de ponte e WPs aceitos; efeitos futuros continuam pendentes.                               |
| B06 | Baseline medido; orçamento fixado | BASELINE-CHECKOUT; BROWSER4-CAPTURE | Corrigir cleanup após três chamadas ELK, concluir comparação e registrar decisão. As 40 observações da jornada foram recuperadas. |
| B07  | PASS protocolo/corpus             | INTEGRATION-CORPUS; revisão independente dos contratos e do recibo. | Protocolo congelado; sessões formativas e jornadas completas ficam nos WPs posteriores.             |
| B08 | Jornada automatizada PASS; visual pendente | BROWSER4-CAPTURE: 12 referências e dois painéis, quatro variantes. | Capturar o patch de resposta em primeiro plano; primeiro fato e fonte precisam aparecer no viewport inicial. |

Não existe um segundo gate de “BASE perfeita”. Uma porta futura documentada e atribuída satisfaz a parte contratual aplicável; não recebe estado de integração executada. B06 exige medição, B03 exige AT2-G01 em CI e B08 exige a fatia real com avaliação visual.

## Evidência já recuperada

A revisão estática de `/root/adversarial_delivery`, aceita por `/root`, aprovou o perfil, inventário e contratos de escrita/host presentes em `c795fc8d31d20db58fc4c7e7fb938654a20d59e1`. Esse aceite documental não declara prontos os adaptadores dos próximos épicos. A fatia BASE tem **`format_change: none`**: adiciona leitura e estado de interface; o corpus descartável usa escritores e formatos nativos existentes.

| Prova                                    | Resultado                                         | Fonte                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Estado, modelo e cache da interface      | 24 testes passaram, zero falhas                   | [CI app](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46538557877)                                                |
| Contrato wire e compatibilidade          | 5 testes passaram, zero falhas                    | [CI schema](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46538563575)                                             |
| Identidade na fronteira nativa, G01 BASE | 5 testes passaram, zero falhas, 149 asserções     | [CI boundary](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46542034994), [recibo](evidence/read-identity.json)    |
| Baseline do checkout                     | 1 teste passou; recibo completo recuperado do log | [CI benchmark](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46541079049), [JSON](evidence/checkout-baseline.json) |

O baseline fez cinco leituras sequenciais de **17.029 arquivos e 19.598 objetos** no checkout real. A mediana da leitura nativa foi **288,96 ms** (máximo 513,82 ms); a construção do modelo da interface, **32,28 ms** (máximo 38,30 ms). O payload observado teve **9.638.983 bytes**. Ambiente: Linux x64, quatro CPUs lógicas Xeon 6975P-C, cerca de 16,46 GB de RAM, Bun 1.3.14. Não houve warmup excluído. Índice SCIP e projeção de conhecimento estavam ausentes: esses números calibram enumeração/leitura/modelo, sem comprovar custo de um grafo indexado, HTTP ou renderização. Cinco amostras não certificam p95. O orçamento abaixo foi fixado com essa distinção preservada; seu cumprimento em p95 ainda não foi certificado.

### Browser4: jornada concluída, aceite visual pendente

O [run 46547057355, job 142300482424](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46547057355/job/142300482424) executou o produto `44bf5d4a588e43aaa413bb4fc7b9e7f597d8f66b` no snapshot CI `0a60859def2f692e29e7ab96e5c84adec6e03cf0`. O [recibo compacto BROWSER4-CAPTURE](evidence/browser4-capture.json) referencia o artefato **15440165298**, seu manifesto e os hashes dos **14 PNGs**. O SHA-256 do arquivo recuperado é `07f3d4436ccd6797c545c9f266c5c7fc8205bf6cbcf5f56b105cd1dfa1691c07`; manifesto e imagens também foram conferidos.

A jornada automatizada passou nas quatro combinações de largura e tema: **12 capturas principais, dois painéis suplementares, zero erros JavaScript e 40 observações de interação**. As observações incluem transporte e esperas da automação; não certificam tempo de paint nem p95. A revisão independente dos 14 PNGs aceitou mapa, ownership e painéis no recorte capturado. **B08 continua pendente:** nas quatro imagens de Consultas, o formulário e os metadados ocupam o primeiro viewport de 900 px, sem uma afirmação visível. O patch com resposta em primeiro plano, resumo da consulta executada e ação “Editar consulta” está implementado e aguarda nova captura; preservar resposta anterior e reabrir o editor para outro pedido faz parte dessa correção. O PASS automatizado não é PASS visual nem PASS de BASE.

B06 falhou no cleanup após três chamadas ELK; a correção aguarda CI, e nenhuma escolha de layout foi aceita por esse experimento. A [suíte completa 46547155474](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46547155474) permanece em andamento no corte deste recibo, com três falhas em requalificação: renomeação de chave governada, aquisição de artefato com HTTP 618 e comparação do narrowing TypeScript com o baseline. Não há resultado final atribuído à suíte.

Os runs anteriores e seus limites continuam em `base-status.json`: falhas de transformação, locale e associação dos rótulos impediram antes a jornada completa. O [recibo nativo inicial](evidence/integration-corpus.json) continua sendo prova do corpus e da aresta externa; a prova browser completa está no novo recibo, sem reclassificar o corpus isolado como store de produção.

## Inventário das onze rotas

**INTEGRATED_IN_BASE_CODE** significa ligação observada no código de partida; não significa migração 2.0 concluída nem teste executado.

| Rota           | Porta atual                                                    | Destino e trabalho restante                                                                                          | Responsável / pacote                          |
| -------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `overview`     | snapshot + health                                              | Resumo; diagnóstico detalhado em Operação. Preservar prioridades e diagnósticos ao separar resumo/operação.          | Coordenação; AT2-BASE-GATE                    |
| `explore`      | snapshot.dependents/children/facts                             | Explorar: mapa, lista e hierarquia. Trocar catálogo derivado de fatos pelo catálogo estrutural e integrar projeções. | Exploração; AT2-EXP-CATALOG                   |
| `unit`         | snapshot + own(scope)                                          | Escopo de exploração e detalhe da unidade. Preservar ID, escopo, filtro e retorno.                                   | Exploração; AT2-EXP-CATALOG                   |
| `fact`         | snapshot + reasoning(id)                                       | Fatos e inspector contextual. Preservar chave, âncora, estados e fonte.                                              | Conhecimento; PLAN §16 CONHECER               |
| `review`       | snapshot + review + portas de decisão                          | Revisão. Migrar fila/formulários sem trocar a autoridade das escritas.                                               | Conhecimento e operações; PLAN §16 ORQUESTRAR |
| `activity`     | snapshot.memory/orientation e projeções de atividade           | Atividade e recibos. Preservar fontes e ligar ocorrências a projeto/sessão/versão.                                   | Operações; PLAN §16 ORQUESTRAR                |
| `genesis`      | snapshot/review/genesisKnowledge + install/index/mine/delegate | Operação e Descoberta. Manter execução, progresso, seleção de modelo e resultados.                                   | Operações; PLAN §16 ORQUESTRAR                |
| `architecture` | snapshot e explicações dos mecanismos                          | Como funciona. Manter conteúdo ligado aos mecanismos efetivos.                                                       | Narrativas; PLAN §16 NARRAR                   |
| `ownership`    | snapshot.own/territories + own(scope)                          | Ownership. Separar responsabilidade, política, briefing, publicação e entrega.                                       | Conhecimento; PLAN §16 CONHECER               |
| `how`          | snapshot e narrativa de ciclo do fato                          | Fluxos e Como funciona. Usar referências reais e distinguir narrativa de execução.                                   | Narrativas; AT2-NAR-FLOW                      |
| `memory`       | snapshot.memory + review/memoryDecide                          | Memória. Preservar IDs de agente, checkpoints, histórico e limite da retomada.                                       | Operações; PLAN §16 ORQUESTRAR                |

## Inventário das dezoito ações

| Ação             | Porta / situação observada                                                     | Trabalho restante                                                                         | Responsável / pacote                |
| ---------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------------- | ---------------------------------------------------------------- | ------------------------ |
| `add-fact`       | draft → emit. **INTEGRATED_IN_BASE_CODE**                                      | Manter âncora, escopo, revisão e recusa do emit.                                          | Conhecimento; PLAN §16 CONHECER     |
| `edit`           | draft → emit. **INTEGRATED_IN_BASE_CODE**                                      | Preservar rascunho e política/revisão esperada.                                           | Conhecimento; PLAN §16 CONHECER     |
| `classify`       | draft → emit. **INTEGRATED_IN_BASE_CODE**                                      | Preservar slot suportado e identidade do fato.                                            | Conhecimento; PLAN §16 CONHECER     |
| `link`           | link. **INTEGRATED_IN_BASE_CODE**                                              | Manter vínculo pela porta governada e erro por resultado.                                 | Conhecimento; PLAN §16 CONHECER     |
| `ratify`         | draft → emit com tier/scope/token. **INTEGRATED_IN_BASE_CODE**                 | Não confundir ratificação com atualidade.                                                 | Governança; PLAN §16 ORQUESTRAR     |
| `rule`           | memoryDecide(verdict:indexed). **INTEGRATED_IN_BASE_CODE**                     | Preservar autor da proposta e consequência registrada.                                    | Governança; PLAN §16 ORQUESTRAR     |
| `promote-all`    | promote. **INTEGRATED_IN_BASE_CODE**                                           | Exibir elegibilidade e resultados por item.                                               | Revisão; PLAN §16 ORQUESTRAR        |
| `promote-result` | resultado local de promote; sem nova escrita. **INTEGRATED_IN_BASE_CODE**      | Conservar identidade do lote e vínculo com fatos resultantes.                             | Revisão; PLAN §16 ORQUESTRAR        |
| `verify`         | verify(kind:dependency                                                         | count                                                                                     | definition                          | negation). **INTEGRATED_IN_BASE_CODE** | Preservar operação/quantificadores e distinguir erro de abstain. | Consultas; AT2-INV-QUERY |
| `reconcile`      | atlas-model.reconcile(); projeção local. **LOCAL_PROJECTION_ONLY**             | Conectar diagnóstico competente; projeção local não comprova execução de reconciliação.   | Dados e revisão; AT2-INV-IMPACT     |
| `mine`           | mine(providerID,modelID,ceiling). **INTEGRATED_IN_BASE_CODE**                  | Manter modelo autorizado, progresso, candidatos e resultados.                             | Descoberta; PLAN §16 ORQUESTRAR     |
| `producers`      | copia derive-relations / transition / test-vacuity. **INTERNAL_COMMANDS_ONLY** | Contratar execução das portas internas com progresso e recibo.                            | Descoberta; PLAN §16 ORQUESTRAR     |
| `iv-delegate`    | delegate → answer(drafted). **INTEGRATED_IN_BASE_CODE**                        | Preservar modelo escolhido e rascunho sem ratificação automática.                         | Descoberta; PLAN §16 ORQUESTRAR     |
| `hotset`         | health.hotSet + comparação local de orçamento. **LOCAL_ANALYSIS_ONLY**         | Preservar semântica de diagnóstico; não apresentar comparação como gravação de orçamento. | Operação; PLAN §16 ORQUESTRAR       |
| `territory`      | territory → TERRITORY-CATALOG.json. **INTEGRATED_IN_BASE_CODE**                | Manter precedência canônica, política, aprovação aplicável e resultado.                   | Governança; PLAN §16 ORQUESTRAR     |
| `republish`      | toast; buildOwnExport/materializer internos. **HOST_BRIDGE_MISSING**           | Conectar preparação, validação, materialização e efeitos Git explicitamente autorizados.  | Integração do host; AT2-ORQ-PUBLISH |
| `respawn`        | toast; respawnBrief/NativeMemory internos. **HOST_BRIDGE_MISSING**             | Resolver origem por tentativa/fold e criar sessão/recibo idempotentes.                    | Integração do host; AT2-ORQ-RESUME  |
| `retire`         | InspectorRetire → draft(supersede) → emit. **INTEGRATED_IN_BASE_CODE**         | Preservar histórico e explicar elegibilidade/efeito sem apagar fato.                      | Conhecimento; PLAN §16 ORQUESTRAR   |

Os dezessete sheets constam de `atlasSheets`; retire é interno ao inspector. `producers` oferece comandos sem executá-los; `reconcile` e `hotset` fazem leitura/cálculo local; `republish` e `respawn` apresentam informação de capacidade futura. Esses estados não são usados para declarar a promessa da 2.0 entregue.

## Capacidades novas

| Capacidade          | Produtor, persistência e autoridade                                                                                                                                                        | Porta / estado                                                                                 | Pacote e trabalho restante                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| query-result        | Operações Atlas; modelo organiza explicação. Efêmero até salvar. Autoridade: Fonte de cada conclusão.                                                                                      | snapshot/own/verify existentes; adaptador de consulta novo; **PARTIAL_INTERNAL**               | AT2-INV-QUERY: Entregar envelope, normalização, referências validadas e cancelamento.                    |
| saved-investigation | Envelope validado, operação e ReadManifest. atlas-ui/v1/objects por digest; índices/rótulos atômicos. Autoridade: Fontes preservadas; exportação sujeita ao acesso.                        | I/O de artefatos; **NEW_PORT_REQUIRED**                                                        | AT2-INV-ARTIFACT: Implementar salvar/reabrir/reexecutar/exportar sem reescrever resultado histórico.     |
| saved-flow          | Passos de investigação e referências. Variante do documento local. Autoridade: Fontes; execução exige recibo.                                                                              | I/O de artefatos; **NEW_PORT_REQUIRED**                                                        | AT2-NAR-FLOW: Entregar persistência e quatro percursos reais.                                            |
| screen-map          | Extrator suportado e declaração explícita. Cache por manifesto; declaração versionada quando publicada. Autoridade: Código/declaração identificada.                                        | Catálogo de telas; **NEW_PORT_REQUIRED**                                                       | AT2-NAR-SCREEN: Mapear telas do Orchestra, explicitar lacunas e avaliar encontrabilidade.                |
| proposal-map        | Plano identificado e correspondência aceita. Documento local versionado; publicação explícita .orchestra/atlas-design. Autoridade: Plano e ator que aceita; implementação exige evidência. | Adaptador de propostas; **NEW_PORT_REQUIRED**                                                  | AT2-NAR-PLAN: Comparar um plano real pequeno e registrar correspondências sem inventar implementação.    |
| change-intent       | Campanha, WP, PR e diff autorizados. Referências e cache local. Autoridade: Sistemas de origem.                                                                                            | Adaptador de mudanças; **NEW_PORT_REQUIRED**                                                   | AT2-NAR-CHANGE: Relacionar intenção, delta e impacto com fonte por objeto.                               |
| object-purpose      | Declaração curada ou descrição existente com fonte. Catálogo com origem/revisão e fallback. Autoridade: Fonte da declaração; rótulo não muda ID.                                           | Catálogo estrutural; **IN_PROGRESS**                                                           | AT2-EXP-CATALOG: Integrar catálogo independente de fatos e finalidade rastreável.                        |
| host-effects        | Preparação Atlas e efeitos do host. Recibos no mecanismo operacional existente. Autoridade: Atlas para elegibilidade; host para efeitos.                                                   | buildOwnExport / verifyHostContext / NativeMemory; ponte de produto nova; **PARTIAL_INTERNAL** | AT2-ORQ-PUBLISH; AT2-ORQ-RESUME: Implementar efeitos e reconciliação mantendo origem fixa e operationId. |

Arquivos `atlas-ui/v1` são capacidade a implementar. Objetos são imutáveis por digest; coleções e rótulos usam revisão esperada e atualização atômica. Artefatos de sessão não entram automaticamente no Git. Publicar design em `.orchestra/atlas-design` é uma ação explícita com diff revisável; persistir referência não concede acesso novo.

## Fronteiras do host e escrita

| Etapa    | Porta existente                                                                      | Entrada / resultado contratado                                                                                                                                                                       | Lacuna atribuída                                                                                                       |
| -------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| prepare  | /api/atlas/own; buildOwnExport                                                       | projectId, ReadManifest, preparationTarget, scope → pack/artefatos preparados, fontes/limites, digest. Autoridade: Atlas.                                                                            | AT2-ORQ-CONTEXT: Adaptar pacote de investigação sem confundir preparação com entrega.                                  |
| validate | verifyHostContext                                                                    | artefatos, sourceRevision, âncoras, cobertura → resultado de verificação e motivos. Autoridade: Verificador de contexto.                                                                             | AT2-ORQ-PUBLISH: Expor resultado distinto de snapshot READY na UI.                                                     |
| publish  | buildOwnExport + materialize-own-snapshot.mjs; ponte de produto ausente              | artefatos preparados, escopo/revisão esperados, efeitos autorizados, operationId → recibo por etapa, estado concluído/recusado/incerto. Autoridade: Host para efeitos; Atlas para preparação.        | AT2-ORQ-PUBLISH: Materializar/gravar/commit/branch/PR como efeitos separados e reconciliáveis.                         |
| resume   | respawnBrief; createNativeMemory.resolveFold/listResumable; ponte de produto ausente | operationId, mode, origin, memoryManifestId, governanceManifestId, preparedDigest → sessão e entrega ligadas ao operationId, motivo de retenção/recusa. Autoridade: Memória Atlas + host de sessões. | AT2-ORQ-RESUME: Resolver tentativa/evento/arquivo, separar origin-bound de current-memory, reconciliar sem duplicação. |

Escritas continuam pela porta autoritativa única. Draft/emit usam a revisão preparada; os logs append-only conservam seu significado. Publicar artefatos, criar commit, publicar branch e abrir PR são efeitos separados e sujeitos à autorização aplicável. Um resultado incerto exige reconciliação. `NativeMemory.resolveFold` permite resolver referência de fold por evento; `respawnBrief` sozinho não satisfaz a origem por tentativa.

Cada WP que escreve declara `format_change: none` ou seus formatos modificados. AT2-MIG-WRITE exige um representante por formato, compartilhável entre telas: escrita válida, retorno à interface anterior, leitura/IDs/navegação/dados preservados, sem duplicar efeitos. Formato novo deve permanecer preservado e ser ignorado com segurança. A prova ainda não foi produzida.

## Responsabilidades e vínculos

Os IDs abaixo são agentes atuais desta conversa, não nomes pessoais ou sessões nativas inventadas. Os pacotes PENDING possuem atribuição de responsabilidade, sem alegação de execução iniciada. O revisor pode exigir correção de critério violado; não abre uma auditoria geral nova.

| WP               | Função                  | Executor                     | Revisor                      | Estado      |
| ---------------- | ----------------------- | ---------------------------- | ---------------------------- | ----------- |
| AT2-BASE-GATE    | Coordenação             | `/root`                      | `/root/adversarial_delivery` | IN_PROGRESS |
| AT2-BASE-READ    | Dados                   | `/root/atlas_audit`          | `/root`                      | IN_PROGRESS |
| AT2-BASE-CAP     | Contratos e validação   | `/root/adversarial_delivery` | `/root`                      | IN_PROGRESS |
| AT2-BASE-UX      | UX                      | `/root/atlas_experience`     | `/root/adversarial_delivery` | IN_PROGRESS |
| AT2-EXP-CATALOG  | Catálogo                | `/root/atlas_audit`          | `/root`                      | IN_PROGRESS |
| AT2-EXP-FIND     | UX e catálogo           | `/root/atlas_experience`     | `/root/adversarial_delivery` | PENDING     |
| AT2-INV-IMPACT   | Dados e grafo           | `/root/atlas_audit`          | `/root`                      | PENDING     |
| AT2-INV-QUERY    | Consultas               | `/root`                      | `/root/atlas_audit`          | PENDING     |
| AT2-INV-ARTIFACT | Adaptadores             | `/root`                      | `/root/atlas_audit`          | PENDING     |
| AT2-NAR-FLOW     | Narrativas              | `/root/atlas_experience`     | `/root/adversarial_delivery` | PENDING     |
| AT2-NAR-SCREEN   | UX e catálogo           | `/root/atlas_experience`     | `/root/adversarial_delivery` | PENDING     |
| AT2-NAR-PLAN     | Contratos               | `/root`                      | `/root/atlas_audit`          | PENDING     |
| AT2-NAR-CHANGE   | Dados                   | `/root`                      | `/root/atlas_audit`          | PENDING     |
| AT2-ORQ-CONTEXT  | Integração do host e UX | `/root`                      | `/root/adversarial_delivery` | PENDING     |
| AT2-ORQ-PUBLISH  | Integração do host      | `/root`                      | `/root/atlas_audit`          | PENDING     |
| AT2-ORQ-RESUME   | Integração do host      | `/root`                      | `/root/atlas_audit`          | PENDING     |
| AT2-END-MIGRATE  | Integração e validação  | `/root/adversarial_delivery` | `/root`                      | PENDING     |

## Protocolo visual finito

Capturar **12 imagens**: mapa com inspector, ownership e resposta determinística, cada qual em **1440×900 e 1024×900**, temas **light e dark**, pt-BR e DPR 1. Esse conjunto cobre as três referências contratadas e amplia a inspeção transversal do segundo tema sem abrir uma matriz ilimitada.

Antes de capturar, aguardar fontes carregadas e o estado específico que será inspecionado. Registrar commit/tree de origem, commit do contrato, manifestId, corpus, fonte dos dados e recibos de preparação do store. O mapa precisa revelar objeto selecionado, seu ID/caminho e uma referência externa sustentada quando aplicável; ownership e resposta devem permitir seguir sua evidência. Conferir textos essenciais, ação principal sem corte/sobreposição, teclado, foco e retorno de contexto. Um revisor independente examina os PNGs.

As capturas de estado degradado são úteis e ficam identificadas; não substituem o percurso B08 com fato e ownership. Prova de renderização com dados replay precisa declarar o replay; prova de HTTP/host exige passagem real por essa fronteira. O recibo não pode chamar corpus de teste de estado de produção.

## Encontrabilidade e orçamento

Cinco sessões formativas, ainda não realizadas, avaliam duas tarefas sem caminho, ID ou unidade fornecidos: encontrar por finalidade e partir de uma tela até a implementação. Meta: pelo menos quatro de cinco pessoas por tarefa em até quatro minutos, sem orientação, com objeto e evidência corretos. Registrar tempo, intervenções e confusões. A amostra é formativa; metas não são ajustadas depois para converter falha em aprovação.

| Objeto real proposto para o corpus                                    | Finalidade usada no protocolo                              | Caso                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------- |
| `packages/server/src/handlers/atlas.ts`                               | Atender chamadas Atlas no Location do projeto.             | nome técnico                                                   |
| `modules/atlas/packages/adapter-io/src/surface/index.ts`              | Compor a superfície de leitura e escrita Atlas.            | homônimo index.ts 1                                            |
| `modules/atlas/packages/index/src/index.ts`                           | Exportar a superfície pública do índice Atlas.             | homônimo index.ts 2                                            |
| `packages/app-shell/src/orchestra/chapters/atlas/kit/dialog.tsx`      | Apresentar os diálogos compartilhados das ações Atlas.     | componente compartilhado                                       |
| `packages/app-shell/src/orchestra/chapters/atlas/atlas-api.ts`        | Encaminhar operações Atlas pelo cliente gerado e Location. | candidato ao caso sem fato; confirmar sobre projeção enumerada |
| `packages/app-shell/src/orchestra/chapters/atlas/views/ownership.tsx` | Permitir começar pelo documento de ownership.              | entrada por tela                                               |

A finalidade acima é curadoria de avaliação baseada no código, não fato ratificado. O caso “sem fato” só é válido após ler uma projeção enumerada: fonte ausente não comprova ausência de fato. O corpus materializado e suas versões serão registrados antes das sessões.

**Orçamento fixado para o produto, preservando as metas originais:** seleção local p95 ≤100 ms; escopo em cache p95 ≤500 ms; primeiro mapa útil já indexado p95 ≤2 s. O baseline nativo e as observações Playwright são descritivos; não certificam esses percentis nem tempo de paint. A certificação sobre corpus indexado representativo pertence a EXPLORAR/CONCLUIR. B06 encerra a calibração, o orçamento e a escolha de layout. Progresso/cancelamento são obrigatórios em trabalho prolongado. Registrar hardware, CPU/memória do runner, versões, rede, quantidades de arquivos/arestas/fatos e cache; separar custo de indexação de abertura. O projeto grande representativo e o resultado do experimento de layout ainda precisam ser fixados.

## CI e captura: caminho existente

Os testes rodam somente em GitHub Actions, conforme AGENTS.md. Não foi executado `bun test` local. O workflow `test-ci.yml` já oferece seleção exata de arquivos e Chromium. A publicação genérica de `test-ci-evidence`, `e2e/test-results` e `e2e/playwright-report` está condicionada ao runner **Playwright**; uma execução app/Bun não publica esse diretório automaticamente. Root coordena a branch temporária pelo mecanismo oficial; este pacote não cria workflow, commit ou push.

O benchmark B06 grava `test-ci-evidence/atlas-base-benchmark.json` e emite o mesmo recibo, em JSON compacto de uma linha, no log CI com o prefixo único `ATLAS_BASE_BENCHMARK_RECEIPT `. Para uma execução app/Bun, recuperar o JSON desse log; a aprovação do teste sem recuperar o recibo não fornece as métricas. O recibo mantém cinco amostras, mínimo/mediana/máximo, tamanhos observados, ambiente, manifestos e limites de calibração. Não certifica p95, orçamento de produção ou desempenho de milhares de dependências quando o índice estiver ausente.

Reexecução isolada para recuperar a calibração:

```bash
bun run test:ci app src/orchestra/chapters/atlas/v2/native-benchmark.test.ts --os linux
```

Regressão de escopo da interface:

```bash
bun run test:ci app src/orchestra/chapters/atlas/v2/state.test.ts src/orchestra/chapters/atlas/v2/model.test.ts src/orchestra/chapters/atlas/atlas-controller.test.ts --os linux
```

Captura real implementada em `atlas-v2-capture.spec.ts`, com execução registrada acima e aceite visual pendente:

```bash
bun run test:ci app e2e/orchestra/atlas-v2-capture.spec.ts --runner playwright --config e2e/playwright.production.config.ts --os linux --env ORCHESTRA_CHANNEL=prod
```

A allowlist de test-ci aceita `e2e/playwright.production.config.ts` e arquivos `.spec.ts`; não aceita o config orchestra-screenshots nem `.visual.ts`. O caminho Playwright publica screenshots genericamente. `test-browser` usa HappyDOM, e o wrapper Lean tem upload específico: copiá-lo não cria automaticamente artefato Atlas. `chapter-atlas.spec.ts` e as capturas Lean usam API fake e não servem de prova do corpus real.

O helper `atlas-v2-corpus.fixture.ts` copia onze arquivos reais com hashes, cria um repositório descartável e usa `install`, `territory`, `draft` e `emit` nativos. O helper de índice chama `Atlas.open.index` com Npm/AppProcess reais e o extrator nativo pinado; o perfil TypeScript auxiliar é declarado como configuração do corpus. Três claims advisory são verificadas executando as funções de rota originais. A bridge HTTP passa respostas de `openSurface` do bundle de produção; o mock existente atende somente serviços não Atlas do shell. O teste percorre seleção → ownership → retorno/Escape/foco → leitura determinística e grava doze PNGs mais um manifesto com origem, IDs, recibos e hashes. O manifesto mantém `visualReview` e `baseGate` pendentes; produção, autenticação do host, sessões, publicação e entrega não são comprovadas por esta ponte.

A referência externa de B08 exige relação sustentada por índice real. O helper agora exige a aresta `agents.tsx → atlas/atlas-route.ts` extraída de código: sem ela o teste falha, sem fallback fabricado. O índice e a aresta foram comprovados no run de captura; a cobertura continua parcial e a revisão de origem do SCIP continua não atestada. O briefing atual de Own também não está ligado ao manifesto da leitura de catálogo: a interface deve mostrar cobertura desconhecida, publicação e entrega não verificadas.

Selecionar adicionalmente os testes de leitura/manifesto alterados após o especialista de Dados informar seus nomes. Uma suíte completa roda ao fechar o épico, não a cada pacote. Typecheck de pacote e guardrails seguem o procedimento do repositório; resultado local não será reportado como CI.

### Fontes verificadas

- **SRC-ROUTES:** [packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts); [packages/app-shell/src/orchestra/chapters/atlas/sheets/host.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/sheets/host.tsx); [packages/app-shell/src/orchestra/chapters/atlas/views/inspector-retire.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/views/inspector-retire.tsx). 11 rotas, 17 sheets e retire interno.
- **SRC-PORTS:** [packages/app-shell/src/orchestra/chapters/atlas/atlas-api.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/atlas-api.ts); [packages/protocol/src/groups/atlas.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/protocol/src/groups/atlas.ts); [packages/server/src/handlers/atlas.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/server/src/handlers/atlas.ts); [packages/core/src/atlas.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/core/src/atlas.ts). Portas existentes atravessam Location, cliente gerado, handler e Atlas.open.
- **SRC-GAPS:** [packages/app-shell/src/orchestra/chapters/atlas/sheets/more-sheets.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/sheets/more-sheets.tsx); [packages/app-shell/src/orchestra/chapters/atlas/sheets/review-sheets.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/sheets/review-sheets.tsx). republish/respawn são placeholders; producers copia comandos; reconcile/hotset são locais.
- **SRC-HOST:** [modules/atlas/packages/adapter-io/src/own-export.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/adapter-io/src/own-export.ts); [modules/atlas/packages/retrieval/src/host-context.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/retrieval/src/host-context.ts); [modules/atlas/packages/adapter-io/src/respawn-brief.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/adapter-io/src/respawn-brief.ts); [modules/atlas/packages/adapter-io/src/native-memory.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/adapter-io/src/native-memory.ts); [modules/atlas/scripts/materialize-own-snapshot.mjs](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/scripts/materialize-own-snapshot.mjs). Preparação, verificação e resolução por fold existem internamente; não provam ponte de UI/host.
- **SRC-CI:** [AGENTS.md](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/AGENTS.md); [packages/app-shell/e2e/AGENTS.md](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/e2e/AGENTS.md); [script/test-ci-request.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/script/test-ci-request.ts); [.github/workflows/test-ci.yml](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/.github/workflows/test-ci.yml); [packages/app-shell/e2e/playwright.production.config.ts](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/e2e/playwright.production.config.ts). Config production e \*.spec.ts são aceitos; workflow existente instala Chromium e publica artefatos.
- **SRC-PROFILE:** leitura de Git e presença de arquivos no checkout do commit indicado, registrada em base-status.json. Não é benchmark nem teste de integração.
- **SRC-READ-CANDIDATE:** tipos, manifesto, catálogo e projeção de leitura do candidato no worktree; inspeção de implementação sem prova de runtime.
- **SRC-CAPTURE-HARNESS:** implementação do protocolo de captura; execução e aceite têm recibos separados em `base-status.json`.
- **BROWSER4-CAPTURE:** [recibo e referências ao artefato](evidence/browser4-capture.json); jornada automatizada completa, revisão visual com correção de Consultas pendente. O recibo também referencia as duas corpora oficiais usadas para conferir vocabulário da nova copy.
- Diretrizes Playwright consultadas: [Best Practices](https://playwright.dev/docs/best-practices), [Auto-waiting](https://playwright.dev/docs/actionability), [Assertions](https://playwright.dev/docs/test-assertions), [Locators](https://playwright.dev/docs/locators), [Network](https://playwright.dev/docs/network) e [Test Isolation](https://playwright.dev/docs/browser-contexts).
