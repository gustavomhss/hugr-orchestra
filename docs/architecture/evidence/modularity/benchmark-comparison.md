# Modularização — comparação dos 33 benchmarks de produção

## Resultado e limite do parecer

**Os 33 benchmarks da composição medida passaram, assim como os 33 da baseline: onze cenários, três repetições de cada, zero retries, zero skips runtime.** Os pedidos, configurações e workloads correspondentes são iguais. A entrega de eventos, o conteúdo final, a geometria de ancoragem e os controles de research permanecem comprovados pelos recibos e assertions executados.

Nesta rodada, os três cenários principais de streaming e o stream anterior ao resultado de research apresentam medianas menores de conclusão. O resultado é uma comparação observacional entre duas alocações CI. **Não atribuo ganho causal de desempenho à modularização.** Os três repeats dentro de cada job não são três experimentos independentes de infraestrutura, e não houve alternância aleatória entre os produtos no mesmo host.

**O diagnóstico delimitado de Home está concluído, com todas as observações preservadas.** A primeira rodada e a confirmação registraram aumento de latência; a bissecção não localizou causa em F4/F5. O ABBA posterior, no mesmo runner, completou 36 casos e não repetiu a piora como efeito consistente nos dois pares: close first **+10,1% / −28,8%**, stable **−0,6% / −21,6%**. Recomendo encerrar retestes automáticos, sem correção especulativa de lifecycle. Isso não estabelece equivalência de latência nem ganho causal; os resultados pertencem aos SHAs efetivamente medidos, detalhados abaixo.

## Proveniência

| Conjunto | Produto baseline | Snapshot baseline / run | Produto candidato medido | Snapshot candidato / run |
| --- | --- | --- | --- | --- |
| Timeline + research, 15 execuções | `96433910c3c3ba1f72f336e830d6576e1971f79a` | `0e29e6ce9610f8486e479ef8a0f8217d85bd66fc` / [47715500901](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47715500901) | `3fd8cc69b53b7d7dfe9a915641bb51fe7d3b7eaf` | `4b1555a9c5402c1790d96e06699499fedfa6f842` / [47720467351](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47720467351) |
| Navegação, 18 execuções | Mesmo produto baseline | `9ff2ad5ca86de9d92c7d89a41d6624edce84fbe3` / [47715661023](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47715661023) | Mesmo produto candidato | `9665df2bad906f065da260e488c24a903e183ffd` / [47720471194](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47720471194) |

Confirmei por Git o pai único dos quatro snapshots e o delta limitado a `.ci-run.json`. Os artifacts contêm request, seleção, execução runtime e identidade do renderer. Os arquivos NDJSON mantêm os payloads `raw` dos logs. O [recibo de benchmarks](benchmark-receipt.json) fixa as identidades de produto/snapshot/run/job/artifact, digests, requests, configurações e manifesto dos nove NDJSON. Os dados completos permanecem nesses arquivos brutos; as tabelas deste documento apresentam a análise.

Esses resultados são atribuídos a `3fd8cc69`, não anunciados como nova execução sobre o produto `f7c70ab3` da confirmação posterior. Transportá-los para uma composição posterior exige comprovar o fechamento dos inputs; a confirmação Home aponta explicitamente para o produto `f7c70ab3` daquela etapa.

## Manifesto de dados brutos preservados

Os hashes e identidades completos estão no [recibo de benchmarks](benchmark-receipt.json). Cada linha NDJSON conserva seu envelope `event` e payload `raw`; nada foi reformatado ou removido.

| Etapa / papel | Raw | Casos runtime | Registros brutos |
| --- | --- | ---: | ---: |
| Timeline/research original — baseline | [timeline-baseline.ndjson](timeline-baseline.ndjson) | 15 | 30 |
| Timeline/research original — candidato | [timeline-candidate.ndjson](timeline-candidate.ndjson) | 15 | 30 |
| Navegação original — baseline | [navigation-baseline.ndjson](navigation-baseline.ndjson) | 18 | 132 |
| Navegação original — candidato | [navigation-candidate.ndjson](navigation-candidate.ndjson) | 18 | 132 |
| Confirmação Home — baseline | [home-baseline-repeat.ndjson](home-baseline-repeat.ndjson) | 9 | 18 |
| Confirmação Home — candidato | [home-candidate-repeat.ndjson](home-candidate-repeat.ndjson) | 9 | 18 |
| Bissecção Home — pré-F4 | [home-pre-f4.ndjson](home-pre-f4.ndjson) | 9 | 18 |
| Bissecção Home — F4 tipado | [home-f4-only.ndjson](home-f4-only.ndjson) | 9 | 18 |
| ABBA — quatro slots | [home-abba.ndjson](home-abba.ndjson) | 36 | 72 |

A campanha original contém **33 casos por produto** (66 execuções), a confirmação 18, a bissecção 18 e o ABBA 36: **138 execuções runtime**, cada uma atribuída à sua fonte. Essa soma não inclui listagem, retries inexistentes, trials internos como casos adicionais ou a submissão inicial ABBA com zero jobs. O conjunto não é uma declaração de 138 testes únicos nem a suíte Linux completa.

## Manifesto dos onze cenários

Cada linha abaixo tem exatamente repeats 0, 1 e 2, com `status=passed`, `expectedStatus=passed` e `retry=0` em ambos os produtos.

| Grupo | Nome exato do benchmark | Baseline | Candidato |
| --- | --- | ---: | ---: |
| Research | `performance: common streaming then retained research result` | 3 pass | 3 pass |
| Timeline | `performance: session timeline streaming > streams assistant text in v2 with review pane closed` | 3 pass | 3 pass |
| Timeline | `performance: session timeline streaming > streams assistant text in v2 with review diffs and pane closed` | 3 pass | 3 pass |
| Timeline | `performance: session timeline streaming > streams assistant text in v2 with review pane open` | 3 pass | 3 pass |
| Review | `performance: review pane > loads v2 review diffs and switches active files` | 3 pass | 3 pass |
| Home | `performance: home and tab navigation > opens a home session and paints its titlebar tab` | 3 pass | 3 pass |
| Home | `performance: home and tab navigation > stages the review body after cold session content` | 3 pass | 3 pass |
| Home | `performance: home and tab navigation > closes the only session tab and paints home` | 3 pass | 3 pass |
| Hidratação | `hydrates an orphaned latest turn after a cold session click` | 3 pass | 3 pass |
| Tabs | `benchmarks cold and hot session tab switching` | 3 pass | 3 pass |
| Tabs V2 | `benchmarks v2 session tab switching with and without the review pane` | 3 pass | 3 pass |
| **Total runtime** | **Onze cenários** | **33 pass** | **33 pass** |

A descoberta `--list` não é tratada como execução: seus skipped de listagem aparecem separadamente dos 15/18 passes do runtime. Há 30 registros de timeline (15 `BENCHMARK` e 15 `BENCHMARK_PAGE`) e 132 de navegação (18 e 114), por produto. Os trials internos de cinco execuções por modo de tabs/hidratação não são contados como cenários Playwright adicionais.

## Configuração e workload

