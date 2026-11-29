# ENG-11 — evidência de desempenho

A qualificação preserva a primeira matriz completa e acrescenta a matriz final de Core após a contabilização incremental do cache. Os pares usam o mesmo runner, runtime e harness dentro de cada célula. As células não são agrupadas em uma latência média de produto.

Fonte final de Core: [`64c2c0008cbbda5d5fac7cc21a746599e061b218`](https://github.com/gustavomhss/hugr-orchestra/commit/64c2c0008cbbda5d5fac7cc21a746599e061b218), árvore `9cc098815a504ecdbecd541794335783341463fb`. Baseline histórico: [`7170738e0ac4dc1d43aca87961855e96f5fa4180`](https://github.com/gustavomhss/hugr-orchestra/commit/7170738e0ac4dc1d43aca87961855e96f5fa4180).

Os 54 registros de medição, amostras individuais, metadados dos artefatos, fontes/árvores/blobs/harnesses e hashes dos arquivos originais estão em [history-matrices.json](evidence/history-matrices.json). São 36 registros da matriz original e 18 da matriz final de Core. A medição original de Claude é reutilizada com identidade de run preservada e blobs de host, delivery e harness iguais aos da fonte final.

## Objetivos de componente adotados

O contrato está em [session-history-benchmarks.md](../../specs/v2/session-history-benchmarks.md). Os quatro aceites originais de ENG-11 permanecem no ledger; a decisão de A4 explicita objetivos do componente baseados no baseline e no orçamento de cache adotado.

| Objetivo | Resultado |
| --- | --- |
| Cache retido estimado ≤ 32 MiB | 9/9 células; máximo observado 28.68 MiB. |
| Decodificação limitada ao boundary + novas linhas em hit elegível | 5/5 células elegíveis. As 4 restantes têm evicções/misses e permanecem nas tabelas. |
| Claude already-delivered warm p95 ≤ baseline pareado | 9/9 células, 40 amostras por variante em cada célula. |

O orçamento de 32 MiB limita o custo estimado retido pelo cache após sua atualização. RSS, heap, arrays temporários e históricos mantidos pelo consumidor são medidas distintas. As medições de processo abaixo não recebem um limite de 32 MiB.

A matriz final de Core tem **4 de 9 células com warm p95 maior que o baseline pareado**. Essas regressões são reportadas sem alterar um gate para acomodá-las. Não foi atribuído um SLO numérico de latência end-to-end, de provedor ou de produção.

## Core final: latência pareada

Cada célula executa um cold pass e 40 amostras warm por variante (40/5/1 passes para 1/8/40 sessões). Valores em ms; setas representam baseline → candidato. Cold com uma sessão tem uma amostra, portanto seu p95 não estima uma população de produção.

| Mensagens × sessões | Cold p50 | Cold p95 | Warm p50 | Warm p95 | Δ warm p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219451924) | 31.905 → 32.669 | 31.905 → 32.669 | 0.818 → 0.674 | 1.265 → 1.053 | -16.74% |
| [1,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219455355) | 15.811 → 16.589 | 25.186 → 27.532 | 10.015 → 0.457 | 14.611 → 1.094 | -92.51% |
| [1,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219458486) | 14.229 → 16.548 | 25.856 → 28.434 | 13.551 → 0.592 | 16.456 → 0.869 | -94.72% |
| [10,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219461793) | 130.728 → 141.061 | 130.728 → 141.061 | 0.906 → 0.573 | 1.683 → 0.984 | -41.52% |
| [10,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219465545) | 126.561 → 161.770 | 224.690 → 253.189 | 118.125 → 171.037 | 129.930 → 196.388 | +51.15% |
| [10,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219468483) | 75.338 → 110.064 | 84.754 → 135.596 | 73.442 → 109.896 | 83.511 → 134.497 | +61.05% |
| [50,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219472065) | 435.963 → 494.807 | 435.963 → 494.807 | 1.836 → 0.759 | 3.378 → 1.689 | -50.00% |
| [50,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219476357) | 380.145 → 471.107 | 430.808 → 488.307 | 376.741 → 467.624 | 413.812 → 484.422 | +17.06% |
| [50,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219480397) | 364.586 → 454.569 | 396.485 → 472.620 | 351.535 → 451.615 | 383.581 → 473.512 | +23.45% |

