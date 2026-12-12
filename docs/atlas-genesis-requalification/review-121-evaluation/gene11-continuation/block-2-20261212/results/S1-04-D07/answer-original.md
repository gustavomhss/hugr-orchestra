## Autoridade de geração, unwrapping e exclusão de stale outputs

**A autoridade documentada está dividida entre as instruções do projeto, a política definida pelo Client e o mecanismo genérico de geração.** O Client define o contrato e as escolhas do produto; `tooling/httpapi-codegen` implementa compilação, emissão e escrita. O *unwrapping* é uma regra restrita do compilador, e a exclusão de arquivos obsoletos é limitada à propriedade registrada no manifesto anterior. Essas conclusões vêm de **`s1.api.codegen`, call-002**, nas seções “Regeneration authority”, “Compiler constraints” e “Output ownership and layout”.

| Tema | Autoridade e regra documentadas |
|---|---|
| **Quando regenerar** | O `AGENTS.md` raiz exige regeneração após alterações públicas de Protocol ou Server HttpApi e proíbe edição manual em `packages/client/src/generated` e `packages/client/src/generated-effect`. |
| **Como solicitar a geração** | O `package.json` do Client define `generate` para executar seu script de build. A ação de manutenção indicada é `bun run generate`, a partir de `packages/client`. `check:generated` executa a geração e depois verifica o Git diff dos dois diretórios gerados. |
| **Política do produto** | `packages/client/script/build.ts` fornece `ClientApi`, as funções de nomenclatura de grupos e endpoints, o conjunto explícito de omissões, referências selecionadas de tipos, grupos a dividir e caminhos de saída. Ele produz um cliente Promise e um cliente Effect no modo de contrato importado. |
| **Mecanismo de geração** | `tooling/httpapi-codegen` é responsável pelo comportamento de compilação, emissão e escrita. A nomenclatura e a política de endpoints permanecem no Client. O compilador recebe deliberadamente o conjunto de omissões e ignora esses endpoints antes das demais inspeções. |
| **Unwrapping** | **Somente um envelope de sucesso exatamente igual a `{data: A}` é desembrulhado.** Respostas com localização, cursores de paginação ou `hasMore` conservam o envelope. Portanto, a presença de um campo `data` não estabelece uma regra geral de remoção do envelope. |
| **Exclusão de stale outputs** | O writer lê o manifesto anterior de propriedade e remove arquivos obsoletos **apenas da lista que esse manifesto registra como pertencente ao gerador**. Os manifestos preservados e o script de build são a autoridade documental para a família de outputs gerados. |

Fonte da tabela: **`s1.api.codegen`, call-002**. A resposta também identifica os manifestos `packages/client/src/generated/.httpapi-codegen.json` e `packages/client/src/generated-effect/.httpapi-codegen.json` em seus metadados de proveniência; não fiz leitura direta desses arquivos.

### Restrições que delimitam essa autoridade

O compilador exige formatos suportados: aceita um único schema de sucesso, considera ausência desse schema como ausência de conteúdo e rejeita múltiplos schemas de sucesso ou de payload. Também rejeita nomes públicos em colisão e campos duplicados ao reunir params, query, headers e payload em um único objeto público de entrada. Para endpoints não omitidos, rejeita middleware marcado `requiredForClient`; as opções inspecionadas não oferecem um adaptador. No modo Effect importado, a API original é importada, preservando a autoridade de seus codecs e transformações. **[`s1.api.codegen`, call-002, “Compiler constraints”]**

Na escrita, o documento descreve validação de nomes planos e seguros, rejeição de caminhos absolutos, formas reservadas, travessia de diretórios, colisões de nomes sem distinção de maiúsculas/minúsculas e symlinks de saída. O writer também formata com Prettier e escreve um manifesto de geração ordenado. **A sequência observada não é uma transação atômica; não há garantia estabelecida de atomicidade ou recuperação após falha.** **[`s1.api.codegen`, call-002, “Output ownership and layout”]**

### O que a evidência permite afirmar

Esta resposta permanece no escopo **`orchestra.s1`**, em **`phase: evaluation`**. A resposta do Atlas foi `kind: ready`, com `historical: false` e `validity: supported`, mas sua base é explicitamente uma **`BOUNDED_CURRENT_SOURCE_DOCUMENTARY_REQUALIFICATION`**. O estado de revisão é **`PAIRED_DOCUMENTARY_PASS_21_CRITERIA_ONLY`**, e a proveniência mantém **`NOT_BOUND_NOT_ADMITTED`**. Esses rótulos sustentam a leitura documental delimitada; não demonstram geração executada, ativação em produção ou efeitos externos. **[Metadados de `s1.api.codegen`, call-002]**

O corpo distingue o pin histórico `1cde2ff7a71bcf7aecb5d030917b577165135d38` da baseline de comparação `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Ele declara que não foram executados novo build, geração, formatação, testes ou verificação de freshness por Git diff para esse sucessor. A presença de arquivos no manifesto tampouco comprova freshness ou regeneração determinística. Os recibos desta consulta registram `product_tests: NOT_RUN`. **[`s1.api.codegen`, call-002, “Evidence and gaps”; recibos das calls 001–002]**

**Recomendação, sem execução nesta consulta:** para comprovar que os outputs atuais correspondem à geração, realizar regeneração e verificação de freshness na baseline exata; para afirmar segurança diante de falhas, obter evidência específica do comportamento do filesystem. Nenhuma dessas verificações é substituída pelas declarações documentais acima.

## Registro conciso do processo

Escolhi e solicitei duas operações reais, por `collaboration.send_message`, aguardando as entregas por `collaboration.wait_agent`:

1. **call-001:** `index`, `scope: orchestra.s1`, `need: ownership` — retornou a entrada **`s1.api.boundaries`**, sem corpo, com navegação para `s1.api.codegen`.
2. **call-002:** `read`, `scope: orchestra.s1`, `key: s1.api.codegen`, `maxBytes: 12000` — retornou **7.477 bytes de corpo**.

O consumo registrado foi **1 de 2 índices, 1 de 3 leituras e 7.477 de 30.000 bytes de corpo**. Não houve recusa nas duas respostas.

Usei `functions.exec` com `tools.exec_command` exclusivamente para ler os quatro arquivos entregues abaixo. Após truncagem da exibição conjunta da call-002, reli seu `stdout.json` integralmente em quatro blocos sequenciais de até 12.000 bytes.

| Call | Caminho exato lido |
|---|---|
| 001 — resposta | `/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D07/call-001/stdout.json` |
| 001 — recibo | `/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D07/call-001/receipt.json` |
| 002 — resposta | `/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D07/call-002/stdout.json` |
| 002 — recibo | `/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D07/call-002/receipt.json` |

Não li os arquivos-fonte ou referências apenas citados dentro das respostas, nem executei geração, exclusão ou alteração de produto.