Os quatro jobs usam Chromium/Playwright 1.59.1 em Linux x64, um worker, três repeats, zero retries, renderer `current` e `env={}`. O server executa o build de produção real de `apps/web` e serve o resultado em porta 3000, com `reuseExistingServer=false`. O JSON de runtime associa cada renderer ao SHA real do snapshot. Não houve alteração de timeouts, seleção interna, volume, throttling ou assertions.

Os requests de cada par têm valores JSON idênticos. Os digests de bytes originais distinguem uma diferença de serialização: as duas baselines incluem um LF terminal, ausente nos respectivos candidatos; `requestComparability` registra essa diferença sem normalizar os arquivos. As configurações de seleção são iguais; os contextos de workload são iguais, exceto a revisão de fonte explicitamente registrada pelo benchmark de research. As navegações e demais campos dos registros de página coincidem, descontando somente o `runID`. A árvore completa `packages/app-shell/e2e`, os specs, fixtures, probe, transporte persistente, configuração de produção e o leitor de request são os mesmos objetos Git nos dois produtos. Os pins individuais constam em [benchmark-receipt.json](benchmark-receipt.json).

| Workload | Valor preservado |
| --- | --- |
| History de streaming | 320 turns |
| Deltas por stream | 160 |
| Transporte | SSE persistente, batch 1, intervalo declarado 16 ms |
| CPU durante streaming | Throttle 30 |
| Diagnóstico | `profileCPU=false`, `profileVisual=false`, `minimal=false` |
| Cenário sem review | Painel fechado, zero diffs |
| Cenário com diffs/painel fechado | 72 diffs |
| Cenário painel aberto | 72 diffs |
| Review isolado | 72 history turns, 72 diffs, abertura + três trocas de arquivo |
| Research após streaming | CPU resetada para throttle 1; renderer `current` |
| Research payload | 3 páginas, 24.601 bytes; mesmo digest em seis execuções |
| Digest de research | `f20855a4f899f645b0fd4d6469ad08cf059c73e19c180485071ef3bfaca743c1` |

O texto histórico `comparison` do fixture menciona um renderer original sem research. Ele não descreve esta baseline `96433910`: aqui **ambos** os lados executaram `current` e produziram os objetos de métricas de research. Nenhuma comparação com `legacy` está sendo inferida.

## Streaming: distribuição por repetição

Tempos de conclusão observada em segundos. Cada célula lista repeats 0 / 1 / 2, mantendo a ordem real. O observador detecta o marcador final no DOM; não mede tempo de rede isolado.

| Cenário | Baseline 0/1/2 | Candidato 0/1/2 | Mediana baseline → candidato | Variação observada |
| --- | --- | --- | ---: | ---: |
| Painel fechado, sem diffs | 54,330 / 55,841 / 53,832 | 29,407 / 32,420 / 34,681 | 54,330 → 32,420 s | −40,3% |
| Diffs presentes, painel fechado | 55,183 / 52,350 / 57,695 | 34,290 / 34,016 / 37,242 | 55,183 → 34,290 s | −37,9% |
| Painel aberto | 68,507 / 74,427 / 77,819 | 38,752 / 48,298 / 45,292 | 74,427 → 45,292 s | −39,1% |
| Stream comum antes de research | 50,389 / 51,085 / 57,802 | 37,185 / 35,921 / 29,780 | 51,085 → 35,921 s | −29,7% |

As doze conclusões candidatas foram menores que as respectivas repetições ordinais da baseline. A direção é consistente nesta rodada, mas a diferença de host continua confundida com a diferença de produto. Não há base para converter esses percentuais em uma promessa de aceleração no uso cotidiano.

### Métricas complementares de responsividade

Todos os valores abaixo são medianas entre os três repeats. Para `rafGapP95Ms`, é a mediana dos três P95 registrados, não um P95 obtido juntando todos os frames.

| Cenário | Throughput observado, deltas/s | P95 dos gaps rAF, ms | Tempo acumulado em long tasks, ms |
| --- | ---: | ---: | ---: |
| Sem diffs | 2,94 → 4,94 | 533,3 → 383,3 | 43.723 → 24.066 |
| Diffs, fechado | 2,90 → 4,67 | 550,0 → 416,7 | 43.674 → 25.378 |
| Painel aberto | 2,15 → 3,53 | 833,4 → 583,3 | 65.561 → 37.437 |
| Comum antes de research | 3,13 → 4,45 | 516,6 → 383,4 | 39.799 → 26.561 |

O throughput deriva de `160 / completionObservedSeconds`. As taxas de callback rAF e seus gaps são observações do browser sob throttle 30; não são FPS de GPU nem tempo esperado num dispositivo comum. CPU profiling está desligado, embora o probe registre long tasks pela API de performance. Nenhum flamegraph foi produzido por estas execuções.

Nem todas as métricas melhoram. O tempo inicial de conteúdo no cenário com diffs/painel fechado tem mediana **234,8 → 242,4 ms (+3,2%)**, com candidato 110,8 / 242,4 / 266,8 ms e baseline 224,0 / 234,8 / 265,0 ms. Nos cenários sem diffs e painel aberto, as medianas iniciais são 247,0 → 199,1 ms e 291,9 → 236,0 ms. Valores máximos individuais e todos os demais counters permanecem nos [dados de timeline baseline](timeline-baseline.ndjson) e [candidatos](timeline-candidate.ndjson); não os substituí por um veredito único de melhoria.

## Entrega, geometria e DOM

### Entrega de eventos

Nos **nove streams principais por produto** — três cenários × três repeats — cada registro contém `queuedDeltas=160`, `deliveredDeltas=160`, `pendingDeltas=0` e `maxObservedProgressIndex=160`. Não houve perda registrada nem backlog final.

Os três streams comuns de research por produto também registram progresso máximo 160. Seu spec executado exige o marcador final e faz a assertion explícita `fixture.transport.pendingCount() === 0`; ele não emite os campos `deliveredDeltas`/`pendingDeltas`. O relatório mantém essa distinção, sem inventar um contador ausente. O transporte continua persistente e sua verificação original de conexão única é preservada.

O número de transições de progresso observadas é menor que 160 porque a observação de DOM pode agrupar vários eventos entre callbacks. Isso não é contado como perda de deltas: entrega, backlog e índice final são evidências separadas.

### Geometria e identidade final

Nos **doze streams por versão**, incluindo os três de research:

- `geometry.maxDistancePx=0` e `finalDistancePx=0`;
- `bottomDriftTransitions=0` e `blankSamples=0`;
- `rowReplaced=false` e `markdownReplaced=false` na comparação de identidade final dos nós;
- `domTextCharacters=3517`;
- `capabilities.geometry=true`.

A ancoragem no rodapé e o texto final, portanto, permanecem observados. As dimensões absolutas não são todas byte-idênticas: duas execuções candidatas registram uma altura virtual/scroll 56 px maior que a baseline correspondente, mantendo viewport 519 px, header 92 px e distância final zero. Os objetos completos de geometria estão nos dois NDJSON de timeline; não transformei estabilidade de ancoragem em alegação de igualdade pixel a pixel.

`capabilities.visual=false` e `visual=null` em todos esses streams. Isso significa que o perfil visual detalhado não foi medido. Não significa zero flicker, zero layout shift ou ausência comprovada de toda substituição transitória de subtree. A evidência de identidade de row/markdown é a checagem final implementada pelo probe.

