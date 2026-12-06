# Revisão documental final — rodada viva por agentes

**Conclusão: nenhuma divergência encontrada nos dez resultados, tempos originais, ordens, critérios ou contagens. Os dois achados documentais foram encerrados após conferir as correções e suas fontes.** Esta revisão não qualifica o patch e não altera decisões de tentativa.

## Escopo e conferência

Leitura de `repo/docs/specs/atlas-2/execution/UX-USABILITY-LIVE.md`, da nova seção inicial de `CURRENT.md` e de `evidence/ux-usability-live-2026-12-05/{qualification,original-sessions}.json`, confrontados com os cinco recibos CI originais e as três adjudicações finais em `notes/`. Nenhum documento de produto, original, harness ou recurso remoto foi alterado; nenhum teste foi executado.

Os cinco objetos `session` publicados são integralmente iguais aos recibos originais, incluindo respostas. Os dez outcomes, horários, milissegundos, respostas tardias, ordem e comandos de finish correspondem às adjudicações. Os cinco ZIPs, recibos públicos e bindings conferem tamanho/hashes declarados; as dez cópias de adjudicação/diagnóstico conferem com as notas finais e seus hashes. O intervalo local é **2026-12-05 19:59:43.641–20:41:45.741 America/Sao_Paulo**, coerente com a faixa resumida no texto. T1 **4/5** e T2 **4/5** preservam os dois timeouts, sem desconto ou novo requisito.

O texto distingue corretamente aprovação das tarefas de qualificação futura do patch. A ambiguidade de T2 e a leitura integral da resposta de P05 permanecem; não há requisito adicional de gerador/backend, bootstrap ou “alvo principal”. Escape é descrito como sintoma compatível com a perda de foco, com handler existente e sem afirmação de `event.target` observado. Não há nova atribuição de cartão visível quebrado aos cliques fora da câmera.

## Achados e encerramento

### D01 — encerrado: estados anteriores do protocolo agora identificados como históricos

**Impacto: coerência documental; não afeta os alvos nem o resultado da rodada.**

Em **Tarefas e critério**, `UX-USABILITY-LIVE.md` liga diretamente a `UX-FIND.md` como protocolo que conserva alvos/meta. O arquivo existe no GitHub: a ausência no snapshot local não constitui link remoto quebrado. Conferido read-only no commit conhecido `a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe`, blob `f69eb7be129a2811a0d68173ab315e68e7e384dc`.

Na versão inicialmente conferida, o início do destino se intitulava **“Revisão vigente — AT2-UX-FIND-R2”** e ainda afirmava **“o resultado interativo permanece sem comprovação”** e **“O aceite visual de Gustavo permanece USER_REJECTED / OPEN”**. O protocolo/metas continuavam pertinentes, mas esses estados entravam em conflito com a nova seção de CURRENT e a coleta agora adjudicada quando o leitor seguia o link sem contexto adicional.

**Correção verificada:** a nova abertura de `repo/docs/specs/atlas-2/execution/UX-FIND.md` anuncia a rodada viva, os resultados 4/5 por tarefa e o aceite visual, com links para seus recibos e limites. R2 passou a **“Histórico — AT2-UX-FIND-R2, revisão de capturas estáticas”**, com uma nota explícita de que seus estados não são os vigentes. Comparei o arquivo completo com a fonte GitHub acima: todo o corpo a partir de `AGENT_REVIEW_COMPLETED` e todo o protocolo humano histórico subsequente permanecem idênticos. A coleta estática não foi convertida em interativa; nenhum critério foi alterado. **D01 encerrado.**

Fonte: [UX-FIND.md no commit conferido](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/docs/specs/atlas-2/execution/UX-FIND.md).

### D02 — encerrado: metadados externos do piloto serializados e vinculados

**Impacto: rastreabilidade de quatro números auxiliares; não demonstra número incorreto nem afeta o limite de 240 s ou o gate.**

`UX-USABILITY-LIVE.md`, em **Custo da ponte**, publica os ciclos de **9,079 s; 11,601 s; 14,646 s** e a confirmação visual de **64,568 s**. `qualification.json /limits` preserva **9078.80682; 11600.84544; 14646.262537; 64567.582116 ms**. Os arredondamentos estão corretos e os dois escopos foram separados corretamente.

