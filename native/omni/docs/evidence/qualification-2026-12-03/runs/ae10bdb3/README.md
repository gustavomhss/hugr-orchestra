# K4 v4 · dimensionamento das duas séries no Mac Intel

A [regra prospectiva](https://github.com/gustavomhss/hugr-orchestra/blob/da31bd2e117ef2d3ce756e23c52802347a16d7e5/native/omni/docs/k4-v4.md)
foi versionada e enviada antes do disparo. SHA-256 do protocolo
`6d15c5e0afac64cabddcf1ba9361defc7b440183c5336209334cfb1a639218c3`.
O [primeiro dimensionamento](../509bab99/README.md) continua preservado, com SHA-256 do
plano de entrada `cd800c84b9656e63ac5f2dcc7cc7a434427cb836bf6156d1632490d3411fd01b`.
As outras 23 quantidades permanecem fixas. Nenhum resultado histórico foi promovido.

- [Execução 49460472222](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49460472222),
  tentativa 1, disparo em 15/12/2026 às 01h07m19s de Brasília.
  [Workflow de uso único](https://github.com/gustavomhss/hugr-orchestra/blob/ae10bdb39611786a3c31e171f1424235b211f27b/.github/workflows/omni-artifacts.yml).
- [Rust](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49460472222/job/152255987041)
  e [Node](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49460472222/job/152255987535)
  em jobs independentes com macos-15-intel. Checkout dos dez arquivos de medição, sem build
  ou outro modo anterior. Rust restaurado do artefato 16688095505 com os hashes de ZIP,
  binário e origem conferidos antes de iniciar. Node 22.23.5 verificado por SHA-256.
- Os dois braços usam a biblioteca padrão da respectiva linguagem. A janela de isolamento
  segue a preparação do Git e precede o aquecimento. A primeira sequência de três janelas
  consecutivas de cinco segundos abaixo de uma CPU ocupada libera a invocação.
  O resultado A/A e o controle negativo são registrados sem selecionar séries pela cor do job.

## Observações e integridade

As duas VMs usaram Core i7-8700B, imagem macos15 20261207.0896.2 e o mesmo Git.
Os [IDs dos jobs e os horários](sizing-intel-report/jobs.json) mostram execuções
sobrepostas. Os intervalos de medição também se sobrepuseram. Rust mediu de
01h11m27s a 01h17m00s e Node de 01h10m56s a 01h15m49s de Brasília.
Ambos registraram 30 pares de aquecimento, 1.000 medidos, um par negativo e o marcador
de término. O atraso de 20 ms na quinta posição foi detectado nos dois casos.
Cada controle passou nas 22 comparações originais e no negativo. Os dois foram incluídos.

| Série | Espera inicial | Execução após preparo | p95 ref. / prova do lote | Teto | A/A e negativo |
|---|---:|---:|---:|---:|---|
| [Node](sizing-intel-node/out/k4-control/receipt.json) | 140,117 s | 292,959 s | 198,649 / 189,615 ms | 201,649 ms | passaram |
| [Rust](sizing-intel-rust/out/k4-control/receipt.json) | 230,246 s | 333,616 s | 253,202 / 239,425 ms | 256,202 ms | passaram |

O [job de análise](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49460472222/job/152260446275)
reproduziu os julgamentos, verificou o histórico de preparo e confirmou fontes, dados
brutos, revisões e saídas dos dez comandos. Os [três ZIPs](artifacts.json) foram conferidos
por SHA-256. [Série Node](sizing-intel-node/out/k4-control/control-node-series.jsonl)
e [série Rust](sizing-intel-rust/out/k4-control/control-rust-series.jsonl).

## Amostra e duração

**A precisão prevista é atingida pela primeira vez em 48.000 pares nas duas séries.**
O [relatório completo](sizing-intel-report/intel-design.json) contém a grade, os resultados
de cada bloco, os dois valores de N e as outras 23 quantidades preservadas. O registro
mais restritivo foi o p95 do lote em blocos de dez. Os percentuais a seguir comparam a
dispersão simulada ao orçamento de 3 ms. Não são percentuais de sobrecusto do produto.

| Série | Razão em 32 mil | Razão em 48 mil | Dispersão em 48 mil | Projeção bruta v4 | Com reserva v4 |
|---|---:|---:|---:|---:|---:|
| Node | 105,89% | 99,04% | 2,971 ms | 336,58 min | 467,55 min |
| Rust | 114,09% | 94,57% | 2,837 ms | 438,22 min | 599,69 min |

O dimensionamento tem N para as 25 configurações. Pela regra congelada de capacidade,
23 de 25 cabem. A previsão das duas séries ainda supera os 360 minutos de um job
[hospedado pelo GitHub](https://docs.github.com/en/actions/reference/limits).
O sucesso dos três jobs representa conclusão do estudo, sem qualificação do Omni.

## Auditoria da previsão de tempo, sem substituir o plano

Há uma limitação na estimativa de capacidade. O [cálculo original](https://github.com/gustavomhss/hugr-orchestra/blob/ae10bdb39611786a3c31e171f1424235b211f27b/native/omni/scripts/k4-v4/intel-sizing.mjs)
multiplica todo o intervalo entre started e finished por 48.030 / 1.030. Esse intervalo
inclui a espera pelo primeiro período ocioso. O [launcher](https://github.com/gustavomhss/hugr-orchestra/blob/ae10bdb39611786a3c31e171f1424235b211f27b/native/omni/scripts/k4-agent.mjs)
faz essa espera uma vez por invocação antes de registrar before.time. Logo o modelo escala
o preparo cerca de 46,63 vezes.

Para separar os custos, considerar em minutos A = before.time − started e B = finished −
before.time. A projeção descritiva A + B × 48.030 / 1.030 resulta em 230,02 min em Node e
263,12 min em Rust. Aplicando os mesmos 30% e 30 minutos ao total, os valores ficam em
329,02 e 372,05 minutos. Mesmo nesse cenário, Rust ultrapassaria a janela em 12,05 minutos.
Este cálculo não autoriza mudar N, reduzir reservas, fragmentar coletas ou considerar
a projeção uma medição de 48 mil pares. O tempo futuro ainda depende da VM.

## Parada

Planejamento de capacidade inconclusivo. Preservar o primeiro resultado e não reexecutar.
Não houve medição do produto, calibração de release, prova de margem ou oficial.
As duas VMs desta etapa mediram linguagens diferentes e não são réplicas de margem.
Não integrar o workflow temporário. Sem merge, tag, staging ou publicação.
