# K4 v2 · calibração de 13/12/2026

**Bloqueado antes de medir o produto.** A [única matriz de controle](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49120030388) usou a biblioteca
padrão dos dois lados. A comparação A/A passou em 17/20 combinações. O atraso de pelo menos
20 ms na quinta posição, medido em um par separado e reaplicado a uma cópia das mil amostras, fez
as quatro métricas previstas excederem o limite em 20/20 combinações.
Em 19/20 combinações somente essas quatro métricas falharam após a injeção.
O conjunto completo passou em 17/20. O método não foi validado para decidir a release.

O [protocolo](https://github.com/gustavomhss/hugr-orchestra/blob/a2b184c2e4821638a7f74ee99ab3e7a303dc884f/native/omni/docs/k4-agent.md)
foi congelado antes da matriz. A [implementação](https://github.com/gustavomhss/hugr-orchestra/commit/c88c7dfcdb65274ddc59d2829a64e7325ec6cb4a) está separada do workflow
temporário de controle. O código medido pertence a `a619ec05542679344ebf33928e16f3857acd8778`, tentativa 1.
Não foram medidos Omni nem a margem no candidato. Sem oficial, merge, tag, staging ou publicação.

## Resultados dos controles

Cada tempo é o percentil do lote em ms. A primeira coluna de cada par é a referência e a segunda,
a mesma biblioteca como braço de prova. A última coluna lista as margens negativas em ms.
Os índices do PID iniciam em zero. Cada link abre o recibo com as 22 comparações e o controle negativo.

| Alvo | Linguagem | Modo | p50 ref / prova | p95 ref / prova | Margens negativas |
|---|---|---|---|---|---|
| [darwin-arm64](controls/darwin-arm64-node-parallel/receipt.json) | node | parallel | 44,567 / 44,397 | 67,357 / 69,099 | OK |
| [darwin-arm64](controls/darwin-arm64-node-series/receipt.json) | node | series | 99,204 / 97,994 | 155,369 / 147,388 | OK |
| [darwin-arm64](controls/darwin-arm64-rust-parallel/receipt.json) | rust | parallel | 36,866 / 36,076 | 58,881 / 58,047 | OK |
| [darwin-arm64](controls/darwin-arm64-rust-series/receipt.json) | rust | series | 79,192 / 79,556 | 122,758 / 124,065 | OK |
| [darwin-x64](controls/darwin-x64-node-parallel/receipt.json) | node | parallel | 85,662 / 85,083 | 128,989 / 141,080 | total.p95 -9,092 |
| [darwin-x64](controls/darwin-x64-node-series/receipt.json) | node | series | 154,622 / 154,365 | 308,450 / 323,107 | total.p95 -11,657 |
| [darwin-x64](controls/darwin-x64-rust-parallel/receipt.json) | rust | parallel | 74,036 / 74,599 | 112,302 / 112,652 | OK |
| [darwin-x64](controls/darwin-x64-rust-series/receipt.json) | rust | series | 218,203 / 219,120 | 300,573 / 295,024 | OK |
| [linux-x64-gnu](controls/linux-x64-gnu-node-parallel/receipt.json) | node | parallel | 18,153 / 18,162 | 18,644 / 18,628 | OK |
| [linux-x64-gnu](controls/linux-x64-gnu-node-series/receipt.json) | node | series | 42,600 / 42,599 | 44,106 / 43,971 | OK |
| [linux-x64-gnu](controls/linux-x64-gnu-rust-parallel/receipt.json) | rust | parallel | 16,195 / 16,302 | 18,546 / 18,642 | pid[3].p95 -0,548 · negativo sem isolamento |
| [linux-x64-gnu](controls/linux-x64-gnu-rust-series/receipt.json) | rust | series | 24,399 / 24,375 | 25,773 / 25,708 | OK |
| [win32-arm64-msvc](controls/win32-arm64-msvc-node-parallel/receipt.json) | node | parallel | 251,993 / 251,429 | 308,581 / 306,703 | OK |
| [win32-arm64-msvc](controls/win32-arm64-msvc-node-series/receipt.json) | node | series | 486,383 / 486,140 | 513,882 / 514,189 | OK |
| [win32-arm64-msvc](controls/win32-arm64-msvc-rust-parallel/receipt.json) | rust | parallel | 170,462 / 170,352 | 196,279 / 197,955 | OK |
| [win32-arm64-msvc](controls/win32-arm64-msvc-rust-series/receipt.json) | rust | series | 315,562 / 315,716 | 325,983 / 326,522 | OK |
| [win32-x64-msvc](controls/win32-x64-msvc-node-parallel/receipt.json) | node | parallel | 151,333 / 151,237 | 161,691 / 161,816 | OK |
| [win32-x64-msvc](controls/win32-x64-msvc-node-series/receipt.json) | node | series | 392,491 / 392,855 | 405,324 / 405,666 | OK |
| [win32-x64-msvc](controls/win32-x64-msvc-rust-parallel/receipt.json) | rust | parallel | 109,026 / 108,528 | 115,600 / 115,398 | OK |
| [win32-x64-msvc](controls/win32-x64-msvc-rust-series/receipt.json) | rust | series | 183,976 / 183,689 | 204,849 / 206,981 | OK |

## Interpretação

- Linux x64, Rust paralelo, quarto PID. As medianas de 268 e 267 µs são próximas.
  O p95 foi 345,097 e 1.192,875 µs. Houve 46 e 62 observações acima de 650 µs
  em mil por braço. Esse corte apenas descreve o salto no posto 950. A reprovação usa
  o limite original de 645,097 µs. O atraso na quinta posição foi detectado e a falha
  adicional na quarta posição permaneceu. Não há evidência de causa no supervisor.
- Mac Intel, Node em série. O p50 ficou perto de 154 ms nos dois braços. O p95 variou
  14,657 ms com o próprio std. Em paralelo a diferença foi 12,092 ms. As duas excederam
  o orçamento de 3 ms. No controle em série, os quatro blocos consecutivos de 250 pares
  apresentaram p95 de 303,943 / 226,820 / 323,958 / 451,825 ms no braço de referência.
  O p95 do outro braço foi 347,961 / 216,550 / 294,012 / 477,198 ms. A variação temporal
  atinge os dois braços. O diagnóstico por blocos não substitui o julgamento dos mil pares.
  Os logs de latência não identificam o motivo dessa variação.
- Windows x64 teve três modelos nos controles, Xeon Platinum 8573C, EPYC 7763 e EPYC 9V74.
  Nos Macs apareceram somente M1 virtual e i7-8700B, um modelo por arquitetura.
- A medição do controle não qualifica o desempenho do produto nem sua diversidade de CPU.
  No inventário desta rodada não havia runners próprios para os Macs alternativos.
  Uma imagem nova no mesmo processador não serve como segundo modelo.

## Rastreabilidade

Os [identificadores e hashes](artifacts.json) permitem localizar os arquivos originais no CI.
Os JSONL adjacentes aos recibos preservam aquecimento, medições, par atrasado e marcador final.
As configurações de entrada estão nos artefatos originais. Nenhum bloco foi selecionado ou
descartado. O pacote de controle não contém a implementação do workflow de release.

O [primeiro teste de admissão](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49120515341) recusou amostras sintéticas idênticas nas
duas linguagens. A [correção do gerador](https://github.com/gustavomhss/hugr-orchestra/commit/c88c7dfcdb65274ddc59d2829a64e7325ec6cb4a) inclui a linguagem na geração
e exige a recusa explícita de uma cópia. O [teste das entradas corrigidas](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49120815671)
passou nos seis testes direcionados e no Clippy do QA, sem executar a carga de desempenho.
Os 15 testes iniciais do verificador e do protocolo passaram no job guard da matriz.
Os resultados de controle permanecem os originais.

A verificação de prontidão é uma etapa anterior ao disparo, descrita em
[qa/README.md](../../../../../qa/README.md). A execução do comando oficial continua separada.
Não disparar a margem enquanto a comparação do std consigo mesmo falhar. Para uma investigação
futura, isolar a interferência do agendamento e a variação de carga das máquinas, preservando
ambos os percentis, as dez posições, o orçamento por lote e todas as observações.