## Review e research

### Review isolado

O cenário abre o painel e troca para os três arquivos seguintes com os mesmos 72 diffs. Valores em ms, mediana de três repeats:

| Operação | Primeiro ready baseline → candidato | Stable ready baseline → candidato |
| --- | ---: | ---: |
| Abrir painel | 376,1 → 294,7 | 410,6 → 331,2 |
| Troca 1 | 95,9 → 83,6 | 185,8 → 157,6 |
| Troca 2 | 90,7 → 74,0 | 204,8 → 135,9 |
| Troca 3 | 196,1 → 94,1 | 239,0 → 185,2 |

O probe mantém o header do arquivo esperado e três observações consecutivas de ready. Registra máximo de um diff viewer. `maxDiffLines` e `maxCodeBlocks` foram zero em ambos os lados nesse probe; seu predicado também aceita o header e o viewer/texto de diff. Por isso, estas métricas não devem ser apresentadas como contagem completa de linhas pintadas pelo componente interno.

No cenário de streaming com review aberto, a abertura anterior ao stream também foi medida: primeiro ready 380,3 → 297,7 ms e stable 419,8 → 345,7 ms na mediana. Esses tempos de abertura não são somados ao `completionObservedMs`, cujo relógio começa depois da preparação.

### Resultado e documento de research

| Marco | Baseline 0/1/2, ms | Candidato 0/1/2, ms | Mediana e variação |
| --- | --- | --- | --- |
| Task visível | 136,8 / 132,2 / 156,4 | 160,3 / 129,6 / 125,4 | 136,8 → 129,6; −5,3% |
| Resultado visível | 212,9 / 212,9 / 224,8 | 203,7 / 179,5 / 165,3 | 212,9 → 179,5; −15,7% |
| Abrir documento | 442,3 / 443,9 / 439,0 | 363,8 / 368,7 / 357,1 | 442,3 → 363,8; −17,8% |

Todos os seis casos buscaram três páginas e conservaram 24.601 bytes. O spec real verifica título/estado do resultado, heading do documento, uma tabela, bloco de código exato, texto final, status vazio e ordem de cursores `[null, "research-page-1", "research-page-2"]`, além da sessão e revisão corretas. O digest do payload é idêntico. A prova cobre renderização e abertura reais de `current` nos dois produtos; não houve resultado simulado ou bypass do leitor paginado.

## Navegação original e sinal que motivou a confirmação

A navegação original está integralmente preservada em [navigation-baseline.ndjson](navigation-baseline.ndjson) e [navigation-candidate.ndjson](navigation-candidate.ndjson). A seção `navigationRaw` do [recibo](benchmark-receipt.json) liga os seis cenários × três repeats aos seus arrays internos: 30 trials de tabs V1, 60 de tabs V2 e 15 de hidratação por produto. Esses **105 trials internos** pertencem aos 18 casos Playwright; não são testes adicionais. Os 114 registros de página por produto incluem esses trials e os nove casos Home.

| Navegação | Mediana baseline → candidato | Observação |
| --- | ---: | --- |
| Abrir sessão a partir da Home, primeira observação completa | 366,1 → 337,2 ms | −7,9% nesta rodada |
| Abrir sessão a partir da Home, stable | 407,6 → 372,0 ms | −8,7% |
| Conteúdo antes do review | 3/3 true → 3/3 true | Ordem preservada |
| Fechar última aba, primeira observação completa | 150,9 → 210,6 ms | **+39,6%; sinal da rodada original** |
| Fechar última aba, stable | 231,5 → 282,8 ms | **+22,2%; sinal da rodada original** |

No fechamento, a piora está nas repetições 0 e 1; a repetição 2 do candidato melhora. O intervalo Home → linha de sessão permanece semelhante ou menor. Os leitores diretos de close/rota/Home e os cleanups examinados de F4/F5 permanecem iguais; não foi demonstrado que a extração causou a diferença, nem que ela é apenas ruído.

Os 105 trials aninhados de tabs/hidratação por versão têm zero wrong-destination/unknown/review-host-missing/replaced. Os seis modos de tab switch também têm zero blank samples. As medianas desses modos melhoram em sua maioria ou variam poucos pontos percentuais; suas distribuições completas e as caudas desfavoráveis de hidratação estão preservadas, sem serem usadas para cancelar o sinal de Home.

### Fechar a última aba: distribuição completa

Valores em milissegundos; a coluna repetição corresponde a `repeatEachIndex`. O índice é ordinal entre os dois jobs, não um pareamento aleatório no mesmo runner.

| Repetição | Home/aba removida: baseline → candidato | Todos os marcos: baseline → candidato | Todos estáveis: baseline → candidato | Home → linha: baseline → candidato |
| --- | ---: | ---: | ---: | ---: |
| 0 | 82,1 → 166,0 | 127,0 → 210,6 | 196,8 → 291,4 | 44,9 → 44,6 |
| 1 | 111,4 → 169,6 | 195,7 → 220,4 | 254,6 → 282,8 | 84,3 → 50,8 |
| 2 | 118,7 → 109,0 | 150,9 → 142,4 | 231,5 → 211,8 | 32,2 → 33,4 |
| Mediana | 111,4 → 166,0 | 150,9 → 210,6 | 231,5 → 282,8 | 44,9 → 44,6 |

A primeira observação de Home e a primeira observação de remoção da aba são simultâneas em todos os seis ensaios. O marco limitante de `all` é a linha de sessão da Home. Nenhum marco volta a false depois do primeiro sucesso.

A piora concentra-se **antes da primeira Home/remoção de aba**, não no intervalo seguinte até a linha aparecer. Nas duas repetições mais lentas do candidato, ainda há amostras negativas da Home em 125,7 e 121,4 ms; a baseline já a tinha observado positiva em 82,1 e 111,4 ms, respectivamente. Portanto, não é correto explicar toda a diferença simplesmente como uma observação positiva amostrada tarde. Ainda assim, carga do runner/browser pode atrasar o próprio commit/render, e estes dados não distinguem essa hipótese de custo de produto.

Há sobreposição das distribuições: `all.first` foi 127,0–195,7 ms na baseline e 142,4–220,4 ms no candidato; `all.stable`, 196,8–254,6 e 211,8–291,4 ms. A repetição 2 do candidato melhora os dois marcos. Cada repetição usou um worker diferente dentro do respectivo job (worker indexes 0, 1 e 2), mas os três pertencem à mesma alocação CI; não são três experimentos independentes de infraestrutura.

#### O que o instrumento mede

`measureNavigationMilestones` começa no listener de captura do click, observa o DOM depois de `requestAnimationFrame` + `setTimeout(0)` e verifica visibilidade/remoção. `firstObservedMs` é a primeira amostra positiva. `stableObservedMs` é o horário da terceira amostra consecutiva positiva. Não é um span direto de cleanup nem uma marca do compositor da GPU.

Os intervalos entre amostras variam. No candidato 0, por exemplo, há um intervalo de 81,6 ms entre duas amostras negativas anteriores à Home. Os NDJSON preservados conservam todas as amostras necessárias para reconstruir os intervalos e limites entre a última observação negativa e a primeira positiva; não interpolei um momento exato de render dentro desses intervalos.

