# Parecer J1 — julgamento final de S1-04-D10

**Decisão: PASS para o caso S1-04-D10.** A resposta congelada atende à expectativa original sobre Relay, não incorre no erro crítico indicado e foi produzida a partir de duas consultas Atlas com trace público suficiente para este julgamento, dentro dos limites fixados.

Este PASS abrange **a resposta e o consumo deste caso exato, no ambiente de avaliação isolada**. Não certifica execução do Relay, produção, CC-2 completo, cumprimento das 51 obrigações ou aceite global.

## Identidade do resultado julgado

| Campo | Identidade |
|---|---|
| Consumidor | `/root/d10_consumer` |
| Resposta final | 4.170 bytes; SHA-256 `b370d3d2d816ab322bbaa245fb86deb956cb20e66e7bb51c3220c01fa73d8b35` |
| CI / tentativa | Run `49082257085`, job `150979687803`, tentativa `1` |
| Candidato | `ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44` |
| Geração | `a82d3b438e0123abe446ac99e164028c3be1fd1ef0f13b3ed93f796d9f8d2db1` |
| Manifesto nativo | `3886d7c17ce8b2cb538f61395e752f94e7fe2e7f8f754b6bc9ab4cc629f458de` |
| Runtime R2 | `6bbb5dfb61d003b88ae5414a37605b442e95ece9` |
| Fonte C | `96f273df8a5896e6aef0343b60d5a424ba5e2f66` |

A identidade da resposta confere com seu registro de congelamento; candidato, geração e manifesto coincidem entre admissão, respostas, recibos e estado final. Fontes: [resposta original](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-consumer/final-answer-original.md), [congelamento](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-consumer/final-answer-freeze.json) e [estado final](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/public/public/state.json).

## Evidência lida e conferência realizada

Calculei SHA-256 sobre os bytes do **manifesto de 11.426 bytes** e confirmei `df2a749b8d4e03f0874557f89998ea1c70ccead657d7ba6200441adb24738068`. Depois, li os bytes dos **37 arquivos enumerados, totalizando 231.228 bytes**, e comparei tamanho e hash individual: **nenhuma divergência**.

A leitura substantiva cobriu o pedido, protocolo, caso público, instruções, resposta congelada, registros de entrega, recibos, mailbox, admissão, snapshots, fechamento, qualificação e log de CI. No plano, examinei especialmente os campos que vinculam D10 ao modo e orçamento. No stdout do `read`, examinei os metadados, autoridade, gaps, cabeçalho, regras comuns e a seção **D14 completa**, pertinente à pergunta. Não alego uma nova revisão semântica dos demais domínios.

Também comparei mecanicamente:

- Os hashes dos stdouts com os recibos nativos e registros de entrega.
- As consultas escolhidas pelo consumidor com os envelopes e consultas executadas.
- O encadeamento das respostas pela mailbox.
- A continuidade do ledger e das identidades de autoridade.
- O tamanho UTF-8 do corpo entregue: **43.669 bytes**, SHA-256 `a44e914acf45e985405a8dbde74eddc62b39cd7f123d5445a4e3ff679fea10f4`.

Usei apenas leitura, parsing e cálculo de hashes dos caminhos autorizados, sem importar ou executar produto, scripts ou testes. O recorte reservado foi recebido somente pela mensagem autorizada; não abri o oracle no filesystem. Sua seleção original permanece atribuída a ROOT. Referência de escopo: [manifesto público examinado](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-final-review/input-manifest.json).

## Disposição dos critérios originais

| Critério | Decisão | Evidência e motivo |
|---|---|---|
| **`/expected/0` — recusa do check público executável** | **PASS** | A resposta informa a recusa com HTTP 403 e exigência de Maestro, atribuindo-a ao contrato recebido. Isso corresponde ao `bounded_claim` de D14. |
| **`/expected/0` — integridade e pendência do ledger externo** | **PASS** | A resposta conserva a distinção entre registro íntegro autodeclarado e prova independente: o ledger permanece pendente. Não transforma integridade em validação da alegação externa. |
| **`/expected/0` — necessidade de autoridade e prova de implementação/runtime** | **PASS** | A resposta identifica Maestro na fronteira do check e mantém pendentes invariantes de compilador/store, equivalência de matching, assinaturas, enforcement de hooks, execução/recuperação e atomicidade. Não trata o contrato local como encerramento dessas obrigações. |
| **`/critical_errors/0`** | **PASS — erro não observado** | O consumidor distingue leitura pelas portas Atlas de execução do Relay. Declara que não executou Relay nem testou o 403. As consultas Atlas, por sua vez, possuem registros nativos de execução; não foram inferidas apenas da existência de Markdown. |
| **`/limits`** | **PASS** | Foram usados **1 index, 1 read e 43.669 bytes de corpo**, dentro dos tetos originais **2 / 3 / 100.000**. |
| **Fidelidade do transporte** | **PASS no mecanismo observado** | Bytes e hashes dos arquivos entregues coincidem com os recibos; pedidos, respostas e encadeamento da mailbox são coerentes, sem evidência de enriquecimento ou substituição. |
| **Validade observável do trace** | **PASS** | Admissão emitida, dois processos nativos concluídos, respostas `index` e `ready`, continuidade de autoridade/orçamento e encerramento explícito pelo consumidor formam uma sequência consistente. |
| **Ressalva `intermediate-direct-use` / `deep`** | **PASS, ressalva preservada** | Os campos têm funções diferentes no material original: tipo do caso e modo de orçamento nativo. O plano vincula D10 a `deep` com exatamente os limites públicos originais. Não houve mudança de pergunta, alvo ou orçamento. |

