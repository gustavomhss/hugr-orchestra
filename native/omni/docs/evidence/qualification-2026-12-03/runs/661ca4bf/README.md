# K4 v4 · dimensionamento exploratório do Rust ARM64

A [análise em Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49617642503)
usa exclusivamente as três séries Rust inconclusivas da [calibração 49464405182](../5c6c4eca/README.md).
São pares da biblioteca padrão nos dois braços. Nenhuma nova execução do Git sob medição
ou do Omni. A situação continua em 16/20 células técnicas, 15/15 fluxos Lean e 19/19
negativos técnicos entregues. O Node paralelo no Mac ARM64 ficou sem VM e sem dados.
O [diagnóstico posterior](../789c56db/README.md) demonstrou disponibilidade em outro
momento. Ele não substitui o arquivo ausente.

## O que muda na projeção

O [dimensionamento anterior](../509bab99/design.json) calculava a dispersão do ponto.
O p95 da diferença absoluta consumiu 95,83% do orçamento no Mac paralelo, 79,69% no
Windows paralelo e 92,66% no Windows em série no pior caso de cada plano. Esses valores
vêm dos controles anteriores à espera completa. O julgamento posterior também inclui
a incerteza acima do ponto. A nova análise combina essa decisão completa com os dados
sob o isolamento atual. A comparação dos dois planos não separa o efeito de cada mudança.

