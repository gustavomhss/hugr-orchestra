# Última campanha K4 · planejamento do Node Windows x64 paralelo

[Execução de dimensionamento](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49666500761),
tentativa 1, SHA 7f8f34069df94ee50df841e8e038be16de0c5330.
[Regra aprovada](../a01f4286/closure/README.md), [inventário](artifacts.json),
[projeção completa](k4-estimate-win32-x64-msvc-node-parallel/plan.json) e
[log](k4-estimate-win32-x64-msvc-node-parallel/planning.log).

Decisões completas favoráveis em 512 experimentos por grupo. Cada coluna usa um histórico
e um tamanho de bloco. Exigem-se ao menos 487 em todas as colunas e capacidade nas duas VMs.

| Pares | 49464405182 B10 | B20 | B50 | 49621513285 B10 | B20 | B50 |
|---:|---:|---:|---:|---:|---:|---:|
| 1.000 | 510 | 504 | 511 | 295 | 301 | 266 |
| 2.000 | 512 | 512 | 512 | 409 | 395 | 368 |
| 4.000 | 512 | 512 | 512 | 497 | 484 | 482 |
| 8.000 | 512 | 512 | 512 | 512 | 512 | 510 |

O primeiro N elegível é 8.000. No pior histórico, 3.298.633 ms com reserva no subprocesso
e 4.588.633 ms na VM, dentro de 338 e 360 minutos respectivamente. As projeções incluem
os picos. Nenhum dado anterior conta para a próxima calibração. O [plano](frozen.json)
fixa os outros 24 tamanhos da revisão anterior. O ID de execução e o SHA da fase são
vinculados depois do commit pela issue 1828 e pela admissão da margem.
