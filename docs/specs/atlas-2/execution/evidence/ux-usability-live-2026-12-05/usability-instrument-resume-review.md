# Atlas — revisão estática da correção do transporte e continuação

**Revisor:** `/root/audit_plan`. Não foi executado teste por este revisor.

O delta trata diretamente o erro observado em P01/P02: o tempo monotônico restante pode ser fracionário e o receptor de timeout exige inteiro. `transportAbortSignal` aplica `max(1, floor(min(8000, timeout)))` e é o único ponto que chama `AbortSignal.timeout`. O preflight usa esse mesmo helper com `4765.054431000026` e `0.25`, antes da indexação e sem requisição de rede ou espera de temporizador. A validação em CI ainda deve ser lida no novo recibo; esta aprovação é estática.

O workflow seleciona literalmente **apenas P04/P05** na branch `atlas-usage-resume`. Mantém cinco somente na branch original, o guard de produto aceito, tarefas T1/T2, 240.000 ms, idiomas/ordens, sem retry e execução Linux. O cálculo do prazo e a decisão por `receivedMono` permanecem inalterados. Não encontrei alteração dos critérios ou ampliação da janela.

**Parecer:** delta adequado para a continuação finita dos dois participantes ainda sem START, sujeito à preparação normal do novo run. Registrar novo runId/runAttempt, revisão do instrumento e binding/manifesto efetivos. O produto pode continuar byte a byte igual, enquanto o checkout/manifesto passa a ter outra revisão devido ao instrumento; não apagar essa distinção.

Preservar as tentativas P01–P03 da primeira execução e seus erros. O conserto não reclassifica os lateAnswer como pontuais nem demonstra que teriam sido recebidos no prazo sem o defeito. Não foi exigida nova tentativa de quem já concluiu.

Hashes dos arquivos revisados:

| Arquivo | SHA-256 |
| --- | --- |
| atlas-agent-usability.bridge.ts | `96054465d5a45f4120723c6efb0ef44e2bbe04c880517081114b783f6965b746` |
| atlas-agent-usability.session.ts | `cafd1766257861e7bbf2c2d8b84e134af31839f2ecdc9a4f49c97f8d90d688e7` |
| atlas-usability.yml | `a144a7170b7f98109e61de4f8952c7d8294af5892bf00de49b9ffc3509f32f35` |
