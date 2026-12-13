# K4 v2 · isolamento por invocação · 13/12/2026

A [calibração anterior](../12d20195/README.md) continua em 18/20. Esta investigação separa
as medições de infraestrutura das observações que podem entrar no controle da biblioteca padrão.
Os registros de execuções diferentes nunca se completam entre si.

## Diagnóstico independente

[Execução 49140485615](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49140485615),
[tentativa 1 e fonte affc52ea](https://github.com/gustavomhss/hugr-orchestra/commit/affc52eabf6d3777d263206fdad28649750a4ef4).
Os dois jobs terminaram com sucesso. O diagnóstico descartável contém instrumentação ausente da
fonte de qualificação. Nenhum dos seus lotes serve como controle ou como margem do produto.

Cada plataforma executou 16 blocos de 64 lotes da biblioteca padrão, oito de cada perfil.
A ordem predefinida foi ABBA BAAB BAAB ABBA. A é Git padrão e B limita apenas `grep.threads` a um.
Foram preservados os mesmos diretórios, comandos, revisões, códigos de saída e bytes por plataforma.
Os [hashes dos arquivos ZIP](trace/artifacts.json) foram conferidos antes da extração. Os diretórios
contêm entradas, contadores por bloco e todos os registros em ordem, inclusive os mais lentos.

| Diagnóstico | Perfil | Lote p50 / p95 em ms | Sexto PID p95 em ms |
|---|---|---:|---:|
| [M1 virtual, Node série](trace/k4-trace-macos-15/trace.json) | A | 100,524 / 137,771 | 2,251 |
| M1 virtual, Node série | B | 98,893 / 132,993 | 2,274 |
| [EPYC 7763, Rust paralelo](trace/k4-trace-windows-2022/trace.json) | A | 107,049 / 113,672 | 1,531 |
| EPYC 7763, Rust paralelo | B | 106,150 / 113,162 | 3,817 |

No M1 com três CPUs lógicas, nos primeiros quatro blocos havia 2,80 a 2,95 CPUs ocupadas
em média. A conta da árvore medida ficou abaixo de uma CPU em cada bloco. Em todo o perfil
A, somando os deltas dos contadores de usuário, nice e sistema, foram 121,64 CPU-s ocupados,
dos quais 51,08 CPU-s aparecem no `RUSAGE_CHILDREN` do processo observador. São estimativas
em escopos ligeiramente diferentes. Os lotes mais lentos também registraram mais trocas
involuntárias de contexto do Node. Limitar o Git reduziu o p95 do lote em cinco dos oito
pares de blocos adjacentes. Não há evidência de que isso controle a carga externa.

No Windows com quatro CPUs lógicas, no perfil A, o Job Object que incluiu o observador, o
runner e seus filhos ocupou 198,30 de 205,08 CPU-s ocupados na VM. O sexto PID ultrapassou
3 ms em 21/512 lotes, contra 36/512 no perfil B. Entre esses 21 lotes, a mediana foi
4,009 ms e 2,198 milhões de ciclos da thread, contra 0,970 ms e 2,053 milhões nos outros
491. Os ciclos incluem o preparo e o agendamento da coleta, enquanto o relógio do PID mede
apenas a criação até a entrega. Os 3 ms aqui só dividem os grupos para análise. A diferença
é compatível com espera sob concorrência do próprio lote. Não distingue preempção de espera
no kernel. A instrumentação não identifica a causa física da falha histórica.

## Mudança antes de qualquer nova calibração

O [commit 64b89218](https://github.com/gustavomhss/hugr-orchestra/commit/64b89218bcc917f5e762ddcaf5c9f6260de13d12)
separa cada controle em uma VM hospedada nova, sem compilação e sem um modo anterior.
A execução por alvo é serial. Os dois braços de cada caso ficam juntos na mesma VM.
Após preparar os repositórios e antes do aquecimento, o launcher observa o tempo ocioso
das CPUs. Escolhemos três intervalos consecutivos de cinco segundos com menos de uma CPU
lógica ocupada em média na máquina. O primeiro intervalo contínuo que atende à condição
encerra o preparo. A observação tem limite de cinco minutos. Falha de preparo bloqueia a
medição. A verificação dos recibos reavalia a sequência completa dos contadores.

Não há consulta à latência do Git para liberar o início, nem filtragem após iniciar. O
preparo também precede cada invocação de agente na margem e no oficial. A condição de partida
não reserva CPU física nem elimina a competição entre os dez comandos concorrentes.
Preservamos o Git padrão, as prioridades, os pipes, os consumidores e o juiz. Adiar a
drenagem poderia bloquear apenas um braço. O diagnóstico não justifica tal mudança.

## Validação da mudança

[Execução 49141137679](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49141137679),
[tentativa 1 e fonte de CI 55573c69](https://github.com/gustavomhss/hugr-orchestra/commit/55573c69ae3328ee4d40e4aade865b8ff6aa1c20).
A única diferença para 64b89218 é a entrada manual temporária de CI, que não deve ser integrada.
O fluxo exige os dois casos focais antes de desbloquear os 18 demais. Cada controle completo
tem 30 pares de aquecimento, 1.000 pares medidos e um par separado para a injeção negativa.

Os [25 testes sintéticos e a verificação de tamanho](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49141137679/job/151166099587)
passaram. Os cinco builds passaram. A [revisão automática](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49141137679/job/151169254054)
reprovou e os 18 controles condicionados foram omitidos pelo workflow. Não houve tentativa 2.
Os [dois ZIPs](matrix/artifacts.json) conferem com os digests informados pelo GitHub. Cada log
contém 2.062 lotes e o marcador final. Conferimos hashes dos arquivos brutos, entradas e fontes.

| Controle | Preparo | Lote p95 em ms, referência / prova | A/A | Negativo |
|---|---:|---:|---|---|
| [Node série, M1 virtual](matrix/k4-isolated-darwin-arm64-node-series/receipt.json) | 155,2 s | 155,727458 / 149,100333 | PASS | PASS |
| [Rust paralelo, EPYC 7763](matrix/k4-isolated-win32-x64-msvc-rust-parallel/receipt.json) | 15,0 s | 111,198200 / 111,617300 | FAIL | FAIL |

**Mac ARM64.** A [coleta](matrix/k4-isolated-darwin-arm64-node-series/control-node-series.jsonl)
começou após 31 intervalos. O atraso reprovou somente o lote e a quinta posição em p50 e p95.
O teto do lote no p95 foi 158,727458 ms. A prova ficou 6,627125 ms abaixo da referência. Em
quatro trechos cronológicos de 250 pares, a diferença de p95 do lote, prova menos referência,
foi −12,502 / −4,903 / −10,772 / +6,764 ms. São descrições dos dados, sem influência no
veredito. O PASS pelo limite superior aprovado não demonstra ausência de variação.

**Windows x64.** Antes do aquecimento, os três intervalos mostraram ociosidade próxima de 100%.
Os [dados completos](matrix/k4-isolated-win32-x64-msvc-rust-parallel/control-rust-parallel.jsonl)
mostram que a preparação da VM não bastou. Nenhuma das primeiras três posições e só duas
observações da quarta posição ultrapassaram 3 ms nos 2.000 lotes medidos. Os dois p95 reprovados
ficaram na transição após os quatro primeiros disparos para quatro CPUs lógicas.

| Posição | Mediana em ms, ref. / prova | p95 em ms, ref. / prova | Limite do p95 em ms | Excesso em ms | Acima de 3 ms, ref. / prova |
|---|---:|---:|---:|---:|---:|
| 5 | 0,989 / 0,990 | 1,605100 / 2,946100 | 2,006375 | 0,939725 | 30 / 47 |
| 6 | 0,967 / 0,969 | 1,287500 / 3,660900 | 1,609375 | 2,051525 | 38 / 56 |

Na sexta posição as 38 e 56 observações ficam em lados diferentes do corte das 50 mais
lentas. Ocorrem nas duas ordens. A injeção de 20 ms foi detectada, mas o sexto PID continuou
reprovado, fora da quinta posição que recebeu o atraso. Por isso o negativo também falhou.

## Decisão

Calibração bloqueada. O novo isolamento elimina o trabalho anterior na VM e registra a
disponibilidade inicial. Não resolve a disputa interna durante dez criações simultâneas.
Não há medição de margem do produto nem autorização técnica para o oficial. Não completar
esta matriz com outros runs, escolher janelas, adiar a drenagem, alterar prioridades ou
repetir este perfil. A próxima investigação útil compara o mesmo trabalho em Windows x64
com capacidade de CPU reservada e registra a fila da thread lançadora, sem presumir ganho.
A API de runners do repositório retornou zero runners próprios em 13/12. Falta também
um segundo modelo por arquitetura Mac para demonstrar margem, conforme o [protocolo](../../../../k4-agent.md).
Sem merge, tag, staging ou publicação.
