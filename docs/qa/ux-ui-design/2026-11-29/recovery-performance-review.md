# Parecer de desempenho — recuperação xinelo

## Conclusão e escopo

**Os dois jobs da recuperação passaram os gates existentes: 18/18 cenários por job, sem falhas, skips, flaky ou retries, com coleta completa de 18 registros BENCHMARK e 102 BENCHMARK_PAGE em cada um.** Os tempos principais observados no depois são menores que os do novo antes. A cloud e a região também mudaram: Azure/westus2 no antes e AWS/us-east-1 no depois. A comparação não demonstra ganho causado pelo código, equivalência entre versões ou ausência universal de regressões.

O After5 histórico continua preservado e é uma referência secundária: as três medianas de streaming do depois atual ficaram acima dele (+10,25%, +6,30% e +9,28%). As seis medianas principais de tabs também ficaram acima, assim como a abertura e as três posições de troca de review. Esses resultados desfavoráveis permanecem explícitos abaixo. Não se substitui uma rodada lenta por uma mais rápida.

A dupla nova mede o incremento de `1e7698ab` para `6e1e66e6`: as extrações estruturais, os catálogos de tradução e a extração da fixture de KPIs. O antes já inclui as cinco correções recuperadas de fixtures/readiness e a integração com `dev`. Portanto, esta dupla não isola essas cinco correções nem mede a campanha inteira contra sua base original. A qualificação geral e os demais gates continuam no relatório de fechamento.

Fontes completas: [recibo antes](recovery-performance-before.json), [recibo depois](recovery-performance-after.json), [comparação e todas as observações](recovery-performance-comparison.json), [After5 histórico](performance-after.json) e [parecer histórico de sete jobs](performance-review.md).

## Identidade dos snapshots e evidência

| Campo | Antes da recuperação | Depois da recuperação |
|---|---|---|
| Produto | `1e7698ab73c60fa25680a8bbadabf993de5910b3` | `6e1e66e6d25fc8d534691284fa42a5e8f13b935b` |
| Árvore de produto | `c8c5313c7b8c3cf07c12053648973634c1a07623` | `f852e3a25350002e19f8601596f41f3ffbb0d869` |
| Commit de CI | `1816f871eb9f1e4f9a71f2e5bdf47f878be532f5` | `fbf93cb84ba4c7000650cfb2ae7218ec55704e33` |
| Run / tentativa | [46471074914](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46471074914) / 1 | [46472609968](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46472609968) / 1 |
| Job | [142032767242](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46471074914/job/142032767242) | [142038216654](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46472609968/job/142038216654) |
| Artefato | 15403813168 | 15404793446 |
| Início do relatório, UTC | 2026-11-30T17:16:10.439Z | 2026-11-30T17:24:23.279Z |
| Duração total do relatório | 898,889 s | 721,228 s |

Cada commit de CI adiciona somente `.ci-run.json` ao respectivo produto, confirmado por comparação GitHub e por Git local. O blob da solicitação é idêntico (`ac69fcaed8bee9fd6e23727dcd9208cfb911a02c`). A seleção e a execução efetiva confirmam os mesmos dois specs, seis casos × três repetições, Chromium, um worker e zero retries. O servidor executa `bun run build && bun run serve`, sem reutilizar servidor existente, com `ORCHESTRA_CHANNEL=prod`.

Os ZIPs foram baixados e seus SHA256 conferidos contra o digest publicado pelo GitHub. Os recibos incluem também os hashes dos quatro arquivos de evidência internos, a configuração efetiva e todos os objetos de métricas. `diagnostics.records` preserva cada string UTF-8 de stdout, com terminadores originais, na ordem de travessia do relatório Playwright; não houve limpeza de log, arredondamento ou normalização dessas strings.

| Evidência | Antes | Depois |
|---|---|---|
| SHA256 do ZIP | `b64213bffd833196d1b27073bb167e10fcee46f0468b71568394ac70050a6523` | `24a98a52351a2776355236cf16532a6df6d09ea38d0ad8fe1df7fdf24141402e` |
| Bytes de records concatenados | 146288 | 146147 |
| SHA256 dos records | `fd4c29b0f9a7dc5cfde8b40116b975210ae7feb27b908fff1ba786b2e116cc5f` | `5b785235fb330b63c3b88596e9cb5b4f720e794ac8cc8d95dafba55c2ae5d924` |

