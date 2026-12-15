# Node Windows x64 · onde termina o lote

[49630217756, tentativa 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49630217756/job/152848959201).
O [observador](https://github.com/gustavomhss/hugr-orchestra/blob/364b0d8f85654caac9be869390f7b53103bf48d7/.github/k4-node/observe.mjs)
confere os dois hashes de Git e o de Node antes da observação. As referências dos
comandos são as mesmas da calibração. Registra 120 ciclos com ordem balanceada entre
quatro condições na mesma VM. Dez filhos por lote, conferência dos bytes e códigos
de saída de todos eles. Sem Omni, julgamento K4 ou reaproveitamento de medições.

| Entrada do Git | Trabalho | Mediana do lote em ms | p95 em ms |
|---|---|---:|---:|
| ucrt64/bin, mesmo SHA de K4 | Dez comandos | 164,955 | 183,057 |
| cmd, mesmo SHA do primeiro diagnóstico | Dez comandos | 188,702 | 207,169 |
| ucrt64/bin | Dez consultas à versão | 138,131 | 149,837 |
| cmd | Dez consultas à versão | 163,750 | 181,493 |

O caminho ucrt64/bin já é o usado por K4. Foi mais rápido que cmd em todos os 120
ciclos com o trabalho completo. Alterar o caminho usado na calibração não se justifica.

## Decomposição do trabalho completo com o Git de K4

Comparar a média dos sete lotes a partir do posto 114 com a dos 60 mais rápidos.
Dos 28,651 ms adicionais, 3,418 ms ocorreram até o fim dos lançamentos e instalação
dos observadores, 25,231 ms entre esse ponto e o último evento exit recebido pelo Node,
e 0,0016 ms depois. Nos 120 lotes, os pipes já haviam sido lidos quando o último evento
exit foi observado. O último comando a entregar exit foi git show em 86 de 120 lotes
e em seis dos sete mais lentos. A ordem de lançamento é fixa, com git show nas posições
5 e 10. A associação não isola o custo próprio do comando.

Mesmo com dez consultas à versão, a espera adicional pelo evento exit foi de
21,269 ms num acréscimo médio de 24,151 ms. O trabalho sobre os repositórios não é
condição necessária para observar a variação. O cronômetro inclui o tempo interno do
Git, o escalonamento da VM e a entrega do evento ao Node. A leitura de pipes antes de
exit pode se sobrepor a esses tempos. Não se pode atribuir a variação a um processo
ou serviço específico, nem extrapolar esses valores para outra VM.

A VM era EPYC 7763 com imagem 20261213.394.1. No [controle original](../a01f4286/windows-node/README.md)
era Xeon 8573C com imagem 20261207.389.1. A [primeira observação](../5d43b0d0/README.md)
coincidia em CPU e imagem com o controle, mas usou outro executável Git. Nenhum dos
diagnósticos substitui uma observação original.

[Resumo, hashes e condições](node-entry-windows/summary.json), [480 lotes completos](node-entry-windows/events.jsonl)
e [recibo do ZIP](artifacts.json). Os tempos dos eventos estão em ns relativos ao início
do observador. A coluna i usa índice a partir de zero.
