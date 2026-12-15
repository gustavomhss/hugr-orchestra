# K4 v3 · primeira calibração do Lean · 15/12/2026

**A calibração do Lean passou em 15/15 fluxos. A margem do Omni continua bloqueada.**
Os sete jobs da execução terminaram com sucesso na primeira tentativa. A [auditoria](lean-audit.json)
reproduziu 30/30 verificações Node contra Node e detectou 30/30 excessos injetados.
Não houve execução do candidato, controles técnicos repetidos ou qualificação oficial.

A tabela mostra a menor e a maior variação de cada alvo entre os dois braços Node,
calculadas sobre os seis percentis comparados. Um valor positivo indica maior latência
do segundo braço. Os dados descrevem o ruído da calibração e não medem o custo do Omni.

| Alvo e recibo | Modelo | Fluxos | Faixa de variação | Atrasos detectados |
|---|---|---:|---:|---:|
| [Linux x64](linux-x64-gnu/lean.json) | Xeon 6973P-C | 3/3 | −0,80% a +0,34% | 6/6 |
| [Mac Intel](darwin-x64/lean.json) | Core i7-8700B | 3/3 | −0,86% a +1,21% | 6/6 |
| [Mac ARM64](darwin-arm64/lean.json) | M1 virtual | 3/3 | −0,60% a +1,60% | 6/6 |
| [Windows x64](win32-x64-msvc/lean.json) | EPYC 9V45 | 3/3 | −0,24% a +1,23% | 6/6 |
| [Windows ARM64](win32-arm64-msvc/lean.json) | Cobalt 100 | 3/3 | −0,19% a +0,04% | 6/6 |

O maior aumento foi no p95 em série do Mac ARM64, de 107,826000 para 109,555375 ms.
O critério de 10% foi aplicado em nanossegundos, sem arredondamento. Não usar a diferença
até o teto como margem do produto. Cada pasta contém a identidade antes da coleta,
o recibo final e 3.090 pares em ordem, totalizando 450 de aquecimento e 15.000 medidos.
Os seis ZIPs foram conferidos por SHA-256 contra os [recibos do GitHub](artifacts.json).

A condição de parada continua em vigor. O piloto com o Omni não é um controle, nem
margem. A matriz técnica anterior não pode complementar esta coleta. Não iniciar a
margem enquanto não houver uma correção comprovada de medição e uma calibração
técnica completa na mesma fonte dos controles do Lean.

## Identidade e escopo

A [execução 49450875645](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49450875645)
foi solicitada em 14/12/2026 às 23h56 de Brasília, uma única vez. O [workflow temporário](https://github.com/gustavomhss/hugr-orchestra/blob/e188267cc8b9dcda41da8a5de27d354c8c916424/.github/workflows/omni-artifacts.yml)
foi separado da [fonte avaliada](https://github.com/gustavomhss/hugr-orchestra/commit/65361bcd2a511f2b5288b5deead06a02c46bb3c7).
Não integrar a branch de CI. O contrato está em [K4 v3](../../../../k4-v3.md).
O [job sintético](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49450875645/job/152223724623)
concluiu os 13 testes sem falha ou omissão. A revisão independente conferiu o desenho e
identificou a necessidade de vincular a revisão, os binários ao vivo e o inventário prévio.

Os controles executam Node contra Node inclusive no novo chamador. Conferir previamente
os arquivos do Omni identifica o candidato, sem carregar o addon ou iniciar o supervisor.
A verificação de integridade inclui o status, a busca, a saída do filtro e o erro Git.
Os negativos do Lean são calculados sobre cópias da referência. Validam o cálculo do limite.
O atraso de 20 ms na quinta posição continua uma exigência independente do K4 técnico.

## Limites para continuidade

- A última [matriz técnica completa](../12d20195/README.md) atingiu 18/20. O
  [isolamento por invocação](../55573c69/README.md) manteve a reprovação no Windows x64.
  Entre 55573c69 e a fonte acima, não houve mudança nos programas QA, no juiz técnico,
  na coleta técnica ou no isolamento que justifique repetir esses controles. Nenhum recibo
  de outra revisão vale para a margem desta fonte.
- O [inventário histórico](https://github.com/gustavomhss/hugr-orchestra/blob/f76a1fa86073e32a7c3ff76ec82206931bd92174/native/omni/docs/evidence/qualification-2026-12-03/runs/95e189a4/README.md)
  mostrou que mudar a imagem do Mac manteve o modelo de CPU por arquitetura. Na consulta
  de 14/12, a API de runners do repositório retornou zero máquinas próprias. O Mac Intel
  local estava na bateria e sob carga, sem calibração completa. Nenhum teste local.
  Os modelos observados no Windows em diagnósticos anteriores não são margem do candidato.
- A entrada para a margem exige os dois conjuntos de controles com a mesma fonte.
  O oficial exige também margens estritamente positivas em oito combinações de alvo e CPU,
  com dois modelos por arquitetura Mac e em Windows x64. Recusar falta de evidência,
  reutilização, trocas de binário ou modelos equivalentes. Preservar falhas e não escolher
  o resultado entre tentativas. Sem integração, tag, staging ou publicação.