O diretório dos benchmarks de timeline, as sondas, os dois configs, o workflow, o mock-server e o transporte SSE têm objetos Git idênticos na dupla e no After5. O lockfile é idêntico entre antes e depois; frente ao After5, seu único diff move a dependência workspace de core do desktop para devDependencies. Os hashes exatos estão em `sourceFingerprints` na comparação. Nenhum spec, timeout, orçamento de tempo ou critério de sucesso foi afrouxado para esta medição.

## Método e limites do ambiente

- Tabs: principal = mediana das três medianas de cinco observações. A mediana pooled15, as três medianas, as médias aritméticas e todos os valores/ranges permanecem no JSON. As quinze observações não equivalem a quinze runners independentes.
- Streaming e posições individuais de review: mediana das três observações. As médias são secundárias; nenhum valor foi descartado.
- Streaming usa throttle CPU 30×, 320 turnos de histórico e 160 deltas, um por lote a cada 250 ms: cerca de 40 s de duração nominal do produtor. São medidas de estresse; não são latência de uso em um dispositivo normal. Tabs e review isolado não usam esse throttle.
- Os gates do repositório são conclusão dos cenários e coleta das métricas. Percentuais e separação das faixas são descrições dos jobs, sem criar thresholds ou testes estatísticos.

| Ambiente | Antes | Depois | After5 histórico |
|---|---|---|---|
| Cloud / região | Azure / westus2 | AWS / us-east-1 | AWS / us-west-2 |
| Runner / imagem | 2.338.2 / 20261122.23.1 | 2.338.2 / 20261122.23.1 | 2.338.2 / 20261122.23.1 |
| Node do teste / Bun | 24.15.0 / 1.3.14 | 24.15.0 / 1.3.14 | 24.15.0 / 1.3.14 |
| Chromium / Playwright | 147.0.7727.15 / 1.59.1 | 147.0.7727.15 / 1.59.1 | 147.0.7727.15 / 1.59.1 |

Os workers são distintos. Modelo, frequência e carga da CPU não foram registrados; a imagem comum não torna o hardware pareado. A diferença de cloud tampouco prova qual ambiente deveria ser mais rápido ou quanto dessa diferença veio do host. Há apenas um job por produto nesta recuperação. O setup intermediário de Bun mostra Node 24.22.3 em ambos; o passo posterior de Playwright restaura 24.15.0, que é a versão do teste.

## Streaming: completionObservedMs

Segundos, mediana de três e faixa completa; menor é melhor. Dados: os dois recibos e `comparisons.afterVsBefore.streaming`.

| Cenário | Antes: mediana (faixa) | Depois: mediana (faixa) | Diferença |
|---|---|---|---|
| Review fechado, sem diffs | 51,419 (49,505–51,608) | 44,652 (43,750–46,776) | −13,16% |
| Review fechado, 72 diffs | 52,898 (51,064–53,992) | 42,991 (40,631–45,073) | −18,73% |
| Review aberto, 72 diffs | 65,148 (64,703–68,272) | 51,542 (41,285–52,401) | −20,88% |

| Cenário | Três observações antes | Três observações depois | Média antes → depois |
|---|---|---|---|
| Review fechado, sem diffs | 51,419 / 51,608 / 49,505 | 44,652 / 46,776 / 43,750 | 50,844 → 45,060 |
| Review fechado, 72 diffs | 52,898 / 51,064 / 53,992 | 45,073 / 42,991 / 40,631 | 52,651 → 42,898 |
| Review aberto, 72 diffs | 64,703 / 65,148 / 68,272 | 52,401 / 51,542 / 41,285 | 66,041 → 48,409 |

As três observações do depois ficam abaixo do mínimo do novo antes em cada cenário. Isso caracteriza a separação observada nesta dupla; não identifica sua causa. O cenário aberto do depois também tem dispersão interna relevante (41,285–52,401 s), mantida integralmente.

### Diagnósticos do main thread

Medianas de três; cada célula mostra antes → depois.

| Cenário | rAF P50, ms | rAF P95, ms | Long tasks, nº | Long tasks, s | Conteúdo inicial, ms |
|---|---|---|---|---|---|
| Review fechado, sem diffs | 283,4 → 200,0 | 483,2 → 433,3 | 343 → 324 | 38,677 → 32,506 | 913,9 → 895,2 |
| Review fechado, 72 diffs | 299,9 → 200,0 | 516,7 → 433,3 | 356 → 310 | 39,770 → 31,650 | 450,5 → 498,8 |
| Review aberto, 72 diffs | 366,7 → 283,4 | 733,3 → 533,4 | 431 → 370 | 55,521 → 42,894 | 511,7 → 904,7 |

