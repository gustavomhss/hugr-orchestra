# R34 — leitura pareada dos recursos R33

Esta análise offline reutiliza as 102 navegações originais do run [47106624728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106624728), snapshot `fd09a085ed49ef77597b3d1c33173d2858f7190b`. Não executa o produto e não acrescenta uma população R34 de desempenho.

O [relatório completo](resource-waits.json.gz) preserva todas as linhas, os recursos pareados, os índices originais, hashes de entrada, grupos por ordem de eventos e testemunhas dos percentis. [preservation.json](preservation.json) registra os hashes e tamanhos antes e depois do gzip. A classificação é **RESOURCE_TIMING_ASSOCIATION_ONLY_NOT_A_CAUSAL_OR_PERFORMANCE_ACCEPTANCE_VERDICT**.

## Resultado

O JavaScript do workspace terminou de chegar antes do fim da resposta de snapshot em **102/102 navegações**, com pelo menos **22,7 ms** de antecedência. O CSS do workspace e todos os recursos de scripts/fontes registrados também terminaram antes. Não há espera direta pela entrega desses bytes após o `responseEnd` do snapshot nos recursos observados. Isso não prova completude do buffer, conclusão de compilação/avaliação ou prontidão visual.

| Intervalo por navegação | p50 | p95 |
| --- | ---: | ---: |
| Workspace JS: request até headers | 1.308,7 ms | 1.436,4 ms |
| Workspace JS: headers até fim da transferência | 2,0 ms | 5,3 ms |
| Snapshot: fim da resposta até observação DOM | 475,8 ms | 1.349,0 ms |

Os intervalos são calculados por linha antes da agregação. P95 é nearest-rank, posição 97 de 102; não há subtração ou soma de percentis, exclusão de outliers ou desconto de overhead.

O workspace JS terminou antes do request do snapshot em oito navegações, entre request e headers em 28 e durante a transferência do corpo em 66. A espera por headers frequentemente acompanha a do snapshot; a transferência dos 322.762 bytes do script é curta. Essa associação permite investigar serviço e agendamento concorrentes, mas não identifica o responsável pela espera nem demonstra bloqueio do event loop do servidor.

A entrega tardia pode adiar compilação, avaliação e montagem para perto da chegada dos dados. Essa é uma hipótese, a ser confrontada com o perfil atual. Mesmo as navegações que receberam o código cedo mantêm um intervalo relevante após o snapshot. Nenhuma otimização ou ganho causal decorre deste relatório.

## Reprodução sem executar o produto

O script original [resource-waits.py](resource-waits.py) foi preservado sem alteração; seu hash está no relatório. Em um diretório de análise, coloque o script em `r34-ui-analysis/resource-waits.py` e restaure o [arquivo R33 original](../../r33/performance/r33-performance-originals.tar.xz) em `performance-evidence/`, mantendo todos os caminhos internos. Execute `python r34-ui-analysis/resource-waits.py`. A saída é `r34-ui-analysis/resource-waits.json`.

O script exige exatamente três recibos finais e 34 observações de primeiro mapa por recibo. Ele não importa nem executa código da aplicação. Os originais R33 permanecem intactos.
