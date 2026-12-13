# K4 Rust · diagnóstico de latência até o PID em seis máquinas

**Bloqueado.** Em 12 de dezembro de 2026, horário de Brasília, três dos 12 blocos ficaram dentro
do limite de PID. Todos os 12 ficaram dentro do limite de ida e volta. O diagnóstico não qualifica
o candidato. A [falha oficial anterior no Windows x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49055625098/artifacts/16652045086)
continua válida, com 1.176,0 µs até o PID para um limite de 1.081,2 µs no EPYC 7763. Sem exceções.

## Identidade e cobertura

- [Matriz 49057278280](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49057278280), tentativa 1.
  Os nove jobs concluíram a coleta. Foram três builds e seis medições. Nenhum gate oficial foi disparado.
- [Fonte medida](https://github.com/gustavomhss/hugr-orchestra/commit/95e189a4e9cb1a59b536cc4070b7ef7de22450c8),
  [workflow e programa de medição](https://github.com/gustavomhss/hugr-orchestra/blob/0fce51682462b98a8a2046460b69de3b3d1dc590/.github/workflows/omni-artifacts.yml)
  e [instrumentação separada](https://github.com/gustavomhss/hugr-orchestra/commit/e3cb7506e67b4061d3b16f74461dc84559780199).
- Cada par de máquinas recebeu o mesmo arquivo por alvo. Os hashes dos 31 arquivos dos três pacotes
  batem com os manifestos, antes e depois das medições. O [recibo](receipt.json) separa os digests
  dos ZIPs informados pelo GitHub, os hashes dos tar locais e os hashes dos arquivos internos.
- A CPU variou junto com o sistema no Windows. Não se pode atribuir a diferença só ao processador.
  No Mac, a troca de imagem manteve o modelo informado em cada arquitetura. Falta um segundo
  modelo real por arquitetura. Sortear outras VMs com os mesmos rótulos não comprova diversidade.

## Margem por bloco em µs

Margem positiva indica folga. O valor é `max(1,25 × p50(std), p50(std) + 300 µs) − p50(Omni)`,
calculado separadamente para cada métrica com o índice ordenado `n / 2` a partir de zero.
O p50 das diferenças pareadas serve só para análise. Os links preservam todas as amostras em ns.

| Alvo e amostras | Sistema | Processador | PID 1 | PID 2 | Ida e volta 1 | Ida e volta 2 |
|---|---|---|---:|---:|---:|---:|
| [Mac ARM64 a](darwin-arm64-a.jsonl) | 15.8.3 | Apple M1 (Virtual) | +61,88 | +46,63 | +252,69 | +299,70 |
| [Mac ARM64 b](darwin-arm64-b.jsonl) | 26.7.3 | Apple M1 (Virtual) | −18,38 | −69,04 | +244,17 | +359,02 |
| [Mac Intel a](darwin-x64-a.jsonl) | 15.8.3 | i7-8700B | −609,30 | −515,94 | +286,07 | +509,07 |
| [Mac Intel b](darwin-x64-b.jsonl) | 26.7.3 | i7-8700B | −464,07 | −441,24 | +1.097,50 | +771,97 |
| [Windows x64 a](win32-x64-msvc-a.jsonl) | Server 2022 | EPYC 9V74 | −3,10 | +20,50 | +265,45 | +220,40 |
| [Windows x64 b](win32-x64-msvc-b.jsonl) | Server 2025 | Xeon Platinum 8573C | −60,90 | −77,08 | +578,73 | +630,02 |

Cada bloco sem instrumentação usa 16 pares de aquecimento e 96 pares medidos com a API Rust,
`omni-fixture exit=0` e saídas por pipes. Os 1.152 pares contam, inclusive os blocos ruins.
O K4 oficial mantém 30 aquecimentos e 1.000 amostras por braço, Rust e Node, PID e ida e volta.

## O que bloqueia o PID

**Mac.** O supervisor Unix faz o inventário de sessões antes de aceitar novos pedidos. A saída da
raiz agenda uma varredura. O descarte do filho pelo host também pede parada imediata e liberação.
Nos dois Intel, 48 de 95 pedidos por máquina tiveram espera sobreposta ao inventário. Nos 96 casos
houve sobreposição antes e depois da primeira leitura do canal entre a resposta anterior e o novo
pedido. No ARM64 foram 47 e 48 casos, dos quais 33 e 40 cobriram os dois intervalos. Toda sobreposição
terminou antes da última leitura anterior ao tratamento do novo Spawn. As leituras não têm ID,
portanto não permitem atribuir um quadro específico a uma leitura nem responsabilizar só o Stop.

Nos pares consecutivos de Omni, o p50 de sobreposição foi 314,0 e 230,9 µs no M1, 559,1 e
681,9 µs no Intel. Com std entre chamadas foi zero. Mesmo nesse último grupo, sem instrumentação,
os quatro blocos Intel excederam o limite em 166,18 a 318,19 µs. No Intel o trajeto de envio até a
última leitura com std intercalado consumiu 119,1 e 121,9 µs. Da resposta até o host foram 72,7 e
87,8 µs, seguidos por 60,3 e 67,6 µs até a retomada do chamador no conjunto instrumentado.
Descontar toda a sobreposição amostra a amostra ainda deixaria déficits de 125,2 e 107,5 µs
no Intel. No M1 essa conta daria folgas de 131,7 e 84,9 µs. Esses valores são hipóteses.

**Windows.** No EPYC e no Xeon, respectivamente, o p50 de CreateProcessW foi 553,9 e 1.256,3 µs,
enquanto o caminho completo de std até o PID levou 578,2 e 1.312,4 µs na série instrumentada.
Há trabalho adicional nas duas pontas. Envio até tratamento levou 54,5 e 85,1 µs, resposta até o
host 43,1 e 64,6 µs e retomada do chamador 21,4 e 30,1 µs. Os dois repasses internos das filas
estão contidos nesses intervalos. Subtraí-los integralmente ainda deixaria 33,2 µs de déficit no
Xeon. Remover junto a verificação de diretório do supervisor ainda deixaria 2,9 µs de déficit.
Zerar somente ambiente e codificação deixaria 28,0 µs de déficit. Nenhuma dessas subtrações
representa uma otimização validada ou autoriza eliminar verificações.

## Como conferir e retomar

- Cada JSONL contém, em ordem, `plain-1`, `plain-2` e `trace`. Em cada série, o par zero começa
  com Omni. `pidByOrder` e os vetores por ordem usam primeiro os pares pares (Omni consecutivo),
  depois os ímpares (std intercalado). O veredito de cada bloco usa as duas ordens juntas.
- A série instrumentada vem por último. Para atribuição use os pares 0 a 94 após o aquecimento.
  O par 95 grava os TSVs antes de completar a resposta e está preservado nos dados. Correlacione
  `frame/request/reply/accept` por número de pedido e confira o PID de `native_end` a `ready`.
  Os relógios monotônicos usam a menor de 16 janelas para estimar uma época comum entre processos.
  A sobreposição soma as interseções de `scan_start..scan_end` com `send..request` por pedido.
  Os tempos entre processos são estimativas. Nas simulações, recalcule o p50 depois das subtrações
  individuais. Somar medianas de fases não produz a mediana do total.
- Uma revisão independente recalculou as margens, o corte das leituras e os hashes dos pacotes.
  O próximo experimento precisa reduzir também o tempo de trânsito e retomada em ambos os sistemas.
  No Mac, preserve duas confirmações vazias completas, raiz retida, prioridade da morte do host e
  prazos de parada. No Windows, preserve a validação de diretório, a propriedade dos handles e os
  prazos do supervisor. Meça o novo binário por arquitetura em modelos distintos, com todos os
  resultados retidos. Só com margem demonstrada cabe uma execução oficial do novo candidato.
  Nenhum merge até todos os gates obrigatórios passarem. Sem tag ou publicação.