Os gaps e long tasks menores acompanham a conclusão mais rápida desta dupla. Conteúdo inicial não acompanha uma direção uniforme: piora nos dois casos com diffs. Portanto, nem todas as métricas ficam menores. Gaps de rAF medem intervalos de callbacks do main thread, não quadros apresentados ou perdidos pelo compositor. Long tasks não separam scripting, style, layout e paint. `profileCPU`, `profileVisual` e `selectorTrace` estão desativados; sem traces/stacks, não há atribuição causal desses custos.

## Tabs: estabilidade observada

Milissegundos. Principal = mediana das três medianas; pooled15 é complementar. Fonte: `summaries.*.tabs` e `comparisons.afterVsBefore.tabs`.

| Modo | Antes principal | Depois principal | Diferença | Antes pooled15 | Depois pooled15 |
|---|---|---|---|---|---|
| Base cold | 222,9 | 164,5 | −26,20% | 209,3 | 164,5 |
| Base hot | 159,2 | 118,4 | −25,63% | 157,4 | 118,4 |
| 72 diffs, fechado, cold | 199,6 | 155,0 | −22,34% | 205,2 | 155,0 |
| 72 diffs, fechado, hot | 147,8 | 114,0 | −22,87% | 147,8 | 115,3 |
| 72 diffs, aberto, cold | 268,5 | 216,2 | −19,48% | 274,0 | 216,2 |
| 72 diffs, aberto, hot | 152,1 | 118,9 | −21,83% | 149,5 | 118,9 |

| Modo | Medianas dos grupos antes | Medianas dos grupos depois | Faixa antes | Faixa depois |
|---|---|---|---|---|
| Base cold | 235,4 / 222,9 / 207,9 | 179,0 / 164,5 / 160,5 | 199,6–251,1 | 144,0–199,9 |
| Base hot | 160,1 / 159,2 / 154,8 | 125,9 / 118,4 / 111,9 | 145,4–168,0 | 87,6–144,7 |
| 72 diffs, fechado, cold | 208,7 / 190,3 / 199,6 | 156,3 / 155,0 / 151,8 | 189,0–234,5 | 139,9–171,4 |
| 72 diffs, fechado, hot | 147,8 / 153,1 / 144,3 | 119,2 / 114,0 / 113,2 | 112,4–159,4 | 106,7–131,8 |
| 72 diffs, aberto, cold | 293,9 / 267,2 / 268,5 | 225,4 / 216,2 / 208,6 | 255,9–316,1 | 197,6–253,8 |
| 72 diffs, aberto, hot | 152,1 / 140,8 / 154,0 | 118,9 / 121,8 / 115,1 | 117,6–177,9 | 91,4–146,2 |

Base hot, diffs fechado/cold e diffs aberto/cold apresentam faixas sem sobreposição frente ao novo antes. Os outros três modos têm faixas sobrepostas. As duas agregações mantêm direção menor no depois nesta dupla. Os tempos de primeiro destino correto também permanecem disponíveis integralmente no JSON.

## Review: abertura e posições de troca

Milissegundos, mediana de três por posição; `stableReadyObservedMs` usa o critério da sonda existente. Dados: `summaries.*.review`.

| Operação | Antes | Depois | Diferença | Mín. / máx. antes | Mín. / máx. depois |
|---|---|---|---|---|---|
| Abrir review | 411,8 | 308,0 | −25,21% | 387,6 / 482,5 | 289,2 / 363,1 |
| Trocar arquivo 1 | 184,4 | 152,6 | −17,25% | 176,9 / 191,1 | 137,3 / 183,9 |
| Trocar arquivo 2 | 199,1 | 154,1 | −22,60% | 194,1 / 203,6 | 127,2 / 172,5 |
| Trocar arquivo 3 | 256,2 | 171,6 | −33,02% | 255,6 / 276,7 | 170,2 / 179,2 |
| Agregado das três trocas | 199,1 | 154,1 | −22,60% | 176,9 / 276,7 | 127,2 / 183,9 |

