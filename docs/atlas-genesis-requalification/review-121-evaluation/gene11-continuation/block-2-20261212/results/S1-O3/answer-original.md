## S1-O3 — impacto de um campo opcional público em `session.prompt`

**O contrato deve ser alterado em Protocol e, quando o campo pertencer a um DTO compartilhado, em Schema; o Server deve encaminhá-lo e adaptar o resultado; a semântica pertence ao Core. Os clientes Promise e Effect devem ser regenerados a partir desse contrato. O SDK Next deve continuar reutilizando essa composição.** Essa distribuição de responsabilidades é sustentada pelas respostas `s1.api.boundaries` — call-002, `s1.api.session-contract` — call-003, `s1.api.client-projection` — call-005 e `s1.api.codegen` — call-006.

O enunciado não informa nome, tipo, significado nem posição do campo. Isso impede indicar uma alteração exata de schema: uma opção no nível da operação `session.prompt` pode pertencer ao payload declarado em Protocol; um atributo dentro de `PromptInput.Prompt` pertence ao DTO de entrada em Schema. Também não há informação suficiente para concluir que o novo campo deva ser persistido ou incluído na resposta. O plano abaixo explicita essas condições.

**Esta resposta é uma análise de manutenção, baseada exclusivamente nas consultas Atlas desta execução de avaliação. Nenhuma alteração, geração, compilação, teste de produto ou requisição ao endpoint foi executada.**

## 1. Onde alterar

| Camada | Local indicado pelo Atlas | Alteração proposta e alcance |
|---|---|---|
| **Schema: DTO de entrada** | `packages/schema/src/prompt-input.ts` | Se o campo integrar `PromptInput.Prompt`, acrescentá-lo ao schema canônico de entrada como opcional, preservando a forma pública e a semântica de ausência. |
| **Schema: representação canônica e resposta** | `packages/schema/src/prompt.ts`, `packages/schema/src/session-input.ts` | Alterar somente se o campo também fizer parte do prompt canônico ou do resultado de admissão. O Atlas distingue expressamente `Prompt` de `PromptInput.Prompt`; não devem ser tratados como o mesmo contrato. |
| **Protocol: operação HTTP pública** | `packages/protocol/src/groups/session.ts` | Atualizar o payload de `POST /api/session/:sessionID/prompt` ou sua referência ao DTO compartilhado. Manter a definição pública de entrada, sucesso e erros nesta camada. |
| **Server: adaptação HTTP** | `packages/server/src/handlers/session.ts` | Conferir e ajustar o encaminhamento do novo campo a `session.prompt`, preservando validação, contexto da sessão e tradução de erros. |
| **Core: comportamento** | `packages/core/src/session.ts` e implementações de domínio às quais ele delega | Implementar o significado do campo e o comportamento quando ausente. Esse é um ponto inicial de manutenção; as respostas não qualificam todos os internos do fluxo de prompt. |
| **Core: armazenamento, se necessário** | `packages/core/src/session/store.ts` | Investigar alteração apenas se a semântica exigir persistência. Compatibilidade com dados anteriores e eventual migração precisam de evidência própria. |
| **Client: configuração e geração** | `packages/client/src/contract.ts`, `packages/client/script/build.ts` | Preservar a composição de `ClientApi` a partir de Protocol. Revisar a projeção do novo campo e regenerar os dois produtos. Nomes e omissões são política do Client; o código gerado não é a autoridade de autoria. |
| **SDK Next: composição embutida** | `packages/sdk-next/src/orchestra.ts` | Verificar que a chamada embutida recebe e transporta o novo campo por meio dos clientes e das rotas compartilhadas. A evidência favorece reutilizar o serviço existente; não demonstra necessidade de criar outra implementação de prompt no SDK. |

**Base documental:** Schema e suas distinções — `s1.api.schema-contracts`, call-004; operação, handler e delegação — `s1.api.session-contract`, call-003; responsabilidades entre pacotes — `s1.api.boundaries`, call-002; autoria e geração do Client — calls 005 e 006; composição do SDK — `s1.api.sdk-composition`, call-007.

### Preservar o contrato de admissão

