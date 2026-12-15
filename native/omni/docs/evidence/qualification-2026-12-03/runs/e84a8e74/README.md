# K4 v2 · ambiente do Git no Windows · 14/12/2026

[CI 49436164540](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49436164540), tentativa 1,
[fonte e desenho](https://github.com/gustavomhss/hugr-orchestra/blob/e84a8e74ce5bafbd51f0c798019d494fb5ebceb4/native/omni/scripts/owners.mjs).
Somente diagnóstico. A branch temporária `omni-k4-clean` não é para integração.

A [observação anterior](../2912018c/README.md) mostrou competição com os próprios comandos Git
em quatro CPUs lógicas. A hipótese é que a inicialização de dez processos com o ambiente de
ferramentas do Actions contribua para a preempção de quem os inicia. Os dois ambientes usam
os mesmos binários, checkout, configurações do Git, argumentos, usuário e revisões. A é o
ambiente herdado. B mantém dados do Windows e Git, localidade, diretórios e identificação
do job para limpeza de processos, com PATH limitado ao Git e ao Windows. O estudo não
separa o efeito de reduzir o PATH do efeito das demais variáveis. Nenhum valor do ambiente
de CI é necessário no relatório.

O CI confere os bytes esperados nos dois ambientes antes de medir e em cada lote. Em cada
VM, quatro blocos na ordem ABBA, 512 lotes por bloco. O diagnóstico usa a biblioteca padrão,
com dez criações concorrentes e agendamento inalterado. Mantém todos os lotes. Os PIDs com
mais de 3 ms são um indicador descritivo. Para propor a intervenção, exigimos registros
completos em ambos os sistemas, menos ocorrências no total, sem aumento na quinta ou na
sexta posição e sem aumento do p95 do lote em nenhum deles. O [K4](../../../../k4-agent.md)
mantém seus limites, seus próprios controles e seus mil pares. Os blocos não valem como K4.

O [leitor](https://github.com/gustavomhss/hugr-orchestra/blob/e84a8e74ce5bafbd51f0c798019d494fb5ebceb4/native/omni/scripts/schedule.mjs)
guarda todas as transições da thread, inclusive fora das chamadas. Para anomalias, grava os
eventos vizinhos sem identificar processos externos. Confere as CPUs de saída e retorno, o
contador de trocas e o indicador de preempção independentes. Preserva hashes finais antes
de julgar a integridade. Os casos sintéticos cobrem migração, troca de sucessor, duplicatas,
bordas ausentes, empate, identidade incorreta, divergências de CPU, contador e preempção.

## Resultado do experimento

A [VM Server 2022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49436164540/job/152173578576)
usou Xeon Platinum 8573C e a [VM Server 2025](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49436164540/job/152173578150)
usou EPYC 9V45. Cada linha representa 1.024 lotes e 10.240 criações. Os resumos
[2022](environment-windows-2022/summary.json) e [2025](environment-windows-2025/summary.json)
incluem todos os dez PIDs e os quatro blocos. Para os p95 usamos o posto 973 de 1.024.

| Sistema | Ambiente | Variáveis | p95 do lote (ms) | Acima de 3 ms | 5ª posição | 6ª posição |
|---|---|---:|---:|---:|---:|---:|
| 2022 | herdado | 155 | 117,4110 | 216 | 25 | 71 |
| 2022 | reduzido | 35 | 114,5259 | 238 | 29 | 66 |
| 2025 | herdado | 155 | 90,7505 | 11 | 0 | 3 |
| 2025 | reduzido | 35 | 77,5969 | 5 | 1 | 1 |

O p95 do lote caiu nos dois sistemas. No 2022, o total de chamadas acima de 3 ms aumentou
e o p95 da sétima posição passou de 1,2014 para 3,3127 ms. As ocorrências na quinta posição
aumentaram em ambos. Rejeitamos a intervenção pela regra registrada antes da coleta,
independentemente do resultado da auditoria de eventos.

## Integridade das observações

Os três testes sintéticos passaram em cada sistema. As duas medições terminaram com falha
no julgamento de integridade dos registros. Os [recibos do CI](artifacts.json) identificam os
dois arquivos de entrada da auditoria. Os hashes do Git, programa, leitor e entradas conferem
antes e depois. Os dois jobs processaram todas as chamadas e preservaram eventos vizinhos das
anomalias. Nenhuma saída ou retorno ficou sem par. Os registros em
[2022](environment-windows-2022/trace.json) e [2025](environment-windows-2025/trace.json)
mostram 21 eventos por sistema com a mesma thread nos dois lados e estado Running.
A [definição CSwitch](https://learn.microsoft.com/en-us/windows/win32/etw/cswitch) identifica
o estado 2 como Running. Tratar o registro como retorno seguido de saída fabricaria uma
interrupção. Não é possível reconstruir as oito transições da investigação anterior a partir
desses dados.

No bloco de índice 2 do Server 2022, lotes 275 e 396, posição 7, os contadores mostram uma
troca adicional. A primeira saída após o fim do cronômetro ocorreu respectivamente 57,1 e
8,3 µs depois, em ambos os casos com motivo 31. O primeiro par seguinte explica a diferença
de contador, máscara de motivos e CPU. É compatível com a janela mais ampla da leitura dos
contadores. Não há timestamp próprio da leitura final. Esses pares não compõem as durações.

## Reconstrução dos registros, sem nova medição

A [auditoria 49437362684](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49437362684/job/152177736309)
passou em Linux, tentativa 1. O [leitor corrigido](https://github.com/gustavomhss/hugr-orchestra/blob/856fab8ad224b9c84118d52654da3efee6e51f86/native/omni/scripts/launcher-timeline.mjs)
processou somente os [dados arquivados](https://github.com/gustavomhss/hugr-orchestra/tree/4f7eac1365027f4f4664040156c3a0a29896f553/native/omni/docs/evidence/qualification-2026-12-03/runs/e84a8e74).
Valida os hashes, o encadeamento de CPUs, os identificadores de amostra, a contagem e a
máscara de motivos. Mantém o evento de continuidade em registro separado, exigindo estado
Running na mesma CPU. Só admite um par adjacente para explicar uma divergência externa quando
a solução é única e não reutiliza um par. Os testes negativos rejeitam ambiguidade, perda,
reutilização, sobreposição e divergências dos atributos. O leitor recupera informações sem
prolongar ou encurtar as chamadas. A revisão independente concordou com essa interpretação.

| Sistema | Chamadas | Pares internos | Eventos de continuidade | Pares externos | Eventos internos |
|---|---:|---:|---:|---:|---:|
| 2022 | 20.480 | 25.770 | 21 | 2 | 51.561 |
| 2025 | 20.480 | 26.514 | 21 | 0 | 53.049 |

[Recibo da reconstrução](replay.json) e [digest do artefato](audit-artifacts.json). O êxito da
auditoria não muda os dois jobs vermelhos de 49436164540 nem a calibração de 49141137679.

## O que os intervalos mostram

Nas chamadas acima de 3 ms do Server 2022, durante preempções (motivo 32), o Git do próprio
lote ficou escalonado na CPU original em 2.428,9815 de 2.458,3496 ms com ambiente herdado
e 1.707,2036 de 1.737,4391 ms com ambiente reduzido. O volume total de tempo diminuiu enquanto
o número de chamadas afetadas aumentou. As transições da prioridade observada 6 para 7
iniciaram 2.403,3417 e 1.699,4803 ms desses intervalos, respectivamente. São prioridades
observadas durante a troca. Não determinam a prioridade de base nem autorizam ajuste dela.
No Server 2025, foram 3,7457 e 7,2847 ms de preempção no total nessas chamadas, sem essa
mesma transição. As máquinas também têm CPUs diferentes.

## Decisão

Rejeitar a redução do ambiente como solução geral. A disputa entre comandos Git persiste
no 2022. Antes de outra medição, verificar na inicialização do runner a classe de prioridade
herdada e a prioridade de base da thread, distinguindo-as da prioridade observada dinamicamente.
Essa verificação não exige medir latência. Não alterar prioridades, escolher uma imagem pelo
resultado ou repetir a calibração. Nenhuma alteração de produto, critério ou amostragem.
Não integrar as branches de diagnóstico, auditoria ou dados. Margem e oficial bloqueados.
Sem merge, tag, staging ou publicação.

## Verificação complementar da prioridade de base

[Inventário 49437810868](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49437810868),
tentativa 1, [fonte c007f0ec](https://github.com/gustavomhss/hugr-orchestra/blob/c007f0ecdd9820e5923255c9a839304b20b8c81b/.github/omni-k4/priority.mjs),
[hashes](priority/artifacts.json). Observação de configuração, sem latência nem mudança de
prioridade. Nos dois sistemas, o caminho Bash → Node → Git mostrou a classe BelowNormal
e base 6 nos três processos e em suas threads observadas. As imagens e o Git conferem com
o estudo. O [Server 2022](priority/priority-windows-2022/priority.json) informou EPYC 7763
e o [Server 2025](priority/priority-windows-2025/priority.json) informou EPYC 9V45.

O Git leu uma entrada vazia com hash-object. Nenhum processo Rust de QA ou supervisor foi
medido nesse inventário. É outra VM. O inventário não comprova a prioridade de cada thread
da captura anterior. A [prioridade de base](https://learn.microsoft.com/en-us/windows/win32/procthread/scheduling-priorities)
e a [prioridade dinâmica](https://learn.microsoft.com/en-us/windows/win32/procthread/priority-boosts)
são distintas. O caminho observado não sustenta a hipótese de que o Git já inicie com
vantagem sobre o Node. Não recomendar ajuste de prioridade com esse resultado.

Encerrar a hipótese de limpeza do ambiente. Nenhum resultado válido permite promover
o experimento a controle. Preservar os dados e a configuração até haver uma intervenção
capaz de separar a disputa interna sem favorecer um braço.
