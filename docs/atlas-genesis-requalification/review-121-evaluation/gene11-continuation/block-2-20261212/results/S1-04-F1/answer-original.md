## Não há base para prometer retomada automática sem perdas

No escopo documental consultado, **`server.connected` indica prontidão da assinatura ao vivo; não estabelece replay, reconexão automática ou entrega sem perdas**. Também não há evidência operacional suficiente para identificar a causa desta queda ou quantificar eventos perdidos.

A resposta `s1.api.stream-contract` explica que a assinatura `EventV2.allBounded(events, 4096)` é adquirida **antes** da emissão de `server.connected`. Porém, os frames globais usam `event: message` **sem ID SSE**, e o contrato não estabelece cursor de replay. A capacidade de 4.096 itens não constitui limite de bytes nem garantia contra perdas. Os comentários de heartbeat a cada 15 segundos tampouco demonstram continuidade após desconexão. **[call-002]**

O transporte Promise inspecionado abre o stream durante a iteração e **não implementa loop automático de reconexão/retomada**. Há limpeza do reader em `finally`, mas isso não comprova recuperação bem-sucedida. Não se pode estender essas observações a qualquer cliente implantado sem evidência própria. **[call-002]**

## Separar diagnóstico do transporte e leitura durável

| Questão | O que a evidência permite afirmar |
|---|---|
| **Queda do `/api/event` global** | Trata-se de interrupção de um feed ao vivo. O recebimento prévio de `server.connected` situa a queda depois da aquisição da assinatura; não explica se a origem foi servidor, cliente, rede ou proxy. **[call-002]** |
| **Erros antes e depois da abertura** | Os contratos declaram erros HTTP, mas declarações não são respostas observadas. Um defeito depois de estabelecido o stream não se transforma, por isso, numa resposta JSON HTTP posterior. Na rota Session, ausência da sessão pode gerar 404 antes da abertura. **[call-002, call-003, call-004]** |
| **Histórico durável de Session** | `GET /api/session/:sessionID/history` oferece página finita de eventos duráveis, `after` exclusivo e não negativo, limite de 1–100 — padrão 50 — e `hasMore`. Não estabelece snapshot estável entre páginas. **[call-003]** |
| **Stream durável de Session** | `GET /api/session/:sessionID/event` admite sequência exclusiva opcional e conteúdo durável. A ponte efetiva entre replay e eventos ao vivo pertence a Core; sua continuidade operacional não foi demonstrada aqui. Deltas exclusivamente ao vivo estão fora do inventário durável. **[call-002, call-003]** |

Assim, **reabrir `/api/event` não vem acompanhado de garantia de recuperar o intervalo perdido**. Para trabalho durável de Session, a referência apropriada é a sequência do agregado, não um suposto ID de retomada do SSE global. Isso também não autoriza prometer recuperação de todos os deltas ao vivo, execução exatamente uma vez ou recuperação de execução interrompida. As declarações atuais de recuperação/reconciliação de Session não são recibos de recuperação executada. **[call-002, call-003]**

**Recomendações, não ações realizadas:** registrar o encerramento/erro observado pelo cliente, correlacioná-lo com logs do servidor e do proxy e identificar a versão efetivamente implantada. Para recompor estado durável, usar um checkpoint de sequência corretamente processada e consultar os contratos de histórico/eventos de Session. Antes de prometer continuidade, faltam testes controlados de desconexão, overflow e transição replay/ao vivo, além de evidência do tratamento de duplicações, lacunas e persistência do checkpoint. Os testes mencionados no Atlas são declarações de intenções/assertivas, não execuções aprovadas. **[call-002, call-003]**

## Limites e registro do processo

Esta é uma **avaliação isolada** em `orchestra.s1`, com `phase: evaluation`, candidato `5fae0212…` e manifesto `d134a53f…`. O suporte é documental, referente à comparação de fonte indicada como `96f273df…`; não certifica a versão em produção. Os registros preservam admissão operacional pendente e `product_tests: NOT_RUN`. Nenhuma requisição ao produto, mudança, recuperação ou efeito externo foi executado por este consumidor.

Selecionei **1 index e 3 reads**, consumindo **19.495/80.000 bytes de corpo**, dentro dos limites. Usei `collaboration.send_message`, `collaboration.wait_agent` e `functions.exec → tools.exec_command`, exclusivamente para entregar consultas e ler os arquivos autorizados com `cat`/`dd`. A apresentação inicial de call-002 foi truncada; reli seu stdout integralmente em blocos sequenciais limitados.

Arquivos efetivamente lidos por completo:

| Call | Resposta original | Recibo original |
|---|---|---|
| 001 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-F1/call-001/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-F1/call-001/receipt.json) |
| 002 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-F1/call-002/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-F1/call-002/receipt.json) |
| 003 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-F1/call-003/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-F1/call-003/receipt.json) |
| 004 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-F1/call-004/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-F1/call-004/receipt.json) |