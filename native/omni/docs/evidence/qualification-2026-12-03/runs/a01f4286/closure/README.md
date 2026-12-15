# K4 · encerramento de 15/12/2026

A rodada está encerrada sem aprovação. A pedido do titular, a admissão pendente foi
cancelada às 19h15 de Brasília e a calibração terminou às 19h16. Nenhum novo disparo.
A [calibração](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285)
e a [admissão](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49623717573)
estão em estado terminal, tentativa 1. Nenhuma réplica de margem executada.

| Disposição das 20 células técnicas | Quantidade |
|---|---:|
| Auditorias aprovadas, incluindo os três [ajustes Rust](../rust-sizes/README.md) | 13 |
| [Node Windows x64 paralelo inconclusivo](../windows-node/README.md) | 1 |
| [Pedidos dos Macs sem runner e sem etapas](../mac-allocation/README.md) | 4 |
| Intel série Rust interrompido ao encerrar e Intel paralelo Node com coleta concluída e auditoria cancelada | 2 |

Os cinco jobs Lean passaram, cobrindo os 15 fluxos. Não houve consolidação verde.
[Estado da calibração](49621513285-summary.json), [jobs da calibração](49621513285-jobs.json),
[inventário dos artefatos gerados](inventory.json), [estado da admissão](49623717573-summary.json)
e [jobs da admissão](49623717573-jobs.json). O inventário registra os hashes informados
pelo Actions. Não certifica a integridade de arquivos parciais.

## Proposta prospectiva, ainda sem aprovação ou implementação

### Windows x64

Tratar uma vez o dimensionamento do Node paralelo. Os [dois registros isolados](../windows-node/archives.json)
de 1.000 pares são de 49464405182 e 49621513285. Incluir ambos, sem combinar observações.
Exigir os brutos e hashes de cada um. O [diagnóstico de saída](../../364b0d8f/README.md)
não entra no cálculo. Manter os outros 24 tamanhos.

Antes de qualquer coleta, aplicar aos dois arquivos a mesma [projeção da decisão completa](../../661ca4bf/README.md)
usada no ARM64. Preservar grade, sementes, 512 experimentos por tamanho externo,
4.096 reamostragens internas, todos os intervalos e negativos. Avaliar a grade em ordem
e parar no primeiro N com pelo menos 487/512 decisões completas favoráveis em cada
tamanho de bloco de cada arquivo e tempo viável em ambos. É apenas planejamento.
A decisão real segue integralmente o protocolo, inclusive a margem estrita.

Na VM mais lenta, a parte variável durou 325,471 s para 1.000 pares mais o aquecimento.
Com a espera de cinco minutos, 30% de reserva e 15 minutos locais, 32 mil pares
custariam cerca de 241 minutos e 48 mil, 350,34 minutos. O processo com reserva
levaria 328,84 minutos no último caso. Portanto 48 mil é o último tamanho possível
na grade com os limites de 338 e 360 minutos. Não é uma recomendação de N.
Se nenhum N couber e atingir a referência, parar antes de abrir a matriz.

### Macs

Propor uma campanha fixa por fase, em lugar da exigência operacional de um único
workflow para todas as alocações. Preservar um único SHA de medição, artefatos, hashes,
imagem, arquitetura, plano e identidade de campanha. Rejeitar todos os resultados desta
rodada para fins de aprovação futura. Antes de medir, testar a admissão com recibos
sintéticos de duplicação, perda de dados e origem divergente.

Organizar uma fila por arquitetura Mac, uma VM por vez em cada fila, com ARM e Intel
em paralelo. O Node paralelo permanece primeiro na fila técnica ARM64. Cada medição
usa nova VM, inclusive cada réplica de margem. Reduzir concorrência não garante oferta.

Autorizar um novo pedido de VM apenas após o encerramento do pedido anterior e prova
pelo Actions de runner ausente, zero etapas, nenhum artefato de medição e aviso explícito
de falha de alocação. Máximo de três pedidos no total por célula e réplica, contando
o inicial. Nunca reexecutar um workflow nem repor uma medição iniciada. Registrar todos
os IDs, inclusive recusas, exigir tentativa 1 e bloquear pedidos simultâneos para a
mesma célula. Se houver dúvida sobre início, recusar a reposição. Bloquear a fase
após a terceira recusa. Nenhuma seleção por modelo de CPU ou resultado.

### Decisão final

Somente com autorização da revisão, congelar o plano e abrir uma única campanha nova.
Exigir 20/20 técnicas, 15/15 Lean e todos os negativos. A primeira medição iniciada
é vinculante, inclusive se incompleta ou inconclusiva. Qualquer bloqueio encerra a
qualificação, sem novo ciclo automático. Se aprovada, exigir as duas VMs independentes
e margem estrita em cada célula antes do oficial. Tetos de lote, PID e Lean intactos.
Sem exceção, tag, staging ou publicação.