O agregado principal usa a mediana das três medianas dos switches por repetição. O pooled9 complementar é 199,1 → 170,2 ms. As três posições são arquivos diferentes; o agregado não substitui as linhas individuais. A abertura, a segunda e a terceira posição têm faixas separadas frente ao novo antes; a primeira posição se sobrepõe.

## Integridade e geometria

Nos 18 streams combinados dos dois jobs: 160 deltas entregues, zero pendentes, 3515 caracteres finais no DOM, `rowReplaced=false` e `markdownReplaced=false`. Distância máxima/final ao fundo, transições de drift e amostras blank são zero em todos. A altura útil é 503 px e o header, 92 px. Uma repetição do antes sem diffs tem altura virtual de 73507 px, enquanto as outras duas e todas as do depois nesse cenário têm 73451 px; essa diferença de 56 px permanece nos dados, sem atribuição de causa.

Cada job contém 90 observações de troca de aba. Destino errado, destino desconhecido, amostras do source, host de review ausente e host de review substituído são zero nos dois jobs. As sondas de tabs contam 172 amostras transitórias vazias no antes e 151 no depois; elas são preservadas e não se confundem com as janelas de streaming, cujo `blankSamples` é zero. Esses contadores são amostras da sonda, não frames de apresentação. `reviewReplacedLevels` também permanece integral no JSON.

O critério de review verifica a estabilidade da prontidão observada. Não certifica que todos os pixels de um diff terminaram de pintar; os diagnósticos registram viewer/header prontos e `maxDiffLines=0`/`maxCodeBlocks=0` nestas amostras. Nada disso amplia o escopo do benchmark para validação visual nativa.

## Contraste com o After5 histórico

Referência preservada: produto `3f2e62b8735e8cf691db58f793408064444fcf3f`, [run 46362703262](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46362703262), AWS/us-west-2. A integração e o worker diferem da recuperação. Os valores abaixo são comparações descritivas, não repetições idênticas agrupadas.

| Métrica | After5 | Depois atual | Diferença | Faixas sobrepostas |
|---|---|---|---|---|
| Review fechado, sem diffs, s | 40,502 | 44,652 | +10,25% | Não |
| Review fechado, 72 diffs, s | 40,443 | 42,991 | +6,30% | Sim |
| Review aberto, 72 diffs, s | 47,164 | 51,542 | +9,28% | Sim |
| Base cold, ms | 146,2 | 164,5 | +12,52% | Sim |
| Base hot, ms | 112,9 | 118,4 | +4,87% | Sim |
| 72 diffs, fechado, cold, ms | 148,1 | 155,0 | +4,66% | Sim |
| 72 diffs, fechado, hot, ms | 108,4 | 114,0 | +5,17% | Sim |
| 72 diffs, aberto, cold, ms | 195,4 | 216,2 | +10,64% | Sim |
| 72 diffs, aberto, hot, ms | 112,9 | 118,9 | +5,31% | Sim |
| Abrir review, ms | 306,5 | 308,0 | +0,49% | Sim |
| Trocar arquivo 1, ms | 143,5 | 152,6 | +6,34% | Sim |
| Trocar arquivo 2, ms | 146,3 | 154,1 | +5,33% | Sim |
| Trocar arquivo 3, ms | 144,3 | 171,6 | +18,92% | Não |

O stream sem diffs e a terceira troca de review ficaram acima do máximo histórico em todas as três observações atuais. Os demais streams e as tabs têm faixas sobrepostas, mas isso tampouco demonstra equivalência. O novo antes já ficou acima do After5 nas três medianas de stream; as comparações antes/After5 e depois/After5, com todos os dados, estão preservadas no JSON. Esta evidência impede afirmar que o produto atual supera todas as rodadas anteriores.

## Limite da qualificação

PASS para os gates existentes de conclusão e coleta nos snapshots medidos. A recuperação fornece uma comparação contemporânea com harness/config/lockfile idênticos; a mudança de ambiente e a amostragem por job deixam causalidade e equivalência de desempenho em aberto. Nenhum resultado justifica apagar a variação histórica ou criar um orçamento de tempo retroativo.

Esta rodada usa Linux Chromium. Não qualifica VoiceOver nativo no macOS, IME do sistema operacional, touch/pen físico ou zoom nativo. Também não substitui os demais gates funcionais ou a revisão visual da campanha. Não houve teste local: somente leitura de código, obtenção de artefatos remotos e validação documental dos recibos.