## Core final: memória e decodificação

RSS/heap são picos amostrados após operações e podem perder picos entre amostras. O baseline não expõe contadores de decode/cache; seus valores continuam null na evidência. O limite histórico do baseline era quatro janelas; o candidato seleciona pelo orçamento de bytes, até 64 janelas. Sete janelas do cenário de 10 mil mensagens podem caber no orçamento onde o baseline conserva quatro; oito ou quarenta sessões em rotação ainda podem provocar misses a cada leitura.

| Mensagens × sessões | Pico RSS MiB B → C | Pico heap MiB B → C | Cache estimado MiB | Janelas retidas | Linhas decodificadas | Bytes decodificados | Δ decode após cold / objetivo hit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| [1,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219451924) | 186.76 → 156.87 | 19.33 → 19.21 | 0.40 | 1 | 1,040 | 167,330 | 40 / ≤ 40 |
| [1,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219455355) | 231.98 → 199.33 | 41.29 → 25.86 | 3.23 | 8 | 8,040 | 1,293,560 | 40 / ≤ 40 |
| [1,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219458486) | 230.62 → 219.14 | 42.62 → 47.77 | 16.21 | 40 | 40,040 | 6,442,040 | 40 / ≤ 40 |
| [10,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219461793) | 229.48 → 202.90 | 27.89 → 27.82 | 4.08 | 1 | 10,040 | 1,625,370 | 40 / ≤ 40 |
| [10,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219465545) | 327.78 → 378.96 | 75.90 → 116.15 | 28.54 | 7 | 480,000 | 77,706,720 | 400,000; misses/evicções |
| [10,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219468483) | 498.35 → 572.35 | 76.99 → 120.25 | 28.68 | 7 | 800,000 | 129,511,200 | 400,000; misses/evicções |
| [50,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219472065) | 347.16 → 302.50 | 77.02 → 76.47 | 20.56 | 1 | 50,040 | 8,145,410 | 40 / ≤ 40 |
| [50,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219476357) | 868.72 → 604.80 | 243.84 → 99.20 | 20.56 | 1 | 2,400,000 | 390,666,720 | 2,000,000; misses/evicções |
| [50,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219480397) | 1,670.99 → 1,371.57 | 269.32 → 100.05 | 20.65 | 1 | 4,000,000 | 651,111,200 | 2,000,000; misses/evicções |

A contabilização do prefixo usa o custo já conhecido e atualiza boundary + delta. A cópia de referências em slice/concat continua O(H). O custo de decode por hit não deve ser descrito como custo O(delta) de toda a leitura.

## Claude: caminho já entregue

Os pares abaixo medem seleção de histórico sem consulta ao SDK, ferramentas ou escrita de estado. Cada célula tem 40 amostras warm. A migração inicial do candidato é medida separadamente; provider latency, entrega de novo prompt e duração de um turno completo ficam fora deste cenário.

| Mensagens × sessões | Warm p50 ms B → C | Warm p95 ms B → C | Razão p95 C/B | Migração p95 ms | Estado persistido bytes B → C |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218412221) | 5.269 → 0.201 | 5.687 → 0.330 | 0.0580686 | 4.409 | 21,905 → 56 |
| [1,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218415936) | 3.171 → 0.136 | 3.464 → 0.241 | 0.0696552 | 8.260 | 175,240 → 448 |
| [1,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218420605) | 3.264 → 0.057 | 3.529 → 0.083 | 0.0235993 | 3.298 | 906,200 → 2,240 |
| [10,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218425009) | 144.853 → 0.191 | 146.460 → 0.340 | 0.00231863 | 11.209 | 228,905 → 57 |
| [10,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218428938) | 258.032 → 0.083 | 283.345 → 0.177 | 0.000624669 | 7.826 | 1,831,240 → 456 |
| [10,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218432642) | 157.729 → 0.137 | 167.577 → 0.184 | 0.00109652 | 11.085 | 9,456,200 → 2,280 |
| [50,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218436910) | 8,770.523 → 0.158 | 9,387.238 → 0.263 | 2.8008e-05 | 56.746 | 1,188,905 → 58 |
| [50,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218440666) | 7,757.553 → 0.132 | 7,990.025 → 0.245 | 3.06507e-05 | 45.737 | 9,511,240 → 464 |
| [50,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218444623) | 6,078.499 → 0.053 | 6,384.796 → 0.075 | 1.18021e-05 | 36.814 | 49,056,200 → 2,320 |

