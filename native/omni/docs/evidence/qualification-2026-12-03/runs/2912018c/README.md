# K4 v2 · sucessores da thread de lançamento no Windows · 14/12/2026

O [estudo anterior](../b167f1fb/README.md) identificou preempção no Server 2022. Faltava
distinguir o trabalho do próprio lote de trabalho externo. A investigação usa a biblioteca
padrão com a ordem original dos dez comandos Git, sem afinidade ou prioridade especial.
Não executa o Omni nem emite parecer de controle, margem ou qualificação oficial.

A [fonte temporária](https://github.com/gustavomhss/hugr-orchestra/commit/2912018c34af6ef88ca603362af381cd9d0a7790)
registra o relógio QPC antes e depois de cada criação, o PID do filho e o identificador da
thread. A sessão privada do Event Tracing for Windows captura os eventos de thread da VM.
Usamos o [CSwitch](https://learn.microsoft.com/en-us/windows/win32/etw/cswitch) para parear
a saída e o retorno da mesma thread, inclusive se ela retornar em outra CPU. Durante a pausa
seguimos os trechos de execução na CPU original. O sucessor imediato pode compartilhar esse
intervalo com outras threads. Essa soma não mede quanto tempo teria sido economizado em outra VM.

Os recibos separam o próprio processo de QA, os filhos Git do lote corrente por posição e
os demais processos. A identificação por nome externo só é usada quando as duas observações
da VM concordam. Associações ausentes ficam sem identificação. O arquivo ETL e a tabela de
trocas de toda a VM ficam fora dos artefatos. Os intervalos de interesse são preservados.

No resumo, as chamadas de mais de 3 ms formam o mesmo grupo descritivo dos estudos anteriores.
Não se aplica esse corte ao julgamento do K4. A contagem de preempções usa o motivo
WrPreempted (32). Os demais motivos de espera ficam registrados em separado. A leitura QPC
abrange também o pequeno intervalo que cerca o cronômetro. O rastreamento pode interferir
no agendamento e não reconstrói a execução reprovada.

## Falha de instrumentação preservada

A [execução 49420488522](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49420488522)
compilou os executáveis e falhou ao abrir o leitor depois da coleta nos dois sistemas,
[2022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49420488522/job/152120691288)
e [2025](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49420488522/job/152120691226).
A chamada omitiu o caminho de saída da tabela. Ambos os jobs excluíram o ETL temporário
no encerramento. Os [arquivos parciais](incomplete/artifacts.json) contêm 512 lotes por
VM, sem sucessores identificados. Não entram na análise. A [correção 2a0897a0](https://github.com/gustavomhss/hugr-orchestra/commit/2a0897a0c2b3f73a5aef5a67cd4145433fade2e5)
passa os dois caminhos e exige uma leitura de verificação com PID conhecido, sem executar Git,
antes de capturar o lote. Os dois executáveis vêm do mesmo [artefato 16822932475](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49420488522/artifacts/16822932475),
com SHA-256 de cada executável e do Git fixados. Esses dois fluxos são exclusivos de diagnóstico.
Não integrar as branches temporárias.

## Resultado parcial · os dois jobs reprovaram

A [execução 49421513743](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49421513743)
usou duas VMs EPYC 7763 com quatro CPUs lógicas, tentativa 1. A leitura do PID de verificação
passou. O ETW não reportou perda de eventos ou buffers. O correlacionador reportou duas
transições sem par no [Server 2022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49421513743/job/152122879239)
e seis no [Server 2025](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49421513743/job/152122879717).
A asserção final exige zero. Os dois jobs falharam antes da segunda leitura dos hashes
dos executáveis, Git e entradas. Mantemos a falha.

[ZIPs e hashes](pairs/artifacts.json), [resumo 2022](pairs/owners-windows-2022/counts.json),
[resumo 2025](pairs/owners-windows-2025/counts.json). Conferimos SHA-256 dos arquivos ZIP,
das entradas, dos lotes e dos pares gravados. Para cada uma das 10.240 chamadas, o número
de pares preservados bate com a diferença de contadores independentes da thread. A sequência
de CPUs entre saída e retorno bate com os dois extremos, e a presença de WrPreempted coincide
com o bit 32 do perfil. Isso dá suporte à descrição dos pares preservados. Os eventos sem par
não foram gravados individualmente. Não é possível localizá-los com os dados remanescentes.

| Medida descritiva | Server 2022 | Server 2025 |
|---|---:|---:|
| Chamadas com saída validada | 5.120 | 5.120 |
| Intervalos pareados de todos os motivos | 6.120 | 6.272 |
| Chamadas acima de 3 ms | 86 | 15 |
| Dessas, chamadas com preempção | 84 | 6 |
| Tempo pareado de preempção nas chamadas acima de 3 ms | 531,2877 ms | 1,6255 ms |
| Tempo com Git do lote escalonado na CPU original nesses intervalos | 524,0556 ms | 0,2090 ms |

No 2022, o Git do próprio lote correspondeu a 98,64% do tempo de preempção pareado nas
chamadas acima de 3 ms. A porcentagem descreve quem ficou escalonado na CPU de saída
durante a pausa. Não é parcela da latência total, nem medida de ocupação física ou de ganho
possível. O processo de QA somou 0,1503 ms e o Runner.Worker do Actions 0,0925 ms nessa conta.
Na sexta criação, todas as 18 chamadas acima de 3 ms tiveram preempção. O Git ficou escalonado
por 74,9515 dos 76,4269 ms pareados. Os primeiros cinco comandos já iniciados explicam esse
tempo. O perfil não se repetiu no 2025. Não se pode extrapolar para o candidato.

## Decisão após revisão independente

A disputa interna durante os dez comandos explica melhor os registros lentos no 2022 do que
a hipótese de carga externa do Actions. Não há base para parar serviços da VM, mudar
prioridades, serializar comandos, selecionar outra imagem por desempenho ou alterar o produto.
A próxima correção do diagnóstico deve preservar todas as transições da thread, inclusive as
sem par e os horários vizinhos, e registrar os hashes finais antes de julgar o pareamento.
A igualdade dos contadores não autoriza remover a asserção nem classificar a coleta como válida.

A [calibração reprovada](../55573c69/README.md) permanece bloqueada. O próximo passo para a
qualificação é demonstrar que um isolamento simétrico preserva a concorrência e estabiliza
as duas máquinas. O [protocolo](../../../../k4-agent.md) permanece congelado. Sem nova execução
de gate, margem, oficial, merge, tag, staging ou publicação.
