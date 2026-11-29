# Ledger da auditoria de engenharia de 28/11/2026

**Campanha aberta.** Este registro confronta ENG-01–ENG-16 com os aceites originais, o código integrado e evidência de GitHub Actions. Passes focais não encerram o épico, não equivalem a aprovação de release e não comprovam merge.

## Corte e proveniência

- Auditoria original: `gustavomhss/hugr-orchestra`, `dev`, commit [`7548c70109caf1cc5f0d09762c62c8a2e923d820`](https://github.com/gustavomhss/hugr-orchestra/commit/7548c70109caf1cc5f0d09762c62c8a2e923d820), data local 2026-11-28 (America/Sao_Paulo).
- O [audit-data.json](audit-data.json) é a cópia integral, sem alteração, do relatório original recuperado. SHA-256: `fdda238541e4890de0abff268063259ec7844accf96b8018bbcc0f712f14b8ee`; 47.247 bytes. Os 64 aceites abaixo são transcritos dessa fonte, sem reduzir o escopo.
- Código integrado inspecionado: `4d46eacbb6f49e95f6eb7c7b21a32d99c93dcc8c`, árvore `e93ee7a039bc080aff0082b0d329a2ebd7195f10`. Alterações posteriores citadas como pendentes não herdam os verdes anteriores.
- Coleta dos runs/requests/logs: 29/11/2026, aproximadamente 03:01 UTC. [qualification-runs.json](evidence/qualification-runs.json) conserva os IDs, attempts, SHAs, árvores, requests exatos, jobs/steps e trechos dos logs.
- Nenhum teste foi executado localmente para este ledger. A revisão de código é estática; as execuções identificadas abaixo ocorreram em Actions.
- A retomada usa a implementação original recuperada, integrada à dev `ad1190f33675b7dab05b526c2135263869336ad5`. Snapshots temporários de CI têm árvores próprias, requests e overlays de qualificação; não são a árvore de produção.

Após o corte de código acima, o integrador recebeu novo merge de dev (`05e0d638e5`), correções dos asserts Atlas (`1564b54122`), restauração dos links históricos (`aeadb608a2`) e o teste do filho concorrente de ENG-07 (`02fb7bbb87`, originado em `40fb1002d1`). Essas mudanças estão registradas como aguardando qualificação; não alteram a identidade dos runs R1/R2.

## Como interpretar a evidência

**Implementado** descreve código presente. **PASS focal** descreve somente a seleção, plataforma, snapshot e attempt vinculados ao run. **Aberto** significa aceite sem evidência suficiente, correção ainda sem nova execução, gate vermelho ou qualificação final pendente. Uma lane verde não prova casos que ela não selecionou.

Os snapshots R1 citados, exceto a baseline de UI, declaram fonte publicada `dfe2c0ba14b993c17baccc21e74f1869347578e2`, árvore `6f08e5edf8b486f20831e4485c6a9390678baa93`. Os R2 declaram fonte `de1cd6fd3e8aca724b988aa3ee0cc557f555c351`, árvore `4c9a9421ab42b95e58e316204fcff3c5f4baa4ec`. Cada snapshot possui SHA/árvore distintos, registrados no JSON; todos os runs desta tabela estão no attempt 1.

## Runs observados

| Lane / run | Snapshot e request exato | Resultado observado |
| --- | --- | --- |
| [maestro-r1 / 46216426182](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216426182) | [`0d81dcc6bb3e` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/0d81dcc6bb3e2e53a83685982d894421818f08b1/.ci-run.json) | PASS: 12 testes / 2 arquivos; typecheck do pacote PASS; Omni não aplicável à seleção. |
| [script-r1 / 46216418780](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216418780) | [`91ba1656cdee` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/91ba1656cdee0c3a9dc6c62cf81f26362af854c9/.ci-run.json) | PASS: 32 testes / 4 arquivos; typecheck Script PASS. |
| [atlas-generated-r1 / 46216437409](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216437409) | [`22a97dd42dc3` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/22a97dd42dc3cd18496f8b49975d8c1aa7ccc5d0/.ci-run.json) | PASS: 1 teste; Omni 7 spawns / 0 delegados; artefato da boundary retido. |
| [atlas-quality-r1 / 46216432993](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216432993) | [`56709963fb64` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/56709963fb64dcc2c140796e6ff174530f1749ca/.ci-run.json) | FAIL: 589 arquivos passam, 2 falham, 2 skipped; 4.548 testes passam, 4 falham, 17 skipped, 3 todo; id-integrity falha. Wrapper 0 pass / 1 fail. |
| [ui-baseline-dev / 46216440993](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216440993) | [`fcf4f18e531c` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/fcf4f18e531cd17052ecf2ac3d06de405742d352/.ci-run.json) | FAIL real: 4/6 passaram, 2 timeouts; 9,5 min de testes. Baseline da dev ad1190f, sem reclassificação. |
| [recovery-r2 / 46217352529](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217352529) | [`0ecaa9638a6e` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/0ecaa9638a6e51abf3f9acf8aa52f3d1d19ccc2f/.ci-run.json) | PASS: 55 testes / 8 arquivos; Omni 85 spawns / 0 delegados. |
| [security-r2 / 46217355616](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217355616) | [`6e34355756eb` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/6e34355756eb7b9b957d4d0aec32dcc3f5ed1985/.ci-run.json) | PASS: 91 pass + 2 skip / 8 arquivos; typecheck Core PASS; Omni 29 spawns / 0 delegados. |
| [board-r2 / 46217359305](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217359305) | [`b29b57462184` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/b29b5746218435acaaf2c4d083d2f6679134d54e/.ci-run.json) | FAIL no typecheck CLI; testes não executados. Typechecks Schema/Core anteriores passaram. |
| [claude-r2 / 46217362497](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217362497) | [`ec749eb15dc7` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/ec749eb15dc741aefd57a3a4eff71464164654ec/.ci-run.json) | PASS: 49 testes / 5 arquivos. |
| [llm-r2 / 46217365251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217365251) | [`20384227e1fd` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/20384227e1fd151346a8a8d54a6f3caa686e0470/.ci-run.json) | PASS: 21 testes / 2 arquivos. |
| [frontend-r2 / 46217368146](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217368146) | [`fbd136ac0eb9` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/fbd136ac0eb95858d6c0c26ab929742f1f9a7221/.ci-run.json) | PASS: 77 unitários + 23 browser / 13 arquivos; typecheck App Shell PASS; Omni não aplicável aos testes de browser. |
| [ui-after-r2 / 46217371855](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217371855) | [`1ea6bd4c3940` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/1ea6bd4c39400320b9409cb5119bbd8080580ae8/.ci-run.json) | PASS: 6/6, retries=0, 3,9 min de testes; repetição final com fixture recovery válida pendente. |
| [history-pilot-r2 / 46217375107](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217375107) | [`12f76cafcc4e` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/12f76cafcc4edfdc2223468890b24e716f8be14c/.ci-run.json) | PASS da execução: 12 testes / 3 arquivos + piloto 50 mil × 1 Session; não fecha aceite de desempenho. |

As duas omissões da lane security são os testes de backend indisponível/HOLD, em um runner com sandbox ativo. Não foram convertidas em passes. A lane Atlas falha globalmente, apesar dos milhares de casos que passaram e do controle Omni positivo. O controle Omni prova o caminho de spawn observado; não torna verdes testes falhos.

### Baseline e candidato da UI

A baseline usa a dev real `ad1190f33675b7dab05b526c2135263869336ad5`: 4 passaram e 2 atingiram timeout. O candidato R2 passou 6/6 com retries=0. Esses resultados devem permanecer visíveis lado a lado; não há baseline verde a partir da qual calcular uma melhoria global. O tempo de 3,9 min é duração de execução dos testes, não uma medida de latência de troca de tab.

Após R2, constatou-se que a fixture não implementava GET de recovery, agora consumido pela timeline. `4d46eacbb6` adiciona resposta idle conforme o contrato. O benchmark final deve ser repetido com essa fixture válida. Não se muda o resultado histórico da baseline nem o dos seis testes R2.

### Piloto de histórico

Os [registros brutos](evidence/history-pilot.json) pertencem a [history-pilot-r2: 46217375107](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217375107): 50.000 mensagens, uma Session, três amostras warm Core e dez Claude, sob o mesmo harness. Baseline importa os módulos históricos de `7170738e0ac4dc1d43aca87961855e96f5fa4180`.

| Medida do piloto | Baseline | Candidato | Limite da conclusão |
| --- | ---: | ---: | --- |
| Core cold p50 | 432,792 ms | 499,458 ms | +15,4%; uma amostra por variante |
| Core warm p50 | 2,366 ms | 4,301 ms | +81,8%; três amostras, regressão preservada |
| Core warm p95 | 3,419 ms | 5,595 ms | Amostragem pequena |
| Claude already-delivered warm p50 | 7.126,352 ms | 0,156 ms | Seleção de histórico já entregue; sem request ao provider |
| Claude migração de estado legado | não aplicável | 42,184 ms | Custo separado, não ocultado no warm |

Bytes estimados de payload retido não são heap medido. Os contadores de cache/decodificação que não existem no módulo baseline ficam `null`, sem valores estimados inventados. O piloto não substitui as nove dimensões do aceite, nem define SLO, nem demonstra melhoria end-to-end.

## Validade dos recibos de ENG-03, ENG-04 e ENG-14

### Pedido e conclusão do workflow

O produtor [.github/actions/ci-receipt/action.yml](../../../.github/actions/ci-receipt/action.yml) chama [packages/core/src/board/ci-identity.ts](../../../packages/core/src/board/ci-identity.ts) com inputs efetivos, SHA/tree, jobs, run_id e run_attempt. Ele recalcula scopeSha; não aceita o hash alegado pelo chamador sem essa comparação. O artifact inclui requestId/scopeSha/attempt no nome.

O consumidor [packages/core/src/board/ci-workflow.ts](../../../packages/core/src/board/ci-workflow.ts) exige título/nonce exatos e mesmo commit; lê o attempt corrente, todos os jobs retornados e o conjunto de jobs exigidos; recusa lista incompleta/paginada, job ausente/duplicado, artifact expirado ou sem digest, e relê o run antes de concluir. Uma consulta indisponível mantém pending, inclusive para um pass anterior. Capacidade ausente no contrato implica recusa, sem injetar input desconhecido em workflows de consumidores.

**Fronteira confiada:** o consumidor confere metadados do artifact (nome e digest SHA-256) retornados pelo GitHub e persiste sua identidade; ele não baixa nem decodifica seu payload JSON. A validade dos inputs efetivos depende do produtor versionado pelo commit e da capacidade declarada pelo contrato da base. Isso é uma prova do protocolo entre produtor confiado e consumidor, não validação de JSON arbitrário nem atestação independente de um workflow hostil. Download de payload não é apresentado como algo implementado.

Os runs `test-ci` deste ledger não são os recibos `orchestra-ci:...` de Board. São qualificação dos testes e contratos que produzem/consomem esses recibos. Board R2 não executou os testes; portanto ENG-03/04 permanecem abertos.

### Obrigações e escopo

[packages/core/src/board/ci-scope.ts](../../../packages/core/src/board/ci-scope.ts) vincula obrigações à base, árvore, comando e affected set. [packages/core/src/board/ci.ts](../../../packages/core/src/board/ci.ts) exige cada pacote do plano e o workflow contratado, além de recusar pending/error necessário. Uma seleção por arquivos é diagnóstico, não satisfaz a obrigação de um pacote inteiro. Nenhum pacote afetado resulta em `none: no workspace package affected`, explicitamente registrado.

O protocolo permite reuso somente quando sua identidade ainda corresponde. Mesma árvore pode preservar recibo scoped; workflow também exige o commit corrente. Não há autorização para promover um verde parcial a verde integral.

### Estabilidade, cache e promoção

[packages/script/src/test-stability.ts](../../../packages/script/src/test-stability.ts) recalcula contagens do recibo, exige clean para cache/release, identifica run/attempt/shard de origem e verifica inputKey no reuso. Baseline conhecida pode admitir diagnóstico unstable não crítico, com owner/motivo/expiração; isso não transforma unstable em clean e não o torna apto para promoção.

[.github/workflows/release-promote.yml](../../../.github/workflows/release-promote.yml) exige fonte/candidato e produtores correspondentes, scope integral e todos os shards planejados com recibos clean. A validação registra o attempt em cada recibo; o helper de promoção não recebe um attempt global esperado. Não se afirma uma atestação de que todos os shards vieram do mesmo attempt; eventual reexecução parcial exige examinar a proveniência de cada shard.

A baseline de flakes está vazia. Não foram criadas exceções, supressões ou políticas para esconder os fails da campanha. Faltam a execução dos fixtures reais em Board R3 e a qualificação integrada final.

## Aceites, implementação e gaps por proposta

### ENG-01: Atlas: tornar recuperável a publicação de conhecimento

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Interromper o processo em cada fronteira: CAS, projeção, blob, log e confirmação de exportação.
2. **A2.** Após restart, cada operação concluída deve ser recuperável em um clone limpo; nenhum arquivo parcial pode ser aceito só porque existe.
3. **A3.** Retry exato não duplica fatos ou decisões e mantém ator/proveniência originais.
4. **A4.** Falhas de disco devem produzir resultado explícito; a recuperação não pode fabricar um aceite que nunca existiu.

**Implementação inspecionada.** A projeção grava a intenção de publicação na mesma geração. A drenagem valida/repara blobs portáteis, registra o evento com identidade e proveniência estáveis e confirma a exportação em uma geração posterior. Falhas ficam pendentes; startup e operações de exportação podem retomar a drenagem.

Fontes: [modules/atlas/packages/adapter-io/src/knowledge-publication.ts](../../../modules/atlas/packages/adapter-io/src/knowledge-publication.ts); [modules/atlas/packages/adapter-io/src/knowledge-log.ts](../../../modules/atlas/packages/adapter-io/src/knowledge-log.ts); [modules/atlas/packages/adapter-io/src/store.ts](../../../modules/atlas/packages/adapter-io/src/store.ts); [modules/atlas/packages/adapter-io/src/compose.ts](../../../modules/atlas/packages/adapter-io/src/compose.ts).

Testes relevantes: [modules/atlas/packages/adapter-io/test/knowledge-publication.test.ts](../../../modules/atlas/packages/adapter-io/test/knowledge-publication.test.ts); [modules/atlas/packages/e2e-blackbox/test/knowledge-publication-crash.test.ts](../../../modules/atlas/packages/e2e-blackbox/test/knowledge-publication-crash.test.ts).

**Evidência executada.** Os testes de publicação/recovery passaram dentro de [atlas-quality-r1: 46216432993](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216432993); a lane global falhou em outros quatro asserts e em id-integrity. [atlas-generated-r1: 46216437409](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216437409) comprova geração da boundary. O crash harness Linux usa SIGKILL nos pontos cas, committed, blob, log e acknowledged, depois reabre o store e verifica replay em clone.

**Situação e limites.** ABERTO para qualificação integrada Atlas. As correções das expectativas devem comprovar as duas gerações legítimas (projeção e ack), mantendo recusa sem escrita; não basta aceitar um contador maior. Mixed writers de versões antigas sem outbox não estão suportados. SIGKILL não prova resistência a perda de energia nem filesystem distribuído.

### ENG-02: Atlas: impedir regressão durante replay concorrente

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Interleaving determinístico A-planeja/B-confirma/A-confirma preserva a linha de B ou produz conflito explícito.
2. **A2.** Cobrir também conflito que obriga o sidecar a repetir o callback e sucessor cuja linha ainda não está no log.
3. **A3.** Replays idempotentes e recuperação em clone limpo continuam funcionando.
4. **A4.** Não basta mover knowledgeRegresses para dentro do callback se o histórico usado continuar desatualizado.

**Implementação inspecionada.** O replay retém a identidade observada da projeção e do staging e a compara novamente dentro de cada callback de commit/CAS. Uma sucessora ou staging concorrente é preservado; o planejamento antigo não pode sobrescrevê-lo. O fix de staging está integrado em 417590d1c6.

Fontes: [modules/atlas/packages/adapter-io/src/knowledge-replay.ts](../../../modules/atlas/packages/adapter-io/src/knowledge-replay.ts); [modules/atlas/packages/adapter-io/src/sidecar-commit.ts](../../../modules/atlas/packages/adapter-io/src/sidecar-commit.ts).

Testes relevantes: [modules/atlas/packages/adapter-io/test/knowledge-log.test.ts](../../../modules/atlas/packages/adapter-io/test/knowledge-log.test.ts).

**Evidência executada.** Os casos de interleaving determinístico e retry de CAS passaram dentro de [atlas-quality-r1: 46216432993](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216432993), incluindo staging preexistente/vazio, chaves não relacionadas e idempotência. O resultado global permanece FAIL.

**Situação e limites.** ABERTO até a lane Atlas completa passar sobre o candidato final. O mecanismo continua entre processos por gerações/CAS; não depende de um mutex apenas em memória.

### ENG-03: CI: identificar o pedido, o run e o escopo de cada verificação

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Run parcial anterior nunca satisfaz pedido integral.
2. **A2.** Dois pedidos simultâneos no mesmo SHA não trocam recibos.
3. **A3.** Atraso de listagem mantém pending; cancelamento e retry seguem o attempt correto.
4. **A4.** Matriz incompleta ou input divergente é recusado.

**Implementação inspecionada.** Cada pedido tem CheckID e scopeSha calculado sobre workflow, source, tree, nome do input, inputs semânticos ordenados e conjunto de jobs. O consumidor vincula run_id/attempt ao título exato, confere jobs e artifact de conclusão e revalida runs que já tinham passado. Contrato sem capacidade declarada não recebe input de nonce desconhecido.

Fontes: [packages/core/src/board/ci-identity.ts](../../../packages/core/src/board/ci-identity.ts); [packages/core/src/board/ci-workflow.ts](../../../packages/core/src/board/ci-workflow.ts); [.github/actions/ci-receipt/action.yml](../../../.github/actions/ci-receipt/action.yml); [.github/workflows/typecheck.yml](../../../.github/workflows/typecheck.yml); [.orchestra/ci.json](../../../.orchestra/ci.json).

Testes relevantes: [packages/core/test/board-ci.test.ts](../../../packages/core/test/board-ci.test.ts); [packages/core/test/board-queue.test.ts](../../../packages/core/test/board-queue.test.ts).

**Evidência executada.** Os cenários escritos cobrem run parcial anterior, pedidos diferentes no mesmo SHA, inputs/jobs divergentes, atraso de listagem, attempt posterior, jobs ausentes e artifact expirado/sem digest. [board-r2: 46217359305](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217359305) parou antes de executar esses testes por erro de tipos CLI; os passes de Script não os substituem.

**Situação e limites.** ABERTO até Board R3. Não há neste corte uma demonstração de dispatch real do protocolo Board no GitHub; os testes do consumidor controlam respostas GitHub e exercitam Board/DB de verdade. A seção de validade de recibos abaixo define a fronteira confiada do artifact.

### ENG-04: CI: fazer scoped-green provar o escopo necessário

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Mudança em dois pacotes possui obrigações explícitas para ambos; teste não relacionado não as satisfaz.
2. **A2.** Error, pending e ausência de recibo de obrigação necessária impedem verde.
3. **A3.** Mudança de árvore invalida recibos anteriores; docs-only mantém o none explícito.
4. **A4.** Não disparar a suite completa por unidade de trabalho para resolver esse contrato.

**Implementação inspecionada.** O plano deriva o affected set da árvore exata e da base do contrato. planSha vincula base, árvore, comando e obrigações. Cada pacote necessário precisa de recibo próprio. Seleção não relacionada é recusada; seleção de arquivos é diagnóstica e não prova a obrigação integral do pacote. Docs-only grava explicitamente none.

Fontes: [packages/core/src/board/ci-scope.ts](../../../packages/core/src/board/ci-scope.ts); [packages/core/src/board/ci.ts](../../../packages/core/src/board/ci.ts); [packages/core/src/board/queue.ts](../../../packages/core/src/board/queue.ts).

Testes relevantes: [packages/core/test/board-ci.test.ts](../../../packages/core/test/board-ci.test.ts); [packages/core/test/board-queue.test.ts](../../../packages/core/test/board-queue.test.ts).

**Evidência executada.** Os testes escritos alteram Core e Server, recusam pacote alheio, exigem ambos os recibos, verificam mudança de árvore e none. [board-r2: 46217359305](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217359305) não chegou a Run tests.

**Situação e limites.** ABERTO até Board R3. Error/pending de recibo necessário impedem scoped-green. O estado derivado não autoriza substituir a suite por épico ou o conveyor de merge por uma seleção focal.

### ENG-05: Maestro: reservar limites antes de executar ferramentas

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Cem chamadas concorrentes com saldo dez permitem no máximo dez entradas na ferramenta.
2. **A2.** Cancelamento não vaza reservas; reset não recebe incrementos atrasados de geração anterior.
3. **A3.** Duas escritas não consomem a mesma leitura se o contrato exige uma nova leitura após cada mutação.
4. **A4.** O lock não permanece retido durante I/O de longa duração.

**Implementação inspecionada.** O conductor reserva orçamento antes de entrar na ferramenta, libera reserva em erro/cancelamento segundo a geração e consome o stamp de leitura do board atomicamente. A reserva não mantém um lock durante I/O de ferramenta.

Fontes: [modules/maestro/coordination/src/v2/conductor.ts](../../../modules/maestro/coordination/src/v2/conductor.ts).

Testes relevantes: [modules/maestro/coordination/test/v2-conductor.test.ts](../../../modules/maestro/coordination/test/v2-conductor.test.ts); [modules/maestro/coordination/test/v2-conductor-concurrency.test.ts](../../../modules/maestro/coordination/test/v2-conductor-concurrency.test.ts).

**Evidência executada.** [maestro-r1: 46216426182](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216426182): 12/12 e typecheck. Inclui 100 leituras concorrentes com saldo 10, cancelamento, conclusão tardia de geração anterior, duas escritas sobre o mesmo stamp e leitura que cruza uma mutação.

**Situação e limites.** Aceites funcionais cobertos pela seleção observada. Mantém pendente a regressão da árvore final e a suite por épico; não é evidência de budgets de todos os subsistemas.

### ENG-06: Engines: aplicar o turno terminal também aos built-ins Claude

Prioridade original: **P1**.

**Aceite original**

1. **A1.** steps:1 impede side effects nas duas rotas e deixa a resposta final textual funcionar.
2. **A2.** MCP e built-ins respeitam a mesma condição terminal sem cobrar uma operação duas vezes.
3. **A3.** O resultado do limite é registrado duravelmente; novos steers reiniciam somente o orçamento previsto.
4. **A4.** Scope, permissions e sandbox mantêm os bloqueios já existentes.

**Implementação inspecionada.** A autoridade terminal/no-tools chega ao ExecutionHost, a execute e authorize, incluindo built-ins Claude. A continuação de uma revisão mantém essa autoridade ao atravessar compaction. Uma nova entrada não é promovida implicitamente para o turno terminal de resumo.

Fontes: [packages/core/src/session/runner/llm.ts](../../../packages/core/src/session/runner/llm.ts); [modules/engine-adapters/claude-code/src/v2/host.ts](../../../modules/engine-adapters/claude-code/src/v2/host.ts).

Testes relevantes: [modules/engine-adapters/claude-code/test/v2-host-gate.test.ts](../../../modules/engine-adapters/claude-code/test/v2-host-gate.test.ts); [modules/engine-adapters/claude-code/test/v2-host-scope.test.ts](../../../modules/engine-adapters/claude-code/test/v2-host-scope.test.ts); [packages/core/test/session-runner-execution-host.test.ts](../../../packages/core/test/session-runner-execution-host.test.ts); [packages/core/test/session-runner-recovery.test.ts](../../../packages/core/test/session-runner-recovery.test.ts).

**Evidência executada.** [claude-r2: 46217362497](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217362497) passou 49/49; [recovery-r2: 46217352529](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217352529) passou 55/55. Os testes exercitam bloqueio de ferramentas, autorização canônica, ferramentas MCP, texto final e resumo terminal de recovery.

**Situação e limites.** Cobertura funcional focal observada. steps continua significando provider-turn; não foi redefinido como número de ciclos internos do SDK. Permissions/scope/sandbox permanecem contratos independentes. Regressão integrada final pendente.

### ENG-07: Rede: isolar o transporte protegido e unificar a defesa de downloads

Prioridade original: **P1 condicional**.

**Aceite original**

1. **A1.** Com um fetch protegido parado, provider e subprocesso concorrentes continuam usando o proxy original; o ambiente pai não muda.
2. **A2.** DNS mudando entre verificação e conexão nunca faz um redirect público chegar ao sentinel interno.
3. **A3.** Cobrir cadeias de redirects, A/AAAA mistos, cancelamento e conexão por IP literal.
4. **A4.** Downloads HTTPS normais e catálogos locais concedidos explicitamente continuam funcionando.

**Implementação inspecionada.** O transporte usa configuração própria, dial no endereço aprovado e hostname original para Host/SNI/TLS, sem modificar process.env. Discovery usa o mesmo transporte protegido; catálogos locais concedidos mantêm sua semântica. Importação do transporte direto também é qualificada no bundle Bun.

Fontes: [packages/core/src/effect/http-guarded-client.ts](../../../packages/core/src/effect/http-guarded-client.ts); [packages/core/src/skill/discovery.ts](../../../packages/core/src/skill/discovery.ts).

Testes relevantes: [packages/core/test/http-guarded-client.test.ts](../../../packages/core/test/http-guarded-client.test.ts); [packages/core/test/guarded-network-isolation.test.ts](../../../packages/core/test/guarded-network-isolation.test.ts); [packages/core/test/guarded-network-bundle.test.ts](../../../packages/core/test/guarded-network-bundle.test.ts); [packages/core/test/skill-discovery.test.ts](../../../packages/core/test/skill-discovery.test.ts).

**Evidência executada.** [security-r2: 46217355616](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217355616): 91 pass, 2 skip e typecheck Core. Inclui dial pinning, redirect privado recusado, IPv4/IPv6/mapeados, cancelamento, IP literal, TLS com CA fixture, rejeição de hostname incorreto e bundle real. A1 tinha uma lacuna específica: o filho concorrente durante a pausa não era observado. O teste foi ampliado no commit 40fb1002d1 com ChildProcess/AppProcess e expectSpawn, sem mudar produção.

**Situação e limites.** ABERTO para a prova nova de A1 e requalificação final. Security R2 não prova o teste acrescentado depois. O filho lê apenas o subconjunto de proxy do pai durante a pausa e faz request pelo proxy local; demais variáveis do runner não entram no diagnóstico.

### ENG-08: Release: congelar todos os insumos e validar cache quente/frio

Prioridade original: **P1/P2**.

**Aceite original**

1. **A1.** Cache quente e frio recusam manifest incoerente antes de testes/build; CI não modifica lockfiles.
2. **A2.** Mudança no script de pós-instalação invalida a instalação que depende dele.
3. **A3.** Todos os targets reportam o mesmo modelsSnapshotSha256; alterar o endpoint durante a matriz não muda o candidato.
4. **A4.** Rebuild usa o snapshot retido e recusa insumo ausente/invalidado; o cache continua reutilizável quando sua identidade corresponde.

**Implementação inspecionada.** A instalação valida manifests/lock também no cache hit, exige frozen nas lanes comuns e considera arquivos de instalação na identidade do cache. Release retém um snapshot de models.dev e seu manifest/digest, que CLI/Desktop consomem sem fallback de rede. A promoção valida bytes e proveniência.

Fontes: [.github/actions/setup-bun/action.yml](../../../.github/actions/setup-bun/action.yml); [packages/script/src/ci-install-inputs.ts](../../../packages/script/src/ci-install-inputs.ts); [packages/script/src/models-snapshot.ts](../../../packages/script/src/models-snapshot.ts); [.github/workflows/release-cli.yml](../../../.github/workflows/release-cli.yml); [.github/workflows/release-desktop.yml](../../../.github/workflows/release-desktop.yml); [.github/workflows/release-promote.yml](../../../.github/workflows/release-promote.yml).

Testes relevantes: [packages/core/test/setup-bun-cache.test.ts](../../../packages/core/test/setup-bun-cache.test.ts); [packages/core/test/release-models-snapshot.test.ts](../../../packages/core/test/release-models-snapshot.test.ts); [packages/script/test/ci-install-inputs.test.ts](../../../packages/script/test/ci-install-inputs.test.ts); [packages/script/test/models-snapshot.test.ts](../../../packages/script/test/models-snapshot.test.ts); [packages/script/test/release-artifact-identity.test.ts](../../../packages/script/test/release-artifact-identity.test.ts).

**Evidência executada.** [script-r1: 46216418780](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216418780): 32/32 e typecheck para helpers. Os testes reais das ações warm/cold e da geração com endpoint indisponível pertencem a [board-r2: 46217359305](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217359305), que parou antes deles. f106333fe6 fortalece frozen real e gates fail-fast; 25e0c5ef75 corrige os tipos consumidos pela CLI, ambos exigindo a nova qualificação correspondente.

**Situação e limites.** ABERTO. Ainda não há prova desta campanha de matriz release CLI/Desktop completa com o mesmo digest, rebuild retido e promoção dry-run. Nenhuma publicação de release foi executada para produzir este ledger. Geração que explicitamente produz e retém uma mudança de lock não é evidência de instalação frozen do candidato.

### ENG-09: Providers: respeitar Retry-After e coordenar a admissão

Prioridade original: **P1 para operação contínua**.

**Aceite original**

1. **A1.** Retry-After de sessenta segundos não produz request antes da janela; cancelamento interrompe a espera.
2. **A2.** Cem Sessions sob limite oito não excedem oito requests ativos naquela credencial.
3. **A3.** Uma Session ruidosa não monopoliza a fila; filas cheias recusam ou adiam de maneira visível.
4. **A4.** Métricas distinguem espera por rate limit, espera por capacidade e erro do provider.

**Implementação inspecionada.** Retry-After explícito não é reduzido pelo teto do backoff; cancelamento interrompe a espera e o retry termina antes de iniciar o stream. A admissão compartilha quota por provider/credencial, normaliza assinatura AWS e HTTP/WebSocket, limita fila total e por caller e alterna callers. O runner vincula caller à Session.

Fontes: [packages/llm/src/route/executor.ts](../../../packages/llm/src/route/executor.ts); [packages/llm/src/route/admission.ts](../../../packages/llm/src/route/admission.ts); [packages/core/src/session/runner/llm.ts](../../../packages/core/src/session/runner/llm.ts).

Testes relevantes: [packages/llm/test/executor.test.ts](../../../packages/llm/test/executor.test.ts); [packages/llm/test/admission.test.ts](../../../packages/llm/test/admission.test.ts).

**Evidência executada.** [llm-r2: 46217365251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217365251): 21/21. Inclui janela de 60 s com relógio de teste, 100 streams/limite 8, cancelamento, fila cheia visível, credenciais separadas e caller ruidoso. O fix 584e73b2ff publica a próxima posição antes de despertar um waiter reentrante.

**Situação e limites.** ABERTO em A4: counts expõe active/queued/buckets e os erros distinguem rate limit/admission/provider, mas não foi encontrada instrumentação de métricas das esperas por rate-limit e capacidade. Não registrar esse aceite como atendido com base apenas em 21 testes verdes. O scheduler é local ao serviço/processo, não uma quota distribuída entre instalações.

### ENG-10: Runtime: recuperação explícita depois de crash

Prioridade original: **P1 antes de autonomia 24/7**.

**Aceite original**

1. **A1.** Kill/restart após admissão, promoção, início de efeito externo, efeito concluído e recibo persistido.
2. **A2.** Nenhuma entrada admitida desaparece; nenhum efeito confirmado é duplicado.
3. **A3.** Operação incerta permanece visível até resolução e não é repetida cegamente.
4. **A4.** Retomada continua funcionando com as proteções de orçamento, de engine e de credencial.

**Implementação inspecionada.** Admissão, tentativa, despacho, resultados de ferramentas e resolução possuem estado durável. Um fence SQLite separado protege a execução por owner. Entradas seguras podem retomar; tentativa despachada sem fechamento e efeitos incertos ficam held. A UI mostra a pendência e exige nota e evidência manual para cada recibo sem fonte; stop e summarize não repetem ferramentas.

Fontes: [packages/core/src/session/recovery.ts](../../../packages/core/src/session/recovery.ts); [packages/core/src/session/recovery-control.ts](../../../packages/core/src/session/recovery-control.ts); [packages/core/src/session/execution/fence.ts](../../../packages/core/src/session/execution/fence.ts); [packages/app-shell/src/context/execution-recovery.ts](../../../packages/app-shell/src/context/execution-recovery.ts); [packages/app-shell/src/pages/session/timeline/execution-recovery-notice.tsx](../../../packages/app-shell/src/pages/session/timeline/execution-recovery-notice.tsx); [docs/specs/v2/session-recovery.md](../../../docs/specs/v2/session-recovery.md); [docs/guides/session-recovery.md](../../../docs/guides/session-recovery.md).

Testes relevantes: [packages/core/test/session-recovery.test.ts](../../../packages/core/test/session-recovery.test.ts); [packages/core/test/session-recovery-crash.test.ts](../../../packages/core/test/session-recovery-crash.test.ts); [packages/core/test/session-runner-recovery.test.ts](../../../packages/core/test/session-runner-recovery.test.ts); [packages/app-shell/test-browser/execution-recovery.test.ts](../../../packages/app-shell/test-browser/execution-recovery.test.ts).

**Evidência executada.** [recovery-r2: 46217352529](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217352529) cobre kill/restart em admissão, preparação, despacho, efeito externo e settlement, mais owner pausado/crash no mesmo inode; [frontend-r2: 46217368146](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217368146) cobre formulário real EN/pt-BR, erros/retry, Session/server/epoch, POST incerto, evidência unknown e ack da tentativa exata.

**Situação e limites.** Cobertura focal de runtime e UI observada; fixes posteriores de refresh/status, aria-label e fixtures exigem sua requalificação. Limites: single-process por store, :memory: privado; named/shared memory, hardlinks e identidade de store desconhecida recusados. Não promete exactly-once de serviços externos nem recuperação distribuída.

### ENG-11: Histórico: entregar deltas ao engine e dimensionar o cache por custo

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Medir 1 mil, 10 mil e 50 mil mensagens, alternando 1, 8 e 40 Sessions.
2. **A2.** Registrar p50/p95, bytes decodificados e RSS; o custo incremental deve acompanhar principalmente o delta.
3. **A3.** Cobrir retry, steer consumido, compaction e falha de billing sem duplicação de entrega.
4. **A4.** Definir SLO a partir do baseline e do orçamento de produto, não de um número inventado nesta auditoria.

**Implementação inspecionada.** Claude seleciona e confirma deltas por identidade durável, com migração do estado legado e exceções para mensagens fora de ordem. O leitor Core retém prefixos e limita cache por custo estimado. Harnesses registram fonte, árvore, blob e harness para comparar os módulos sob o mesmo runtime.

Fontes: [packages/core/src/session/history.ts](../../../packages/core/src/session/history.ts); [modules/engine-adapters/claude-code/src/v2/delivery.ts](../../../modules/engine-adapters/claude-code/src/v2/delivery.ts); [modules/engine-adapters/claude-code/src/v2/host.ts](../../../modules/engine-adapters/claude-code/src/v2/host.ts); [packages/core/script/benchmark-session-history.ts](../../../packages/core/script/benchmark-session-history.ts); [modules/engine-adapters/claude-code/script/benchmark-delivery.ts](../../../modules/engine-adapters/claude-code/script/benchmark-delivery.ts); [docs/specs/v2/session-history-benchmarks.md](../../../docs/specs/v2/session-history-benchmarks.md).

Testes relevantes: [packages/core/test/session-history.test.ts](../../../packages/core/test/session-history.test.ts); [packages/core/test/session-runner-cache.test.ts](../../../packages/core/test/session-runner-cache.test.ts); [modules/engine-adapters/claude-code/test/v2-delivery.test.ts](../../../modules/engine-adapters/claude-code/test/v2-delivery.test.ts).

**Evidência executada.** [history-pilot-r2: 46217375107](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217375107) passa 12 testes e o piloto 50 mil × 1; [claude-r2: 46217362497](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217362497) inclui delivery/retry/steer/compaction/billing. Os quatro registros brutos do piloto estão em evidence/history-pilot.json, preservando também a regressão do leitor Core.

**Situação e limites.** ABERTO: faltam as nove dimensões 1k/10k/50k × 1/8/40, comparação completa p50/p95/RSS/decodificação e decisão de SLO baseada nos dados e orçamento de produto. O piloto não autoriza alegar melhoria universal, menor heap ou melhora de latência de provider/end-to-end.

### ENG-12: Ferramentas: ambiente mínimo e concessões explícitas de segredos

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Sentinels em URLs de banco e nomes não convencionais não chegam à ferramenta por padrão.
2. **A2.** Um grant injeta apenas a variável prevista e com escopo definido.
3. **A3.** Toolchains suportadas continuam funcionando; o processo pai e os adapters de provider não mudam.
4. **A4.** Valores secretos não aparecem em diagnósticos de concessão/recusa.

**Implementação inspecionada.** Ferramentas recebem um ambiente mínimo de toolchain e grants de nomes exatos no perfil do host. URLs de banco e nomes não convencionais não são herdados por padrão; preload e injeção de código no launcher permanecem recusados. Diagnósticos de concessão/omissão contêm nomes, não valores.

Fontes: [packages/core/src/tool-environment.ts](../../../packages/core/src/tool-environment.ts); [packages/core/src/tool-safety-sandbox.ts](../../../packages/core/src/tool-safety-sandbox.ts); [packages/core/src/tool-safety-profile.ts](../../../packages/core/src/tool-safety-profile.ts).

Testes relevantes: [packages/core/test/tool-environment.test.ts](../../../packages/core/test/tool-environment.test.ts); [packages/core/test/tool-safety-sandbox.test.ts](../../../packages/core/test/tool-safety-sandbox.test.ts); [packages/core/test/tool-safety-sandbox-repairs.test.ts](../../../packages/core/test/tool-safety-sandbox-repairs.test.ts).

**Evidência executada.** [security-r2: 46217355616](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217355616) passa os sentinels e filhos reais via Omni, incluindo grant DATABASE_URL e recusa de CONNSTR não concedido. A seleção registra 2 skips de caminhos de sandbox indisponível que não se aplicam ao runner Linux com sandbox ativo.

**Situação e limites.** Cobertura focal Linux observada. Não extrapolar para todas as plataformas/toolchains sem a suite integrada; o perfil de ferramenta não altera autenticação dos adapters de provider.

### ENG-13: Daemon: criar a credencial uma única vez

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Vinte starts concorrentes em diretório vazio convergem na mesma credencial.
2. **A2.** O serviço considerado saudável usa a credencial que clientes leem; modo do arquivo permanece 0600.
3. **A3.** Erro de permissão não gera substituição silenciosa.
4. **A4.** Restart normal reutiliza a credencial; rotação exige transição coordenada.

**Implementação inspecionada.** Obter/criar usa publicação exclusiva de bytes completos e relê o vencedor; só NotFound significa ausência. Rotação verifica listener/registro e retém a credencial quando não confirma a parada. O mutex novo mantém SQLite BEGIN EXCLUSIVE em inode estável, sem TTL. Espera de 30 s é cancelável e produz erro fixo; lease do listener respeita LIFO.

Fontes: [apps/cli/src/services/daemon.ts](../../../apps/cli/src/services/daemon.ts); [apps/cli/src/commands/handlers/serve.ts](../../../apps/cli/src/commands/handlers/serve.ts); [packages/core/src/util/flock.ts](../../../packages/core/src/util/flock.ts); [docs/guides/credentials.md](../../../docs/guides/credentials.md).

Testes relevantes: [apps/cli/test/daemon-password.test.ts](../../../apps/cli/test/daemon-password.test.ts); [apps/cli/test/daemon-port.test.ts](../../../apps/cli/test/daemon-port.test.ts); [packages/core/test/util/flock.test.ts](../../../packages/core/test/util/flock.test.ts).

**Evidência executada.** O teste CLI contém 20 inicializadores concorrentes, bytes completos/modo 0600, leitura com erro, listener real e startup/rotação coordenados. Os testes novos de Flock cobrem concorrência entre processos, SIGSTOP, timestamps antigos, SIGKILL no mesmo inode, cancelamento e erro não-busy. O commit 9a9c745d foi integrado como fa00bd6229 e recebeu duas revisões estáticas sem blocker.

**Situação e limites.** ABERTO até executar Flock/daemon em R3. Revisão estática e parsing sintático não são PASS de runtime. Os 20 inicializadores do teste são chamadas concorrentes da API; não se deve descrevê-los como 20 processos CLI completos. A prova entre processos é separada, no Flock.

### ENG-14: Qualidade: distinguir passe limpo de passe após retry

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Teste que falha e depois passa recebe estado unstable e não produz cache de passe limpo.
2. **A2.** Reuso aponta ao run original e à sua qualidade.
3. **A3.** Release distingue regressão nova de baseline explícita e expirada.
4. **A4.** A política preserva testes focados por unidade e suite ampla por épico.

**Implementação inspecionada.** O reporter registra testes, skipped, tentativas, flaky e qualidade clean/unstable/failed. Falha seguida de skip no retry também permanece instável. Cache aceita apenas recibo clean com inputKey/shard válidos, guardando origem; baseline requer owner/motivo/expiração de até 14 dias, e flakes críticas não são admitidas. A baseline atual está vazia.

Fontes: [packages/script/src/test-stability.ts](../../../packages/script/src/test-stability.ts); [packages/app-shell/e2e/utils/flaky-reporter.ts](../../../packages/app-shell/e2e/utils/flaky-reporter.ts); [packages/app-shell/e2e/flaky-baseline.json](../../../packages/app-shell/e2e/flaky-baseline.json); [.github/actions/previous-pass/action.yml](../../../.github/actions/previous-pass/action.yml); [.github/workflows/test.yml](../../../.github/workflows/test.yml); [.github/workflows/release-promote.yml](../../../.github/workflows/release-promote.yml).

Testes relevantes: [packages/script/test/test-stability.test.ts](../../../packages/script/test/test-stability.test.ts); [packages/core/test/e2e-stability-reporter.test.ts](../../../packages/core/test/e2e-stability-reporter.test.ts); [packages/core/test/release-promotion.test.ts](../../../packages/core/test/release-promotion.test.ts).

**Evidência executada.** [script-r1: 46216418780](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216418780) passa os helpers, incluindo resultado unstable, baseline expirada, cache incorreto e origem de reuso. Os fixtures do reporter real/promoção não foram executados em [board-r2: 46217359305](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217359305). UI 6/6 com retries=0 é evidência da seleção de benchmark, não de toda a política de cache/release.

**Situação e limites.** ABERTO até Board R3 e qualificação integrada da política. Não confundir sucesso do workflow com clean de todos os testes. Baseline não autoriza promoção de unstable: requireStableQualification exige recibos clean para todos os shards planejados.

### ENG-15: Frontend: preservar IDs canônicos entre snapshot e stream

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Snapshot A seguido apenas de eventos B termina exatamente em A+B.
2. **A2.** Snapshot A+B seguido de ended(B) preserva A e atualiza somente B.
3. **A3.** Repetir para reasoning, conexão nova no meio de execução e gap contendo uma parte inteira.
4. **A4.** Snapshot HTTP pendente com stream concorrente mantém os fences que impedem aplicar resposta antiga.

**Implementação inspecionada.** textID e reasoningID permanecem no estado fonte do adaptador/reducer, incluindo inserção, delta e ended; IDs de apresentação são derivados separadamente. Snapshot/stream concorrentes preservam fences de geração e ownership.

Fontes: [packages/app-shell/src/context/server-event-native.ts](../../../packages/app-shell/src/context/server-event-native.ts); [packages/app-shell/src/context/server-session-v2-reducer.ts](../../../packages/app-shell/src/context/server-session-v2-reducer.ts); [packages/app-shell/src/utils/session-message.ts](../../../packages/app-shell/src/utils/session-message.ts).

Testes relevantes: [packages/app-shell/src/context/server-session-canonical.test.ts](../../../packages/app-shell/src/context/server-session-canonical.test.ts); [packages/app-shell/src/context/server-session-v2-reducer.test.ts](../../../packages/app-shell/src/context/server-session-v2-reducer.test.ts); [packages/app-shell/test-browser/timeline-projection-streaming.test.ts](../../../packages/app-shell/test-browser/timeline-projection-streaming.test.ts).

**Evidência executada.** [frontend-r2: 46217368146](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217368146): 100 testes passam, incluindo texto/reasoning, A+B, ended de B, stream com snapshot pendente e projeção visível. [ui-after-r2: 46217371855](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217371855) passa os 6 cenários de troca de tabs em build prod.

**Situação e limites.** Cobertura funcional focal observada. A baseline de UI permanece 4/6 e não sustenta percentual de melhoria; repetir o benchmark com a fixture GET recovery válida e consolidar a árvore final.

### ENG-16: Frontend: manter pendência de resync até o histórico convergir

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Perder evento terminal e falhar todas as tentativas HTTP iniciais; manter SSE conectado e mesma sessão selecionada.
2. **A2.** Depois da recuperação do endpoint, convergir sem navegar nem exigir outra desconexão.
3. **A3.** Enquanto não convergir, informar que o histórico não foi reconciliado.
4. **A4.** Sessões removidas e respostas de geração antiga continuam descartadas.

**Implementação inspecionada.** A pendência de resync é mantida por Session/geração e só termina após aplicação do snapshot correspondente. Fila limitada/backoff, fences de cancelamento e retry explícito evitam depender de outra navegação ou reconexão. O aviso informa histórico ainda não reconciliado.

Fontes: [packages/app-shell/src/context/server-session.ts](../../../packages/app-shell/src/context/server-session.ts); [packages/app-shell/src/context/server-resync.ts](../../../packages/app-shell/src/context/server-resync.ts); [packages/app-shell/src/pages/session/timeline/history-recovery-notice.tsx](../../../packages/app-shell/src/pages/session/timeline/history-recovery-notice.tsx).

Testes relevantes: [packages/app-shell/src/context/server-session-reconnect.test.ts](../../../packages/app-shell/src/context/server-session-reconnect.test.ts); [packages/app-shell/src/context/server-session-incremental.test.ts](../../../packages/app-shell/src/context/server-session-incremental.test.ts); [packages/app-shell/test-browser/session-history-recovery.test.ts](../../../packages/app-shell/test-browser/session-history-recovery.test.ts).

**Evidência executada.** [frontend-r2: 46217368146](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217368146) inclui falha inicial, recuperação do endpoint com SSE e seleção preservados, remoção de Session e resposta antiga descartada. O browser test valida a mensagem fonte pelo schema canônico e a projeção visível; não introduz um decoder JSON inventado a partir da impressão do proxy Solid.

**Situação e limites.** Cobertura funcional focal observada. Mantém pendente a regressão integrada final; o aviso de histórico e a revisão de execução incerta são estados diferentes e ambos precisam de cobertura.

## Pendências para encerramento

1. **Atlas ENG-01/02:** qualificar a correção integrada das quatro expectativas de geração e a restauração da closure dos 25 links históricos; repetir Atlas quality completo. Nenhum fail é dispensado pela grande contagem de passes.
2. **Board/CI ENG-03/04/08/14:** repetir a lane após o fix de declarações consumidas pela CLI; obter execução real de Board, warm/cold frozen, geração retida, reporter e promoção. Conservar source/tree, request, attempt, jobs e artifacts.
3. **ENG-07 A1:** executar o teste do filho concorrente acrescentado depois de security R2.
4. **ENG-09 A4:** implementar e qualificar métricas que distingam as duas causas de espera e erro do provider, ou registrar explicitamente uma decisão de escopo; contadores de filas sozinhos não fecham esse aceite.
5. **ENG-11:** executar a matriz completa com plano de amostragem comum; publicar todos os dados, inclusive regressões, e definir o SLO a partir de baseline/orçamento do produto. O piloto continua sendo piloto.
6. **ENG-13:** executar Flock/daemon com o mutex de SO, incluindo o caso de owner pausado e morte do processo; preservar o teste legado de Flock.acquire.
7. **Frontend/recovery:** qualificar fixes posteriores a R2 e repetir o benchmark de produção com a fixture GET recovery válida.
8. **Épico:** executar os gates requeridos sobre a árvore integrada, a suite ampla uma vez para o épico e o fluxo de merge previsto pelo repositório. Conclusão de CI, árvore final, PR e merge ainda não estão registrados neste corte.
9. **Release:** evidência focal desta campanha não autoriza publicar. Matriz/candidato/validação/promoção precisam de seus próprios recibos quando executados.

## Atualização deste ledger

Acrescentar cada rodada com seu próprio snapshot e request imutáveis. Não substituir o FAIL histórico por uma descrição do código corrigido; registrar o novo PASS ao lado da falha superada. Separar as identidades de source, snapshot e árvore final, e não estender o alcance de um recibo a arquivos alterados depois dele. Atualizar o estado de cada aceite somente com evidência correspondente ou uma decisão explícita de escopo.
