# K4 v4 · capacidade da série Intel com 48.000 pares

[Execução 49463704191](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49463704191)
na tentativa 1, [fonte](https://github.com/gustavomhss/hugr-orchestra/tree/2eb9802822db414218331283e530874a6474d06d/native/omni/scripts/k4-v4)
e [workflow de ensaio](https://github.com/gustavomhss/hugr-orchestra/blob/37572d242d9855eb13fe611762ca7abfe96e635b/.github/workflows/omni-artifacts.yml).
O cálculo preservou os 25 tamanhos definidos nos dimensionamentos anteriores.
As [duas séries originais](../ae10bdb3/README.md) não foram medidas outra vez.

| Série | Espera observada | Lotes observados | Previsão nominal | VM com reservas | Saldo em 360 min |
|---|---:|---:|---:|---:|---:|
| Rust | 230,246 s | 333,616 s | 263,12 min | 358,57 min | 86,068 s |
| Node | 140,117 s | 292,959 s | 230,02 min | 317,49 min | 2.550,711 s |

O [orçamento](capacity.json) cobra a espera inicial uma vez, reservando cinco minutos.
Multiplica só os lotes por 48.030 / 1.030. Aplica 30% ao conjunto e prevê 15 minutos
para o trabalho local fora da medição. Os outros 15 minutos da reserva original ficam
em jobs separados, cinco antes e dez depois. O total reservado para Rust, somando esses
três jobs, é 373,57 minutos. A compilação é independente. A série de cada VM permanece
inteira, com uma espera inicial, 30 pares de aquecimento e um par negativo à parte.

## O que foi exercitado

- [19 testes](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49463704191/job/152266824028)
  passaram, incluindo a rejeição de truncamento, de empates na margem e de intervalos incertos.
- [Build nativo](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49463704191/job/152266824307)
  do executor de QA em Mac Intel. O [manifesto](manifest.json) vincula o binário e as fontes.
- [Jobs](jobs.json) de preparação Linux, transporte sintético Intel e análise Linux
  consumiram respectivamente 9, 24 e 40 segundos. A saída sintética do Node gerou
  [96.063 registros em 16.884.729 bytes](volume.json). O replay verificou os 22 indicadores,
  os três tamanhos de bloco, 4.096 réplicas por bloco e a falha esperada nas quatro métricas
  do negativo. [Recibo](audit.json) e [digest verificado do ZIP](artifacts.json).

A simulação comprova o transporte no volume necessário. Os tempos de geração não estimam
a execução da carga Git. A duração real do Rust em 48.000 pares continua por medir.
O recibo tem eligibleForCalibration=false. Exigir a matriz de calibração completa,
depois duas margens independentes e estritamente positivas por célula antes do oficial.
Sem exceção, repetição, merge, tag, staging ou publicação.
