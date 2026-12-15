# Revisão Rust ARM64 conferida na tentativa 1

[Calibração 49621513285](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285).
Cada uma das três células passou em 22/22 métricas e no negativo de 20 ms.
O teto de acréscimo do p95 do lote continua em 3 ms. Conferidos os [nove arquivos ZIP](archives.json),
o SHA, a tentativa, os manifestos, os hashes dos binários e os registros brutos completos.
A tabela mostra a diferença no p95 e a ponta superior do intervalo, ambas em ms.

| Rust ARM64 | Pares | Diferença | Limite superior | Auditoria |
|---|---:|---:|---:|---|
| [Mac paralelo](darwin-arm64-rust-parallel.json) | 8.000 | −0,09175 | +0,52550 | [Passou](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152892501719) |
| [Windows paralelo](win32-arm64-msvc-rust-parallel.json) | 12.000 | +0,17200 | +1,31220 | [Passou](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152880023443) |
| [Windows série](win32-arm64-msvc-rust-series.json) | 16.000 | −0,20430 | +0,65450 | [Passou](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152953864189) |

[Estado às 22h12 UTC](jobs.json). O Mac ARM64 recebeu VM no Rust paralelo após 303 s.
Sem alocação em três outras medições ARM64 e uma Intel, todas com zero etapas.
Os [avisos do GitHub](../mac-allocation/README.md) e o [p95 do Windows x64](../windows-node/README.md)
impedem admissão. Duas medições Intel ainda em andamento na leitura. Sem nova tentativa.