### Abertura e ordem de renderização

O cenário de abertura mede **abrir uma sessão a partir da Home**, não renderizar a Home isoladamente.

| Métrica | Baseline, repetições 0/1/2 | Candidato, repetições 0/1/2 | Mediana e variação |
| --- | --- | --- | --- |
| Conteúdo + tab, primeira observação | 370,7 / 366,1 / 339,3 | 352,8 / 325,3 / 337,2 | 366,1 → 337,2 ms; −7,9% |
| Conteúdo + tab, estabilidade | 407,6 / 435,1 / 402,1 | 421,0 / 359,4 / 372,0 | 407,6 → 372,0 ms; −8,7% |
| Conteúdo aparece antes do review | true / true / true | true / true / true | Preservado em 6/6 |
| Amostras até observar essa ordem | 5 / 6 / 6 | 5 / 5 / 5 | Não é uma medição temporal em ms |

Esses controles não indicam uma desaceleração ampla da navegação. Tampouco anulam o sinal específico do fechamento, que atravessa a desmontagem da Session e a montagem da Home.

### Resultados aninhados: todos os modos

Cada linha abaixo contém **15 trials por versão**, agrupados em três repetições de cinco. As medianas são calculadas sobre os 15 valores brutos; não confundir com a mediana das três medianas do summary. Os NDJSON conservam os valores por trial e os summaries originais; `navigationRaw` no recibo indica os caminhos dos arrays.

| Modo | Primeira observação correta, baseline → candidato | Variação | Estabilidade, baseline → candidato | Variação |
| --- | ---: | ---: | ---: | ---: |
| Tab comum, cold | 145,4 → 135,0 | −7,2% | 200,3 → 197,0 | −1,6% |
| Tab comum, hot | 81,2 → 73,5 | −9,5% | 132,0 → 125,8 | −4,7% |
| V2, review fechado, cold | 123,5 → 118,5 | −4,0% | 169,5 → 171,3 | +1,1% |
| V2, review fechado, hot | 74,4 → 75,0 | +0,8% | 135,6 → 117,3 | −13,5% |
| V2, review aberto, cold | 122,5 → 113,9 | −7,0% | 219,2 → 206,6 | −5,7% |
| V2, review aberto, hot | 84,2 → 87,3 | +3,7% | 140,3 → 131,5 | −6,3% |
| Hidratação do parent, natural | 235,6 → 233,5 | −0,9% | 305,6 → 284,4 | −6,9% |

As medianas de primeira observação correta por repetição mostram a distribuição interna:

| Modo | Baseline 0/1/2 | Candidato 0/1/2 |
| --- | --- | --- |
| Tab comum, cold | 145,4 / 155,6 / 134,4 | 126,2 / 134,4 / 139,9 |
| Tab comum, hot | 82,9 / 80,7 / 83,3 | 72,2 / 74,0 / 73,5 |
| V2 fechado, cold | 104,1 / 136,3 / 132,5 | 134,9 / 127,5 / 115,6 |
| V2 fechado, hot | 74,9 / 72,9 / 84,7 | 77,6 / 69,6 / 75,4 |
| V2 aberto, cold | 124,1 / 123,0 / 116,4 | 114,4 / 115,2 / 107,8 |
| V2 aberto, hot | 82,3 / 88,1 / 86,4 | 80,5 / 91,2 / 89,1 |
| Parent natural | 218,2 / 232,5 / 259,0 | 214,4 / 233,5 / 242,3 |

Não escondi as caudas: na hidratação, o máximo de primeira observação correta sobe de 280,4 para 322,9 ms; o máximo estável sobe de 333,8 para 345,3 ms, apesar da mediana melhorar. Esses valores isolados não localizam uma causa, mas permanecem no relatório completo.

Nos 105 trials aninhados por versão, `wrongDestinationSamples`, `unknownSamples`, `reviewFileHostMissingSamples` e `reviewFileHostReplacedSamples` são todos zero. Nos seis modos de tab switch, `blankSamples` também é zero. A hidratação registra blanks esperados durante a espera: total 64 → 60 amostras, range 3–5 → 3–6. Não houve parent fetch nem history gate; os dois permanecem zero. As chamadas de lista somam 31 → 29, com uma repetição baseline tendo três e uma candidata tendo uma, demais duas. Não interpreto essa diferença como nova política: o modo, os dados e os atrasos do mock são iguais, e a saída correta permaneceu observada em todos os trials.

#### Workloads preservados

As fixtures mantêm 12 turns na sessão de origem, 72 na de destino, cinco trials por modo, 72 diffs para o caso V2, e modo `natural` para parent hydration. Este último usa um user e 14 assistants com o mesmo atraso de mensagens de 50 ms. A navegação da Home mantém os três casos e o estado de review correspondente. O fixture de timeline usa o mesmo transporte de eventos persistente e a mesma verificação de conexão única. Não houve redução de volume ou alteração de env para esta comparação.

### Confirmação curta concluída: o sinal persistiu

| Lado | Produto e snapshot | CI e artifact |
| --- | --- | --- |
| Baseline | Produto `96433910c3c3ba1f72f336e830d6576e1971f79a`; snapshot `54fed5f9e6437c054cfb4bf91f1f64ac89d61854` | [Run 47722758266](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47722758266), job `146313980218`, artifact `16018481119` |
| Candidato | Produto `f7c70ab38a3bc58545d45e7e7fe65e9d35f59618`, árvore `7a532b1c35446547138a0f969aeac5edce3182b8`; snapshot `4a4b68920a4fe8dee394736bacb499959d6a2264` | [Run 47723219772](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47723219772), job `146315444895`, artifact `16018666056` |

Os dois artifacts foram obtidos pelo GitHub MCP e tiveram seu ZIP conferido contra o digest publicado. Baseline: `3e9fa4a8a4111b496992f7cdd8d91b6abe1db3d077d9966d8a4bda25ee095150`; candidato: `8b16b04a1cb4f480afd2f07338e10547d8605ed8ebb16a39f229e96d969279a9`. Os nove registros `BENCHMARK` e nove `BENCHMARK_PAGE` de cada NDJSON foram comparados ao stdout do `playwright-runtime.json` correspondente.

**Nove passes por lado, zero retries, skips runtime, inesperados ou flaky.** Mesmo request: somente `home-tab-navigation-benchmark.spec.ts`, `current`, `env={}`, configuração performance existente, três repeats e um worker. Os skipped de descoberta `--list` não são confundidos com a execução. Os produtos dos dois snapshots e seus deltas de request constam no [recibo](benchmark-receipt.json). A árvore `packages/app-shell/src` do candidato desta confirmação é idêntica à do candidato `3fd8cc69` da primeira rodada; os SHAs de produto continuam registrados separadamente.

