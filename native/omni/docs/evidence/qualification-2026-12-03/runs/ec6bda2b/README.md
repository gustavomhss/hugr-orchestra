# K4 · onde ocorre a espera nos dois controles reprovados

**Calibração mantida em 18/20.** A [auditoria Linux 49456403351](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49456403351/job/152242417224)
leu as amostras existentes, sem executar os comandos medidos. Tentativa 1, SHA
`ec6bda2b274dea0ffd791881967e5f1949889ee3`, disparo em 15/12/2026 às 03h36m52s UTC.
Passaram oito testes sintéticos. O inventário físico ficou fora da operação.
[Resultado completo](replay.json) e [recibo do ZIP verificado](artifacts.json).
As mudanças são exclusivas da branch de diagnóstico. Não integrar o workflow temporário.

## Comportamento na matriz e após isolamento

Cada linha usa seu próprio teto de p95. Excedentes por braço em 1.000 observações.
Uma margem negativa indica falha. Não substituir casos da matriz pelos do estudo focal.

| Execução | Medição | Teto em ms | Referência acima | Prova acima | Margem em ms |
|---|---|---:|---:|---:|---:|
| [Matriz](../12d20195/README.md) | M1 Node série, lote | 162,542042 | 43 | 52 | −1,149833 |
| Matriz | Windows x64 Rust paralelo, PID 6 | 3,729625 | 41 | 64 | −0,134775 |
| [Isolada](../55573c69/README.md) | M1 Node série, lote | 158,727458 | 46 | 34 | +9,627125 |
| Isolada | Windows x64 Rust paralelo, PID 5 | 2,006375 | 45 | 59 | −0,939725 |
| Isolada | Windows x64 Rust paralelo, PID 6 | 1,609375 | 49 | 64 | −2,051525 |

No M1, 93 de 95 excedentes da matriz ocorreram nos 500 pares centrais. A referência teve
0, 18, 24 e 1 por quarto e a prova teve 1, 28, 23 e 0. Nos lotes acima do teto, as dez criações
síncronas somaram 9,2% do tempo da referência e 10,0% do tempo da prova. A desaceleração
afetou os dois braços. O [diagnóstico de carga](../55573c69/README.md) é compatível com
disputa externa. Falta identificação do processo externo na VM original. Manter a preparação
isolada já implementada, sem usar o êxito focal para completar a matriz.

No Windows, o sexto PID excedeu seu teto em todos os quartos e nas duas ordens. Na matriz,
os 64 casos da prova se dividiram em 28 quando ela iniciou o par e 36 quando veio depois.
No isolamento foram 29 e 35. A VM ociosa antes do aquecimento continuou sujeita à disputa
durante as dez criações concorrentes.

## Quem usou a CPU durante a espera no Windows

[Gravação de diagnóstico 49436164540](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49436164540).
Foram conferidas 40.960 chamadas. A tabela detalha as posições reprovadas na calibração,
nos dois blocos de ambiente original do Server 2022, Xeon Platinum 8573C. Não é a máquina
EPYC 7763 da matriz. A coluna de sobreposição conta somente preempções com Git anterior
na CPU de origem, já descontada a incerteza das bordas do cronômetro.

| Posição | Chamadas acima de 3 ms | Tempo acumulado até o PID em ms | Sobreposição mínima em ms | Sobreposição maior que metade da chamada |
|---|---:|---:|---:|---:|
| 5 | 25 | 158,7815 | 116,3751 | 22 de 25 |
| 6 | 71 | 777,7912 | 645,2940 | 65 de 71 |

Em todas as 96 chamadas, a thread lançadora esteve fora de execução por mais da metade
do intervalo. Em 87 delas, só a sobreposição com Git anterior já supera metade da chamada.
Na posição 5, o primeiro Git (status) acumulou 74,1023 ms na CPU original durante preempções.
Na posição 6, log e status acumularam 183,9519 e 179,5690 ms. A categoria de QA inteira
somou respectivamente 0 e 0,5709 ms nas duas posições. O Git da própria posição somou zero.
Os tempos por processo usam o relógio externo. A atividade se distribui por vários filhos,
o que enfraquece a hipótese de que uma mudança só em grep ou no emissor resolva a disputa.
No Server 2025 com EPYC 9V45 houve zero chamadas acima de 3 ms na quinta posição e três
na sexta, sem a mesma sobreposição. CPU e sistema mudaram juntos. Não selecionar a imagem
a partir desse resultado nem extrapolar para todos os hosts.

## Decisão

Manter os limites, todos os pares, o Git padrão, a ordem, a drenagem, as prioridades e o juiz.
Nenhuma correção de isolamento comprovada no Windows que justifique reabrir a matriz.
A próxima hipótese verificável é observar o mesmo lote com capacidade adicional reservada
no Server 2022. É uma condição para investigar a hipótese, sem criar requisito de contagem
de CPUs para o K4. O titular confirmou indisponibilidade de recursos adicionais.
O [inventário independente](hosts.md) está pronto, sem segundos modelos habilitados nos Macs.
Manter a [calibração do Lean](../e188267c/README.md) e o [contrato](../../../../k4-v3.md).
Sem medição de margem, oficial, merge, tag, staging ou publicação.

## Como ler os dados

O [leitor](https://github.com/gustavomhss/hugr-orchestra/blob/ec6bda2b274dea0ffd791881967e5f1949889ee3/native/omni/scripts/historical.mjs)
confere fonte, tentativa, hash de cada série e igualdade do resultado integral com o juiz original.
Aplica o teto de cada recibo ao respectivo par de braços e divide os 1.000 pares em quatro trechos
cronológicos fixos de 250. O veredito permanece calculado sobre todos os pares. As posições nas
tabelas começam em 1 e os índices dos PIDs nos arquivos começam em zero.

Para localizar a disputa no Windows, usamos o [diagnóstico separado de agendamento](../e84a8e74/README.md).
Os arquivos dos dois sistemas são verificados por SHA-256, incluindo a sequência de comandos, o
registro dos dez PIDs por lote e as transições de CPU. A [contabilidade](https://github.com/gustavomhss/hugr-orchestra/blob/ec6bda2b274dea0ffd791881967e5f1949889ee3/native/omni/scripts/contention.mjs)
preserva as oito sequências originais, com dez posições por lote e 512 lotes por bloco.
A faixa acima de 3 ms é a mesma do diagnóstico anterior. Os tetos do juiz continuam independentes.

Cada fatia é o intervalo desde a saída da thread lançadora da CPU até seu retorno, inclusive
se ela retornar em outra CPU. Nos intervalos com motivo 32, atribuímos o tempo na CPU de origem
à posição do Git escalonado, ao processo de QA ou às demais categorias do registro. O relógio
externo envolve o cronômetro do PID. Para obter um limite inferior da sobreposição, descontamos
de cada soma de intervalos relevantes a diferença inteira entre os dois relógios daquele PID,
com piso em zero. Isso só quantifica coincidência temporal. O procedimento não modifica os
tempos de lançamento, não estima o ganho de remover um processo e não identifica os ocupantes
das outras CPUs. Os registros de agendamento vieram de VMs diferentes das duas calibrações.
