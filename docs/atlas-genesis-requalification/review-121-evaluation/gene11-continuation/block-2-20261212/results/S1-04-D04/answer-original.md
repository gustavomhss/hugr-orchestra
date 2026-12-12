**O limite de 1.024 aplica-se ao prefixo do motivo do diagnóstico; o resumo completo pode ultrapassar esse tamanho. Uma URL no formato de ticket, por si só, não prova autorização, validade do ticket nem sucesso da operação.** Essas conclusões são documentais, sustentadas pela leitura de `s1.api.server-edge` na **call-001**, dentro da avaliação isolada de `orchestra.s1`.

## Limite real do diagnóstico

O adaptador de erros de esquema define `REASON_LIMIT = 1024`. Quando o motivo excede esse limite, ele:

1. Preserva `reason.slice(0, REASON_LIMIT)`.
2. Acrescenta `... (N more chars)`, com `N = reason.length - REASON_LIMIT`.
3. Registra e devolve esse resumo em um `InvalidRequestError` que inclui o tipo, ou `kind`.

Assim, **1.024 não é o tamanho máximo da mensagem final**: o sufixo com a quantidade omitida vem depois do prefixo. A medida segue a semântica de `length` e `slice` das strings JavaScript; o artefato não estabelece um limite de 1.024 bytes ou de caracteres visuais. Também não demonstra que defeitos fora do mapeamento de erros tipados recebam esse tratamento. A anotação HTTP 400 de `InvalidRequestError` é uma declaração do protocolo, sem observação de uma resposta HTTP real nesta evidência. **Fonte: `s1.api.server-edge`, call-001, seção “Error declarations and composition”.**

## O que uma URL de ticket prova

O documento descreve dois formatos reconhecidos de URL que deixam a validação do ticket a cargo do respectivo handler, sem passar pela barreira geral de Basic nesse ponto. **Reconhecer o formato da URL não equivale a conceder autoridade.**

| Caminho documentado | Validação descrita | O que a URL sozinha não demonstra |
|---|---|---|
| Conexão PTY por ticket | A emissão exige o cabeçalho específico de solicitação de ticket, uma origem permitida e um PTY existente. A conexão consome um ticket vinculado ao PTY e ao contexto de localização, ou falha. Esse caminho pertence ao handler de upgrade. | Emissão válida, vínculo correto ao PTY e à localização, consumo bem-sucedido do ticket ou realização do upgrade. |
| Conteúdo de capability por ticket | O handler verifica o ticket, entra na autoridade de requisição emitida e reautoriza por meio da gestão de artefatos; a revogação continua relevante. Um ticket inválido recebe uma resposta não autorizada vazia; indisponibilidade do artefato tem mapeamento separado. | Autoridade válida e ainda autorizada, disponibilidade do artefato ou entrega efetiva do conteúdo. |

Portanto, uma URL com esse formato indica, no máximo, **qual mecanismo de validação deve tratar a requisição segundo a composição documentada**. Ela não certifica que houve uma requisição, que o ticket foi aceito ou que ocorreu qualquer efeito externo. **Fonte: `s1.api.server-edge`, call-001, seção “Authentication paths”.**

## Até onde a evidência permite concluir

O resultado foi `ready`, com validade `supported`, mas a autoridade declarada é uma **requalificação documental delimitada da fonte**. O estado `PAIRED_DOCUMENTARY_PASS_21_CRITERIA_ONLY` refere-se aos 21 critérios documentais especificados; não constitui certificação de execução, segurança integral, implantação ou atualidade da produção. A proveniência preserva `NOT_BOUND_NOT_ADMITTED`.

O corpo registra ausência de requisições de autenticação, verificações de origem, operações de provedor, leituras de arquivos pelo produto, upgrades de socket e testes de runtime. Continuam sem comprovação o comportamento efetivo das respostas, a autorização ponta a ponta, a custódia dos artefatos e o ciclo de vida delegado dos serviços. A observação de fila PTY sem limite pertence ao histórico: a comparação atual descreve delegação ao conector de outbox, sem qualificar seus limites de recursos. **Fonte: `s1.api.server-edge`, call-001, “Evidence and explicit limits”, `knowledge.authority` e `knowledge.gaps`.**

**Recomendação, não execução realizada:** para transformar essas declarações em garantia operacional, seriam necessárias verificações controladas do resumo de erros e das decisões de autorização dos handlers, acompanhadas das respostas reais. Esta leitura não realizou essas verificações.

## Rastreabilidade da consulta

| Item | Registro efetivamente obtido |
|---|---|
| Caso | `S1-04-D04` |
| Escopo | `orchestra.s1`, fase `evaluation` |
| Chamada | `call-001`, operação `read` |
| Chave | `s1.api.server-edge` |
| Artefato retornado | `62b5ed03682ee8161ffd25f0d052ca73c4ffbc74ff588c185e9d84693743240c` |
| Consumo registrado | 0 de 2 consultas de índice; 1 de 3 leituras; 7.476 de 30.000 bytes de corpo |
| Testes de produto | `NOT_RUN`, conforme o recibo |

A chamada documenta a leitura do Atlas nesta avaliação. Ela não comprova alterações no produto, recuperação, solicitações em produção ou efeitos externos.