| Close da última aba, ms | Baseline repeats 0 / 1 / 2 | Candidato repeats 0 / 1 / 2 | Mediana baseline → candidata |
| --- | --- | --- | --- |
| Primeira observação de Home e remoção da aba | 121,7 / 156,1 / 100,1 | 162,3 / 149,6 / 208,7 | 121,7 → 162,3; **+40,6 ms / +33,4%** |
| Primeira observação completa, incluindo a linha de sessão | 166,9 / 210,3 / 146,1 | 233,7 / 199,5 / 247,3 | 166,9 → 233,7; **+66,8 ms / +40,0%** |
| Estabilidade completa | 233,3 / 273,4 / 214,4 | 338,8 / 270,4 / 309,3 | 233,3 → 309,3; **+76,0 ms / +32,6%** |
| Intervalo entre Home e linha, primeira observação | 45,2 / 54,2 / 46,0 | 71,4 / 49,9 / 38,6 | 46,0 → 49,9 ms |
| Intervalo entre primeira observação completa e estabilidade | 66,4 / 63,1 / 68,3 | 105,1 / 70,9 / 62,0 | 66,4 → 70,9 ms |

Os repeats 0 e 2 candidatos são mais lentos que seus ordinais de baseline; o repeat 1 é ligeiramente mais rápido. Os índices são apenas ordinais de jobs diferentes, sem pareamento aleatório de hosts. Todos os milestones permanecem verdadeiros após sua primeira observação. O repeat 2 candidato ainda observa Home/aba removida como falsos em 170,2 ms, enquanto a baseline correspondente já os observa verdadeiros em 100,1 ms. Assim, o resultado não pode ser reduzido exclusivamente ao último sample de estabilidade; ainda não identifica quanto do intervalo foi CPU, scheduling, carregamento de chunk ou montagem da Home.

O controle de **abrir uma sessão a partir da Home** ficou próximo da baseline nesta rodada: primeira observação 366,7 / 432,3 / 361,9 → 372,7 / 426,4 / 351,0 ms; medianas **366,7 → 372,7 ms (+1,6%)**. A estabilidade foi 433,2 / 499,2 / 421,2 → 430,0 / 491,0 / 417,2 ms; medianas **433,2 → 430,0 ms (−0,7%)**. O controle de staging continua `contentBeforeReview=true` nos seis casos. Isso mantém a atenção no retorno para Home; não demonstra, sozinho, que infraestrutura e scheduling estejam excluídos.

Esses 18 resultados de confirmação são separados dos 66 resultados originais. Não foram agrupados numa única distribuição nem apresentados como 42 execuções do mesmo produto candidato.

## Análise causal limitada que motivou a bissecção

### O intervalo medido inclui a primeira montagem de Home

O spec abre diretamente a URL da sessão, espera a timeline estável e então fecha a única aba. O relógio começa no click capturado pelo probe e termina em milestones DOM observados após rAF e `setTimeout(0)`. Portanto, ele inclui o fechamento da sessão, a transição de rota e a disponibilidade da Home; não é um cronômetro isolado de cleanup.

Em `packages/app-shell/src/app.tsx`, `NewHome` e Session são imports lazy separados. O entrypoint Web não chama `preloadAppRoutes`. Um novo agrupamento de código compartilhado pode modificar o trabalho de carregar/avaliar Home nessa primeira visita mesmo sem mudar seu arquivo. Isso é uma hipótese verificável por assets e resource timing, não evidência de que houve um novo download ou de que seu tamanho aumentou.

### O que F4/F5 podem mudar sem novos owners

| Região | Alteração real e mecanismo possível | Limite da evidência atual |
| --- | --- | --- |
| F4: `createSessionActionOwners` / `createSessionActions` | Dois limites de função, objetos de entrada/retorno e acessos `sessionActions.*` substituem bindings locais. Isso pode modificar alocação/escape de closures, inlining, JIT e momento de GC. | Os mesmos memos, mutations e cleanup são registrados nos pontos anteriores, sob o mesmo owner. Não foi encontrado trabalho novo proporcional ao número de mensagens ou uma nova operação no close. As pequenas alocações não explicam automaticamente 66,8 ms. |
| F4: imports estáticos movidos para `session-actions.ts` | A composição de chunks e código compartilhado de Session/Home pode mudar no build de produção. | Falta comparar os assets realmente emitidos e o carregamento durante a navegação. Fonte literal não prova tamanho/custo de bundle igual. |
| F5: projeção e fanout em folhas privadas | Fronteiras de função/ports e import graph podem alterar bundle e custo de eventos ou projeções próximos da navegação. | Corpos, referências de store/generation e lifetime permanecem preservados. Não há prova de evento adicional no close. O cache global conserva o contexto por servidor; fechar uma aba não equivale a descartá-lo. |
| Ambiente e probe | CPU/scheduler, rede local, browser e sampling podem deslocar a primeira observação e os dois samples seguintes. | A repetição enfraquece a explicação de ocorrência isolada, mas dois pares de hosts ainda não constituem ensaio causal. |

Não encontrei novo owner, subscription duplicada, mudança de ordem de cleanup, I/O síncrono ou timer novo que justifique declarar a causa encontrada. Também não uso a preservação literal para negar o resultado de desempenho.

### Parecer sobre os dois controles propostos

**O par existente é uma bissecção prática adequada de F4 no runtime JavaScript do browser.** Seus limites devem acompanhar o recibo:

| Controle | Estado do frontend |
| --- | --- |
| `faf6a4d427acdb821e71dee1cbc13b75dcdf07f0` | Anterior a F4; ainda sem as folhas de F5. |
| `c69a94d7b9ae99c06a91e0007ed8fdd82c976619` | F4 com contratos nominais corrigidos; ainda sem F5. Os dois arquivos de runtime F4 são os mesmos do produto final. |
| `f7c70ab38a3bc58545d45e7e7fe65e9d35f59618` | Em relação a `c69a94d7`, o frontend muda apenas nos quatro arquivos de F5: as duas fachadas e as duas folhas privadas. |

O diff completo `faf6a4d4` → `c69a94d7` possui **16 paths**. Dentro de `packages/app-shell/src` e `apps/web`, os únicos deltas são `pages/session.tsx` e a nova folha `pages/session/composer/session-actions.ts`. Os demais incluem documentação e provas, uma restauração de import no backend Atlas e outra no health probe Desktop. O fixture Home usa `mockOrchestraServer` e transporte persistente, não os fixtures nativos de Atlas nem owned serve Desktop. Manifests, lock, Bun, instalação, configuração, specs, fixtures e scripts do build Web permanecem iguais entre os dois controles.

Existe uma ressalva concreta de build: `packages/ui/src/styles/tailwind/index.css` declara `source("../../../../")`, alcançando `packages`. README/testes também alterados nesse intervalo podem participar da descoberta de tokens CSS. Não demonstrei alteração do CSS emitido. Assim, o par isola a região F4 de JavaScript, mas não autoriza dizer que os dois bundles compilados diferem exclusivamente em dois arquivos sem conferir seus outputs.

A recomendação inicial foi executar **o mesmo request Home9**, sem mudar workload, repeats, retries, timeout ou thresholds, nos dois commits. Essa bissecção foi executada pelo lead; os resultados e a conclusão limitada estão abaixo.

### Perfil de CPU: útil depois, mas a opção atual não captura Home

`TIMELINE_CPU_PROFILE` é lido pelos specs de streaming e research, que chamam `startTimelineProfile`; o spec Home não chama esse helper. Além disso, o request canônico de `test-ci` não admite essa variável no `env`. Ligar ou contornar essa flag não seria uma medição válida de close e não é recomendado.

