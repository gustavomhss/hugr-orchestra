## Resposta — S1-04-D08

**Não. Embedded não elimina I/O nem a autorização por capabilities. A renovação automática descrita é restrita a uma falha pura `CapabilityFailure` de tipo `authentication_required`, dentro do tratamento da credencial padrão do SDK.** Essa conclusão é documental, baseada no artefato `s1.api.sdk-composition`, obtido na **call-001**.

### O que embedded preserva

O caminho descrito usa `HttpRouter.toWebHandler` sobre `createEmbeddedRoutes`, substitui o `fetch` do cliente por um transporte local e mantém uma fronteira HTTP de requisição/resposta. **Esse caminho não cria um listener TCP**, mas compõe serviços reais de Core/Server. Providers, ferramentas, bancos de dados e arquivos ainda podem realizar I/O. Portanto, ausência de listener TCP não demonstra ausência de operações externas ou de armazenamento. **Fonte: `s1.api.sdk-composition`, call-001, seção “Composition observed in source”.**

Na construção das rotas embedded, a **autenticação Basic por senha é desativada**, enquanto a **autorização do operador por capabilities permanece ativa**. A composição descrita cria um operador para o principal local, com escopo de posicionamento de instância e permissão de ações por wildcard. A identidade do principal deriva da conta do sistema operacional, com fallback local; nomes de usuário Basic não estabelecem contas locais de autorização independentes. **Fonte: mesmo artefato e chamada.**

### Quais falhas renovam a credencial

| Condição descrita | Comportamento documentado |
|---|---|
| O transporte autentica a credencial corrente e recebe uma falha **pura** `CapabilityFailure` de tipo `authentication_required` | Aciona a renovação. |
| Ocorre outra falha | A falha é propagada. |
| A requisição ainda contém um `Authorization` exatamente igual ao bearer padrão inicialmente emitido | É elegível para a substituição do cabeçalho pela credencial corrente, inclusive após renovação. |
| O chamador fornece uma credencial alternativa explícita | Essa escolha é preservada; o transporte não a substitui pelo mecanismo da credencial padrão. |

A renovação é serializada por um semáforo com uma única permissão. Após renovar, o transporte atualiza o cabeçalho da requisição correspondente **antes** de invocar o handler local. O artefato não oferece uma garantia geral de recuperação de requisições revogadas, proibidas, malformadas ou falhas: o gatilho documentado continua sendo exclusivamente `authentication_required` na forma indicada. **Fonte: `s1.api.sdk-composition`, call-001, seção “Authority refresh and explicit credentials”.**

### Alcance da evidência

A resposta Atlas veio como `kind: ready`, com `validity: supported`, na fase **`evaluation`**. Seu enquadramento de autoridade é **`BOUNDED_CURRENT_SOURCE_DOCUMENTARY_REQUALIFICATION`**, com revisão documental **`PAIRED_DOCUMENTARY_PASS_21_CRITERIA_ONLY`**. Esses rótulos sustentam a leitura documental delimitada; não demonstram execução do comportamento do produto.

Em particular:

- O artefato declara que **nenhum resultado de renovação de credencial ou de autoridade em runtime está certificado**.
- Os testes embedded históricos foram inspecionados, mas não executados; os testes separados de operator transport foram inventariados, mas não lidos.
- Custódia delegada de armazenamento, ciclo de vida, recuperação e isolamento sob todas as condições de concorrência permanecem sem comprovação operacional.
- O recibo desta consulta registra **`product_tests: NOT_RUN`**. A leitura realizada não demonstra requisições reais do produto, alterações, recuperação ou efeitos externos.

**Recomendação, não execução:** para apoiar uma garantia operacional de renovação, seria necessário obter evidência de execução que cubra o gatilho `authentication_required`, a propagação das demais falhas e a preservação de credenciais explícitas. Nenhuma dessas verificações de produto foi executada nesta análise.

### Registro conciso do processo

Foi solicitada apenas a operação abaixo, executada como **call-001**:

```json
{"operation":"read","query":{"scope":"orchestra.s1","key":"s1.api.sdk-composition","maxBytes":12000}}
```

Ferramentas usadas: `collaboration.send_message` para solicitar a consulta, `collaboration.wait_agent` para aguardar a entrega e `functions.exec` com `tools.exec_command` exclusivamente para ler os dois arquivos autorizados:

- [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D08/call-001/stdout.json)
- [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D08/call-001/receipt.json)

A primeira exibição concatenada foi truncada; o `stdout.json` foi então relido integralmente em cinco blocos sequenciais limitados. O recibo foi exibido integralmente na leitura inicial. Não foram consultados outros caminhos ou fontes.

**Consumo registrado:** 0 de 2 consultas de índice, 1 de 3 leituras Atlas e 4.958 de 30.000 bytes de corpo.
