## O que é reutilizado entre assinantes

**Reutiliza-se a string JSON serializada do payload, quando é o mesmo objeto de payload e o mesmo handler.** O mecanismo descrito é um `WeakMap` por handler, cuja chave é o objeto do evento. Cada chamada ainda cria um novo objeto de frame `Sse.Event`; a codificação por `Sse.encode` acontece depois. Portanto, a evidência sustenta reutilização da serialização JSON, sem demonstrar reutilização do objeto de frame ou dos bytes finais enviados pela rede. Não há medição de ganho de desempenho. **[Atlas: call-001, `s1.api.stream-contract`]**

No feed global, `GET /api/event`, os frames usam o evento `message` e **não fornecem um ID SSE para retomada**. O helper obtém a assinatura por `EventV2.allBounded(events, 4096)` antes de produzir `server.connected`: observar esse sinal indica que a assinatura ao fluxo ao vivo já foi adquirida. Isso não estabelece replay nem recuperação dos eventos perdidos antes da assinatura ou durante uma desconexão. Os heartbeats são comentários a cada 15 segundos. O limite de 4.096 é uma quantidade de itens, não um limite de bytes nem uma garantia de entrega sem perdas. **[Atlas: call-001, `s1.api.stream-contract`]**

## Como recuperar continuidade

O caminho documental para retomar trabalho durável é **a sequência dos eventos duráveis da sessão**, usando `after` como limite exclusivo. As superfícies têm funções diferentes:

| Superfície | O que o contrato lido permite afirmar | Limite relevante |
|---|---|---|
| `GET /api/event` | Assinatura global ao vivo, sinal de prontidão e heartbeats | Sem cursor de replay ou garantia de reconexão |
| `GET /api/session/:sessionID/event` | SSE de eventos duráveis após uma sequência exclusiva opcional | A ponte efetiva entre replay e eventos ao vivo pertence ao Core; sua continuidade não foi demonstrada nesta evidência |
| `GET /api/session/:sessionID/history` | Página finita de eventos duráveis após `after`, com `hasMore`; limite de 1 a 100, padrão 50 | Não estabelece snapshot estável entre páginas; não inclui os deltas exclusivos do fluxo ao vivo |

**[Atlas: call-001, `s1.api.stream-contract`; call-002, `s1.api.session-contract`]**

**Recomendação de consumo, derivada desses contratos:** manter a última sequência durável efetivamente processada pela aplicação e usá-la como `after` ao reabrir o stream durável da sessão. Se a aplicação precisar reconstruir seu estado por páginas, usar o histórico, acompanhar `hasMore` e avançar o cursor conforme os eventos duráveis processados. Essa recomendação exige que a aplicação cuide da persistência do cursor e da retomada: o transporte Promise inspecionado **não implementa um ciclo automático de reconexão ou resume**. **[Base documental: call-001 e call-002; procedimento recomendado, não executado.]**

Não é possível prometer, a partir dessas leituras, uma transição entre histórico e stream sem lacunas, entrega exatamente uma vez ou recuperação de deltas exclusivos do feed ao vivo. O histórico é finito, e a ausência de snapshot entre páginas permanece uma limitação. A garantia de replay e continuidade no Core exige evidência própria. **[Atlas: call-001 e call-002.]**

## Limites da conclusão

As duas respostas vieram como `ready`, com `validity: supported`, dentro de `phase: evaluation`. Esse suporte é **documental e delimitado**: os rótulos de revisão documental não comprovam execução do produto, publicação, ativação ou recuperação bem-sucedida.

Os recibos registram `product_tests: NOT_RUN`. Faltam resultados de execução para transbordamento de fila, desconexões de rede, proxies, clientes implantados e continuidade de replay no Core. Os testes descritos nos artefatos são declarações de cenários e asserções, não recibos de aprovação em execução. Além disso, o cliente Promise atual retirou o antigo teto fixo do buffer; não se deve apresentar a proteção histórica como garantia atual de memória limitada. **[Atlas: call-001, corpo, metadados e recibo; call-002, corpo, metadados e recibo.]**

Nenhuma requisição HTTP de produto, recuperação de sessão, alteração de código ou efeito externo foi executado por mim. As operações realizadas foram as duas leituras Atlas e a leitura dos arquivos que entregaram suas respostas.

## Consultas e registro de acesso

| Chamada real | Operação e chave | Bytes de corpo retornados |
|---|---|---:|
| `call-001` | `read` — `s1.api.stream-contract`, `maxBytes: 12000` | 4.980 |
| `call-002` | `read` — `s1.api.session-contract`, `maxBytes: 12000` | 7.039 |
| **Total** | **0 consultas `index`; 2 consultas `read`** | **12.019 / 30.000** |

Os recibos informam `within_budget: true`. Os limites originais eram 2 consultas `index` e 3 consultas `read`.

Usei `collaboration.send_message` para selecionar cada consulta, `collaboration.wait_agent` para aguardar a entrega e `functions.exec` com `tools.exec_command`, exclusivamente para ler os quatro arquivos abaixo, por `cat` e blocos sequenciais de `dd`. A saída inicial conjunta da primeira chamada foi truncada; a resposta foi então relida integralmente em blocos limitados.

- [call-001/stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D05/call-001/stdout.json)
- [call-001/receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D05/call-001/receipt.json)
- [call-002/stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D05/call-002/stdout.json)
- [call-002/receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D05/call-002/receipt.json)

Esse registro descreve o acesso efetivamente realizado sob as instruções do caso; não é uma afirmação de isolamento imposto pelo sistema operacional.
