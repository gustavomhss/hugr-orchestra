# Lean com Node e Omni · macOS e Windows · 14/12/2026

**A comparação terminou nos quatro alvos na primeira tentativa.** As 1.200 comparações
medidas preservaram os resultados. A diferença mais consistente foi na busca com um
novo processo no Windows. O Omni levou mais tempo em todos os 100 pares de cada arquitetura.
Em x64, a mediana aumentou 25,85 ms. Em ARM64, aumentou 35,06 ms.

Para quem executa vários comandos, recomendo manter o chamador aberto e usar a biblioteca
do Lean quando o fluxo permitir. A medição com um chamador novo inclui duas execuções e
não identifica quanto tempo poderia ser recuperado por essa mudança. Se o custo de uma
invocação isolada importar ao consumidor, priorizar o tempo de abertura no Windows.
Não há fundamento para uma otimização geral de todas as plataformas com estes dados.

## Tempo total por operação, em ms

Cada Δ é o percentil do Omni menos o mesmo percentil do Node, antes de arredondar.
Valor positivo indica mais tempo com Omni. A última coluna conta os pares individuais
em que o Omni terminou em menos tempo.

| Alvo e fluxo | Mediana Node | Mediana Omni | Δ | p95 Node | p95 Omni | Δ | Omni mais rápido |
|---|---:|---:|---:|---:|---:|---:|---:|
| Mac ARM64 · série | 63,86 | 66,68 | +2,82 | 92,33 | 94,99 | +2,66 | 37/100 |
| Mac ARM64 · paralelo | 39,47 | 39,55 | +0,07 | 58,97 | 56,45 | −2,52 | 41/100 |
| Mac ARM64 · novo processo | 129,23 | 134,68 | +5,45 | 176,89 | 197,76 | +20,87 | 31/100 |
| Mac Intel · série | 161,69 | 184,86 | +23,17 | 276,01 | 241,65 | −34,36 | 35/100 |
| Mac Intel · paralelo | 94,15 | 99,31 | +5,15 | 174,77 | 151,57 | −23,20 | 47/100 |
| Mac Intel · novo processo | 379,71 | 387,50 | +7,79 | 709,28 | 573,44 | −135,84 | 43/100 |
| Windows x64 · série | 100,39 | 102,71 | +2,32 | 109,46 | 112,48 | +3,02 | 14/100 |
| Windows x64 · paralelo | 73,04 | 75,28 | +2,24 | 81,03 | 81,28 | +0,24 | 10/100 |
| Windows x64 · novo processo | 207,02 | 232,87 | +25,85 | 230,01 | 254,64 | +24,63 | 0/100 |
| Windows ARM64 · série | 123,42 | 125,18 | +1,76 | 126,56 | 128,90 | +2,34 | 17/100 |
| Windows ARM64 · paralelo | 89,22 | 91,66 | +2,44 | 91,88 | 94,83 | +2,95 | 16/100 |
| Windows ARM64 · novo processo | 351,10 | 386,16 | +35,06 | 358,09 | 398,22 | +40,14 | 0/100 |

No Mac Intel, as medianas e os p95 mudaram em direções opostas. Em série, a mediana
das diferenças dentro de cada par foi +7,64 ms, enquanto a diferença entre as medianas
dos braços foi +23,17 ms. Não tratar esta última como custo fixo ou extrapolar para
outros modelos. No Windows, as medianas das diferenças pareadas para a busca com novo
processo foram +25,44 ms em x64 e +35,07 ms em ARM64.

## Dados e verificação

| Recibo | CPU | CPUs lógicas | Git |
|---|---|---:|---|
| [macOS ARM64](darwin-arm64/lean-impact.json) | M1 virtual | 3 | 2.56.1 |
| [macOS Intel](darwin-x64/lean-impact.json) | i7-8700B | 4 | 2.55.0 |
| [Windows x64](win32-x64-msvc/lean-impact.json) | EPYC 7763 | 4 | 2.56.1.windows.2 |
| [Windows ARM64](win32-arm64-msvc/lean-impact.json) | Cobalt 100 | 4 | 2.56.1.windows.2 |

Os quatro ZIPs foram conferidos com os [hashes do GitHub](artifacts.json). Os recibos
incluem observações individuais e hashes de entrada e saída. O filtro reduziu o status
de 279 a 146 bytes e a busca de 41.071 a 31.445 bytes, preservando diff e log.
O controle separado de referência Git inexistente preservou código 128 e 207 bytes de erro
em cada alvo. A comparação não modifica a implementação do Lean ou do Omni.

## O que foi medido

[Execução 49447987841](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49447987841)
solicitada em 14/12/2026, 23h35 de Brasília. Tentativa 1. A [fonte de CI](https://github.com/gustavomhss/hugr-orchestra/commit/8ba78a775763800f9d7199e44a5485aae4118347)
acrescenta somente o workflow à [fonte do ensaio](https://github.com/gustavomhss/hugr-orchestra/commit/cbaf7f44877b159535f1d790532f2f74d656c954).
Não integrar a branch descartável. A revisão estática independente conferiu resolução
dos executáveis, hashes, tratamento de caminhos e limites da interpretação.

O [protocolo](../../../../../scripts/lean-impact/README.md) usa as interfaces públicas do
[Lean 0.11.0](https://github.com/gustavomhss/HuGR-Lean/tree/4c1558e93c9f50858676545c84636342a61fa7fa).
Em um processo Node 22.23.5 já iniciado, o consumidor executa status, diff, busca e
último commit, em série ou em paralelo. Em cada caso filtra as saídas com a biblioteca.
No terceiro cenário, um chamador novo executa uma busca e fornece o resultado ao CLI
filter. O tempo inclui as duas execuções e o início e fim do chamador. Ele não separa
o custo do supervisor, da carga do módulo, da busca e da filtragem.

O [lock 0.1.0](../../../releases/0.1.0/scoped-release-lock.json) fornece os hashes dos
pacotes nativos e dos arquivos JavaScript carregados. O Windows x64 exige restaurar
o pacote principal e o pacote com escopo pela [receita](../../../releases/0.1.0/windows-x64-reconstruction.json).
O Git é o do host. O [ripgrep 15.1.0](https://github.com/BurntSushi/ripgrep/releases/tag/15.1.0)
é específico de cada arquitetura. Os caminhos absolutos são usados apenas para execução.
O filtro recebe os nomes literais. A [coleta Linux](../2436dbe8/README.md) usou ripgrep
14.1.0 e foi preservada sem repetição. Comparar apenas os braços na mesma máquina.

Cada cenário tem seis pares de aquecimento separados e 100 pares medidos, alternando
quem começa. Os valores descrevem uma máquina por alvo. O diagnóstico não cobre o shell
interativo, PTY, Rust, uma alteração interna no Lean ou toda a variação entre CPUs.
Não altera a calibração, a margem ou o oficial do [K4](../../../../k4-agent.md).
