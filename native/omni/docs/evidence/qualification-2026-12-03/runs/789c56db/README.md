# Diagnóstico ARM64 fora da qualificação

[49613679890](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49613679890),
tentativa 1, [observador Rust e preparação](https://github.com/gustavomhss/hugr-orchestra/tree/789c56dbf9d7f476eb624e6e796919c7d0fea521/.github/k4-arm).
Os dois [jobs](jobs.json) terminaram com sucesso. A VM macos-15 nativa ARM64 foi
alocada e executou o observador. Isso demonstra oferta posterior ao cancelamento,
sem reservar outra VM nem suprir o Node ausente na [calibração](../5c6c4eca/README.md).
Os dois [ZIPs](artifacts.json) foram conferidos contra seus SHA-256.

O observador só usa a biblioteca padrão, o Git da imagem e o conjunto de entradas fixadas.
Após preparo e espera pela primeira janela válida de ociosidade, executa 128 ciclos
com quatro condições em ordem balanceada. Dez tarefas Git em um lote paralelo,
duas ondas de cinco, as dez em série e dez chamadas de git --version em série.
A comparação por ondas e a referência de versão existem somente neste ensaio.
Verifica código de saída e todos os bytes. São 512 lotes por sistema, sem descarte.
Não há braço do candidato, controle injetado, nova amostra oficial ou aprovação K4.
O build e a observação ocorreram na mesma VM de diagnóstico.

Valores em ms, mediana e p95 empíricos por lote. O p95 é o posto 122 de 128.

| Condição | Mac ARM64 | Windows ARM64 |
|---|---:|---:|
| Dez em paralelo | 33,09 / 59,80 | 176,81 / 185,61 |
| Duas ondas de cinco | 44,95 / 65,59 | 194,55 / 211,82 |
| Série | 90,80 / 136,04 | 331,67 / 338,31 |
| Versão em série | 62,66 / 89,79 | 271,24 / 279,47 |

## Interpretação

- [Mac](arm-profile-darwin/summary.json). O segundo git status ocupa a posição 6.
  Seu tempo mediano até o PID foi de 2,778 ms com os dez comandos em paralelo
  e de 0,326 ms quando a segunda onda só começou depois dos cinco primeiros.
  A primeira condição foi mais lenta nessa posição em 125/128 ciclos. Esse contraste
  confirma o efeito da sobreposição sobre o lançamento. Dividir em ondas também
  aumentou o p95 do lote. Preservar a concorrência de dez. A cauda do tempo total
  envolve trabalho posterior ao último PID e também há dispersão com git --version.
- [Windows](arm-profile-win32/summary.json). Na condição em série, entre os sete lotes
  a partir do p95 e a metade mais rápida, a diferença de médias foi de 43,618 ms.
  A espera pela saída e captura após início do worker contribuiu com 41,449 ms,
  a obtenção dos PIDs com 2,060 ms e o despacho dos workers com 0,084 ms. Em paralelo,
  53,156 dos 60,599 ms adicionais ocorreram depois do último PID. Os ciclos 11 e 12
  trouxeram os dois lotes mais lentos nas três condições de trabalho. O ciclo 12 foi o
  mais lento também em git --version. O custo de iniciar e concluir dez Git é elevado
  mesmo sem ler o repositório. A divisão em ondas também piorou o p95 aqui.
- Estes sinais localizam a variação observada sem distinguir escalonamento da VM,
  tempo interno de Git, operações de sistema e drenagem dos pipes. As janelas dos
  controles originais não são simultâneas com o diagnóstico. Não atribuir a um
  processo específico nem extrapolar uma diferença do produto.

## Como ler os recibos

Nos [eventos Mac](arm-profile-darwin/events.jsonl) e [Windows](arm-profile-win32/events.jsonl),
cada comando contém quatro instantes relativos em ns, início do spawn, PID recebido,
início do worker e conclusão de wait_with_output. Em summary.json, parts contém os
pares mediana e p95 das três diferenças adjacentes e do tempo total por comando.
Nas decomposições do [Mac](arm-profile-darwin/decomposition.json) e do
[Windows](arm-profile-win32/decomposition.json), ordenar os 128 lotes por tempo total
em cada condição. Calcular, para cada coluna em ns, a média dos sete lotes mais
lentos menos a dos 64 mais rápidos. Em série os trechos são sequenciais. Em paralelo
somar apenas o tempo até o último PID e o restante do lote. A soma das esperas dos
workers paralelos contém sobreposição. Os contrastes são descritivos, sem decisão de gate.