O [método registrado antes do disparo](https://github.com/gustavomhss/hugr-orchestra/tree/62a52c369932936bc7e545ab038dfe4aae241397/.github/k4-size)
reamostra blocos pareados inteiros da série de cada VM, incluindo os picos. Para cada
tamanho externo de bloco e cada N avaliado, simula 512 experimentos de igualdade.
Em cada experimento exige os pontos e intervalos das 22 métricas, além dos negativos,
com os três blocos internos e as 4.096 réplicas do [juiz v4](../../../../../scripts/k4-v4/precision.mjs).
A referência de planejamento é 487/512 em cada grupo, equivalente a atingir pelo menos
95% na simulação. A busca termina no primeiro N da grade que atinge essa referência ou
ao esgotar os N que cabem. Não há alteração dos limites nem das 25 amostras congeladas.

Cada registro inclui os hashes, os dois vetores de conferência contra o juiz, os
tempos, os resultados em toda a faixa avaliada e os intervalos de Wilson de 95%.
Estes últimos descrevem somente o erro de simulação. Uma VM por série, com troca de
braços sob igualdade, não permite prever deriva mais longa que 50 pares, outra imagem,
outra VM ou o desempenho do Omni. Não multiplicar essas taxas para prever a matriz.

## Capacidade

Para m pares medidos no arquivo, A é o tempo de preparação e B é a duração após a espera
inicial. A projeção sem reservas é A + B × (N + 30) / (m + 30). Usar 1.030, 4.030 e
2.030 como divisores para Mac paralelo, Windows paralelo e Windows série respectivamente.
Reservar uma vez o maior entre A e 5 minutos, depois aplicar 30% sobre preparo e execução.
Somar 15 minutos na VM, mantendo preparo e auditoria externos de 5 e 10 minutos.
Exigir até 338 minutos para o processo com reserva e 360 para a VM. A previsão assume
taxa constante na série e não comprova a duração de uma execução futura.

## Resultados condicionais

Os três grupos da tabela correspondem a blocos externos de 10, 20 e 50 pares.
Cada número conta aprovações completas em 512 experimentos por grupo. A última
coluna inclui a reserva na VM de medição. Não somar as durações de jobs paralelos.

| Célula | Pares originais | Acertos originais simulados | Pares avaliados ao parar | Acertos ao parar | Minutos sem reserva | Minutos na VM com reserva |
|---|---:|---|---:|---|---:|---:|
| [Mac paralelo](k4-estimate-darwin-arm64-rust-parallel/plan.json) | 1.000 | 42 / 49 / 42 | 8.000 | 495 / 492 / 489 | 13,43 | 32,88 |
| [Windows paralelo](k4-estimate-win32-arm64-msvc-rust-parallel/plan.json) | 4.000 | 384 / 354 / 299 | 12.000 | 507 / 503 / 490 | 69,41 | 111,41 |
| [Windows série](k4-estimate-win32-arm64-msvc-rust-series/plan.json) | 2.000 | 212 / 240 / 223 | 16.000 | 512 / 512 / 499 | 175,22 | 248,96 |

No pior grupo, 489/512, 490/512 e 499/512 equivalem a 95,51%, 95,70% e 97,46%.
As faixas de Wilson correspondentes são 93,35–96,99%, 93,58–97,15% e 95,70–98,51%.
Nos dois paralelos a referência de 95% está dentro da própria incerteza de simulação.
No Windows em série, o próximo N (24 mil) consumiria 362,48 minutos na VM e 340,98 no
subprocesso, acima de ambos os prazos. O pior grupo de 12 mil ficou em 478/512.

A sensibilidade à ordem e ao período é visível nas diferenças dos p95 do lote, em ms.
Em cada quarto, recalcular o p95 dos dois braços daquele trecho antes de subtrair.
As duas últimas colunas separam os pares pela ordem de execução. Não há descarte.

| Célula | 1º quarto | 2º | 3º | 4º | Prova primeiro | Referência primeiro |
|---|---:|---:|---:|---:|---:|---:|
| Mac paralelo | −5,664 | −0,862 | −1,210 | +0,894 | +2,589 | +2,460 |
| Windows paralelo | +1,312 | +0,036 | +1,202 | +0,317 | +0,609 | +2,104 |
| Windows série | +9,468 | −1,755 | +1,977 | +0,863 | −1,194 | +2,929 |

## Fila do Mac

Na [matriz original](https://github.com/gustavomhss/hugr-orchestra/blob/5c6c4eca4170d2bf00f192894f9f638e55d402fd/.github/workflows/omni-artifacts.yml#L68-L92)
as duas séries Intel ocuparam duas das três vagas técnicas por mais de três horas.
Pelos [horários de execução](../5c6c4eca/jobs.json), a primeira medição técnica Mac
começou às 04h45min33s UTC e o Node ARM64 paralelo só chegou à solicitação de VM
às 08h29min24s UTC. Foram 3h43min51s entre esses eventos. O GitHub então cancelou
a solicitação após 900 segundos por [indisponibilidade](../5c6c4eca/annotations.json).
Não há prova de que a demora na matriz causou a indisponibilidade.

A [proposta de ordem](mac-queue.diff) cabe no workflow de calibração de 5c6c4eca.
Ela traz o Node paralelo para a primeira vaga ARM64 e preserva as quatro posições Intel,
as oito combinações, os mesmos runners, o máximo de três jobs e a ordem dentro de cada
medição. Não está aplicada. Antecipar a solicitação pode revelar o problema de capacidade
mais cedo. O escalonamento e a oferta de VMs continuam sob controle do GitHub.

## Decisão e rastreabilidade

[Três jobs Linux](jobs.json), tentativa 1, revisão 661ca4bf94bf250bb91baa81e5a9fd67452e41ec.
Os três ZIPs foram conferidos por SHA-256 contra os [recibos do Actions](artifacts.json).
O verificador reproduziu os 22 julgamentos originais e o negativo por série e comparou
as saídas do simulador com o juiz em cada série original e em uma série gerada por célula.

Proposta para revisão prospectiva restrita às três quantidades acima e à ordem da fila.
Manter os outros 22 tamanhos, inclusive as duas séries Intel de 48 mil e o Node paralelo
Mac ARM64 de 4 mil. Estes dados só sustentam planejamento. Antes de qualquer nova medição
é preciso aprovar e congelar a revisão, vincular a nova identidade à admissão e conferir
os demais controles. A calibração anterior continua encerrada sem aprovação. Não misturar
execuções. Margem somente após 20/20 células técnicas, 15/15 fluxos e negativos completos
em uma única calibração válida. Sem oficial, exceção, merge, tag, staging ou publicação.
