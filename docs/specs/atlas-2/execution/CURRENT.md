# Atlas 2.0 — estado atual R34

Contrato: **AT2-R1**. Campanha: **IN_PROGRESS / NOT_GRANTED**. Desempenho: **NOT_CERTIFIED**. Humanos: **0/5**.

**R34 concluiu a composição com o dev fixado, os gates focais e a captura diagnóstica do primeiro mapa. O candidato posterior ao diagnóstico está implementado e aguarda qualificação e medição.** A fonte qualificada é [1dd9750](https://github.com/gustavomhss/hugr-orchestra/commit/1dd9750e2698020ba2c7b4c49f14a02303f8d4a0), branch `atlas-integration-r34`, árvore `d9c777d6563917c870307b7b593bd1021d4a4b95`. Seus pais são o checkpoint R33 `57a18d59fdee108850c6b80fa0ed8a51e7c8072d` e dev `528d34c0873a1286f9d7b18ca2bebe6dd16982bb`. A composição isolada não é merge em dev nem declaração de encerramento dos sete resíduos.

O [checkpoint R33 completo](https://github.com/gustavomhss/hugr-orchestra/blob/57a18d59fdee108850c6b80fa0ed8a51e7c8072d/docs/specs/atlas-2/execution/CURRENT.md) permanece preservado no seu commit, e o histórico anterior permanece em [RESUME.md](RESUME.md). As fontes, recibos, medições, falhas históricas e limites R33 continuam pertencendo aos commits em que foram executados; não são reatribuídos à composição R34.

## Composição com dev e revisão independente

A referência direta de dev havia avançado **15 commits e 148 caminhos** desde `0802dd5`, enquanto a resposta da PR ainda informava a base antiga. Os pais do merge sintético GitHub `18d0540e99dd787f99d3adc2ee3fd71cb9cf23a9` e do commit `1dd9750` fixam a base real. A composição reutiliza a árvore desse merge limpo, com os pais R33/dev explicitamente registrados.

A [revisão independente](evidence/r34/integration-review.json) resolveu os blobs de todos os 148 caminhos e enumerou separadamente o delta completo R33 → composição. Foram encontrados **exatamente 148 caminhos, sem extras ou ausências**, com somente dois arquivos alterados em ambos os lados:

- `packages/core/package.json`: preserva o export `./atlas-query` e recebe o pin upstream de Lean 0.6.0; somente uma linha mudou em relação a R33.
- `bun.lock`: recebe somente as duas linhas do pin e integridade de Lean; todo o restante do lock, incluindo os registros Atlas, permanece idêntico.

Os outros **146 caminhos** correspondem aos blobs exatos do dev. As árvores completas de **modules/atlas, app-shell/src, Client, Protocol e Server** permanecem idênticas ao R33. Nenhuma nova otimização Atlas de produto foi incorporada nesta composição. O resultado estático é **NO_CONCRETE_MERGE_COMPOSITION_DEFECT_FOUND**, limitado ao delta de integração examinado.

## Qualificação focal R34 concluída

Todos os gates abaixo rodaram no **Linux GitHub Actions**, com a fonte `1dd9750`. Cada snapshot tem essa fonte como único pai e `.ci-run.json` como único arquivo acrescentado, conforme o [vínculo de fontes](evidence/r34/qualification/source-bindings.json). Os três jobs de execução e seus cleanups passaram. A instalação com lock congelado ocorreu no próprio workflow.

| Gate | Snapshot | Resultado observado |
| --- | --- | --- |
| [Tipos combinados 47118003311](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118003311) | `09d7ed18d5fa8ee66c168960c04dd986232dd8a4` | **1 pass, 0 fail**. Schema/Core/Client/Server/app/session-ui/ui; o script do app executou `typecheck:e2e && tsgo -b`, com E2E coberto. Controle Omni não aplicável, sem alegar prova de spawn. |
| [Host Core 47118324815](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118324815) | `5d2020f1f91d782eef268259bf23682ec7fd6a05` | **4 pass, 0 fail, 80 assertions**; **25 spawns Omni** e controle positivo aprovado. Git real, snapshot nativo, admissão Session/SQLite idempotente e publicação/readback/recibos duráveis. |
| [Consumidores 47118334862](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118334862) | `3596babc24cc28a94372d4940ed5f32dccc612ee` | **3 pass, 0 fail, 61 assertions**. Reprodução dos gerados instalados e consumo da surface sob o host composto. |

O [índice R34](evidence/r34/README.md) e os [metadados dos gates](evidence/r34/qualification/gates.json) preservam requests, runs, jobs, snapshots, logs comprimidos e hashes dos bytes originais. Não foi necessário gerar novos outputs Atlas ou Client nem repetir toda a suíte nativa: as respectivas árvores permaneceram iguais. A prova dos consumidores reproduz os outputs existentes; não publica um novo produtor oficial.

Os guards de PR/checkpoint devem ser conferidos no HEAD efetivamente publicado. Os runs `47114777126`/`47114777264` continuam vinculados ao R33 `57a18d5`; não são promovidos automaticamente a resultado do candidato R34. Neste registro, não há novo resultado final de guards atribuído à composição.

## Desempenho: a medição vigente continua sendo R33

A última coleta representativa continua sendo o [run R33 47106624728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106624728), fonte `8b1fe45b195789ccc5f75b68c389c3eec844e94a`, snapshot `fd09a085ed49ef77597b3d1c33173d2858f7190b`: **306/306 observações, 102 por operação**, três repetições, sem falhas, skips ou retries. Os valores abaixo não são uma execução sobre `1dd9750`.

| Operação | Meta | Bitmap p95 R33 | DOM p95 R33 | Event Timing p95 R33 |
| --- | ---: | ---: | ---: | ---: |
| Primeiro mapa útil | 2.000 ms | **3.497,3 ms** | 3.350,4 ms | Não aplicável |
| Escopo em cache | 500 ms | 384,9 ms | 144,1 ms | 116–124 ms |
| Seleção local | 100 ms | 406,4 ms | 188,5 ms | 92–100 ms |

**RES-05 permanece aberto.** O primeiro mapa está acima da meta; a seleção tem suporte suplementar pelo Event Timing com limite superior exatamente em 100 ms, sem margem, enquanto o bitmap primário continua acima da meta. Esses relógios não são intercambiáveis e não certificam apresentação física. Não subtrair overhead, somar percentis ou atribuir ganho causal entre revisões/corpora distintos.

Os recursos R33 observados localizam a investigação: responseEnd p95 de 2.208,9 ms desde a navegação, corpo de 21.543.120 bytes e intervalo responseEnd → DOM p95 de 1.349,0 ms. São diagnósticos por observação, não parcelas somáveis. A latência fria de Ownership continua uma frente separada da abertura aquecida de mapa já indexado.

<!-- R34-FIRST-MAP-DIAGNOSTIC: BEGIN -->
### Diagnóstico focal concluído; correção ainda pendente

O [run Linux 47120442714](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47120442714) passou com **3/3 navegações**, zero falhas, skips, retries ou flaky e cleanup aprovado. Fonte de harness `02525d3cfdf4d4b6a7ebd1ab46160cf9a13f4c7d`, snapshot `da05126944a4f4a6cd1f19eebe0f24e20a2d37a0`, produto `1dd9750`. Os tipos E2E do novo spec passaram no [run 47120408410](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47120408410). O spec continua isolado em `atlas-profile-r34`.

O [diagnóstico e seus originais](evidence/r34/navigation/README.md) preservam três corpos idênticos de **21.676.202 bytes**, manifesto `edf70312134bdb09ef12c36286562e413b836e92bdfd8e090c9150bc6c41ca28`, **21.694 objetos / 71.121 arestas / 8.872 documentos** e zero arquivos gerados de captura no catálogo. Os três traces estão completos, sem perda registrada. Um PNG foi inspecionado diretamente e os outros dois têm bytes integralmente iguais; o mapa útil foi observado, sem converter isso em aceite humano.

Após o fim da resposta, o intervalo até a observação DOM foi **690,7 / 665,3 / 669,0 ms**. A avaliação e montagem no navegador continuam relevantes mesmo quando a compilação do workspace já terminou. A [análise de UI](evidence/r34/navigation/ui-diagnosis.json) orienta a próxima intervenção na comparação inicial do snapshot; sua eficácia ainda não foi medida. São **três observações diagnósticas instrumentadas, sem p95 ou speedup**.

A [auditoria original](evidence/r34/navigation/independent-audit.json.gz) mantém 2.716 verificações aprovadas e três falhas de expectativa de diff vazio. O [suplemento](evidence/r34/navigation/audit-reconciliation.json) vincula as três ao diff exato da compactação de `.ci-run.json` feita pelo runner; nenhum FAIL foi apagado ou renomeado. O baseline não era uma árvore sem modificações e isso permanece explícito.
<!-- R34-FIRST-MAP-DIAGNOSTIC: END -->

## Integração e aceite continuam distintos

RES-07 exige candidato/destino identificados, revisão independente, gates aplicáveis verdes, conflitos resolvidos e merge registrado. Esta rodada concluiu a composição e seus três gates focais; não declara o merge nem o encerramento técnico de todos os resíduos. RES-05 permanece requisito técnico e PLAN §19 exige cumprir os orçamentos calibrados. Não transformar um workflow funcional verde em performance PASS.

O gate externo AT2-UX-FIND continua **0/5 pessoas reais**, com ambiente dos participantes ainda não vinculado. São duas tarefas por pessoa, com pelo menos quatro das cinco concluindo cada tarefa em até 240 segundos, sem orientação e com objeto/evidência corretos. Agentes, screenshots e o localhost de CI encerrado não substituem essas sessões. A preparação e os materiais T1/T2 já comprovados conservam seus limites.

A busca histórica de C05 permanece **CLOSED**. Não foi reaberta. Não houve merge em dev ou deploy decorrente deste checkpoint, nem execução local de produto, testes, builds, typechecks ou geradores.

## Próximo trabalho concreto

O candidato [3cacd3d](https://github.com/gustavomhss/hugr-orchestra/commit/3cacd3d8c31f15797de957a522f9f14e84f7e30d), branch `atlas-first-map`, evita a serialização inicial sem snapshot anterior e reutiliza templates SVG por documento com nós clonados independentes. Acrescenta regressão de glyphs/refresh na página de produção. Gates Linux iniciados: [regressões 47130026918](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47130026918), [tipos 47130035870](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47130035870) e [página 47130046718](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47130046718). **Este checkpoint não afirma seus resultados nem ganho de desempenho.** A qualificação de `1dd9750` não é transferida ao novo delta.

Recuperar os resultados desses gates, corrigir falhas concretas e medir o candidato pelo protocolo aplicável, preservando atualização, identidade e cache e mantendo separada a leitura fria de Ownership. A coleta diagnóstica R34 já terminou e não precisa ser repetida por documentação. Atualizar candidato/destino, revisão e guards do HEAD final antes de registrar a integração; os cinco participantes continuam um gate externo e não suspendem esse trabalho técnico.
