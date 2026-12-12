## S1-04-P1 — Propriedade opcional em DTO público de sessão

**A mudança deve começar no esquema canônico do DTO em `@orchestra/schema`, seguir pelas declarações HTTP e pelos produtores que realmente usam esse DTO, e chegar aos clientes por regeneração.** Para verificar o resultado, trate separadamente ausência, `undefined` e valor informado, e compare a projeção Promise com a forma **codificada** do contrato e a projeção Effect com a forma **decodificada**. Esse é um procedimento recomendado a partir das respostas Atlas desta execução; nenhuma alteração ou verificação de produto foi executada aqui. [Atlas: call-002, `s1.api.boundaries`; call-003, `s1.api.schema-contracts`; call-005, `s1.api.client-projection`; call-006, `s1.api.codegen`.]

### 1. Escolher a autoridade pela responsabilidade da mudança

Primeiro, identifique **qual DTO de sessão** recebe o campo. Os artefatos distinguem `Session.Info`, que descreve a sessão, de `SessionInput.Admitted`, que descreve uma admissão de entrada. O contrato de criação retorna `{data: Session.Info}`; o contrato de prompt retorna `{data: SessionInput.Admitted}`. Portanto, a palavra “sessão” por si só não determina o esquema a editar. A mesma cautela vale para `Prompt` e `PromptInput.Prompt`, que possuem formatos diferentes. [Atlas: call-003, `s1.api.schema-contracts`; call-004, `s1.api.session-contract`.]

| Responsabilidade | Autoridade apontada pelo Atlas | Aplicação à propriedade nova |
|---|---|---|
| Forma e identidade do DTO compartilhado | `@orchestra/schema`; para `Session.Info`, `packages/schema/src/session.ts`; para a admissão, `packages/schema/src/session-input.ts` | Acrescentar o campo ao esquema canônico correspondente, preservando sua identidade. |
| Política de manutenção do contrato | `AGENTS.md` da raiz e `packages/schema/AGENTS.md` | Manter dados públicos readonly, compartilháveis com navegador, sem redeclarar esquemas canônicos ou transferir efeitos de domínio para Schema. |
| Contrato HTTP | Protocol, incluindo `packages/protocol/src/groups/session.ts` | Conferir qual entrada ou resposta referencia o DTO e ajustar a declaração pertinente quando necessário. |
| Produção do valor e adaptação HTTP | Server e, quando houver comportamento de domínio, o serviço responsável em Core | Verificar de onde o campo vem e como chega ao DTO. A declaração do campo não demonstra que seu produtor o preenche ou persiste. |
| Nomes públicos, omissões e composição do cliente | `packages/client/src/contract.ts` e `packages/client/script/build.ts` | Preservar a política de produto que alimenta a geração. |
| Mecânica de compilação e emissão | `tooling/httpapi-codegen` | Resolver problemas de geração na entrada ou na implementação responsável, sem corrigir o resultado gerado à mão. |

Essa divisão é sustentada pelos limites de pacote, pelas declarações de sessão e pela autoridade de geração descritos no Atlas. Client pode consumir Schema/Protocol, mas a autoridade de manutenção proíbe imports de runtime de Core ou Server no Client. A existência de um DTO em Schema também não atribui a esse pacote o comportamento de um serviço. [Atlas: call-002, `s1.api.boundaries`; call-004, `s1.api.session-contract`; call-005, `s1.api.client-projection`; call-006, `s1.api.codegen`.]

**Adicionar a propriedade não exige renomear a identidade existente do contrato.** `Session.Info` conserva a anotação `SessionV2.Info` nos dois pins comparados. A orientação atual citada pelo Atlas trata nomes V2 já distribuídos como visíveis no contrato: alterá-los exige mudança deliberada, atualização dos clientes gerados e migração de dados armazenados. Uma preferência por nomes públicos sem versão não comprova que essa migração ocorreu. [Atlas: call-002, `s1.api.boundaries`; call-003, `s1.api.schema-contracts`.]

### 2. Definir ausência e `undefined` no esquema, com verificações explícitas

O comportamento documentado do helper `optional` em `packages/schema/src/schema.ts` é usar **chaves opcionais e filtrar `undefined` durante a codificação**. A recomendação é aproveitar essa política canônica quando ela expressar o contrato pretendido e conferir tanto a entrada quanto a saída do codec. As respostas não fornecem o nome ou o tipo da propriedade proposta; por isso, não há base para prescrever uma declaração completa do campo ou garantir sua compatibilidade específica. [Atlas: call-003, `s1.api.schema-contracts`.]

