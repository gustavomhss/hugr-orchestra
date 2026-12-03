# Atlas R34 — composição qualificada, desempenho aberto

Esta continuação compõe a integração Atlas R33 com o avanço real de dev e qualifica as interações afetadas. **Não concede aceite integral, certificação de desempenho, encerramento dos sete resíduos ou deploy.** O próximo objetivo é o primeiro mapa, ainda acima da meta na população R33.

## Identidade da composição

| Referência | Identidade |
| --- | --- |
| Fonte R34 qualificada | [1dd9750e2698020ba2c7b4c49f14a02303f8d4a0](https://github.com/gustavomhss/hugr-orchestra/commit/1dd9750e2698020ba2c7b4c49f14a02303f8d4a0) |
| Branch isolada | `atlas-integration-r34` |
| Árvore | `d9c777d6563917c870307b7b593bd1021d4a4b95` |
| Pai Atlas | `57a18d59fdee108850c6b80fa0ed8a51e7c8072d` |
| Pai dev | `528d34c0873a1286f9d7b18ca2bebe6dd16982bb` |
| Merge sintético GitHub de árvore idêntica | `18d0540e99dd787f99d3adc2ee3fd71cb9cf23a9` |
| Base anterior | `0802dd57fc8fa8d1cb087591f833c24be07bc5e9` |

A leitura direta de dev/refs identificou um avanço de **15 commits e 148 caminhos**, embora o campo base_sha da PR ainda apontasse para a base anterior. Os pais e árvores acima fixam a composição real. Essa composição não é merge no destino dev.

## Revisão independente dos 148 caminhos

[integration-review.json](integration-review.json) registra a inspeção estática anterior à execução dos gates: histórico, fontes, todos os blobs, modos, delta independente e interpretação dos critérios. Resultado: **NO_CONCRETE_MERGE_COMPOSITION_DEFECT_FOUND**.

São exatamente **148 alterações entre R33 e a composição**, sem caminhos extras ou ausentes. **146** recebem os blobs exatos do dev; somente dois arquivos exigem composição dos dois lados:

| Arquivo | R33 → composição |
| --- | --- |
| `packages/core/package.json` | Uma linha do pin de Lean 0.6.0. O export `./atlas-query` permanece preservado. |
| `bun.lock` | Duas linhas do pin/integridade de Lean. Todo o restante do lock, incluindo os registros Atlas, permanece idêntico. |

As árvores completas de `modules/atlas`, `packages/app-shell/src`, `packages/client`, `packages/protocol` e `packages/server` são idênticas às de R33. Nenhuma otimização de produto Atlas foi adotada nesta composição. A revisão não reapresenta toda a alteração upstream como uma auditoria nova do Omni/Lean/read; examina a composição e suas interações concretas.

## Gates Linux concluídos

[qualification/source-bindings.json](qualification/source-bindings.json) verifica diretamente os commits de CI: todos têm `1dd9750` como único pai e `.ci-run.json` como único arquivo acrescentado. [qualification/gates.json](qualification/gates.json) reúne as requisições, jobs, snapshots e metadados de preservação.

| Gate | Run e snapshot | Resultado |
| --- | --- | --- |
| Tipos combinados | [47118003311](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118003311), `09d7ed18d5fa8ee66c168960c04dd986232dd8a4` | **1 pass, 0 fail**; Schema/Core/Client/Server/app/session-ui/ui. Log confirma `bun run typecheck:e2e && tsgo -b` e `tsgo -p e2e/tsconfig.json`. Omni não aplicável neste gate. |
| Host Core | [47118324815](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118324815), `5d2020f1f91d782eef268259bf23682ec7fd6a05` | **4 pass, 0 fail, 80 assertions, 25 spawns Omni**; controle positivo aprovado. |
| Consumidores da boundary | [47118334862](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118334862), `3596babc24cc28a94372d4940ed5f32dccc612ee` | **3 pass, 0 fail, 61 assertions**; reprodução dos gerados instalados e surface consumida. |

Os três jobs de execução e seus cleanups passaram no Linux. A instalação com lock congelado ocorreu nos workflows. O Core executou `atlas-host-execution.test.ts` e `atlas-host-publication.test.ts`, incluindo Git real via AppProcess/Omni, snapshot nativo, admissão Session/SQLite idempotente, publicação/readback e recibos duráveis. O consumidor executou `test/build.test.ts` e `test/surface.test.ts`.

### Preservação dos logs

Os arquivos abaixo preservam, em gzip, os bytes UTF-8 do texto decodificado retornado pela API de logs do respectivo job. Os metadados individuais registram SHA256/tamanho do gzip e dos bytes restaurados, request e resultados de execução/cleanup. Não há log solto nem mudança de regra/ignore.

| Gate | Metadados | Log preservado |
| --- | --- | --- |
| Tipos | [types-metadata.json](qualification/types-metadata.json) | [types-workflow.log.gz](qualification/types-workflow.log.gz) |
| Core | [core-metadata.json](qualification/core-metadata.json) | [core-workflow.log.gz](qualification/core-workflow.log.gz) |
| Consumidor | [consumer-metadata.json](qualification/consumer-metadata.json) | [consumer-workflow.log.gz](qualification/consumer-workflow.log.gz) |

Nenhum novo output gerado foi adotado: o consumidor reproduziu os bytes já instalados. Não se repetiram o produtor Atlas completo, os 4.602 testes nativos ou a geração Client por mera composição. O escopo e os bytes preservados justificam a reutilização das provas R33; os resultados novos pertencem aos snapshots acima.

Os guards finais devem ser identificados no HEAD publicado. Os guards R33 `47114777126`/`47114777264` continuam vinculados a `57a18d5`, com detector Own aprovado e build/Own guard skipped; não constituem nova prova funcional R34.

## Primeiro mapa e diagnóstico focal

A [população R33](../r33/performance/README.md) permanece a medição representativa vigente: run `47106624728`, fonte `8b1fe45`, snapshot `fd09a085ed49ef77597b3d1c33173d2858f7190b`, 306 observações e 102 por operação. Bitmap p95: primeiro mapa **3.497,3 ms** frente à meta de **2.000 ms**, escopo **384,9 ms** frente a 500 ms, seleção **406,4 ms** frente a 100 ms. Seleção Event Timing: intervalo **92–100 ms**, suporte suplementar no limite sem margem; performance global **NOT_CERTIFIED**.

Esses números não foram medidos sobre a composição R34. A equivalência de árvores de produto não transfere automaticamente corpus, manifesto ou percentis entre fontes. ResponseEnd p95 de 2.208,9 ms desde a navegação e responseEnd → DOM p95 de 1.349,0 ms ajudam a localizar a investigação, sem serem somados ou tratados como trace completo.

<!-- R34-FIRST-MAP-DIAGNOSTIC: BEGIN -->
**Diagnóstico focal concluído.** [Run 47120442714](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47120442714), fonte isolada `02525d3`, snapshot `da05126944a4f4a6cd1f19eebe0f24e20a2d37a0`: **3 pass, zero falhas/skips/retries/flaky**, cleanup aprovado. O [registro completo](navigation/README.md) preserva fonte, request, corpus, imagens, CPU, traces, scripts e o artefato original integral. O gate E2E do novo spec também passou no run `47120408410`.

As três respostas e os corpora têm bytes iguais; o intervalo resposta → observação DOM foi 690,7 / 665,3 / 669,0 ms. A [análise de UI](navigation/ui-diagnosis.json) identifica avaliação/montagem e comparação inicial do snapshot como alvos concretos. O candidato posterior [3cacd3d](https://github.com/gustavomhss/hugr-orchestra/commit/3cacd3d8c31f15797de957a522f9f14e84f7e30d), em `atlas-first-map`, está implementado; seus gates `47130026918`/`47130035870`/`47130046718` foram iniciados, sem resultados afirmados neste registro. Ainda faltam sua qualificação e medição; essas três navegações não são população de p95 nem ganho causal.

A [auditoria preservada](navigation/independent-audit.json.gz) contém 2.716 PASS e três FAIL de expectativa de baseline vazio; o [suplemento](navigation/audit-reconciliation.json) explica os três pelo diff exato da compactação de `.ci-run.json` feita pelo runner. Os resultados históricos permanecem inalterados. Protocolos, metas e recibos originais foram preservados.
<!-- R34-FIRST-MAP-DIAGNOSTIC: END -->

## Evidências complementares desta rodada

- [Revisão nativa](native-review/README.md): fontes atuais, limites do perfil anterior e decisão de não adotar outro cache ou fundir varreduras sem evidência e sem preservar o contrato de mutação.
- [Recursos pareados das 102 navegações R33](resource-analysis/README.md): entrega do workspace e snapshot, posições observadas e limites de inferência causal.
- [Diagnóstico atual de navegação](navigation/README.md): fonte isolada, captura, integridade, atribuição por CPU/trace e limites da coleta com profiler.

## Limites e continuidade

RES-05 permanece um resíduo técnico obrigatório; RES-07 exige revisão, gates aplicáveis e integração registrada. A composição qualificada não declara Atlas 2.0 pronto. A próxima correção deve se apoiar na medição focal, seguida da qualificação adequada ao delta.

AT2-UX-FIND continua separado: **0/5 pessoas**, ambiente não vinculado. A ausência das sessões impede aceite integral e não suspende as correções, medições, revisões e preparação técnica executáveis. C05 permanece **CLOSED**; a busca histórica não foi reaberta. A latência fria de Ownership permanece separada do primeiro mapa aquecido já indexado.

O checkpoint R33 permanece integralmente preservado no commit `57a18d5`; todo o conteúdo anterior de RESUME foi mantido literalmente. CURRENT concentra o estado vigente e aponta para essas fontes históricas. Não houve merge em dev ou deploy por este checkpoint, alteração de critérios ou execução local de produto, testes, builds, typechecks ou geradores.