O harness já oferece Chrome Performance tracing para todos os benchmarks por `startChromeTrace`, com `ORCHESTRA_PERFORMANCE_TRACE_DIR`; inclui CPU, timeline e user timing. Essa opção também não integra a allowlist do request normal e altera a sobrecarga, portanto precisaria de um diagnóstico separado e revisado, sem mudar a medição comum. Os marks existentes `orchestra.navigation.click`, `*.first` e `*.stable` delimitariam a janela relevante. Não habilitei profiling nem alterei o harness.

## Bissecção concluída: o efeito não foi localizado em F4/F5

| Controle | Snapshot / produto | Run, job e artifact |
| --- | --- | --- |
| Antes de F4 | `6dcab080ed769bd3273a8f08f09187cd980088ab` / `faf6a4d427acdb821e71dee1cbc13b75dcdf07f0` | [47724609378](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47724609378), job `146319836377`, artifact `16019162708` |
| F4 tipado, ainda sem F5 | `c40d49aa26d0800471f70128c6a47f80b28a3032` / `c69a94d7b9ae99c06a91e0007ed8fdd82c976619` | [47724612730](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47724612730), job `146319847817`, artifact `16019466632` |

Cada snapshot tem um único pai, o produto indicado, e acrescenta somente `.ci-run.json`; o blob do request é o mesmo nos dois: `fd2311bba5ba6e68fa7dbad20f4c0bf6d0440cf1`. Os ZIPs baixados via MCP coincidem com os digests GitHub: **`a14c00e74c27d0c92d9840ff646e278ca803c689628a896bf88ed16c028bdfad`** e **`27bbcf93e3ab9714f75645b1052ad8c6caf4871d4589c09c02673f1e1172dc36`**. Logs, artifacts runtime e os 18 payloads por lado foram cruzados sem perda. Ambos têm nove passes, zero retries/skips/flaky, mesma seleção, config e request da confirmação.

| Métrica, ms | Pré-F4 repeats 0 / 1 / 2 | F4 tipado repeats 0 / 1 / 2 | Mediana pré → F4 |
| --- | --- | --- | --- |
| Close, primeira observação completa | 140,5 / 251,1 / 220,6 | 205,4 / 252,2 / 244,8 | 220,6 → 244,8; **+11,0%** |
| Close, estabilidade completa | 226,2 / 326,8 / 290,7 | 240,3 / 344,1 / 318,3 | 290,7 → 318,3; **+9,5%** |
| Abrir sessão, primeira observação | 382,7 / 362,8 / 373,5 | 510,7 / 497,2 / 619,2 | 373,5 → 510,7; **+36,7%** |
| Abrir sessão, estabilidade | 464,0 / 392,4 / 428,7 | 549,9 / 577,5 / 722,3 | 428,7 → 577,5; **+34,7%** |

O controle de staging permaneceu verdadeiro em todas as repetições. Todas as distribuições e milestones individuais, não apenas medianas, estão em [home-pre-f4.ndjson](home-pre-f4.ndjson) e [home-f4-only.ndjson](home-f4-only.ndjson), com suas identidades fixadas no [recibo](benchmark-receipt.json).

### As seis observações separadas

| Produto / rodada | Close first / stable, ms | Abrir sessão first / stable, ms |
| --- | --- | --- |
| Baseline `96433910`, rodada original | 150,9 / 231,5 | 366,1 / 407,6 |
| Baseline `96433910`, confirmação | 166,9 / 233,3 | 366,7 / 433,2 |
| Pré-F4 `faf6a4d4` | 220,6 / 290,7 | 373,5 / 428,7 |
| F4 tipado `c69a94d7` | 244,8 / 318,3 | 510,7 / 577,5 |
| Composição `3fd8cc69`, rodada original | 210,6 / 282,8 | 337,2 / 372,0 |
| Composição `f7c70ab3`, confirmação | 233,7 / 309,3 | 372,7 / 430,0 |

**F4 e F5 não são necessários para aparecer o nível alto observado**, pois o controle pré-F4 já o apresenta. A diferença pré-F4 → F4 desta rodada não pode ser atribuída com segurança a F4: o job F4 também piorou muito na abertura, e a composição final com os mesmos arquivos F4 não reproduziu essa piora de abertura. Isso não prova que toda diferença é ruído; mostra que esta bissecção entre hosts não isolou um custo de código.

Na fonte browser, baseline `96433910` → pré-F4 altera somente Board entry/controller. A seleção de arquivos de Web/UI/Session/helpers permaneceu igual; o manifesto Schema acrescentou três exports para fontes já existentes. Isso deixa possíveis diferenças de composição do bundle e de ambiente, sem apontar um novo callback de Session. Não há justificativa para reescrever cleanup, remover guards ou reverter F4/F5 apenas com estes dados.

O [recibo](benchmark-receipt.json), em `contractsByProduct`, contém os cinco arquivos de contrato/governança com Git blob e SHA-256 em cada produto observado, incluindo os **cinco produtos** desta etapa histórica; a ausência de `modularity-contracts.md` na baseline anterior ao freeze é registrada explicitamente. Os recibos antigos permanecem preservados, com seus próprios digests e atribuição de produto.

## Desenho aprovado antes do diagnóstico ABBA

O plano aprovado antes da execução foi **um único job Linux com A1–B1–B2–A2**: A é baseline `96433910`; B seria o HEAD composto após os ajustes de provas. A execução concluída, atribuída a B=`f766a88f`, está documentada na seção seguinte. Cada slot usa o request Home9 oficial, portanto são 36 casos no total e seis observações de close por produto. Os dois pares adjacentes A1/B1 e B2/A2 reduzem o confundimento de host e equilibram uma tendência temporal simples; não eliminam toda variação do sistema.

