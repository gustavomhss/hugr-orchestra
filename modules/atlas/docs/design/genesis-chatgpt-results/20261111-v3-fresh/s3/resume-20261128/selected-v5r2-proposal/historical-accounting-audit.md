# S3 — auditoria do histórico de reservas

O fechamento integral da S3 depende de comprovar a reserva durável anterior ao envio para as chamadas históricas. A revisão de fechamento mantém GO-I6, AC-08, CC-6, DOD-1, DOD-2 e DOD-5 em aberto. Os sete PASS de consumo e os quatro PASS de manutenção continuam vinculados aos recibos aceitos. [Pareceres da rota OAuth](s3-oauth-review-delta.json)

## Evidência conferida

| Fonte | Resultado |
| --- | --- |
| [Checkpoint original S3](https://github.com/gustavomhss/hugr-orchestra/commit/68fca8e90c3150416e4e7ef8410df1cc42ee9d1b) | O ledger documental contém seis eventos. Quatro marcam tentativas físicas como `UNKNOWN` e dois omitem o campo. Seu SHA-256 é `1c1d4392413b374573faa7d3b6c4b9fa3cfb3a26c9a2e5e50afe9df226862423`. Os registros de despacho contêm identidades de agente e referências aos pedidos. |
| [Ledger da retomada](../visible-ledger.json) | Os cinco estágios registram resultados de produção e revisão. Tentativas físicas, tokens e custo seguem `UNKNOWN`. |
| [Runtime original](https://github.com/gustavomhss/hugr-orchestra/commit/e3a8ab8cf56dbff1ee91272df51ffa398d882aa1) e [runtime com a prova S4](https://github.com/gustavomhss/hugr-orchestra/commit/34da8aa2aa2685324894aa3f8c52cfcf6d525b12) | A guarda e o ledger existem no Core. Nos dois commits, a busca nos diretórios de código de runtime encontrou apenas as definições de `makeAdmissionGuard` e `seedEnvelope`. Os chamadores encontrados no repositório são dos testes. Nenhuma ligação com o executor histórico foi recuperada. |
| Mac | Seis bancos de Orchestra foram abertos em leitura. Nenhum continha as tabelas `economy_envelope` e `economy_attempt`. A base isolada da rodada OAuth tinha integridade verificada e exatamente duas reservas liquidadas, vinculadas às sondas novas de S3 e S2. |
| Histórico do ChatGPT | A busca encontrou um chat de retomada. A busca pelo título e pelo identificador da execução encontrou referências ao checkpoint, inclusive o pedido de exportação. A abertura da retomada foi limitada temporariamente. O executor original e seus recibos de reserva ficaram indisponíveis nas fontes acessíveis. |
| [Controles do executor](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46202922767) e [concorrência](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46203111111) | Os testes hospedados continuam como prova mecânica do caminho instrumentado, inclusive reserva, retries e concorrência. |

## Evidência necessária para o fechamento

Para cada chamada histórica aplicável, o executor original precisa fornecer a identidade do envelope autorizado, do pedido lógico e de cada tentativa física. Cada tentativa precisa do recibo da reserva confirmada antes do encaminhamento. O registro precisa trazer a disposição terminal e o uso observado, ou manter a obrigação reservada quando faltar uso terminal. Um retry exige o vínculo com a tentativa predecessora. Com esses registros, o mesmo par pode reavaliar somente os seis critérios em aberto. [Contrato de reservas e liquidação](https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/docs/design/genesis-g1-contract.md)

A sonda OAuth existente comprova uma tentativa nova da S3 sob reserva, com uso terminal liquidado. Qualquer chamada futura terá identidade e reserva próprias. A decisão de fechamento continua `HOLD_HISTORICAL_ACCOUNTING` até recuperar os registros contemporâneos da execução original.