A redução do estado persistido não é uma afirmação de redução de heap. Abaixo estão os cold p50/p95 e os picos amostrados de processo, incluindo aumentos. Os contadores de bytes decodificados apresentados nesta qualificação pertencem ao leitor Core; o harness Claude registra tamanho de estado, não um contador de bytes decodificados.

| Mensagens × sessões | Cold p50 ms B → C | Cold p95 ms B → C | Pico RSS MiB B → C | Pico heap MiB B → C |
| --- | ---: | ---: | ---: | ---: |
| [1,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218412221) | 8.809 → 3.326 | 8.809 → 3.326 | 244.12 → 194.50 | 21.83 → 38.76 |
| [1,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218415936) | 3.209 → 0.192 | 5.975 → 2.786 | 285.41 → 221.57 | 39.18 → 38.50 |
| [1,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218420605) | 3.329 → 0.149 | 4.362 → 0.305 | 299.08 → 244.70 | 53.39 → 54.53 |
| [10,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218425009) | 130.483 → 3.508 | 130.483 → 3.508 | 290.41 → 234.04 | 42.95 → 41.43 |
| [10,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218428938) | 253.094 → 0.125 | 269.157 → 2.578 | 335.41 → 269.97 | 72.05 → 71.25 |
| [10,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218432642) | 155.201 → 0.208 | 171.092 → 0.365 | 548.23 → 505.56 | 194.19 → 204.07 |
| [50,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218436910) | 8,658.376 → 3.131 | 8,658.376 → 3.131 | 301.97 → 269.43 | 61.79 → 61.48 |
| [50,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218440666) | 7,810.722 → 0.164 | 8,109.297 → 3.183 | 629.84 → 582.00 | 203.12 → 191.82 |
| [50,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218444623) | 6,095.376 → 0.096 | 6,384.443 → 0.233 | 1,971.69 → 1,692.52 | 833.46 → 839.43 |

## Matriz original de Core preservada

Esta é a primeira qualificação, antes da contabilização incremental do custo do prefixo. Ela usa três warm passes por variante (3/24/120 amostras conforme 1/8/40 sessões). Seus runs são diferentes dos runs finais; uma comparação entre as duas rodadas não constitui experimento pareado. Todos os registros originais, inclusive memória/cold/amostras, foram mantidos.

| Mensagens × sessões | Amostras warm | Warm p50 ms B → C | Warm p95 ms B → C | Δ warm p95 |
| --- | ---: | ---: | ---: | ---: |
| [1,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218412221) | 3 | 0.787 → 1.318 | 1.299 → 1.461 | +12.43% |
| [1,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218415936) | 24 | 9.017 → 0.689 | 14.389 → 1.252 | -91.30% |
| [1,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218420605) | 120 | 8.240 → 0.417 | 10.716 → 0.676 | -93.69% |
| [10,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218425009) | 3 | 1.271 → 1.454 | 2.094 → 2.627 | +25.45% |
| [10,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218428938) | 24 | 75.364 → 113.796 | 95.331 → 138.853 | +45.65% |
| [10,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218432642) | 120 | 121.306 → 157.523 | 132.692 → 185.511 | +39.81% |
| [50,000 × 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218436910) | 3 | 2.656 → 5.342 | 3.957 → 6.703 | +69.38% |
| [50,000 × 8](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218440666) | 24 | 391.266 → 472.824 | 415.329 → 486.645 | +17.17% |
| [50,000 × 40](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218444623) | 120 | 383.781 → 456.616 | 414.228 → 481.573 | +16.26% |

## Proveniência e limites de conclusão

O analisador verifica conclusões success dos runs, igualdade do runner/runtime entre variantes, SHA e tree contra cada snapshot, blobs de código e harness contra Git, contagem das amostras e recálculo de p50/p95. Os dois módulos históricos são executados sob o runtime/dependências do candidato; não se compara a aplicação histórica inteira.

Os dados sustentam os objetivos de componente descritos acima. Um SLO de latência de produto requer população, carga, janela de medição, fronteira de serviço e orçamento de latência adotados. Esses elementos não são inferidos de um benchmark de caminho sem trabalho.