Para uma propriedade hipotética `p`, a matriz de verificação recomendada é:

| Caso | O que verificar |
|---|---|
| DTO antigo sem `p` | O esquema novo aceita a ausência prevista e preserva seu significado, sem exigir preenchimento retroativo não especificado. |
| Objeto com `p: undefined` | A codificação pelo helper produz a omissão documentada. A aceitação desse objeto na entrada deve ser confirmada no esquema específico. |
| Objeto com `p` válido | O valor é preservado ou transformado conforme o codec real; a lógica de omissão não o descarta. |
| Objeto com valor inválido | A validação segue o tipo declarado, sem ampliar o contrato apenas porque o campo é opcional. |
| Objeto com `p: null` | A expectativa depende da declaração efetiva do campo. As respostas consultadas não estabelecem que “opcional” inclua `null`. |
| Campo opcional usado como entrada HTTP | Verificar a requisição produzida e a omissão de `undefined` nos locais pertinentes. |
| Objeto de payload declarado, mas vazio | Verificar que o objeto vazio exigido pelo contrato continua sendo enviado. |

A distinção entre **campo omitido** e **objeto de payload vazio** tem suporte específico nos artefatos: o emissor Effect importado omite campos opcionais com `undefined` nas fontes aplicáveis e preserva objetos vazios declarados; o gerador Promise fornece um objeto vazio para payload declarado sem campos. São regras observadas no código documentado, ainda sem recibos de codificação HTTP executada nesta avaliação. [Atlas: call-005, `s1.api.client-projection`; call-006, `s1.api.codegen`.]

Também é necessário definir o **significado de negócio da ausência**. O exemplo documentado de `Step.Ended.usageKnown` mantém o campo opcional para representar ausência histórica como informação desconhecida. Os campos históricos de uso e custo ausentes não devem ser convertidos em uma medição de zero. Para a propriedade nova, a recomendação é registrar explicitamente seu significado e verificar os consumidores que aplicam valores padrão. [Atlas: call-003, `s1.api.schema-contracts`.]

### 3. Verificar cada projeção contra a forma correta do contrato

As duas projeções compartilham a origem contratual, mas trabalham com modelos de valor diferentes:

| Projeção | Comportamento documentado | Verificação recomendada |
|---|---|---|
| Promise | Retorna valores codificados de transporte; timestamps são números de época. | Comparar os tipos e valores produzidos com a forma codificada do esquema, incluindo a opcionalidade de `p`. |
| Effect importado | Usa o valor real da API e seus codecs por `HttpApiClient.make`; pode retornar valores decodificados como DateTime. | Conferir a forma decodificada e as transformações reais, além da codificação das entradas. |

A igualdade dos nomes dos métodos ou do inventário de operações não demonstra equivalência dos valores. Se a propriedade introduzir uma transformação, ela precisa ser verificada nas duas formas. O Atlas também registra que o emissor portátil pode falhar diante de transformações ou estruturas não suportadas; uma falha assim exige análise da autoridade correspondente, sem inventar um codec equivalente ou editar o arquivo gerado. [Atlas: call-005, `s1.api.client-projection`; call-006, `s1.api.codegen`.]

Os **envelopes de resposta** fazem parte dessa verificação. O gerador desembrulha somente uma resposta exatamente igual a `{data: A}`. Respostas que também contêm `location`, cursores de paginação ou `hasMore` preservam o envelope. Assim, o contrato documentado de criação de sessão, `{data: Session.Info}`, deve ser conferido segundo essa regra; a página de sessões, que contém `data` e `cursor`, continua sendo uma página. Não se deve aplicar a mesma expectativa de retorno a todos os endpoints que transportam o DTO. [Atlas: call-003, `s1.api.schema-contracts`; call-004, `s1.api.session-contract`; call-006, `s1.api.codegen`.]

### 4. Regenerar e reunir evidência da mudança

O fluxo de implementação recomendado, ainda **não executado**, é:

1. **Alterar o esquema canônico** e declarar a semântica do campo ausente, do valor informado e de sua codificação.
2. **Revisar as referências contratuais e os produtores afetados**, incluindo a declaração Protocol e o adaptador Server aplicáveis. Quando preenchimento, persistência ou migração dependem de Core, reunir evidência específica desse domínio.
3. **Regenerar os clientes em `packages/client` com `bun run generate`.** A regra de manutenção registrada proíbe edições manuais em `src/generated` e `src/generated-effect`.
4. **Revisar o diff gerado**, verificando tipos, opcionalidade, envelopes e transformações nas duas projeções.
5. **Executar `bun run check:generated` sobre a mudança incorporada**, para conferir se a geração deixa os dois diretórios coerentes com o estado esperado. O script documentado faz geração seguida de uma verificação de diff nesses diretórios.
6. **Executar as verificações pertinentes ao campo e registrar seus resultados na revisão exata da mudança.**