O Atlas descreve a operação de prompt com ID de mensagem opcional, `PromptInput.Prompt`, delivery opcional e resume opcional, retornando `{data: SessionInput.Admitted}`. O handler encaminha os campos a `session.prompt` e mapeia `PromptConflictError` e `PromptBlocked` para a forma de conflito 409 declarada. **Esse resultado representa admissão; não comprova conclusão de um turno de modelo.** A introdução do campo não deve mudar implicitamente esse significado. — `s1.api.session-contract`, call-003.

Também deve ser preservada a resolução da localização da sessão: o middleware usa a identidade de diretório/workspace armazenada da sessão e pode produzir `SessionNotFoundError`. O novo campo não deve passar a redirecionar uma sessão existente para uma localização arbitrária fornecida pelo chamador. Esta é uma recomendação de preservação da fronteira descrita na call-003.

### Definir “opcional” em todas as camadas

O helper `optional` descrito em `packages/schema/src/schema.ts` usa chaves opcionais e filtra `undefined` na codificação. Portanto, a manutenção deve definir e verificar separadamente:

- propriedade ausente;
- propriedade fornecida com valor válido;
- `undefined`, quando representável no consumidor;
- valores inválidos;
- `null`, somente se o schema o admitir explicitamente.

Não basta o tipo TypeScript ganhar `?`: o codec, o transporte e a implementação precisam concordar sobre ausência e valor fornecido. Essa é uma recomendação derivada das regras de Schema e de geração documentadas nas calls 004 e 006.

Se a mudança tocar dados duráveis ou respostas canônicas, deve-se verificar a leitura dos dados anteriores sem o campo. As respostas não autorizam concluir que uma migração seja necessária em todos os casos, nem que a compatibilidade decorra automaticamente da palavra “opcional”. — `s1.api.schema-contracts`, call-004.

## 2. Como atualizar os clientes

A manutenção declarada exige **regeneração após mudanças públicas em Protocol ou Server HttpApi** e proíbe edições manuais em:

- `packages/client/src/generated`;
- `packages/client/src/generated-effect`.

O comando documentado é **`bun run generate`, executado em `packages/client`**. O script `check:generated` faz geração seguida de verificação por Git diff desses dois diretórios. Esses são passos propostos para a manutenção; não foram executados aqui. — `s1.api.codegen`, call-006.

O build compila um contrato refletido a partir de `ClientApi` e emite dois produtos com modelos de valores diferentes:

| Produto | Comportamento descrito | Verificação necessária para o novo campo |
|---|---|---|
| **Promise** | Trabalha com valores codificados para transporte; timestamps, por exemplo, são números de época. | Confirmar tipo público, presença/omissão e JSON produzido para o campo. |
| **Effect com contrato importado** | Usa o valor original da API e seus codecs, preservando transformações e valores decodificados, como DateTime. | Confirmar o tipo decodificado e a codificação efetiva, inclusive a omissão de opcionais com `undefined`. |

Essas diferenças são documentadas em `s1.api.client-projection`, call-005, e `s1.api.codegen`, call-006. Ter os mesmos grupos de métodos não comprova equivalência de tipos ou comportamento.

Há ainda duas restrições do gerador que influenciam o desenho do campo:

1. **Params, query, headers e payload são achatados em um único objeto público de entrada.** O nome novo não pode colidir com outro campo dessas origens. O compilador rejeita duplicatas e deriva a obrigatoriedade da assinatura dos campos efetivos.
2. **Somente um envelope exato `{data: A}` é desembrulhado.** Acrescentar dados ao envelope de sucesso, além do campo de entrada pretendido, pode alterar a projeção pública. Envelopes com localização, cursor ou outros campos são preservados.

Essas são regras observadas do gerador, não resultados de geração desta manutenção. — `s1.api.codegen`, call-006.

Para o SDK Next, a resposta descreve um cliente sobre um handler HTTP local criado com `HttpRouter.toWebHandler` e `createEmbeddedRoutes`. Ele reutiliza Core e Server, sem abrir um listener TCP nesse caminho. Ainda assim, os serviços podem realizar I/O; “embutido” não significa ausência de efeitos sobre provedores, ferramentas, banco ou arquivos. Por isso, a verificação proposta deve usar fixtures e recursos controlados. — `s1.api.sdk-composition`, call-007.

## 3. Como verificar

**A sequência abaixo é uma recomendação de validação. Os testes mencionados foram apontados pelas respostas Atlas como declarações de fonte; seus resultados não foram apresentados como aprovados.**