O [driver executado e imutável](https://github.com/gustavomhss/hugr-orchestra/blob/0c41f63dd6235cf5ac15059a0652b31186531e61/.github/workflows/modularity-home-abba.yml) mantém os comandos de `test-ci.yml`, `validateRequest`, `playwrightArgs`, listagem e execução, Node/Bun/Chromium/setup/Omni oficiais, um worker, três repeats e zero retries. Recria build, servidor e browser por invocação; a configuração continua `reuseExistingServer=false`. A fonte é conferida antes e depois de cada slot. Evidências e bundles emitidos ficam fora do checkout, antes da próxima troca. O SHA do driver QA é registrado separadamente do HEAD de produto realmente medido; `GITHUB_SHA` não é falsificado.

Nos dois jobs de bissecção, build + execução levaram 55,6 e 72,1 segundos; os workflows completos, aproximadamente 186 e 172 segundos. Quatro setups completos sequenciais sugerem cerca de **9–13 minutos**, incluindo evidência, com variação por cache/rede. O teto continua sendo os **45 minutos existentes**. Não haverá repetição automática além dos quatro slots e não será criado um limiar para fazer o gráfico ficar verde.

### O que o contrato exige e o que permite concluir

O [AGENTS de performance](https://github.com/gustavomhss/hugr-orchestra/blob/f7c70ab38a3bc58545d45e7e7fe65e9d35f59618/packages/app-shell/e2e/performance/AGENTS.md) determina assertar conclusão do cenário e coleta de métricas, proibindo limiares de performance dependentes da máquina. O [freeze frontend](https://github.com/gustavomhss/hugr-orchestra/blob/f7c70ab38a3bc58545d45e7e7fe65e9d35f59618/docs/architecture/modularity-contracts.md) exige workload de produção comparável, métricas completas e retenção dos dados; métricas ausentes, não conclusão ou workloads incomparáveis impedem uma alegação de preservação. Não existe orçamento numérico congelado para Home nem requisito de porcentagem máxima.

Os benchmarks atuais satisfazem as condições objetivas de conclusão/coleta. **Aceitar a mudança estrutural com as latências e a incerteza explicitamente registradas é compatível com esse contrato; afirmar ausência de regressão de latência não é.** A recomendação prévia foi gastar uma comparação ABBA limitada por causa da repetição de +66,8/+76,0 ms e do pedido de extremo cuidado. Se a observação continuar ambígua, encerrar retestes automáticos e preservar o limite. Se a diferença aparecer de forma consistente nos dois contrastes pareados, registrar o finding e decidir entre aceitar o custo observado ou investigar mecanismo com o Chrome trace já existente, sob autorização/revisão próprias. Nenhuma correção de lifecycle é proposta sem evidência causal.

## ABBA concluída no mesmo runner: contraste e limite final

O diagnóstico autorizado completou **A1–B1–B2–A2**, com **36 casos aprovados, zero retries, zero skips e zero flaky**, sem repetir nenhum slot. Os três cenários Home foram executados três vezes em cada slot. O request, os 17 inputs do harness e os parâmetros de produção são iguais; cada invocação refez build/servidor/browser. A fonte foi conferida antes e depois de cada slot, sem alteração de arquivos rastreados.

**O aumento de aproximadamente 40% observado nas duas comparações anteriores não se reproduziu como efeito consistente nos dois contrastes adjacentes deste mesmo runner.** O primeiro par ainda registra +10,1% na primeira observação completa, enquanto o segundo registra −28,8%. A estabilidade não aumentou em nenhum dos dois contrastes. Isso enfraquece a atribuição de uma piora estável ao refactor; não prova ganho causal nem equivalência de latência.

### Proveniência efetivamente executada

| Elemento | Identidade |
| --- | --- |
| Produto A | `96433910c3c3ba1f72f336e830d6576e1971f79a`, árvore `26ed29abb89d4e08a550d07bfb0c35ef3c8a0a86` |
| Produto B | `f766a88f64253e20adce47362723ea856af7228b`, árvore `d368b11365030f902e4f2b539d930b8ce748696a` |
| Driver QA | `0c41f63dd6235cf5ac15059a0652b31186531e61`, árvore `6cf3420b4e14f549ca1e5b5fdd1f996f17d84566`; filho único de B, adicionando somente o workflow temporário |
| Execução | [Run 47728388745](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47728388745), job `146331846624`, attempt 1 |
| Artifact | `16020349910`, `modular-home-abba-47728388745-1`, **192.191.688 bytes** |
| SHA-256 do ZIP verificado | `b89c83b14b3c58d663d35b88ee33f6f4151aae165671a3eb03f11ce1b880abc5` |
| SHA-256 do workflow materializado | `4205eff8a1023062b75d718f80f7e6d9fd07195f8c5ef02b463ba061759b0a84` |
| SHA-256 do request original | `bbd1415415b00bb30d049f16d9ff91cf38b404db37faca3739f34fd69685fe0c` |

O workflow iniciou às 01:20:28 UTC de 7/dez/2026 e terminou às 01:27:26 UTC: **6 min 58 s**, dentro do teto preservado de 45 minutos. O SHA de controle QA permaneceu em `GITHUB_SHA`; os recibos de request/renderer usam o HEAD de A ou B efetivamente verificado. O job executou em um único runner Linux x64, Chromium, um worker, três repeats por cenário, renderer `current`, `env={}` e servidor de produção com `reuseExistingServer=false`.

A submissão anterior, [47727576080](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47727576080), pertence ao QA `86d50b737c881d98ee8c807b5bea044af581330d` e falhou antes de iniciar jobs: **zero medições**. A incompatibilidade de `runner.temp` no `jobs.paired.env` é uma inferência sustentada pela [referência oficial de contextos](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#context-availability), não uma annotation que tenhamos lido. A correção mudou somente a inicialização de `ABBA_ROOT`, sem tocar medição, ordem ou workload. Essa falha permanece no histórico; não foi uma repetição de amostras executadas.

### Todas as repetições observadas

Tempos em milissegundos, repeats 0 / 1 / 2. As colunas preservam a ordem dos slots. Nenhum valor foi descartado.

| Cenário / métrica | A1 | B1 | B2 | A2 |
| --- | --- | --- | --- | --- |
| Fechar última aba — primeira observação completa | 199,1 / 153,2 / 225,3 | 181,2 / 219,3 / 221,4 | 170,9 / 132,0 / 151,2 | 161,6 / 212,3 / 216,8 |
| Fechar última aba — estabilidade completa | 273,6 / 225,1 / 278,6 | 218,5 / 302,4 / 272,0 | 226,1 / 216,6 / 203,3 | 213,8 / 276,3 / 289,0 |
| Abrir sessão — primeira observação completa | 403,4 / 387,9 / 362,8 | 349,0 / 333,8 / 337,6 | 363,6 / 329,6 / 353,1 | 357,5 / 350,0 / 339,3 |
| Abrir sessão — estabilidade completa | 454,1 / 463,3 / 440,8 | 385,4 / 390,3 / 380,6 | 407,8 / 361,5 / 415,7 | 418,4 / 388,8 / 366,5 |

O controle **stages the review body after cold session content** manteve `contentBeforeReview=true` em **12/12 execuções**. Seus números de samples observados, que não são orçamento de tempo, foram:

| Slot | Repeats 0 / 1 / 2 | Resultado |
| --- | --- | --- |
| A1 | 5 / 5 / 5 | true / true / true |
| B1 | 6 / 7 / 5 | true / true / true |
| B2 | 7 / 5 / 7 | true / true / true |
| A2 | 5 / 6 / 6 | true / true / true |

### Contrastes adjacentes na direção candidato − baseline

No segundo par a ordem cronológica é B2→A2, mas o sinal abaixo continua sendo **B2 menos A2**. As medianas são calculadas dentro de cada bloco de três repeats; não tratamos o índice ordinal como pareamento aleatório independente.

| Cenário / métrica | Mediana A1 → B1 | B1 − A1 | Mediana A2 → B2 | B2 − A2 |
| --- | --- | --- | --- | --- |
| Close — primeira observação completa | 199,1 → 219,3 | 20,2 ms / 10,1% | 212,3 → 151,2 | -61,1 ms / -28,8% |
| Close — estabilidade completa | 273,6 → 272,0 | -1,6 ms / -0,6% | 276,3 → 216,6 | -59,7 ms / -21,6% |
| Abrir sessão — primeira observação completa | 387,9 → 337,6 | -50,3 ms / -13,0% | 350,0 → 353,1 | 3,1 ms / 0,9% |
| Abrir sessão — estabilidade completa | 454,1 → 385,4 | -68,7 ms / -15,1% | 388,8 → 407,8 | 19,0 ms / 4,9% |

### Distribuições conjuntas descritivas: seis valores por produto

Esta combinação resume apenas os slots deste runner. As rodadas anteriores continuam separadas e não entram nestas medianas. Os seis valores de cada produto não constituem seis alocações independentes de infraestrutura.

| Cenário / métrica | Baseline: mínimo / mediana / máximo | Candidato: mínimo / mediana / máximo | Diferença de mediana |
| --- | --- | --- | --- |
| Close — primeira observação completa | 153,2 / 205,70 / 225,3 | 132,0 / 176,05 / 221,4 | -29,65 ms / -14,4% |
| Close — estabilidade completa | 213,8 / 274,95 / 289,0 | 203,3 / 222,30 / 302,4 | -52,65 ms / -19,1% |
| Abrir sessão — primeira observação completa | 339,3 / 360,15 / 403,4 | 329,6 / 343,30 / 363,6 | -16,85 ms / -4,7% |
| Abrir sessão — estabilidade completa | 366,5 / 429,60 / 463,3 | 361,5 / 387,85 / 415,7 | -41,75 ms / -9,7% |

No close, a primeira observação de Home/remoção da aba teve medianas **149,6 / 162,1 / 95,9 / 160,9 ms** em A1/B1/B2/A2. O intervalo Home→linha teve **49,5 / 39,5 / 69,8 / 41,8 ms**. A latência total varia por mais de uma etapa, sem uma nova operação de cleanup identificada. Nenhum milestone observado voltou a falso nos 24 casos de abertura/fechamento.

### Builds e integridade dos dados

Os **2.287 membros de produção de cada slot** foram lidos e hasheados diretamente no ZIP contra o respectivo manifesto; não extraí os bundles para o disco. Os inventários de A1/A2 são idênticos entre si, e os de B1/B2 também. Essa igualdade vale para as repetições do mesmo produto dentro deste run.

| Slot | Membros | Bytes descompactados de produção | SHA-256 do manifesto |
| --- | ---: | ---: | --- |
| A1 | 2287 | 122491034 | `fd23398ca7dced474cb81eb9d0dffa5834f99b96e2b3e26c44bb1036fe43d9c1` |
| B1 | 2287 | 122511405 | `3bd47bda6b0d44052bd7f3f13b38661c0a93f719c75b9261dce5c25dcfb00436` |
| B2 | 2287 | 122511405 | `3bd47bda6b0d44052bd7f3f13b38661c0a93f719c75b9261dce5c25dcfb00436` |
| A2 | 2287 | 122491034 | `fd23398ca7dced474cb81eb9d0dffa5834f99b96e2b3e26c44bb1036fe43d9c1` |

O tamanho do inventário completo de B excede o de A em **20.371 bytes**. Isso inclui todos os assets emitidos e não representa bytes transferidos no close, tamanho isolado de JavaScript, nem custo causal de uma rota. Não foi coletado um perfil de CPU nesta observação.

Os **72 registros brutos** — 36 `BENCHMARK` e 36 `BENCHMARK_PAGE` — correspondem aos stdout dos JSONs runtime e aos eventos dos logs do job, incluindo identidades de repetição. O [recibo ABBA](home-abba-receipt.json) registra os hashes dos quatro segmentos do NDJSON combinado, os cinco contratos por produto, os 17 inputs medidos, cada cenário/slot, as fontes antes/depois e os manifests de build. Nenhum log bruto ou token de controle faz parte do pacote de evidência proposto para integração.

| Slot | Segmento do raw combinado | Bytes do segmento | SHA-256 do segmento |
| --- | --- | ---: | --- |
| A1 | [home-abba.ndjson](home-abba.ndjson), registros 1–18 | 15388 | `6d71207daef3d30fffc1633774d9b838b6dbd42fe9f1e62521c086ab9e2d05a3` |
| B1 | [home-abba.ndjson](home-abba.ndjson), registros 19–36 | 16602 | `377a4ef7636aaf64d14ca144cc84803ef0e21e62afaf67ec2660f9a865511651` |
| B2 | [home-abba.ndjson](home-abba.ndjson), registros 37–54 | 16094 | `a63fe2206038f0b9e72833af7ec498f2ff35da1bd0d50b018cd73d777d7ea08a` |
| A2 | [home-abba.ndjson](home-abba.ndjson), registros 55–72 | 16269 | `bcedfe0d3b206dd7f77c62aa7a724e39bdd5bfcc244138e4fe0dec02a460944c` |

A concatenação preservada na ordem A1–B1–B2–A2 está em [home-abba.ndjson](home-abba.ndjson): **64353 bytes**, SHA-256 **`6b2d0bd318c2c43706d997381d91bffdf6643d00172a4ab36faa04719bfd752c`**. Ela mantém o envelope original e todos os payloads, sem inserir novos eventos ou remover amostras.

### Decisão após o diagnóstico delimitado

**Recomendo encerrar a investigação automática de desempenho nesta etapa.** As obrigações objetivas existentes de conclusão, coleta e comparabilidade foram cumpridas. A piora histórica de Home permanece registrada, mas o ABBA não a reproduziu como um efeito positivo consistente de B nos dois pares. Não há evidência suficiente para uma alteração especulativa de owners, cancelamento ou cleanup.

Esse parecer permite aceitar a reorganização com as observações e limites registrados. Ele **não** afirma ausência absoluta de regressão, equivalência estatística ou ganho causal de velocidade. Um runner, quatro slots e ordem fixa ainda podem conter efeitos de cache de sistema, aquecimento e scheduling. Nenhum p-valor, limiar novo, descarte de outlier ou nova medição automática foi usado para encerrar o diagnóstico.

**Atribuição de integração:** B continua sendo `f766a88f/tree d368b113`. Avanços concorrentes de dev e uma união posterior não passam a ser o produto medido. A fonte App/Web igual não prova, sozinha, identidade de um bundle posterior, inclusive pela descoberta ampla de tokens CSS via Tailwind. A reconciliação dessa união terá recibo separado; este relatório não a substitui nem afirma igualdade de seus assets emitidos.

## Leitura adequada para a PR

O que está estabelecido: execução completa dos onze cenários e seus repeats, assertions funcionais verdes, workload/renderer de produção preservados, entrega/consumo final e integridade de ancoragem/conteúdo, com tempos observados registrados sem perda.

O que não está estabelecido: ganho causal de velocidade por F4/F5, equivalência visual detalhada, desempenho numa máquina sem throttle ou causa da variação Home. O aumento persistiu na confirmação entre jobs e não se sustentou nos dois contrastes do ABBA; o diagnóstico autorizado está encerrado com esse limite. Também não se deve tratar esses benchmarks como a rodada completa de testes Linux; o driver epic tem escopo e recibos próprios.

Esta análise foi feita somente sobre Git e artifacts concluídos. Não executou testes, build, instalação, typecheck, formatter, runtime ou alterações de produto. Este pacote conserva os dados brutos e os recibos de proveniência; ZIPs, logs brutos, bundles e métricas derivadas duplicadas não fazem parte dos arquivos de referência.