Na primeira revisão, esses valores precisos apareciam como literais em `notes/assemble-usability-evidence.py` e no JSON gerado, mas a publicação não identificava um recibo externo com os marcos de envio e leitura/decodificação/inspeção do coordenador. Esse recibo ainda não estava disponível nos arquivos examinados. Os eventos CI de P03 e a adjudicação P02/P03 comprovam somente as fases internas do piloto — **1,690 s; 1,436 s; 3,471 s** — e explicitamente não substituem a medição externa.

**Correção verificada:** `notes/usability-external-pilot.json`, SHA-256 `cca8b3637230c0dca873d2c04e669195cb387af1c563351ab8c279fb072aa927`, serializa depois da coleta os metadados vivos do operador preservados na sessão: amostras Python `time.monotonic_ns`, UTC e extremos de recebimento/decodificação e confirmação visual. **Não é uma nova execução do piloto nem um recibo produzido pelo CI.** O relatório agora vincula esse recibo e explica sua origem.

Conferência adicional:

- Os deltas inteiros de nanossegundos dos comandos 2, 3 e 4 resultam exatamente em **9078.80682; 11600.84544; 14646.262537 ms**.
- Os horários CI de recebimento, observação e publicação, foco e contagem de erros coincidem com as observações originais de P03. Os eventos confirmam `snapshot`, `press Tab` e `screenshot`; o campo `value: Tab` retido no último comando não representa uma segunda tecla executada.
- O extremo UTC da confirmação visual resulta em **64567.582 ms**, coerente com **64567.582116 ms** à precisão de microssegundos dos carimbos UTC. Continua separado do extremo de leitura/decodificação de **14646.262537 ms**; inclui inspeção/deliberação da coordenação.
- O arquivo **`atlas-usability-4.png`**, **256.774 bytes**, SHA-256 **`ac694ba8193c09019e8688e268f2089d3815d862a162e458f75b0a7ed8865f2b`**, é idêntico ao membro de mesmo nome dentro do ZIP original P03, artefato **15957912398**. Caminho no artefato: `test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-4.png`.

A verificação confirma os cálculos e a concordância com os registros CI/PNG originais; a proveniência dos intervalos externos continua sendo a medição viva da coordenação, preservada em metadados e serializada posteriormente. Não há percentil, garantia universal de latência ou desconto no relógio das tarefas. **D02 encerrado.**

## Pendências explicitamente fora dos achados

A qualificação nativa e a integração ainda declaradas pendentes não são falhas desta revisão. A coordenação já informou que atualizará a frase sobre o antigo job P04 para terminal `cancelled`, mantendo ausência de START e logs 404; não foi contado como tentativa nem atribuído a uma causa de produto.

## Identidade dos arquivos da primeira conferência

| Arquivo | SHA-256 no momento da conferência |
| --- | --- |
| UX-USABILITY-LIVE.md | `0046efe19f2f143930d90195a1d7711a22dd3b92d0a9dbb23c83f8130c075f74` |
| CURRENT.md — revisão restrita à nova seção inicial | `256b8777117931db668ccbdb49a3d7f438e7584c6d5dddf8eab3a072787c1694` |
| qualification.json | `bc382db4040fb62de6f6ec45992ccbcdf04928f87ffa3d96b31b9049d1b4f8d1` |
| original-sessions.json | `0e987c599f6f645a4371cec2ab634c9df1fa5ab23097060fad8a537239353d17` |

## Fontes conferidas para o encerramento

| Arquivo | SHA-256 |
| --- | --- |
| UX-FIND.md — abertura atualizada e corpo histórico integralmente preservado | `615f7c8bfb8dc77854fc044c2eeaed2e43842853500c863e3e65fc2b84b9d32e` |
| usability-external-pilot.json — metadados externos serializados após coleta | `cca8b3637230c0dca873d2c04e669195cb387af1c563351ab8c279fb072aa927` |
| atlas-usability-4.png — original P03 | `ac694ba8193c09019e8688e268f2089d3815d862a162e458f75b0a7ed8865f2b` |