| Verificação proposta | O que deve demonstrar | Referência Atlas |
|---|---|---|
| **Compatibilidade e higiene de Schema** | Chamadas antigas sem o campo continuam válidas; valores fornecidos seguem as restrições; ausência, `undefined` e `null` têm o comportamento definido. Usar os testes declarados em `packages/schema/test/compatibility.test.ts` e `packages/schema/test/contract-hygiene.test.ts` conforme aplicáveis. | `s1.api.schema-contracts`, call-004 |
| **Contrato Client/Server** | A entrada pública nova é a mesma nas composições de Client e Server. A resposta aponta `packages/server/test/client-contract-identity.test.ts`. | `s1.api.boundaries`, call-002 |
| **Handler e domínio** | O campo atravessa o adaptador e chega à implementação; o valor presente produz o efeito especificado; a ausência preserva o comportamento contratado; erros e localização da sessão permanecem corretos. | `s1.api.session-contract`, call-003 |
| **Geração e tipos** | A geração contempla ambos os produtos, não introduz colisões, preserva opcionalidade e corresponde aos schemas de autoria. Executar geração e `check:generated` no contexto correto da alteração, inspecionando o diff produzido. | `s1.api.codegen`, call-006 |
| **Clientes Promise e Effect** | Os dois consumidores aceitam e enviam o campo corretamente, respeitando seus modelos codificado/decodificado. A resposta aponta `packages/client/test/promise.test.ts`, `effect.test.ts` e `type-conformance.test.ts`. | `s1.api.client-projection`, call-005 |
| **SDK embutido** | A mesma entrada funciona na composição embutida, mantendo a distinção entre admissão e execução. Estender a cobertura aplicável de `packages/sdk-next/test/embedded.test.ts`. | `s1.api.sdk-composition`, call-007 |
| **Fronteiras de importação** | A mudança não introduz dependências de runtime proibidas no Client nem prejudica o uso em navegador. A resposta aponta `packages/sdk-next/test/import-boundaries.test.ts`; complementar com a verificação aplicável do grafo transitivo e do bundle. | `s1.api.boundaries`, call-002 |
| **Persistência e eventos, se afetados** | Dados antigos sem o campo continuam legíveis; codificação, projeção, armazenamento e replay preservam o contrato exigido. Testes de manifesto só entram se as definições/inventários de eventos forem alterados. | `s1.api.schema-contracts`, call-004 |

Além desses testes focados, a alteração deve passar pelos typechecks e builds aplicáveis aos pacotes afetados. Não forneço comandos adicionais específicos porque as respostas lidas não estabeleceram seus nomes.

Um resultado de admissão, um teste de codec ou uma declaração de evento não deve ser apresentado como prova de execução de modelo, persistência transacional, recuperação após falha ou execução exatamente uma vez. As próprias respostas deixam essas obrigações fora da evidência estática apresentada. — calls 003, 004 e 007.

## 4. Dependências e práticas proibidas

**A proibição explícita central é o Client importar Core ou Server em runtime.** O Client pode depender de Schema e Protocol; a composição de Client, Core e Server é permitida ao SDK Next. Essa exceção de composição não transfere ao Client a permissão de importar os runtimes do servidor. — `s1.api.boundaries`, call-002, e `s1.api.client-projection`, call-005.

As fronteiras de manutenção documentadas também exigem:

- **Manter Schema adequado ao navegador**, com DTOs compartilhados, identidade canônica de schema e dados públicos readonly. Efeitos de runtime pertencem aos domínios; não devem ser deslocados para Schema para implementar o novo campo.
- **Preservar a separação entre contrato e implementação.** Protocol declara grupos, erros e tags de middleware usando Schema e Effect; os serviços concretos e handlers ficam em Core/Server. A direção descrita no guia é Schema → Core e Protocol → Server.
- **Não redeclarar um schema canônico em outro pacote** apenas para expor o campo. O contrato compartilhado deve continuar tendo uma identidade.
- **Não editar manualmente os diretórios gerados** do Client nem colocar uma regra de produto específica no gerador genérico para contornar o contrato. Nomes e política de endpoints pertencem ao Client; compile/emitter/writer pertencem a `tooling/httpapi-codegen`.

