# K4 v2 · escalonamento no Windows x64 · 14/12/2026

[Execução 49417345944](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49417345944),
tentativa 1, [fonte b167f1fb](https://github.com/gustavomhss/hugr-orchestra/commit/b167f1fbe5780b9c0f6e3d7fedf3afa180d897c0).
A branch temporária `omni-k4-dispatch` serve exclusivamente ao diagnóstico. Não integrar.
A coleta usa apenas a biblioteca padrão. A [calibração anterior](../55573c69/README.md)
continua reprovada. Nenhuma observação deste diagnóstico entra no julgamento do K4.

## Hipótese e desenho

O atraso visto na quinta e na sexta criação pode estar associado à migração da thread que
chama `Command::spawn`. O [build único](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49417345944/job/152108312944)
instrumentou a chamada com duas leituras de
[PERFORMANCE_DATA](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-performance_data)
e o índice da CPU. O vetor `dispatch` registra, por comando, a CPU antes e depois, a diferença
de trocas de contexto e de ciclos e a máscara de motivos desde a leitura anterior. São leituras
que cercam o intervalo cronometrado. Não medem a duração de cada espera. CPUs iguais nos extremos
não excluem uma migração de ida e volta.

Em cada host padrão do GitHub Actions, 16 blocos de 64 lotes alternam oito pares de blocos
balanceados entre A (thread livre) e B (afinidade de uma única thread, duas vezes por CPU).
O processo de QA e os dez filhos continuam com as quatro CPUs disponíveis. A intervenção
não reserva CPU nem altera prioridade. Os comandos do QA-E usam as mesmas revisões, argumentos,
ordem, validação de bytes e leitura simultânea das saídas. O corte descritivo de 3 ms por PID
repete o do diagnóstico anterior. Não é um limite de aprovação. A comparação entre A e B é
interna a cada máquina. Diferenças entre VMs não provam efeito causal da versão do Windows.

[Recibos do CI](dispatch/artifacts.json), [contagem 2022](dispatch/dispatch-windows-2022/counts.json)
e [contagem 2025](dispatch/dispatch-windows-2025/counts.json). Cada linha tem 512 lotes e 5.120 criações.
Os p95 estão em ms.

| VM e processador | Thread | Lote p95 | PID 6 p95 | PID 6 acima de 3 ms | Todas acima de 3 ms |
|---|---|---:|---:|---:|---:|
| [2022, Xeon 8573C](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49417345944/job/152109190460) | livre | 114,001 | 9,669 | 52 | 133 |
| 2022, Xeon 8573C | fixa | 115,304 | 5,594 | 30 | 128 |
| [2025, EPYC 9V45](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49417345944/job/152109190603) | livre | 85,582 | 1,147 | 1 | 12 |
| 2025, EPYC 9V45 | fixa | 84,178 | 1,158 | 5 | 50 |

No Server 2022, a thread livre registrou preempção (bit 32, WrPreempted) em 52/52 sextas
criações lentas. A CPU mudou entre leituras em 43/52. Ao fixar a thread, as 30 ocorrências
lentas continuaram com preempção mesmo sem mudança de CPU. A migração não é necessária para
reproduzir o atraso. A afinidade fixa piorou o p95 do lote nessa VM e transferiu eventos para
outras posições. Na outra VM, o total de ocorrências subiu de 12 para 50. Rejeitar afinidade fixa.

Na observação livre no Xeon, 48/88 sextas criações iniciadas na CPU lógica 0 passaram de 3 ms,
contra 4/424 nas demais. Na observação fixa foram 27/128 contra 3/384. Essa associação motivou
uma hipótese separada e prospectiva. Nenhuma dessas VMs era o EPYC 7763 da falha original.

## Teste da hipótese da CPU 0

[Execução 49418328592](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49418328592),
tentativa 1, [desenho registrado antes da execução](https://github.com/gustavomhss/hugr-orchestra/blob/ac423e288a432ca24924630157e34323a0e21e8c/native/omni/scripts/dispatch.mjs).
O executável de diagnóstico do primeiro CI foi recuperado diretamente do artefato 16821560880.
O SHA-256 do executável e o do Git são obrigatoriamente os mesmos. Para cada sistema, as seis
permutações dos três perfis distribuem 18 blocos de 64 lotes. A máscara 0 identifica a thread livre.
A máscara 14 permite CPUs 1–3. A máscara 7 permite CPUs 0–2 e controla a redução de largura.
O estudo exige redução do número de atrasos do sexto PID e de todos os PIDs em relação aos
dois comparadores, sem aumento no p95 do lote frente ao livre em nenhum host. Este teste da
hipótese não substitui os limites nem os controles congelados.

[Recibos do CI](subset/artifacts.json), [contagem 2022](subset/subset-windows-2022/counts.json)
e [contagem 2025](subset/subset-windows-2025/counts.json). Ambos os hosts informaram EPYC 7763.
Cada linha tem 384 lotes e 3.840 criações. Os p95 estão em ms.

| Máquina | Thread | Lote p95 | PID 6 p95 | PID 6 acima de 3 ms | Todas acima de 3 ms |
|---|---|---:|---:|---:|---:|
| [2022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49418328592/job/152111751522) | livre | 111,515 | 1,115 | 16 | 72 |
| 2022 | sem CPU 0 | 110,553 | 1,023 | 2 | 29 |
| 2022 | sem CPU 3 | 110,508 | 7,495 | 25 | 115 |
| [2025](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49418328592/job/152111752080) | livre | 149,523 | 1,920 | 1 | 11 |
| 2025 | sem CPU 0 | 140,473 | 1,854 | 6 | 46 |
| 2025 | sem CPU 3 | 151,160 | 2,005 | 7 | 46 |

Em 2022, com agendamento livre, passaram de 3 ms 14/52 sextas criações iniciadas na CPU 0
e 2/332 nas demais. Todas as 16 registraram preempção. Excluir a CPU 0 reduziu a quantidade
total de ocorrências acima de 3 ms em cada uma das seis trincas frente ao livre. Em 2025,
a mesma intervenção aumentou a quantidade em cada uma das seis trincas, apesar da redução
do p95 agregado do lote e do sexto PID. A última trinca incluiu um p95 de 200,382 ms no lote
livre em 2025. Todos os lotes entraram nos dados.

## Decisão

A associação com preempção na CPU lógica 0 foi reproduzida em duas VMs Server 2022 com
processadores diferentes. A hipótese sobre benefício geral da exclusão foi reprovada. Revisão
independente concordou em rejeitar as duas mudanças de afinidade. Os dados não identificam
qual tarefa tomou a CPU, não explicam sozinhos o comportamento de toda imagem e não demonstram
um defeito do Omni. Não mudar o produto, o K4, o modelo de CPU ou a imagem para obter aprovação.

Os [20 controles da mesma execução](../../../../../scripts/k4-readiness.mjs) continuam pendentes.
Não repetir a calibração até demonstrar isolamento com benefício consistente. Se houver nova
investigação, identificar qual thread passa a executar durante as preempções lentas do lançador
e separar trabalho da própria árvore de interferência externa antes de desenhar uma correção.
Dezesseis vCPUs eram uma hipótese de capacidade, não um requisito do [protocolo](../../../../k4-agent.md).
Os três modelos Windows vistos aqui são inventário. A margem do candidato não foi medida.
Continuam pendentes as CPUs distintas para a prova, inclusive nos Macs. Somente GitHub Actions.
Sem oficial, merge, tag, staging ou publicação.
