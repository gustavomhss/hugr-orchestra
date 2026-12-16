# HANDOFF — estado atual do hugr-omni (2026-12-03)

## 16/12/2026 · K4 encerrado inconclusivo, release bloqueada

[Fechamento e revisão do impacto no Lean](docs/evidence/qualification-2026-12-03/runs/02fc3df5/closure/README.md).
Calibração 49667837698 e admissão 49667972295 encerradas na tentativa 1. Nenhuma
medição de margem. Os pilotos diretos mostraram custo no primeiro lançamento do
Windows e cinco valores pontuais acima do orçamento. Não promover pilotos a aceite.
Sem nova matriz, repetição, alteração de limite, oficial, merge ou publicação.

## 15/12/2026 · última campanha em andamento

[Identidades e primeira observação](docs/evidence/qualification-2026-12-03/runs/02fc3df5/README.md).
Os 17 testes iniciais e os cinco builds passaram. A calibração 49667837698 segue em
tentativa 1. Em 49667972295, a pré-verificação passou e a revisão aguarda a conclusão.
Nenhuma medição de margem neste registro. Consultar ambos os IDs antes de qualquer ação.

## 15/12/2026 · última campanha autorizada

[Dimensionamento](docs/evidence/qualification-2026-12-03/runs/7f8f3406/README.md) aprovado
no Actions em 49666500761. Fixar 8.000 pares no Node Windows x64 paralelo e preservar
os demais 24 tamanhos. Duas filas Mac, até três pedidos somente com recusa provada
antes de qualquer etapa. Os testes sintéticos precedem a calibração única. A margem
depende de aprovação integral e replay dos controles da nova tentativa. Ver IDs e
estado na [issue 1828](https://github.com/gustavomhss/hugr-orchestra/issues/1828).
Sem repetição, exceção, oficial, integração ou publicação.

## 15/12/2026 · rodada encerrada pelo titular, sem margem

[Fechamento e proposta pendente](docs/evidence/qualification-2026-12-03/runs/a01f4286/closure/README.md).
49621513285 e 49623717573 encerrados na tentativa 1. Treze auditorias técnicas aprovadas,
uma inconclusiva, quatro alocações perdidas e duas células Intel sem auditoria ao encerrar.
Cinco jobs Lean verdes. Nenhuma medição de margem. Não retomar ou redisparar estes runs.
A proposta de dimensionamento e alocação exige aprovação antes de uma nova campanha.
Sem alteração de limite, exceção, merge, tag, staging ou publicação.

## 15/12/2026 · três ajustes Rust verificados, margem bloqueada

[Recibos da calibração 49621513285](docs/evidence/qualification-2026-12-03/runs/a01f4286/rust-sizes/README.md).
Rust ARM64 passou nas três células ajustadas, 66 métricas e três negativos. O Node paralelo
do Windows x64 ficou inconclusivo. Quatro jobs Mac ficaram sem VM, três ARM64 e um Intel.
Às 22h12 UTC faltavam dois resultados Intel. Preservar a primeira tentativa. A revisão de
49623717573 exige aprovação integral. Sem repetição, exceção, margem, oficial ou publicação.

## 15/12/2026 · diagnóstico do Node x64 e alocação dos Macs

A [atribuição dos postos](docs/evidence/qualification-2026-12-03/runs/a01f4286/windows-node/README.md)
localizou o limite de 3,1212 ms nos pares 206 e 193. A parcela de PID foi −0,1793 ms e
o restante +3,3005 ms. No [diagnóstico independente](docs/evidence/qualification-2026-12-03/runs/364b0d8f/README.md)
com o Git de K4, a maior parte da variação ocorreu até a entrega do evento exit.
Os diagnósticos não pontuam. Nenhuma alteração de código do produto ou critério.

Os [dois cancelamentos](docs/evidence/qualification-2026-12-03/runs/a01f4286/mac-allocation/README.md)
ocorreram sem VM, no Mac ARM64 Node paralelo e no Intel Node série. Os cinco jobs Lean e as
quatro auditorias técnicas Linux passaram. Os [manifestos Rust ARM64](docs/evidence/qualification-2026-12-03/runs/a01f4286/rust-sizes/)
confirmam 12 mil e 16 mil no Windows. Conferir os recibos finais no mesmo run 49621513285.
Sem reposição de células, margem, oficial, merge, tag, staging ou publicação.

## 15/12/2026 · calibração ARM64 e admissão condicional no Actions

Acompanhar os dois workflows existentes. Consultar tentativa 1, SHA e resultados de
cada execução antes de qualquer ação. Não redisparar, mesmo em falha de infraestrutura.

- [Calibração 49621513285](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285),
  iniciada às 15h58min52s de Brasília, branch omni-arm-calibration,
  SHA a01f428613ff723700882f682bb8f5ee3bb29b79. São 71 jobs, cinco builds,
  vinte células técnicas com três etapas por célula, cinco jobs Lean e consolidação.
  Os [testes de dimensionamento](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152817830922)
  passaram. O Mac ARM64 recebeu o runner de compilação após 603 s de fila.
- [Admissão condicional 49623717573](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49623717573),
  iniciada às 16h09min30s de Brasília, branch omni-arm-margin,
  SHA 92859fda6c88d43b86303968ceaa99698b9fe3a9, filho direto da calibração.
  O [preflight](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49623717573/job/152825706363)
  passou, inclusive com rejeição dos tamanhos anteriores. A revisão aguarda o grupo
  de concorrência da calibração. Exige 71 jobs verdes, versão, tentativa, ZIPs e hashes
  originais, os 20 controles técnicos, 15 fluxos Lean e negativos reproduzidos.
  Cada job A e B exige a revisão verde e o hash de admissão. Nunca contar o preflight
  ou a revisão como medição. A margem requer 40 medições técnicas e 10 jobs Lean
  em VMs distintas por célula, 130 IDs distintos entre preparo, coleta e auditoria,
  com todos os intervalos estritamente abaixo do limite.
- Preservar arquivos e resultados negativos. A execução oficial, o merge, o staging,
  qualquer tag e a publicação ficam fora desta rodada.

### Bloqueio confirmado durante a tentativa

[Recibos parciais](docs/evidence/qualification-2026-12-03/runs/a01f4286/README.md).
O Node paralelo no Windows x64 teve apenas total.p95 inconclusivo. A diferença de
1,4666 ms teve extremo superior de 3,1212 ms para teto de 3 ms. O negativo passou.
O GitHub cancelou o Node paralelo Mac ARM64 antes de alocar VM após 933 s.
São bloqueios independentes. Preservar a execução em curso até o fim e os demais
recibos. A admissão da margem ficará bloqueada. Não iniciar outra tentativa.

## 15/12/2026 · revisão ARM64 congelada antes da calibração

O titular aprovou os [25 tamanhos](docs/evidence/qualification-2026-12-03/runs/661ca4bf/frozen.json)
e a antecipação do Node paralelo na fila do Mac ARM64. Mudam três quantidades Rust ARM64,
8 mil no Mac paralelo, 12 mil no Windows paralelo e 16 mil no Windows série. A calibração
anterior permanece encerrada. Uma calibração completa da [revisão](docs/k4-v4.md)
com os mesmos limites. Somente após sucesso integral e auditoria dos recibos originais
admitir a margem A e B. Sem repetição, oficial, merge, tag, staging ou publicação.

## 15/12/2026 · projeção ARM64 concluída, revisão pendente

[49617642503](docs/evidence/qualification-2026-12-03/runs/661ca4bf/README.md) usou
exclusivamente os três arquivos Rust inconclusivos de 49464405182. Os três jobs Linux
reproduziram pontos, intervalos e negativos. A simulação da decisão completa indica
8 mil pares no Mac ARM64 paralelo, 12 mil no Windows ARM64 paralelo e 16 mil em série.
São estimativas de uma VM por célula. A proposta de antecipar o Node paralelo no Mac
preserva os três slots técnicos. O job original ficou sem VM e sem amostras.

O plano de 25 células e o protocolo continuam intactos. Revisão prospectiva pendente
antes de qualquer coleta. Não redisparar a calibração anterior nem preencher lacunas
com outra execução. Margem bloqueada, sem oficial, merge, tag, staging ou publicação.

## 15/12/2026 · calibração v4 encerrada, margem bloqueada

[49464405182](docs/evidence/qualification-2026-12-03/runs/5c6c4eca/README.md)
encerrou com 16/20 células técnicas e 15/15 fluxos Lean. O p95 total de Rust foi
inconclusivo no Mac ARM64 paralelo e no Windows ARM64 em série e paralelo.
O Node paralelo no Mac ARM64 não recebeu VM. A revisão de 49467583664 barrou
a margem antes das medições. Ambos os workflows estão encerrados. Não redisparar.

O [diagnóstico 49613679890](docs/evidence/qualification-2026-12-03/runs/789c56db/README.md)
confirmou oferta de runner macos-15 ARM64 e separou entrega de PID, fila e espera
pela saída. Reduzir concorrência piorou o p95 do lote em ambos os sistemas.
Revisar o dimensionamento contra a decisão por intervalo, usando dados com isolamento
compatível, antes de considerar nova coleta. Preservar limites, amostras e falhas.
Sem oficial, exceção, merge, tag, staging ou publicação.

## 15/12/2026 · passagem automática da calibração para a margem

O titular autorizou a prova de margem A e B somente após a aprovação integral da
[calibração 49464405182](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49464405182).
O [workflow condicional 49467583664](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49467583664)
foi solicitado às 02h01m09s de Brasília. Tentativa 1, revisão de CI
[aafab233](https://github.com/gustavomhss/hugr-orchestra/blob/aafab233ce22609b794120496fea705b9e6b0952/.github/workflows/omni-artifacts.yml).
O [código de margem](https://github.com/gustavomhss/hugr-orchestra/tree/be65ad3dc601511b7dbdb6d9f721683d25be9417/native/omni/scripts/k4-v4)
mantém o produto e os limites da calibração. A preparação inicial confere sintaxe,
escopo e rejeição de entradas inválidas. A revisão usa o mesmo grupo de concorrência
da calibração para aguardar seu encerramento. Não enfileirar outro job nesse grupo.

Antes de medir, exigir sucesso da tentativa original, 71 jobs completos, 65 identidades
distintas de preparo, medição e análise, hashes dos ZIPs e reprodução dos 20 controles
técnicos e dos 15 fluxos Lean com os negativos. Se alguma condição falhar, nenhuma
coleta de margem é liberada. A revisão usa os arquivos originais, sem repetir as cargas.
As duas réplicas usam os mesmos executáveis de QA e os pacotes do lock 0.1.0, em 50
jobs de medição independentes. Cada limite superior deve ficar estritamente abaixo
de zero na escala de excesso. Nenhum resultado compensa outro. Uma aprovação exige
revisão dos recibos antes do oficial. Este workflow termina na margem.

Seguir pelos IDs acima, tentativa 1. Nunca disparar outra execução para buscar aprovação.
Preservar resultados negativos e inconclusivos. Sem oficial, merge, staging, tag ou publicação.

## 15/12/2026 · calibração v4 iniciada, sem segundo disparo

Acompanhar exclusivamente [49464405182](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49464405182),
tentativa 1, disparada às 01h36m41s de Brasília. A fonte
[9ba3aab7](https://github.com/gustavomhss/hugr-orchestra/tree/9ba3aab71b1fd54798d47fbbb36ae20e17055607/native/omni)
e a [revisão de CI](https://github.com/gustavomhss/hugr-orchestra/blob/5c6c4eca4170d2bf00f192894f9f638e55d402fd/.github/workflows/omni-artifacts.yml)
diferem só no workflow manual. Preservar a revisão de CI como origem dos recibos.
O workflow tem cinco builds, vinte grupos de preparo, coleta e replay, cinco jobs Lean
e uma conferência final. A conclusão da calibração requer o resultado do conjunto,
os 65 IDs distintos dos controles, os hashes dos ZIPs e a auditoria dos dados originais.

Conferir run, SHA e tentativa antes de qualquer ação. Guardar também os resultados com
falha. A etapa seguinte depende de revisão dos recibos e admissão v4 por célula com os
mesmos binários. O executor v3 presume 1.000 pares e não deve ser usado para essa margem.
O workflow executa somente calibração. Sem novo disparo, oficial ou publicação.

## 15/12/2026 · capacidade K4 v4 no Intel

[Correção e ensaio 49463704191](docs/evidence/qualification-2026-12-03/runs/37572d24/README.md).
Os 25 tamanhos cabem na projeção com as reservas. Rust em série prevê 358,57 min na VM
Intel com 48.000 pares, preparação e análise externas. O CI transportou e julgou 96.063
registros sintéticos. A duração real exige a primeira calibração. Para seguir à margem,
exigir 20/20 células técnicas e 15/15 fluxos Lean com todos os negativos e revisão dos
recibos. A margem estritamente positiva em duas VMs independentes por célula precede o
oficial. Sem repetição, exceção, merge, tag, staging ou publicação.

## 15/12/2026 · dimensionamento Intel após isolamento completo

[Adendo congelado antes da coleta](docs/k4-v4.md) e [recibos de 49460472222](docs/evidence/qualification-2026-12-03/runs/ae10bdb3/README.md).
Uma VM Intel nova por linguagem em paralelo, tentativa 1. Node e Rust passaram no A/A e
nos negativos. O primeiro N suficiente na grade foi 48.000 pares por série. As outras 23
quantidades foram preservadas. A estimativa congelada excede seis horas para ambas as séries.
Ela multiplica a espera inicial, que só ocorre uma vez. Mesmo separando esse custo, a projeção
com reserva para Rust é 372 minutos. Capacidade inconclusiva. Preservar os dados e o
veredito. Não repetir a coleta. Sem campanha de calibração, margem, oficial ou publicação.

## 15/12/2026 · K4 v4 congelado e dimensionado

[Protocolo](docs/k4-v4.md) com os mesmos limites e duas VMs independentes por alvo.
[Dimensionamento Linux 49458540945](docs/evidence/qualification-2026-12-03/runs/509bab99/README.md)
com cinco testes sintéticos, 45 controles técnicos e cinco do Lean. Cabem 23 de 25
configurações. Série no Intel inconclusiva pelo p95 da primeira matriz anterior ao isolamento.
Node não atinge a precisão até 128 mil pares. Rust exigiria 64 mil e 478 minutos brutos.
A revisão independente confirmou o bloqueio e a preservação de todas as gravações.

[Diagnóstico 49458223657](docs/evidence/qualification-2026-12-03/runs/ce43537b/README.md)
com os pacotes travados. O maior custo no Windows aparece na primeira chamada de busca.
No Intel a diferença se distribui pelos quatro comandos, com contribuição pequena dos filtros.
As três coletas são diagnósticas, sem alteração de binários. Manter a entrada de qualificação
v3 separada. O v4 parou no planejamento, antes de habilitar a campanha em VMs.
Sem repetição de gates, calibração v4, margem, oficial, merge, tag, staging ou publicação.

## 15/12/2026 · K4 v3 e disputa de CPU nos controles

[A auditoria de 40.960 chamadas](docs/evidence/qualification-2026-12-03/runs/ec6bda2b/README.md)
passou em 49456403351. Calibração técnica mantida em 18/20. No M1, 93 dos 95 excedentes
ficaram nos 500 pares centrais. No diagnóstico do Windows Server 2022, comandos Git anteriores
ocuparam a CPU de origem por mais de metade do tempo em 87 das 96 chamadas acima de 3 ms
nas posições 5 e 6. Sem intervenção comprovada para repetir a matriz. O inventário de Mac
foi separado dos builds antigos. Faltam os segundos modelos aptos e capacidade para testar
a hipótese de contenção no Windows. Lean 15/15 preservado. Margem e oficial bloqueados.
Não integrar a branch de diagnóstico. Sem tag, staging ou publicação.

## 15/12/2026 · K4 v3 com calibração do Lean concluída

[Recibos da primeira execução 49450875645](docs/evidence/qualification-2026-12-03/runs/e188267c/README.md).
Fonte avaliada `65361bcd2a511f2b5288b5deead06a02c46bb3c7`. Os 13 testes sintéticos passaram.
Node contra Node passou em 15/15 fluxos e os 30 atrasos foram detectados. A maior
diferença da calibração foi +1,60%. O Omni não foi cronometrado. Não repetir o controle.
A matriz técnica de 18/20 não satisfaz o K4 v3. Não houve correção da causa que justifique
repeti-la. Sem evidência dos segundos modelos dos Macs. Margem, oficial e release bloqueados.

## 14/12/2026 · K4 v3 aprovado e congelado

[Contrato do K4 v3](docs/k4-v3.md). Mantém integralmente o v2 e exige, além dele,
paridade e até 10% adicionais nos três fluxos do Lean em mediana e p95. A margem
precisa ser estritamente positiva. A nova calibração Node/Node é independente.
O controle técnico de 18/20 permanece bloqueado. Não repetir sem correção verificável
da medição. Sem nova rodada de otimização, margem, oficial ou publicação.

## 14/12/2026 · Comparação do Lean nos Macs e no Windows

[CI 49447987841 e dados completos](docs/evidence/qualification-2026-12-03/runs/8ba78a77/README.md).
Quatro jobs concluídos na tentativa 1, com paridade nas 1.200 comparações. O custo mais
consistente ocorreu na busca com novo processo no Windows, com medianas +25,85 ms em x64
e +35,06 ms em ARM64. No Mac Intel em série, mediana +23,17 ms e p95 −34,36 ms.
Manter o ensaio Linux anterior e comparar apenas dentro de cada máquina.
Diagnóstico encerrado nos cinco alvos. A calibração do K4 continua bloqueada, com melhor
matriz completa em 18/20. Sem ativação, integração, tag, staging ou publicação.

## 14/12/2026 · Impacto observado com o Lean

[Execução Linux 49445934450 e recibos](docs/evidence/qualification-2026-12-03/runs/2436dbe8/README.md).
O consumidor público do Lean 0.11.0 preservou as saídas nos 300 pares com Node e Omni 0.1.0.
Em processo aberto, a mediana dos quatro comandos caiu 3,51 ms em série e 0,47 ms em paralelo.
Com chamador e CLI novos, a busca custou mais 2,72 ms na mediana. Encerrar este diagnóstico.
Sem ativação ou alteração do Lean. O K4 continua bloqueado na calibração. Sem integração ou release.

## 14/12/2026 · Estudo da precisão do K4 v2

[A auditoria 49439500225](docs/evidence/qualification-2026-12-03/runs/db78d773/README.md)
passou nos seis testes e reproduziu os 45 controles arquivados. As sete reprovações de p95
e mais 36 métricas aprovadas ficaram inconclusivas. Manter as faixas como diagnóstico.
As matrizes continuam em 17/20 e 18/20. Encerrar a investigação de infraestrutura.
O próximo passo proposto é dimensionar uma coleta fixa antes de qualquer revisão do protocolo.
Sem nova coleta, medição do candidato, exceções, margem, oficial, merge ou publicação.

## 14/12/2026 · Ambiente do Git e correção da leitura de eventos

[Dados e decisão](docs/evidence/qualification-2026-12-03/runs/e84a8e74/README.md).
O CI 49436164540 reprovou na conferência de eventos. A auditoria 49437362684
reconstruiu as 40.960 chamadas dos arquivos existentes, sem executar novo benchmark.
A redução do ambiente aumentou de 216 para 238 as criações acima de 3 ms no Server 2022.
Rejeitar a intervenção. A disputa entre os comandos Git persiste. O [inventário 49437810868](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49437810868)
mostrou a mesma base 6 em Bash, Node e Git nos dois sistemas. Não alterar prioridades.
Manter o critério, a reprovação da calibração e o bloqueio de margem, oficial e publicação.

## 14/12/2026 · Concorrência entre comandos Git no K4 v2

[Diagnóstico parcial do escalonador](docs/evidence/qualification-2026-12-03/runs/2912018c/README.md).
Na VM Server 2022, o próprio Git do lote ficou escalonado por 524,0556 dos 531,2877 ms de
preempção pareados nas chamadas acima de 3 ms. O padrão não se repetiu no Server 2025.
Os dois jobs de 49421513743 reprovaram por transições sem par. Preservar os eventos sem par
antes de nova investigação, sem repetir a coleta para obter êxito. Não integrar as branches
temporárias. Calibração pendente. Sem medição do Omni, alteração do critério ou publicação.

## 14/12/2026 · K4 v2 no Windows x64 padrão do GitHub Actions

[Diagnósticos 49417345944 e 49418328592](docs/evidence/qualification-2026-12-03/runs/b167f1fb/README.md).
A preempção na CPU lógica 0 coincidiu com atrasos no Server 2022 em dois processadores.
Excluir essa CPU diminuiu os eventos acima de 3 ms no 2022 e os aumentou no 2025.
Rejeitar a mudança geral de afinidade. Os diagnósticos são descartáveis. Não integrar
`omni-k4-dispatch` ou `omni-k4-subset`. Manter o critério e a reprovação de 49141137679.
Usar somente GitHub Actions. Dezesseis CPUs não são pré-requisito do K4. Sem prova de
margem, oficial, merge ou publicação.

## 13/12/2026 · Insumos de margem no Mac Intel

[CI 49145876984](docs/evidence/qualification-2026-12-03/runs/6f3666a5/README.md) compilou e identificou
os cinco binários de 64b89218. Nenhuma medição foi iniciada. A calibração segue bloqueada,
e a autorização para testar localmente não permite simular um recibo de GitHub Actions.

## 13/12/2026 · Infraestrutura de CPU do K4 v2

[A auditoria de capacidade](docs/evidence/qualification-2026-12-03/runs/903961ca/README.md)
validou os cinco binários de QA e dois testes sintéticos em 49143874389. O Windows com
16 vCPUs e os dois modelos alternativos de Mac continuam sem host disponível. Não houve
nova coleta. A falha de 49141137679 continua válida. Não iniciar margem, oficial ou release.

## 13/12/2026 · K4 v2 com preparação isolada por invocação

[Diagnóstico, controles e amostras](docs/evidence/qualification-2026-12-03/runs/55573c69/README.md).
O CI 49141137679 validou os 25 testes e cinco builds. O controle do Mac ARM64 passou com
variação residual. No Windows x64 em quatro vCPUs, o quinto e o sexto PID falharam no p95
mesmo após iniciar em ociosidade. Os outros 18 controles não executaram. Não repetir a
matriz nas mesmas condições. Investigar a disputa durante o lote em Windows com CPU
reservada. Sem margem, K4 oficial, integração, tag, staging ou publicação.

## 13/12/2026 · Isolamento dos controles do K4 v2

Os [três controles focais e a matriz de 20 controles](docs/evidence/qualification-2026-12-03/runs/12d20195/README.md)
usaram VMs diferentes para compilação e medição. Os oito casos Linux e Mac Intel passaram
na matriz. Resultado global de 18/20, com falhas no Mac ARM64 e no Windows x64.
Calibração bloqueada. Não substituir casos por dados de outras execuções. Não iniciar a
margem nem o oficial, integrar, criar tag ou publicar. Manter os limites e as amostras.

## 13/12/2026 · K4 v2

[Protocolo aprovado e congelado](docs/k4-agent.md). A validação dos controles e a prova de
margem em CPUs distintas precedem o oficial. Nenhuma exceção anterior vale para esta etapa.
O experimento eb7a6883 continua rejeitado. As qualificações abaixo são históricas.

## Qualificação do candidato standalone

Esta seção é o ponto de retomada atual; os relatos abaixo são históricos. A fonte canônica é
`gustavomhss/hugr-orchestra`, branch `dev`, diretório `native/omni`. `gustavomhss/hugr-omni` é o mirror read-only,
atualizado exclusivamente pelo workflow canônico existente.

- O K4 nativo original no checkout `2343d319` passou nas quatro métricas nos dois macOS.
  No Windows, só Rust até PID falhou em cada arquitetura. x64 registrou 1.161,900 µs ante 980,700 µs.
  ARM64 registrou 1.870,900 µs ante 1.859,125 µs. O mesmo checkout encerrou o gate Linux com quatro
  jobs verdes e duas falhas de rustfmt. K4 Linux, full QA e negativo ficaram NOT_RUN.
  [Recibos e hashes das duas execuções](docs/evidence/qualification-2026-12-03/runs/2343d319/README.md)
- O owner aprovou o adendo C-ENV-01 limitado à entrada opcional `PROCESSOR_ARCHITECTURE=ARM64`
  fornecida pelo SO no Windows ARM64 nativo e o uso do ConPTY Microsoft assinado `1.25.261109001`
  no candidato de distribuição Windows x64 e ARM64. O registro separa essas duas decisões das fontes
  medidas e da autorização necessária para publicar.
- O baseline Linux `ef927b0` conserva seus seis jobs verdes, incluindo K4 original, QA completo e negativo.
  Na rodada daquele SHA, as quatro lanes nativas passaram K9 com o mesmo main POSIX e falharam em etapas
  posteriores da qualificação. [Baseline e recibos](docs/evidence/qualification-2026-12-03/runs/ef927b0/README.md)
- Os [controles nativos de recuperação](docs/evidence/qualification-2026-12-03/runs/ef927b0/native-recovery.md)
  vinculam cada diagnóstico e cada resultado do pacote de teste à própria fonte. A qualificação integrada segue aberta.
- O owner autorizou os quatro runners macOS/Windows em 2026-12-03. A matriz inicial de pacote e K9
  [47206154107](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47206154107) usa o SHA r23.
  Contrato, QA e K4 nativos precisam de resultados próprios no candidato.
  A [correção de alocações](PLAN.md#qualify--contratos-linux-e-carga-completa-do-candidato) registra o escopo
  e a preservação do K4 original.
- **Falha histórica do K4 de r23.** O head daquela tentativa `27685c8ac3e9cc22296782bc61f603cfb3f410e3` incorporou
  `dev` em `d0ba856b5`. No [run 47202778615](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615), Rust PID mediu 492,515 µs contra o limite
  original de 467,452 µs. Rust RTT e as duas métricas Node passaram. As sete etapas posteriores a K4,
  incluindo pack/SDK/docs x64 glibc, ficaram NOT_RUN. O PR #1843 permanece draft e o mirror ainda aponta
  para a integração #1840. Os binários e entradas medidos são idênticos aos de r22.
- **r22 PASS no candidato Linux:** fonte `eaef44988c90092278da85c0a33ea86c9eb4946c`,
  [run 47162167799](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47162167799), seis jobs verdes e seis ZIPs conferidos.
  O [relatório da rodada](docs/evidence/qualification-2026-12-03/README.md) conserva os recibos originais,
  resultados históricos, hashes, revisão independente e limites de cada prova.
- x64 glibc completou as 51 etapas, os cinco controles de frame e os controles de sinais GNU/musl.
  As outras três variantes completaram 38 suítes e 491 cenários. O SDK instalado passou em dez consumidores,
  com 50 casos comuns, oito controles Worker Node e oito exemplos Node. Node 22 é a prova instalada.
  Node 24 é prova de fonte e Deno é N/A em musl.
- QA-A..E/K6 x64 glibc completou 20 invocações, 1.302 tarefas Omni, 1.292 stdlib e dois soaks de 1.000.
  Zero defeitos Omni. O negativo confirmou exatamente dez órfãos deliberados e nenhuma falha independente.
  K4 original passou nas quatro métricas, com 1.000 amostras e 30 warmups por braço, sem retry.
- r19 PASS (`30b009ca`, run `47144708713`), r20 Rust PID K4 FAIL (`d9df4447`, run `47150206972`,
  505,642 µs contra 470,969 µs) e r21 rustfmt FAIL com K4 NOT_RUN (`ebf67632`, run `47155910657`)
  conservam suas identidades e resultados.
- Baseline SERVICE/SESSION histórica: PR #1837, merge `0802dd57fc8fa8d1cb087591f833c24be07bc5e9`.
  Mirror `8f293f65514986a10926f45234915ea8ccc527fc`, tree `7a49b6db1cab1a2f993dc965dacf80652055d72f`,
  run `47032416291`. Esses identificadores não são a comparação pós-merge da rodada atual.
- Sessões históricas na fonte `1a0139b2e87d38dec9f808deb6aa1ea4f3f38510`: 14 cenários instalados, agente
  mini-swe-agent 2.4.6 sem adaptação, 55 testes CLI e 22 testes Rust do serviço;
  [recibos exatos](docs/evidence/session-2026-12-02/README.md). O gate SDK/release atual não reexecuta os 14
  cenários. Root é Bash; observer restart não mata workloads. A prova não cobre máquina inteira, todo agente
  filho ou outro OS.
- RELEASE anterior: `dae640394db3a2b23fecaa3878b0d30c79687e2f`, PR #1840, runs `47049325812` e `47049325700`.
  O [relatório anterior](docs/evidence/release-2026-12-03/README.md) e os
  [24 recibos SDK originais](docs/evidence/release-2026-12-03/qualified/dae64039/sdk/manifest.json)
  conservam suas fontes, artefatos e cobertura.
- Execução em GitHub Actions nos runners Linux e nos quatro alvos nativos autorizados. A autorização de
  qualificação não inclui execução local, ativação no host, upload de registry ou tags. Os recibos r22 pertencem a `eaef4498`; o head documental
  exige seus próprios checks Linux aplicáveis. Integração canônica e comparação exata do mirror são registradas
  no [PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843). Um preview não é prova pós-merge.
- H2 está corrigido no fonte, mas Linux não qualifica Windows H2/H5/H8 nem os demais requisitos nativos de WP-H.
  W14/W21 continuam parciais pela matriz não Linux, requisitos fora deste escopo e publicação. Publisher npm
  permanece `NOT_VERIFIED`; observação pública não comprova autoridade.
- Publicação exige candidato concreto, nove tarballs qualificados e autorização do owner para a versão exata.
  O [runbook](RELEASING.md) não autoriza reduzir a matriz ou publicar só o pacote principal. A prova Linux
  não fecha automaticamente OMN-06 nem promove Relay.

## Histórico de retomada (2026-10-02 em diante)


## Pós-landing — 2026-10-11

Esta seção substitui o estado de retomada abaixo. WP9a está na `dev` (PR #73, merge `7368278b`); Omni é o default.

- Espelho: `script/omni-mirror.sh` + `.github/workflows/omni-mirror.yml` reproduzem cada commit first-parent da
  `dev` que toca `packages/omni` como um commit determinístico no `hugr-omni` (trailer `Orchestra-Commit:`), sobre
  a v0.1 `415038b`, só fast-forward. `git subtree` foi abandonado (recursão do dash, mais de 1 h). A main do
  espelho é read-only (ruleset `mirror-main-read-only`, deploy key `OMNI_MIRROR_DEPLOY_KEY`).
- Limite de 400 linhas por arquivo de código (regra do owner): `scripts/file-size-guard.py` falha acima de 400.
  Campanha de split no PR #277 (`f926b11a74`).
- `native.yml` provisiona os binários do Omni no job workspace (PR #280).
- Paridade das CLIs (PR #282, `8926c90b93`): `packages/cli` e `packages/orchestra` usam
  `packages/script/src/omni.ts`. `OMNI_ARTIFACTS=<dir>/<id>/{hugr_omni.node,hugr-omni-supervisor[.exe]}` é
  obrigatório exceto com `--single`; o par vai ao lado do binário; preflight em `packages/cli/src/omni-entry.ts`. O
  loader também procura em `<binário>/../omni` (CLI do desktop em `Resources/cli`). O Nix (`fork/nix-omni`) passa
  um symlink por id.
- V7 no macOS Intel hospedado é ruidoso: falhou uma vez por 0,25 ms no #282 e passou na repetição.
- Pendências do owner: release do Orchestra (pré-requisito do WP9b), npm, notarização, campanha separada para os
  god files do Orchestra anteriores ao Omni.

## Landing WP9a no Orchestra — 2026-10-10

Esta seção substitui o estado de retomada anterior. Worktree `omni-native`; candidato final verificado
`c97e1a7283610c582e3e482a101e9f453ea1bab5`, reconciliado com `dev` até `d6a58a0296`. Owner autorizou reconciliação/merge do PR #73: **"ok manda bala.
paraleliza o que puder, vamos resolver isso logo"**, depois **"siga"**.

- Epic final `38071818809`, typecheck `38071010416`, Electron real `38071013779`, CLI `38071010746` e native
  `38071010790` verdes em `c97e1a7283`. Cache hits não são execução nova; todos artifacts/lanes continuam obrigatórios.
- Delivery `38071010760` passou na tentativa 3: V9 Windows perdeu o limite de 2 s na primeira; macOS recusou carga
  nas tentativas 1/2, sem KPI completo. Retentativas mantêm fonte, assertions, deadlines e KPI.
- União do BackgroundJob revisada: extensão não começa após falha. Fixture agora segura cleanup de tentativa
  iniciada durante reutilização do ID; isso não prova o guard de token de settlement antigo. Mutação da ordem
  rejeitada em `38069015137`, restauração `38069253793`; adoção real e controles portáveis em `38067064470`/`38067064731`.
- Checkpoints/evento público novos da `dev` reconciliados. Gerador SDK particiona seis aliases, preservando tipos
  públicos e teto existente: 16575 LOC, máximo 16592. Revisão fria e compiler probe: vermelho `38071401680`, verde
  `38071613961`. Client e SDK regenerados pelos comandos oficiais; nenhuma edição manual de generated.
- Builder publica `.complete` só após saída executável válida. Shell adota após exit zero/finalização; job mantém
  broker/scratch até parada. Broker Node via AppProcess, sem exceção nova no spawn ledger. Revisões/probes medidos.
- Quit desktop usa ID causal autenticado/atômico, não ordem entre relógios de processos. ID estrangeiro rejeitado
  nos três SOs (`38057262233`); logger/capture seguem caminho real do onboarding, tracing padrão desligado.
- Relatório final: `docs/ux/WP9a-default-on.md`. Restam landing/post-merge do PR; WP9b espera release limpa.
  npm/Developer ID/notarização seguem os adiamentos explícitos. Não relabelar PTY 500 anterior como corrigido.

## Retomada no Orchestra — 2026-10-09

Esta seção substitui os pontos de retomada históricos abaixo. A fonte da integração é `packages/omni` no
`gustavomhss/hugr-orchestra`; o repositório separado é o espelho. Worktree ativa:
`~/Documents/HuGR/_worktrees/omni-native`; produto verificado `f036dca9a4`, reparos CI `fc41e41a68`. Branch de integração do PR #73
(draft): `omni-native`. O relatório lista as revisões verificadas e os gates ainda pendentes.

- O rename da `dev` foi reconciliado: pacote `packages/orchestra`, imports `@orchestra/*`, flag
  `ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER`. Publicação npm continua adiada. Candidato seleciona Omni por default;
  `=0` mantém rollback legado. Alvos compilados sem suporte nativo continuam no legado.
- Código revisado e integrado: instalações via AppProcess, settlement de falhas de startup, cancelamento e staging;
  reinício LSP com fence de descarte; join de shutdown; preflight de arquivos nativos antes da árvore da CLI;
  inventário Windows por identidade/owner e deadline completo de ConPTY.
- Otimização Linux: `getsid` rejeita processos alheios antes da leitura de stat; stat continua a autoridade para os
  membros. ABI, unidade de sessão e garantias permanecem iguais. V7 de 1000 pares passou; baseline restaurado como
  mutação deixou o KPI vermelho.
- Campanha reproduzível em `campaign/`, instruções em `campaign/README.md`, relatório parcial em
  `docs/ux/WP10-orchestra-integration.md`. Typecheck completo: de `packages/core`,
  `bun typecheck --project ../omni/campaign/tsconfig.json`.
- `fork/dev` (`ad40b080e9`) foi integrado por merge, incluindo capability/seat framework. O conflito semântico no
  builder de saída natural foi corrigido: usa `seatSkillsFiles`, `ORCHESTRA_COMPILED=true` e hashes do módulo gerado.
  Core, Orchestra e campanha passaram typecheck; revisão fria aprovou os pontos de união.
- Provas anteriores, produto `50df6ac76a`: CLI compilada (`37886935451`) e Electron real (`37886938068`) nos três SOs.
  Electron prova crash de main/utility e app.quit natural; packaging é unsigned --dir, sem prova de notarização.
- Saída natural Bun/Node + controles de seats: `37886081319`, 26 testes por SO. Windows V1/V2/V10 restaurado:
  `37887074886`, incluindo dois Esc reais e Ctrl+C. Remover SIGINT/SIGBREAK deixou `37866045782` vermelho.
- V3–V6 verdes nos três SOs (`37866046448`); oito alvos nativos provados (`37799127882`). Raw POSIX é
  receiver-ACK; raw ConPTY permanece unsupported, com cooked/render testado. Não confundir isso com burst raw lossless.
- V7 macOS Intel/x64 fechado (`37832187161`): legado 9,89377 ms; Omni 11,30649 ms; limite 11,89377 ms. Slowdown
  real de 5 ms foi rejeitado. Recusas/execuções ARM incompletas permanecem unrun; KPI inalterado.
- Owner autorizou adiar Developer ID/notarização para uso local sem Apple Developer: **"go on"**. Waiver com alcance
  e remediação no relatório WP10. Não autoriza distribuição notarizada nem publicação npm.
- Owner aceitou o relatório para o escopo local em 2026-10-09: **"eai, pode seguir"**, respondendo à pergunta de
  assinatura. WP9a autorizado; npm/distribuição pública continuam fora desse aceite.
- WP9a provisiona artifacts nativos em cada shard, preserva/hash inputs Rust e helpers de campanha, valida arquivos
  também em cache hits e mantém lane Windows `=0`. Turbo strict preserva/hash `PSModuleAnalysisCachePath`: remover
  entrada deixou recorder vermelho; alteração/restauração de helper agora muda/recupera hash Core.
- Produto `f036dca9a4`: CLI (`38005242768`) e Electron unsigned (`38004541043`) nos três SOs; delivery
  (`38005245577`, tentativa 2), V9 três SOs/V8 Server 2022/V7 Linux e Intel. Recusa por carga na tentativa 1 preservada.
  Full typecheck `38004544234`. Reparos posteriores só CI/harness; não são novos binários medidos.
- Boundary Mac do owner executado: V2 CLI `d4a32678c6`, V7 Bun `feeb526787`; hashes e KPIs em
  `docs/ux/WP9a-default-on.md`. Não atribuir essas medições a binário novo `f036dca9a4`.
- Epic completa verde em `fc41e41a68` (`38014329741`): producers/consumers, unit Linux/Windows, e2e Linux,
  Atlas, godfile, HttpApi, Relay e Windows `=0`. Core Windows executou sem cache: 1524 pass/29 skips existentes.
  Relatório WP9a revisado; candidato integrado por fast-forward no `omni-native` e PR #73 (draft).
  WP9b continua depois de uma release limpa. Artefatos dos oito alvos não habilitam sozinhos as rows CLI desativadas.
- Provas brutas locais anteriores foram preservadas nas worktrees `omni-campaign`, `omni-protocol-qa` e
  `omni-delivery-qa` (`campaign/logs`, ignorado). Não apagar esses logs antes de arquivar as evidências.
- O binário desktop de nome legado ficou sem ignore após o rename; foi preservado fora do snapshot como
  `omni-legacy-desktop-cli-c8a77c4c93`, no diretório temporário autorizado pelo harness. Não subir esse binário de
  159 MB pelo test:ci.


Arquivo para retomar o trabalho depois de uma compactação de contexto ou de uma sessão que caiu. A fonte da verdade é
o `PLAN.md` (status na seção 8, decisões no Apêndice E). Aqui está só o "onde parei".

## Papéis

- **Usuário = stakeholder.** O lead (sessão principal do Claude) aprova as decisões técnicas e cuida de merge, push,
  PRs, manutenção e higiene do repo. Ao usuário, perguntar só sobre:
  - publicar pacotes;
  - mensagens em nome dele;
  - waivers de rigor;
  - metas de KPI.
- **Quem faz o quê:**
  - execução: sub-agentes Claude Opus, um por worktree (`.claude/worktrees/agent-*`, ignorado pelo git), branch
    `wp/<id>`;
  - revisão: um agente Claude separado (contexto novo, só leitura) contra o card do WP (o Codex acabou em 2026-10-05);
  - brief e prompt da revisão: `scripts/brief.py` e `scripts/review-prompt.py`, gerados do card vivo no PLAN.
- **Repo e CI (desde 2026-10-06):** GitHub `gustavomhss/hugr-omni` (público, remote `github`, https; `gh` ativo como
  `gustavomhss`). CI: GitHub Actions (`.github/workflows/ci.yml`, Ubuntu, macOS 14 arm64, Windows 2022), um script só
  (`node scripts/ci.mjs`, `--release` soma o pesado). O GitLab (`origin`, `gmhelmold/hugr-omni`) ficou só leitura; o
  runner self-hosted de lá (container `hugr-omni-runner`) deve ser removido quando o Docker voltar.
  - Nunca trocar contas nem mexer em config global.

## Repo (histórico do GitHub)

- **`main` = `ee40167`:** B0 + B1a (PR #2), com o contrato congelado, o ADR-0005 e o scaffold W00 completo:
  - workspace de 4 crates;
  - seams congelados;
  - protocolo v1 com o codec testado;
  - SPEC e FIXTURE;
  - GUARANTEES, AGENTS.md;
  - CI `core.yml` (verde nos 3 OS + musl estático) e `windows.yml` sob demanda.
- **`bundle/B2`:** a partir da `main`, já tem o `.gitignore` do `.claude/`, o seam `binding` (W03) e o contrato
  recusando caminhos do Windows relativos ao drive. É aqui que a primeira onda é integrada.
- **Spikes:** os branches `spike/*` ficam só no GitHub (as evidências dos ADRs apontam para eles); as worktrees locais
  foram removidas.

## Estado

- **`main` = `70d1828`:** primeira onda completa (W00, W01, W03–W06), merged pelo PR #4 com CI verde (3 OS, supervisor
  no musl, K4 em release no Linux). Linha do contrato: `0 passed, 36 pending, 0 failed`.
- **`bundle/B3`** (a partir da `main`): seam interno do `io` congelado (`Pumps`, `Source`, `Collected`, `Stdin`),
  `scripts/brief.py` (gera o brief a partir do card) e `scripts/review-prompt.py` (o prompt do revisor).
- **Segunda onda em execução,** baseline `a62ddf8`, briefs em `~/Documents/HuGR/hugr-omni-reviews/briefs/`:
  - W10, io (Opus);
  - W07, Child (Opus);
  - W02, runner TS (Sonnet);
  - W12w, ConPTY (Opus).
- **Depois:**
  - W09 (timeout/cancel/run), depois do W07;
  - W12 (PTY Unix + lado host), depois do W10, com o seam do `pty` congelado no V1;
  - W13 (binding Node), depois do B2/B3.
  Os itens saem do `conformance/pending.txt` (só o lead edita) quando ficam verdes.
- **Provas pendentes do lead:** matar o supervisor real durante um flood (DoD do W04), quando o W07 entrar; e, no W07,
  o probe "tirar a etapa forçada do stop".
- **Fluxo de cada entrega:**
  1. L0;
  2. o lead lê o código;
  3. o probe;
  4. o revisor Claude até aprovar;
  5. gates a frio, incluindo macOS sob carga e Linux privilegiado;
  6. squash no bundle.

## Avisos

- Docker Desktop: subir com `open -a Docker` se cair; cada agente usa o próprio volume `omni-target-<WP>`.
- O material para investidores está fora do repo: `~/Documents/HuGR/omni-investidores.html`.

## Estado em 2026-10-06

- De volta ao GitHub (`gustavomhss/hugr-omni`). `main` = `bundle/B4` (8f01860): v0.1 completo, CI verde em Ubuntu
  24.04, macOS 14 arm64 e Windows 2022 (~3 min por SO).
- O primeiro CI no macOS 14 achou um bug real: EMSGSIZE do XNU num `sendmsg` com descritores matava o canal sob
  carga (host e supervisor). Corrigido nos dois lados (8f01860^^).
- Q2 assinado. Demo nativa no Mac do Owner: `~/Documents/HuGR/omni-demo` (pacote npm local instalado,
  `demo.mjs`, `arvore.mjs`, `host-morre.mjs`, guia `omni-guia.html`).
- Validação do Owner feita (demo nativa no Mac: árvore, `kill -9` no host, timeout, PTY, sem shell). Versão 0.1.0.
  `release.yml` (à mão) gerou e provou os 5 pacotes, cada um no seu SO e CPU (run 37509139962); tarballs em
  `~/Documents/HuGR/hugr-omni-release/` (use o `hugr-omni-0.1.0.tgz` de um job POSIX). Publicar no npm: adiado pelo
  Owner (2026-10-06, "deixa sem npm por hora"); quando voltar: `npm login`, os 5 de plataforma, depois `hugr-omni`, e
  tirar `PRE_RELEASE_INSTALL` e o aviso de pre-release do README. K4 do Rust no macOS ainda aberto.
- Limpeza pendente: o runner do GitLab (container `hugr-omni-runner`, volume `hugr-omni-runner-config`, imagem
  `omni-ci-linux:1`, volumes `omni-ci-target`/`omni-npm`) quando o Docker voltar.

## Estado em 2026-10-05 (tarde)

- `bundle/B4` (não mergeada): W06b, W13, W14, Q1, W18, W18b, Q2. Gates locais verdes (macOS; Linux no Docker).
- Revisão: o Codex acabou; revisor = agente Claude separado, só leitura (PLAN Apêndice E).
- Para fechar o v0.1:
  1. Merge da `bundle/B4` na `main` quando o CI Linux self-hosted e o gate do macOS estiverem verdes. Decisão do
     usuário (2026-10-04): sem runner Windows por enquanto; `darwin-arm64` publicado sem teste num Mac ARM (build
     cruzado no Mac Intel: `rustup target add aarch64-apple-darwin`, depois `pack.mjs dist darwin-arm64`).
     No W21, o pacote `win32-x64-msvc` precisa de uma decisão: sem máquina Windows, ou sai sem prova do W13/W14 no
     Windows, ou fica de fora do v0.1.
  2. K4 do Rust no macOS (tempo até o pid ~+0,7 ms): medir no CI quieto; se ficar fora, decisão do usuário.
  3. Q2 assinado pelo Owner em 2026-10-06.
  4. W21 release: o Owner decidiu (2026-10-06) publicar no npm só depois de validar o pacote; publicar exige o "sim" do usuário (e uma conta npm); ordem: os 5 pacotes de plataforma,
     depois `hugr-omni`; tirar `PRE_RELEASE_INSTALL` do readme-check.

## Estado em 2026-10-05

- `bundle/B4` (não mergeada): W06b, W13 (binding Node/Bun/Deno), W14 (npm), Q1 (harness de QA). Gates locais verdes
  (macOS nativo; Linux no Docker com TS em Node/Bun/Deno; K9 linux-x64 em container limpo). Falta Windows e
  macOS arm64: precisam do AppVeyor, que espera o usuário autorizar o GitLab no AppVeyor.
- Em execução: W18 (docs + checks), brief em `~/Documents/HuGR/hugr-omni-reviews/briefs/W18.brief.txt`.
- Depois: Q2 (usuários frios só com o README), W21 (release: publicar exige aprovação do usuário; ordem: os 5
  pacotes de plataforma antes do `hugr-omni`).
- Ponto aberto para o release: K4 do Rust (tempo até o pid) no macOS fica ~+0,7 ms acima do stdlib em máquina
  local; medir no CI quieto (macOS do AppVeyor) e decidir com o usuário se ficar fora.

## Estado em 2026-10-04

- Repo no GitLab (`gitlab.com/gmhelmold/hugr-omni`), CI nos runners do GitLab (minutos grátis; AppVeyor depois).
- `main` = `c2e745b`: segunda onda inteira, contrato 36/36 (macOS local, Linux CI, Windows 2022 CI menos o W06b).
- Próximo bundle: `bundle/B4` (a partir da `main`).
- Aberto: **W06b** — no runner Windows do GitLab, o teste do W06 `stopped_arrives_only_once..._between_polls` falha
  (CTRL_BREAK não chega; stop de graça 2000 levou 5230 ms). Investigar com pipelines manuais (`TEST_FILTER`).
- Depois: W13 (binding Node/Bun/Deno), W14 (empacotamento), QA, W18, W21.

## Estado em 2026-10-03

- `bundle/B3` tem a segunda onda inteira: W12w, W02, W10, W07 (frios verdes no macOS e no Linux em `3876315`;
  Windows CI verde para o W12w). Ledger: saíram C-IO-02, C-IO-03, C-KILL-01, C-KILL-02, C-KILL-03, C-PROC-01.
- Seam `deadline::{refuse_if_cancelled, arm}` congelado (`2899b13`) e já chamado por `spawn_pipe`/`spawn_pty`.
- Em execução (baseline `409cdac`, só commit local): W09 (deadline.rs, run.rs; C-TMO-01/02, C-HOST-01, C-RS-01/02) e
  W12 (pty_unix, pty, `spawn_pty`/`PtyChild::resize`; PTYSYS-U, C-PTY-01..04). Briefs em
  `~/Documents/HuGR/hugr-omni-reviews/briefs/W09.brief.txt` e `W12.brief.txt`.
- Fluxo por entrega: push da `wp/<id>` pelo lead → L0 → leitura → revisor Claude (`scripts/review-prompt.py`) → probe do lead →
  frios (macOS; Linux no Docker `--privileged`; Windows CI se tocar Windows) → squash na `bundle/B3` → ledger.
- Depois do W09 e do W12: PR da `bundle/B3` para a `main`, CI completo, merge. Então W13 (binding Node).
