# Atribuição do p95 · Node Windows x64 paralelo

[Controle de 49621513285](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152830647442).
A [série integral](../win32-x64-msvc-node-parallel/control-node-parallel.jsonl) compara Node padrão
com ele mesmo. O componente nativo do Omni não é carregado. Não há dado de margem aqui.

## Por que o intervalo cruza o teto

A conta abaixo reproduz os dois extremos arquivados nos três tamanhos de bloco. O algoritmo
sorteia blocos cronológicos de pares completos. Cada réplica usa os mesmos índices nos
dois braços. O posto 3.994 de 4.096 é o último extremo permitido pelo protocolo.
Com até 102 diferenças acima de 3 ms, o posto ainda fica dentro do teto.

| Pares por bloco | Réplicas acima de 3 ms | Limite superior em ms | Par de referência | Par de prova |
|---|---:|---:|---:|---:|
| 10 | 113 | 3,1212 | 206 | 193 |
| 20 | 47 | 2,7504 | 801 | 729 |
| 50 | 42 | 2,6182 | 885 | 689 |

As duas réplicas com exatamente o valor superior de 3,1212 ms chegam aos mesmos dois
lotes. Os números de par são os IDs gravados, incluindo a numeração do aquecimento.
Os dez intervalos entre chamada e PID são disjuntos no [coletor](https://github.com/gustavomhss/hugr-orchestra/blob/a01f428613ff723700882f682bb8f5ee3bb29b79/native/omni/qa/node/k4-agent.mjs#L87-L112).
Subtrair a soma desses intervalos da duração do próprio lote, antes de comparar
os dois registros, produz uma decomposição exata para esses postos.

| Lote | Até os dez PIDs (ms) | Restante (ms) | Total (ms) |
|---|---:|---:|---:|
| Referência 206 | 25,0332 | 140,8903 | 165,9235 |
| Prova 193 | 24,8539 | 144,1908 | 169,0447 |
| Diferença | −0,1793 | +3,3005 | +3,1212 |

Em 102 das 113 réplicas acima do teto, a maior contribuição para a diferença entre
os lotes vem do tempo fora dos intervalos de PID. Em 75, essa parcela sozinha supera
3 ms. Ela inclui o preparo dos observadores e a espera pela conclusão dos comandos
e dos streams. Validação de bytes e escrita do JSON acontecem depois do cronômetro.

Os pares 180–209 somam cerca de 11,05 s de tempo medido. Abrangem 44 dos 100 lotes
acima do p95 conjunto, 22 de cada braço. Entre as 113 réplicas, 49 têm pelo menos
um dos dois lotes decisivos nesse trecho. O pico ajuda a explicar o extremo superior,
mas há 64 réplicas acima do teto em que ambos os lotes decisivos vêm de outros trechos.
Não aparar a distribuição. Não há atribuição direta a um serviço da VM, GC ou ao Git.

## Rastreabilidade

[Registros e cálculos](rank-evidence.json), [arquivos originais e hashes dos ZIPs](archives.json)
e [análise dos postos](explain.py). Cada diretório current ou previous contém as pastas
extraídas dos artefatos da respectiva execução. A análise separa os controles de 49621513285
e 49464405182, sem agrupar VMs, mudar o veredito, iniciar o produto ou executar o gate.
O recibo de auditoria pode estar pendente em uma série. Nenhum cálculo local confere
aprovação à célula. As séries servem apenas de contexto. O tempo de cada lote em série
inclui a espera de um comando antes de lançar o próximo.