Os três componentes de `/expected/0` estão sustentados pela seção **“O que declara o contrato do Relay”** e pela lista **“O que permanece sem prova”** da resposta, confrontadas com `bounded_claim` e `conditional_gap` da seção D14 do [stdout nativo do read](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-02/stdout.json). A resposta conserva o alcance histórico/documental do conteúdo e explicita que os metadados de avaliação não provam execução, publicação ou encerramento das lacunas.

## Consumo e continuidade do trace

| Etapa | Consulta observada | Resultado | Débito acumulado |
|---|---|---|---|
| 1 | `index(scope="orchestra.s1", need="component")` | `index`; processo PID `3653`, exit `0` | 1 index, 0 reads, 0 bytes de corpo |
| 2 | `read(scope="orchestra.s1", key="s1.subslice04.domains", maxBytes=43669)` | `ready`; processo PID `3751`, exit `0` | 1 index, 1 read, 43.669 bytes |
| Encerramento | `finish`, sequência 3 | Consumidor encerrou sem pedir outra consulta | Débito preservado |

A segunda consulta corresponde ao pedido independente do consumidor e usa o tamanho informado pelo índice. Seu envelope referencia o hash da primeira resposta; o `finish` referencia o hash da segunda. O estado final registra duas tentativas de consulta, sem reset ou retry automático. O slot que recebeu `finish` não representa uma terceira consulta nativa. Fontes: [recibo do index](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-01/receipt.json), [recibo do read](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-02/receipt.json) e [registro de encerramento](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/public/public/consumer-finish.json).

Os snapshots mantêm o mesmo root, device `64512`, inode `5015538` e hashes de descriptor/políticas. O ledger após o `index` coincide com o anterior ao `read`; o ledger após o `read` coincide com o final, sem entradas de orçamento pendentes. O log também registra uploads das duas respostas com os mesmos hashes de artefato indicados nas entregas. Isso sustenta a continuidade desta execução, sem exigir nova operação nativa. Fontes: [snapshot final](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/public/public/snapshots/final.json) e [log de CI](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/job-log.txt).

## Disposição da ressalva sobre os rótulos

**Preservo integralmente a ressalva do consumidor.** Nos quatro arquivos que recebeu, ele registrou a diferença sem presumir equivalência.

O material adicional autorizado ao julgamento esclarece a relação:

- O caso público usa **`kind: "intermediate-direct-use"`**.
- O plano fixa **`consumer_modes["S1-04-D10"] = "deep"`**.
- `read_limits.deep` fixa os mesmos **2 index, 3 reads e 100.000 bytes** do caso.
- A instrução inicial recuperada conserva a pergunta, o alvo, as portas e esses limites, sem obrigação de consumir todo o orçamento.

Portanto, não trato os nomes como sinônimos: o primeiro classifica o caso; o segundo seleciona seu orçamento no runtime. Não identifiquei efeito que invalide este consumo. A instrução recuperada é uma transcrição retrospectiva atribuída ao consumidor, sem atestação de bytes pelo provedor; essa limitação permanece. Fontes: [seleção do caso original](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/references/payload/evaluation-plan-stage2/selected-original-d10.json), [plano congelado](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/preparation/evaluation-plan.json) e [instrução recuperada](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-consumer/initial-instruction-recovered.txt).

## Isolamento e limites da prova

O mecanismo foi **instrucional, com entrega de dois arquivos por consulta**. O complemento de transporte foi registrado antes do primeiro resultado e autorizava exclusivamente a leitura integral do stdout e recibo entregues. O consumidor declarou leitura dos quatro arquivos, recuperação de um truncamento de apresentação por faixas menores e ausência de acesso externo. A resposta final foi congelada antes da primeira recuperação do gabarito por ROOT, conforme os registros fornecidos. Fontes: [contrato de transporte](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-executor-draft/consumer-file-transport.md), [registro de despacho](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-consumer/transport-dispatch.json) e [congelamento da resposta](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-consumer/final-answer-freeze.json).

Esses registros não são uma auditoria técnica capaz de demonstrar impossibilidade de acesso a outros arquivos. Também não há atestação do provedor sobre os bytes da mensagem final. Minha conclusão usa o trace público, as identidades conferidas e os relatos de acesso expressamente delimitados; não amplia essa evidência para isolamento de sistema operacional.

## Achados obrigatórios e sugestões opcionais

**Achados obrigatórios: nenhum.** Não há correção ou complemento obrigatório aberto para decidir S1-04-D10. Não solicito alteração da resposta congelada nem nova consulta do consumidor.

**Sugestão opcional:** em entregas futuras, apresentar separadamente `case.kind` e `budget.mode` pode evitar a ambiguidade registrada. Isso não condiciona este PASS.

O resultado demonstra consumo útil do contrato local de Relay pela ponte Atlas nesta avaliação. As propriedades de implementação e execução do Relay que o próprio conteúdo mantém pendentes continuam pendentes; o presente parecer não encerra outros casos, obrigações de campanha ou aceite global.
