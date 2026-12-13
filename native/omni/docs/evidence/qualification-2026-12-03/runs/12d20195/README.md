# K4 v2 · isolamento da medição · 13/12/2026

O [controle inicial](https://github.com/gustavomhss/hugr-orchestra/blob/c70c0372193ca2241c6d16fd46c83169827744f4/native/omni/docs/evidence/qualification-2026-12-03/runs/a619ec05/README.md)
falhou em três das vinte comparações da biblioteca padrão consigo mesma. O desempenho do Omni
não foi medido. Este registro preserva as três falhas. Nenhum controle substitui um resultado anterior.

## Diagnóstico instrumentado

[Execução 49122470126](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49122470126), tentativa 1, fonte
[`a34b5178`](https://github.com/gustavomhss/hugr-orchestra/commit/a34b51784125e6631f81c08c7db7bd2f1c16b7e4). Somente diagnóstico.
Comparamos configuração herdada, Git com configuração isolada e paralelismo interno limitado,
e a segunda configuração em RAM. Os argumentos, revisões e bytes esperados foram preservados.

- **Linux x64, Rust em paralelo.** EPYC 7763 com quatro CPUs lógicas. A leitura de
  `/proc/thread-self/schedstat` cerca a preparação e o spawn na thread chamadora.
  No perfil original, das 512 observações do quarto PID, 16 excederam 650 µs. Todas as
  16 registraram mais de 300 µs em fila, com mediana de 1,376 ms em fila e 0,081 ms
  de execução da thread. Na quinta posição, 482 de 488 observações acima de 650 µs
  também passaram de 300 µs em fila. Os cortes apenas descrevem a distribuição.
  Houve esperas similares com Git isolado e em RAM. Os dados evidenciam disputa pela
  CPU, sem identificar quanto veio do próprio lote ou de carga externa. O diagnóstico
  instrumentado não reconstitui a execução inicial.
- **Intel, Node.** i7-8700B com quatro CPUs lógicas. Os 288 lotes estão completos,
  48 por perfil e modo com ordens balanceadas. A média de carga de um minuto variou
  de 18,93 a 30,77. No perfil inicial em série, o p95 do maior intervalo de um lote
  entre o evento de saída e o resultado completo foi 0,135 ms. O p95 do lote foi
  344,930 ms. Em paralelo, mesmo em RAM, o p95 do lote chegou a 204,095 ms.
  A carga variou ao longo da coleta. Não há evidência suficiente para isolar a causa
  física no Mac. O job falhou após salvar todos os dados ao desmontar o volume RAM
  temporário (`Resource busy`, código 16). O diagnóstico fica registrado como falho.
  Não usamos esse volume na implementação nem repetimos o job.

## Isolamento e controles focais

[Execução 49122947297](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49122947297), tentativa 1, [workflow focal](https://github.com/gustavomhss/hugr-orchestra/blob/12d20195880b598905a5755364bc45f32379e2f0/.github/workflows/omni-artifacts.yml).
A compilação Linux ocorreu em outro job e o host de medição conferiu o hash do binário.
Os dois hosts fizeram checkout de dez arquivos. Os modos do Intel foram sequenciais
na mesma VM. A preparação de Git não inicia manutenção automática. Há registros de carga
antes e depois de cada execução, sem filtragem. A configuração com menos threads Git
e o disco em RAM foram somente hipóteses de diagnóstico.

O [código comum](https://github.com/gustavomhss/hugr-orchestra/commit/c71290c4d6aa55bffb2b3aeb62d7deefaa17c958) mantém o contrato, os dois runners, o juiz e a
carga de dez comandos intactos. Cada modo usa 30 pares de aquecimento, mil pares medidos,
um par adicional com atraso controlado e nenhum descarte. Para cada métrica na tabela,
os números são referência e prova, em ms. As duas usam a biblioteca padrão.

| Caso | CPU | Lote p95 | Quarto PID p95 | Controle A/A | Negativo isolado |
|---|---|---|---|---|---|
| [darwin-x64-node-parallel](darwin-x64-node-parallel/receipt.json) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | 91,6235 / 90,8597 | 13,4650 / 13,4183 | PASS | PASS |
| [darwin-x64-node-series](darwin-x64-node-series/receipt.json) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | 242,4282 / 238,0612 | 2,8757 / 2,7921 | PASS | PASS |
| [linux-x64-gnu-rust-parallel](linux-x64-gnu-rust-parallel/receipt.json) | INTEL(R) XEON(R) PLATINUM 8573C | 16,1205 / 16,1362 | 0,1965 / 0,1942 | PASS | PASS |

O Linux mudou de EPYC 7763 para Xeon Platinum 8573C. O binário de Git, a revisão dos
projetos e as saídas batem com o controle inicial. A mudança simultânea de processador
limita a atribuição do resultado à intervenção. No Intel, manter o modelo da CPU não
garante o mesmo host físico.

## Limite da rodada focal

3/3 controles focais aprovados. A calibração integral requer 20 controles
da mesma matriz e mesma versão. Somar os controles focais aos 17 anteriores misturaria
execuções e fontes. Nenhum resultado é transferido. Ainda não há acesso confirmado
a modelos adicionais de Mac por arquitetura. Não há margem demonstrada para o produto.
Não disparar o oficial, integrar, criar tag ou publicar.

Os [identificadores dos artefatos e hashes](artifacts.json) referenciam as duas execuções.
Os arquivos de temporização adjacentes preservam os registros originais. Os arquivos de
configuração de entrada estão nos artefatos do CI.

## Matriz completa do ambiente isolado

A [matriz 49123962684](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49123962684) executou uma vez os 20 controles.
O [workflow permanente](https://github.com/gustavomhss/hugr-orchestra/blob/3d0cb0421923725a32f9f00de2f911516e39b1ce/.github/workflows/omni-k4-controls.yml) está na
branch `omni-k4-hosts`. O disparo de ensaio usou o mesmo arquivo byte por byte no caminho
manual já disponível em uma branch separada. A árvore `native/omni` é idêntica nas duas
branches. Os hosts conferiram os dez caminhos exatos. Os quatro modos foram executados
em sequência em cada máquina. Cada VM de medição foi separada do job de compilação.

**18/20 controles completos**, 18/20 comparações da biblioteca padrão consigo mesma
e 19/20 controles negativos isolados. Os resultados incluem todas as posições, sem retentativas.
Os dois lados de cada p95 de lote estão em ms. As falhas indicam o excesso acima do limite.

| Controle | CPU | Lote p95 ref / prova | Negativo | Resultado |
|---|---|---|---|---|
| [darwin-arm64-node-parallel](matrix/darwin-arm64-node-parallel/receipt.json) | Apple M1 (Virtual) | 50,3771 / 49,8741 | PASS | PASS |
| [darwin-arm64-node-series](matrix/darwin-arm64-node-series/receipt.json) | Apple M1 (Virtual) | 159,5420 / 163,6919 | PASS | FAIL total.p95 +1,1498 ms |
| [darwin-arm64-rust-parallel](matrix/darwin-arm64-rust-parallel/receipt.json) | Apple M1 (Virtual) | 47,8113 / 47,9852 | PASS | PASS |
| [darwin-arm64-rust-series](matrix/darwin-arm64-rust-series/receipt.json) | Apple M1 (Virtual) | 123,5062 / 120,9401 | PASS | PASS |
| [darwin-x64-node-parallel](matrix/darwin-x64-node-parallel/receipt.json) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | 72,1217 / 71,7719 | PASS | PASS |
| [darwin-x64-node-series](matrix/darwin-x64-node-series/receipt.json) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | 144,0472 / 142,9979 | PASS | PASS |
| [darwin-x64-rust-parallel](matrix/darwin-x64-rust-parallel/receipt.json) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | 64,0676 / 64,4508 | PASS | PASS |
| [darwin-x64-rust-series](matrix/darwin-x64-rust-series/receipt.json) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | 173,3340 / 169,6804 | PASS | PASS |
| [linux-x64-gnu-node-parallel](matrix/linux-x64-gnu-node-parallel/receipt.json) | Intel(R) Xeon(R) 6975P-C | 18,9261 / 18,9499 | PASS | PASS |
| [linux-x64-gnu-node-series](matrix/linux-x64-gnu-node-series/receipt.json) | Intel(R) Xeon(R) 6975P-C | 31,9790 / 31,9644 | PASS | PASS |
| [linux-x64-gnu-rust-parallel](matrix/linux-x64-gnu-rust-parallel/receipt.json) | Intel(R) Xeon(R) 6975P-C | 12,8256 / 12,8051 | PASS | PASS |
| [linux-x64-gnu-rust-series](matrix/linux-x64-gnu-rust-series/receipt.json) | Intel(R) Xeon(R) 6975P-C | 23,4701 / 23,4542 | PASS | PASS |
| [win32-arm64-msvc-node-parallel](matrix/win32-arm64-msvc-node-parallel/receipt.json) | Cobalt 100 | 272,2533 / 269,6314 | PASS | PASS |
| [win32-arm64-msvc-node-series](matrix/win32-arm64-msvc-node-series/receipt.json) | Cobalt 100 | 500,9277 / 502,3528 | PASS | PASS |
| [win32-arm64-msvc-rust-parallel](matrix/win32-arm64-msvc-rust-parallel/receipt.json) | Cobalt 100 | 182,1001 / 181,9823 | PASS | PASS |
| [win32-arm64-msvc-rust-series](matrix/win32-arm64-msvc-rust-series/receipt.json) | Cobalt 100 | 335,2290 / 335,3832 | PASS | PASS |
| [win32-x64-msvc-node-parallel](matrix/win32-x64-msvc-node-parallel/receipt.json) | AMD EPYC 7763 64-Core Processor | 174,3243 / 174,7487 | PASS | PASS |
| [win32-x64-msvc-node-series](matrix/win32-x64-msvc-node-series/receipt.json) | AMD EPYC 7763 64-Core Processor | 396,3363 / 396,9107 | PASS | PASS |
| [win32-x64-msvc-rust-parallel](matrix/win32-x64-msvc-rust-parallel/receipt.json) | AMD EPYC 7763 64-Core Processor | 111,7761 / 112,0682 | FAIL | FAIL pid[5].p95 +0,1348 ms |
| [win32-x64-msvc-rust-series](matrix/win32-x64-msvc-rust-series/receipt.json) | AMD EPYC 7763 64-Core Processor | 259,4976 / 255,7480 | PASS | PASS |

Os quatro controles no Linux e os quatro no Intel passaram. A mesma comparação de Node
em série no M1 virtual ficou 1,149833 ms acima do teto de 3 ms. Em quatro intervalos de
250 pares, os p95 da referência foram 109,312 / 171,848 / 190,716 / 111,633 ms. Os da
prova foram 113,414 / 178,554 / 186,225 / 113,655 ms. Os dois braços desaceleraram no
centro da coleta. Os cortes temporais servem apenas para diagnóstico. O veredito usa
os mil pares, sem descartar as janelas lentas.

No Windows x64, Rust paralelo, o p95 do sexto PID foi 3,864400 ms contra 2,983700 ms
da referência. O teto era 3,729625 ms. O controle negativo detectou o atraso na quinta
posição, mas o sexto PID permaneceu acima do limite e impediu a aprovação do isolamento
da injeção. O modelo EPYC 7763 também apareceu no diagnóstico Linux. As plataformas
não compartilham os mesmos dados de escalonamento e não se pode inferir a mesma causa.

**Decisão.** O isolamento removeu a concorrência entre os nossos modos e a compilação.
Não garante exclusividade da CPU física. A calibração falhou mesmo sem medir o produto.
A investigação seguinte requer observar escalonamento e carga concorrente no Mac ARM64 e Windows x64 em
ambiente controlado, preservando todos os resultados. Trocar o limite ou repetir essa
matriz para obter outra distribuição não foi autorizado. A margem, o oficial, o merge
e a publicação ficam bloqueados. [Artefatos e hashes da matriz](matrix/artifacts.json).
