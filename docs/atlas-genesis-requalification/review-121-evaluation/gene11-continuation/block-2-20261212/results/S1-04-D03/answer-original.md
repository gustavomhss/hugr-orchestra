**`Admitted` representa admissão de entrada; `active` informa atividade local de processamento em primeiro plano; `history` expõe uma página de eventos duráveis. Uma mensagem pertencente a outra sessão resulta em `MessageNotFoundError` na consulta por sessão e mensagem.** Essas conclusões descrevem os contratos documentados obtidos nesta rodada de avaliação isolada; não são resultados de chamadas HTTP ao produto.

| Superfície | O que o material sustenta | Limite da conclusão |
|---|---|---|
| **`SessionInput.Admitted`**, retornado por `POST /api/session/:sessionID/prompt` | É o resultado de **admissão**. Contém sequência admitida, IDs de mensagem e sessão, prompt canônico, contexto opcional, modalidade de entrega (`steer` ou `queue`), horário de criação e sequência promovida opcional. | Não comprova conclusão de um turno do modelo. O contrato e o encaminhamento pelo handler também não demonstram persistência transacional, recuperação após falha, escalonamento ou execução exatamente uma vez no Core. **Fontes: `s1.api.session-contract`, call-001; `s1.api.schema-contracts`, call-002.** |
| **`GET /api/session/active`** | Informa os *foreground drains* locais ao processo — processamento em primeiro plano — como IDs de sessão associados a `{type: "running"}`. | Não é uma visão declarada do escalonador de toda a frota. Consequentemente, a ausência de uma sessão nessa resposta, por si só, não sustentaria uma conclusão sobre ausência de atividade em outros processos nem sobre conclusão bem-sucedida. **Fonte: `s1.api.session-contract`, call-001; a consequência decorre do escopo local declarado.** |
| **`GET /api/session/:sessionID/history`** | Declara uma **página finita de eventos duráveis**, com `hasMore`. O cursor `after` é uma sequência não negativa e exclusiva: solicita os eventos posteriores à sequência indicada. O limite vai de 1 a 100, com padrão 50. | Não estabelece um snapshot estável entre consultas de páginas posteriores. “Durável” também não significa que todos os eventos públicos ou deltas ao vivo façam parte desse histórico: o schema distingue fatos duráveis de deltas de texto, raciocínio, entrada de ferramenta e compactação. A documentação não comprova que eventos específicos tenham sido emitidos, persistidos ou reproduzidos nesta rodada. **Fontes: `s1.api.session-contract`, call-001; `s1.api.schema-contracts`, call-002.** |

### Mensagem de outra sessão

Na rota **`GET /api/session/:sessionID/message/:messageID`**, o comportamento documentado é retornar `{data: Message}` quando a mensagem corresponde à sessão solicitada. **Mensagem inexistente ou pertencente a outra sessão resulta em `MessageNotFoundError`.** O registro de lacunas de `s1.api.session-contract` explicita que a evidência do Core sustenta a verificação específica entre os IDs armazenados de sessão e mensagem; isso não qualifica todo o ciclo de vida do Core. **Fonte: `s1.api.session-contract`, call-001.**

O material lido identifica esse erro, mas não explicita nessa descrição seu código HTTP numérico; portanto, não atribuo um status por suposição.

### O que foi efetivamente comprovado nesta rodada

Foram realizadas **duas leituras do Atlas**, ambas com resposta `ready`, no escopo `orchestra.s1`:

- **call-001:** `s1.api.session-contract`, corpo de 7.039 bytes.
- **call-002:** `s1.api.schema-contracts`, corpo de 10.075 bytes.

Os recibos registram `phase: "evaluation"` e `product_tests: "NOT_RUN"`. Embora os artefatos tragam `validity: "supported"`, sua autoridade limita esse suporte a **`BOUNDED_SOURCE_DOCUMENTARY_ONLY`**; a qualificação operacional permanece pendente. O rótulo **`NOT_ADMITTED`** nos metadados trata da admissão nativa do artefato Atlas e deve ser distinguido do DTO de produto **`SessionInput.Admitted`**.

**Não foi executado aqui um prompt, uma consulta HTTP de sessão, uma recuperação ou uma alteração de produto.** A evidência disponível responde à semântica documental dessas superfícies. Para afirmar que uma entrada concreta foi processada, que seu turno terminou ou que determinado evento sobreviveu a uma falha, faltam respostas e evidências operacionais aplicáveis a essa execução.