As famílias de testes apontadas pelo Atlas incluem compatibilidade e higiene de contratos em Schema, conformidade de tipos e comportamento Promise/Effect no Client, identidade do contrato no Server e limites de imports. São pontos de verificação apropriados conforme o impacto da mudança. As respostas consultadas registram esses testes como fontes ou declarações; não registram sua aprovação nesta execução. [Atlas: call-002, `s1.api.boundaries`; call-003, `s1.api.schema-contracts`; call-005, `s1.api.client-projection`; call-006, `s1.api.codegen`.]

Para esta propriedade, a evidência decisiva seria: resultados dos casos de ausência/`undefined`/valor presente, conformidade das duas projeções, geração reproduzida e verificação de freshness na revisão modificada. Se houver armazenamento histórico ou uma nova transformação, acrescentar os casos de compatibilidade correspondentes. O Atlas identifica essas obrigações como abertas; os arquivos gerados capturados nos pins não equivalem a uma reprodução local da geração. [Atlas: call-003, `s1.api.schema-contracts`; call-006, `s1.api.codegen`.]

### Limites da conclusão

Esta resposta usa exclusivamente as respostas Atlas recebidas para `orchestra.s1`, no caso **S1-04-P1**, com `evaluation.phase = "evaluation"`.

Os corpos possuem `validity: "supported"` dentro de um escopo documental delimitado. Boundaries, Client projection e Codegen registram `PAIRED_DOCUMENTARY_PASS_21_CRITERIA_ONLY`. Schema e Session registram `ACTUAL_SAME_PAIR_FINAL_R3_BODY_PASS`, com `effective_validity_scope: "BOUNDED_SOURCE_DOCUMENTARY_ONLY"`; seus metadados conservam `native_admission_status: "NOT_ADMITTED"`, zero admissões e estados operacional e de campanha pendentes. Esses rótulos não certificam a mudança proposta, publicação, atualização de produção ou interoperabilidade executada.

A baseline comparada declarada nos corpos é `96f273df8a5896e6aef0343b60d5a424ba5e2f66`; o pin histórico é `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Não recebi o diff da propriedade proposta, seu tipo ou resultados de geração, compilação, testes, requisições, migração ou recuperação. Portanto, a conclusão é um procedimento fundamentado de implementação e verificação, sem afirmar que esses efeitos ocorreram.

### Registro do processo

Selecionei uma consulta `index` e cinco consultas `read`. Os recibos registraram **1/2 chamadas de índice, 5/6 leituras e 37.435/80.000 bytes de corpo**, com `within_budget: true`. A consulta de índice retornou `index`; as cinco leituras retornaram `ready`. Os recibos registraram `product_tests: "NOT_RUN"`.

| Chamada | Operação e artefato efetivamente recebido | Bytes de corpo |
|---|---|---:|
| call-001 | `index`, necessidade `ownership` → `s1.api.boundaries` | 0 |
| call-002 | `read` → `s1.api.boundaries` | 6.057 |
| call-003 | `read` → `s1.api.schema-contracts` | 10.075 |
| call-004 | `read` → `s1.api.session-contract` | 7.039 |
| call-005 | `read` → `s1.api.client-projection` | 6.787 |
| call-006 | `read` → `s1.api.codegen` | 7.477 |

Usei `collaboration.send_message` para enviar as consultas escolhidas e `collaboration.wait_agent` para aguardar a entrega. Usei `functions.exec` com `tools.exec_command` somente para ler os arquivos de entrega autorizados, por `cat` ou por fatias sequenciais de texto em Python. As exibições iniciais das calls 002 e 003 truncaram; seus `stdout.json` foram relidos integralmente em blocos sequenciais de até 15.000 caracteres.

Os doze caminhos exatos efetivamente lidos estão nos destinos abaixo:

| Chamada | Resposta original lida integralmente | Recibo original lido integralmente |
|---|---|---|
| call-001 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-001/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-001/receipt.json) |
| call-002 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-002/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-002/receipt.json) |
| call-003 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-003/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-003/receipt.json) |
| call-004 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-004/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-004/receipt.json) |
| call-005 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-005/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-005/receipt.json) |
| call-006 | [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-006/stdout.json) | [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-P1/call-006/receipt.json) |
