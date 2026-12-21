# Atlas R36 — diagnóstico histórico da seleção local

A redução usa os 102 cliques de seleção do [run R35 47133493251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133493251), fonte `b96c055f5f416b246773cc05c07f6239d888f9e0` e snapshot `0bcf20c15fb5211da09fd0643662943881ab6c22`. O [resultado](r35-selection.json) vincula o ZIP preservado aos três recibos originais. O [redutor](reduce-r35.py) confere os hashes, os índices dos repeats e das amostras, o relógio e o vínculo de cada clique. Execute `python3 reduce-r35.py` para reproduzir a análise offline.

| Intervalo do navegador | p50 | p95 |
| --- | ---: | ---: |
| Clique → início do processamento | 1,6 ms | 1,8 ms |
| Processamento do clique | 13,7 ms | 14,6 ms |
| Fim do processamento → DOM útil observado | 168,2 ms | 180,0 ms |
| DOM útil observado → recibo do bitmap | 222,7 ms | 237,2 ms |

Cada intervalo é calculado dentro da própria amostra antes do cálculo do percentil nearest-rank. O intervalo entre DOM e bitmap sozinho superou os 100 ms em todos os 102 cliques, com mínimo de 159,9 ms. No [helper fixado da R35](https://github.com/gustavomhss/hugr-orchestra/blob/b96c055f5f416b246773cc05c07f6239d888f9e0/packages/app-shell/e2e/performance/atlas/atlas-measurement.ts#L80-L117), o intervalo inclui a leitura do timestamp do clique, a captura CDP do bitmap e uma segunda inspeção do DOM no navegador. Os dados não separam o custo de cada etapa nem estabelecem um piso universal.

A seleção permanece **NOT_CERTIFIED** no [protocolo primário](../../performance-protocol.json), cujo bitmap p95 R35 foi de 428,6 ms. O Event Timing suplementar tem p95 de 92–100 ms. O processamento do clique tem margem na R35, mas otimizar só esse trecho não explica como atingir 100 ms no recibo primário observado. Esta é uma análise da coleta histórica. Nenhum tempo foi descontado, nenhum protocolo foi alterado e nenhuma medição R36 foi inferida.