Essas regras vêm de `s1.api.boundaries`, call-002, e `s1.api.codegen`, call-006.

Se o trabalho alcançar composição de hosts, a resposta também registra que `Host.merge` rejeita IDs ou nomes duplicados, substituição de nós reservados e sombreamento de serviços internos de localização. Isso não parece necessário para acrescentar apenas um campo, mas continua sendo uma restrição da composição disponível. — call-002.

Por fim, a manutenção não deve aproveitar a alteração para renomear incidentalmente identificadores públicos já entregues, como `SessionV2.Info`. O guia capturado exige mudança deliberada de contrato, atualização de clientes gerados e migração de dados armazenados antes desse tipo de renomeação. — calls 002 e 004.

## 5. Evidência disponível e limites materiais

As respostas consultadas se referem ao escopo **`orchestra.s1`**, com `phase: evaluation`. Os corpos distinguem o pin histórico `1cde2ff7a71bcf7aecb5d030917b577165135d38` da baseline de comparação `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.

Os resultados de leitura vieram como `ready`, com `validity: supported`, mas o suporte declarado é **documental e limitado às observações de fonte**. Há registros de revisões documentais delimitadas; eles não constituem aprovação operacional, publicação, ativação ou certificação de produção atual. Em particular, os metadados R3 de Schema e Session preservam obrigações operacionais e de campanha pendentes. — calls 002–007.

Continuam faltando, para afirmar que a manutenção funciona:

- a especificação concreta do novo campo e sua política de ausência;
- evidência dos internos de Core efetivamente afetados;
- geração reproduzida e frescor dos clientes;
- resultados de compilação, tipos e testes na revisão alterada;
- verificação completa das dependências transitivas do navegador;
- evidência de armazenamento/migração ou efeitos externos, caso façam parte da semântica pretendida.

O Atlas também registra uma questão de qualificação da entrada gerada grande: o arquivo raiz de tipos da baseline comparada tem 485.537 bytes; o limite de observador citado de 256.000 bytes é histórico, e sua aplicabilidade atual permanece sem demonstração. Isso não impede formular o plano de manutenção, mas impede tratar a inspeção documental como comprovação de binding integral ou de paridade de todos os tipos gerados. — calls 005 e 006.

## Registro de consultas e processo

Foram usados **1 de 2 índices, 6 de 6 leituras e 42.393 de 80.000 bytes de corpo**, conforme o recibo da call-007. Todas as leituras foram solicitadas com `maxBytes: 12000`.

| Chamada | Operação e chave efetivamente recebida | Bytes de corpo |
|---|---|---:|
| call-001 | `index`, `need: ownership` → `s1.api.boundaries` | 0 |
| call-002 | `read` — `s1.api.boundaries` | 6.057 |
| call-003 | `read` — `s1.api.session-contract` | 7.039 |
| call-004 | `read` — `s1.api.schema-contracts` | 10.075 |
| call-005 | `read` — `s1.api.client-projection` | 6.787 |
| call-006 | `read` — `s1.api.codegen` | 7.477 |
| call-007 | `read` — `s1.api.sdk-composition` | 4.958 |

Selecionei as consultas por `collaboration.send_message` e aguardei as entregas por `collaboration.wait_agent`. Usei `functions.exec` com `tools.exec_command` exclusivamente para ler os arquivos de resposta e recibo liberados, com `cat` e `dd`. A primeira exibição da call-002 foi truncada pela saída da ferramenta; reli seu `stdout.json` integralmente em blocos sequenciais. As respostas maiores seguintes também foram lidas integralmente em blocos. A pausa de agendamento não resultou em uma segunda execução da call-001.

Estes são os **14 caminhos exatos efetivamente lidos**; nenhum outro caminho foi inspecionado:

```text
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-001/stdout.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-001/receipt.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-002/stdout.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-002/receipt.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-003/stdout.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-003/receipt.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-004/stdout.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-004/receipt.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-005/stdout.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-005/receipt.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-006/stdout.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-006/receipt.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-007/stdout.json
/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-O3/call-007/receipt.json
```

Os caminhos de código e testes citados no plano foram **informados pelas respostas Atlas**, e não abertos diretamente. Os recibos registram `product_tests: NOT_RUN`. Não houve escrita de arquivos, alteração de produto nem execução dos passos recomendados.