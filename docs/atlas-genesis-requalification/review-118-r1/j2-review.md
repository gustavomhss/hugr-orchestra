# Parecer J2 — S1-118

**Veredito global: REQUEST_EVIDENCE.**

Os três corpos têm utilidade documental, distinguem intenção, fonte estática e execução, e preservam limitações relevantes. Contudo, algumas afirmações positivas sobre implementação, alterações e inventários dependem de trechos que não foram transmitidos. O material recebido permite avaliar uma parte substancial dos textos, mas não sustenta a admissão integral das versões congeladas.

Esta decisão solicita **complementos documentais delimitados**. As obrigações operacionais permanecem separadas deste julgamento.

## Identificação e vinculação

- **batch_id:** `S1-118`
- **Papel:** `J2`
- **Papel de execução:** `parallel-v3-fresh/S1/J2`
- **Identidade persistente nesta execução:** `/root/review118_custodian/review118_j2`
- **Baseline comparativo:** `96f273df8a5896e6aef0343b60d5a424ba5e2f66`
- **Pacote público congelado:** `efee531e82109807998de5cc4ba5d130bdfbc251`
- **Material efetivamente recebido:** blocos A, B, correção B-1, C, D e E.
- **Escopo:** corpos L1 e evidência documental fornecida. O request integral, arquivos completos e partes expressamente omitidas não foram considerados lidos.

Os hashes abaixo vinculam este parecer aos candidatos identificados no pacote. Não foram recalculados por este juiz.

| Artefato | SHA-256 exato do candidato | Veredito |
|---|---|---|
| `s1.api.boundaries` | `74ae7b7a836d25d3930060f5b932b1fcab56a150fac54a832922d67d8f90c232` | **REQUEST_EVIDENCE** |
| `s1.api.client-projection` | `96a2d0ab123e80d938522aef2287dcd2b95b7a0fedc415c57eb99b3d489b8ed5` | **REQUEST_EVIDENCE** |
| `s1.api.codegen` | `63795a7fdb9e00af7c9e78965a66e655d6040d553fbc42e3b2e6f560b2b74aac` | **REQUEST_EVIDENCE** |

## Fundamentos por artefato

### `s1.api.boundaries`

A atribuição normativa da direção de dependências está apoiada em `AGENTS.md`, linhas 1–2. As dependências declaradas nos seis manifests foram fornecidas. Também há suporte literal para os parâmetros de composição de Protocol, para as identidades locais de middleware de Client e Server, para as regras de manutenção de Schema e para as validações delimitadas de `Host.merge`.

O texto preserva adequadamente a diferença entre essas declarações e provas de isolamento transitivo, funcionamento de rotas, implementação completa de serviços ou execução distribuída.

O ponto mais relevante ainda sem suporte é a afirmação sobre o funcionamento do transporte embutido de SDK Next. O próprio corpo informa que `packages/sdk-next/src/orchestra.ts` não é uma referência direta deste artefato. Há também afirmações adicionais sobre imports inspecionados, composição de handlers e alterações de exports cujos trechos não foram transmitidos. Os pedidos E1 e E2 delimitam essas lacunas.

### `s1.api.client-projection`

O material permite avaliar os modelos de valores, os mecanismos apresentados de transporte e erros, as políticas declaradas de omissão e a divergência documental referente à leitura de arquivos. Os trechos de `generated/client.ts`, `wire.ts`, `generated-effect/client.ts`, `generated-effect/client-error.ts` e o teste declarado de projeção Effect sustentam boa parte da exposição, com os limites de execução corretamente preservados.

O recibo mecânico sustenta a declaração dos **69 acréscimos de identidades públicas**, dentro da população expressamente delimitada pelos seus métodos. Ele não sustenta comportamento equivalente dos métodos ou conformidade com todos os schemas.

Faltam os trechos que sustentam algumas afirmações específicas sobre o probe de upload, parsing dos erros de transferência, contexto do handler de leitura e mudança efetiva do parser SSE. Esses pontos estão em E3 e E4. Parte da atribuição das funções de naming ao contrato depende também de E2.

### `s1.api.codegen`

A instrução de regeneração, os comandos de Client, a chamada a `compile`, a emissão dos dois produtos, os principais limites do compilador, a seleção estrutural do envelope, a remoção a partir do manifesto anterior e os parâmetros de layout têm suporte nos trechos recebidos.

Os números de comparação das declarações estão apoiados no recibo mecânico: **497 idênticas, 22 alteradas, 131 adicionadas e nenhuma removida**, restritos à população descrita nesse recibo. A ausência de geração reproduzida, freshness, conformidade tipada e prova de atomicidade permanece explícita.

Precisam de complemento a formulação sobre middleware obrigatório “without a supplied adapter”, a referência à rejeição de tipos recursivos, a mudança do template SSE e as afirmações sobre o conteúdo e preservação dos manifests de geração. Esses pontos estão em E4, E5 e E6.

## Pedidos de evidência localizados

Os pedidos abaixo partem exclusivamente de afirmações e fontes públicas. Cada complemento deve manter a identificação do pin, caminho e trecho pertinente.

### E1 — Funcionamento atribuído ao transporte embutido de SDK Next

**Localização:** `s1.api.boundaries`, tabela de owners, linha `@orchestra/sdk-next`: “Its embedded transport still executes application services and authorization”; e seção “Evidence and gaps”, que exclui `packages/sdk-next/src/orchestra.ts` como prova de implementação diretamente referenciada.

**Esperado:** uma afirmação sobre execução de serviços e autorização deve possuir fonte de implementação correspondente ou receber uma qualificação compatível com o material disponível.

**Observado:** foram fornecidas a autorização normativa para SDK Next compor pacotes e suas dependências declaradas. Esses elementos não mostram o caminho do transporte embutido nem a execução da autorização.

**Pergunta exata:** qual trecho, no baseline atual, mostra o transporte embutido entrando nos serviços de aplicação e no caminho de autorização?

**Trecho necessário ou correção:** fornecer o trecho pertinente de `packages/sdk-next/src/orchestra.ts`, com suas chamadas relevantes, e qualquer implementação adicional estritamente necessária para demonstrar esse caminho. Se essa implementação continuar fora do escopo documental, restringir a célula à composição autorizada e declarada, deixando o funcionamento do transporte como pendência.

### E2 — Suporte das afirmações adicionais sobre composição, imports, naming e exports

**Localizações:**

- `s1.api.boundaries`, “Authorized intent and observed declarations”: imports inspecionados, índice literal de imports, inclusão de `ActivityHandler` e `InboxHandler`, exports de Server e subpaths adicionais de Schema e Protocol.
- `s1.api.client-projection`, primeiro parágrafo: funções de naming de produto em `src/contract.ts` e nomes de Activity e Inbox.
- `s1.api.codegen`, “Regeneration authority”: atribuição de naming e política ao Client.

**Esperado:** a prosa deve poder ser cotejada com os trechos públicos que sustentam essas observações locais e suas atribuições de autoridade.

**Observado:** o pacote contém dependências dos manifests, composição parcial de Protocol, as classes de middleware de Client, a composição de Server API, a omission set e o uso de `groupNames` e `endpointNames` no build. Não contém os demais trechos acima.

**Perguntas exatas e trechos necessários:**

1. **Quais imports sustentam a separação observada no recorte inspecionado?** Fornecer os blocos de imports pertinentes de `packages/protocol/src/api.ts` e `packages/client/src/contract.ts`, além do recorte do índice literal referido pelo candidato. A questão continua limitada ao recorte declarado; não pede prova transitiva.
2. **Onde os dois handlers são compostos?** Fornecer o trecho de `packages/server/src/handlers.ts` que inclui `ActivityHandler` e `InboxHandler`.
3. **Onde estão definidas as funções ou tabelas de naming usadas pelo build?** Fornecer os exports pertinentes de `groupNames` e `endpointNames` em `packages/client/src/contract.ts` e as linhas de importação correspondentes de `packages/client/script/build.ts`.
4. **Quais exports sustentam as alterações descritas?** Fornecer os blocos pertinentes de `exports` dos manifests de Server, Schema e Protocol; para sustentar a condição de acréscimo em relação ao histórico, fornecer o diff delimitado entre os dois pins.

A alternativa documental é reduzir as afirmações ao conteúdo já transmitido.

### E3 — Implementação de transferências além dos trechos recebidos

**Localização:** `s1.api.client-projection`, parágrafo sobre o handler de leitura e seção “Handwritten streaming transfers”.

**Esperado:** distinguir comentários de intenção, atribuições de campos e implementação efetiva de probe, parsing e contexto de handler.

**Observado:**

- O JSDoc de `actions-transfer.ts`, linhas 63–68, descreve a capacidade exigida e o resultado de falha do probe, mas o probe e o caminho que produz esse resultado não foram fornecidos.
- O código de captura em `actions-transfer-error.ts` sustenta o limite de bytes e a existência do deadline. O trecho do construtor mostra atribuição de `outcome` e `retryAfter`, mas não demonstra o parsing que produz esses valores.
- `TransferQuery` foi fornecido em Protocol; o handler de Server referido no candidato não foi transmitido.

**Perguntas exatas e trechos necessários:**

1. **Como a implementação detecta suporte a upload em stream e produz `UnsupportedStreaming`?** Fornecer o probe e seu ponto de uso em `packages/client/src/actions-transfer.ts`.
2. **Como os erros de transferência obtêm os dados de outcome e retry?** Fornecer a função de tradução da resposta e os helpers pertinentes de parsing em `packages/client/src/actions-transfer-error.ts`.
3. **Como o handler de leitura usa o binding compartilhado e o query context tipado?** Identificar o caminho do handler `actions.transfer.read` e fornecer seu trecho pertinente no baseline atual.

A presença dessas rotinas seria evidência estática. Sua execução e interoperabilidade continuam pendentes.

### E4 — Mudança efetiva do parser e do template SSE

**Localizações:**

- `s1.api.client-projection`, “Promise transport and errors”: “The current generated source removes the fixed SSE frame ceiling”.
- `s1.api.codegen`, “Compiler constraints”: mudança do template Promise SSE.

**Esperado:** uma afirmação sobre alteração de código deve ter suporte no código ou no diff correspondente. As afirmações atribuídas expressamente ao README podem ser avaliadas como documentação.

**Observado:** os dois READMEs fornecidos descrevem ausência de teto fixo e ausência de garantia de memória limitada. O parser gerado e a parte pertinente do template não foram transmitidos.

**Pergunta exata:** qual alteração no parser gerado e no template removeu o teto fixo de frame, e qual é a lógica atual relevante de acumulação e consumo dos frames?

**Trecho necessário ou correção:** fornecer o diff literal delimitado dessas rotinas entre os pins histórico e atual, incluindo as constantes, verificações e a função pertinente. A alternativa é atribuir a afirmação apenas à documentação disponível e manter o comportamento do código como não estabelecido pelo pacote recebido.

Este pedido não exige medição de memória ou execução de streaming.

### E5 — Precisão dos limites do compilador

**Localização:** `s1.api.codegen`, “Compiler constraints”.

**Esperado:** a descrição das condições de rejeição deve acompanhar exatamente a implementação apresentada.

**Observado:** em `tooling/httpapi-codegen/src/index.ts`, linhas 88–123, o callback rejeita o middleware encontrado com `requiredForClient`. O trecho não consulta um adaptador. O corpo usa a formulação “without a supplied adapter”. Também menciona rejeição de referências recursivas, mas o helper correspondente não foi incluído.

**Perguntas exatas e trechos necessários:**

1. **Existe uma etapa anterior ou parâmetro de adaptação que justifica a condição “without a supplied adapter”?** Fornecer a assinatura/opções de `compile` e a preparação da reflexão pertinente. Se não houver esse mecanismo, a formulação deve ser restrita à rejeição observada de middleware marcado `requiredForClient`.
2. **Qual ramo rejeita referências recursivas na emissão estrutural de tipos?** Fornecer esse helper ou ramo em `tooling/httpapi-codegen/src/index.ts`, com o contexto necessário para identificar sua aplicação.

O primeiro ponto é uma ambiguidade material para manutenção. O trecho recebido demonstra a rejeição; não demonstra a exceção sugerida pela redação.

### E6 — Conteúdo e retenção dos manifests de geração

**Localização:** `s1.api.codegen`, “Output ownership and layout”, especialmente os acréscimos de módulos e a afirmação “Prior manifest entries are retained”.

**Esperado:** separar a regra do writer — apoiada no código recebido — da comparação concreta dos arquivos que pertencem ao produtor em cada pin.

**Observado:** a rotina de remoção baseada no manifesto anterior foi fornecida. Os manifests não foram. O recibo mecânico compara declarações de tipos e identidades de operações em população delimitada; ele não compara as listas de arquivos dos manifests.

**Pergunta exata:** quais são as entradas dos manifests Promise e Effect nos dois pins, e o cotejo demonstra que todas as entradas anteriores foram preservadas?

**Trecho necessário ou correção:** fornecer a definição de `manifestName` e os manifests correspondentes nos diretórios `packages/client/src/generated` e `packages/client/src/generated-effect`, nos dois pins, ou um diff literal completo de suas listas. Se esses dados não forem fornecidos, restringir o parágrafo à política observável do writer e aos split groups declarados pelo build.

## Avaliação dos 21 critérios

Nesta tabela, **PASS significa apenas satisfação do componente documental aplicável ao lote**. Não representa conclusão operacional do critério de campanha.

Abreviações: **B** = `s1.api.boundaries`; **P** = `s1.api.client-projection`; **G** = `s1.api.codegen`.

| ID | Decisão | Localização e motivo |
|---|---|---|
| **GO-A1** | **REQUEST_EVIDENCE** | **B:** tabela de owners; **P:** transferências; **G:** limites do compilador e manifests. Os textos transmitem responsabilidades e manutenção, mas as afirmações delimitadas em E1–E6 precisam de suporte para ownership integralmente confiável. |
| **GO-A2** | **PASS** | **B/P/G:** cabeçalhos, organização temática e “Evidence and gaps”. Os corpos são identificáveis, reutilizáveis e úteis como conhecimento intermediário; não se apresentam como rascunho descartável. |
| **GO-A3** | **PASS** | **B:** responsabilidades; **P:** projeções e transporte; **G:** regeneração e ownership. A organização e os caminhos de fonte permitem aprofundamento delimitado. A satisfação documental não estabelece o percurso real skill/index nem os limites de leitura de um consumidor. |
| **GO-A4** | **PASS** | **B:** regras de Schema e migração; **P:** autoridade do contrato; **G:** regeneração e outputs gerados. A manutenção liga alterações às superfícies afetadas e preserva a obrigação de revalidação, sem declarar atualização operacional concluída. |
| **GO-A5** | **PASS** | **B/P/G:** pins e limites de evidência; **G:** `generate` e `check:generated`. Git, autoridade, freshness e validade semântica permanecem distinguíveis; nenhum resultado de CI é inferido. |
| **GO-A6** | **PASS** | **B/P/G:** escopo estático e pendências; recibo E, `methods` e `limitations`. A contagem foi tratada como derivação mecânica delimitada, sem promovê-la a interpretação semântica ou execução. |
| **GO-A7** | **PASS** | **B/P/G:** corpos completos. A documentação descreve mecanismos existentes e não propõe store, governança ou orquestração paralelos. |
| **QS-1** | **REQUEST_EVIDENCE** | **B/P/G:** afirmações identificadas em E1–E6. Os desacordos e gaps principais estão preservados, mas algumas descrições positivas excedem os trechos efetivamente fornecidos. |
| **QS-2** | **REQUEST_EVIDENCE** | **B:** tabela de owners; **P:** contrato de transferência; **G:** “Compiler constraints”. A estrutura é clara e acionável; a precisão das afirmações sobre execução de SDK, probe/parsing e possibilidade de adaptação de middleware precisa ser resolvida para orientar manutenção com segurança. |
| **QS-3** | **PASS** | **B/P/G:** corpos completos. Não há framework especulativo, novo banco, agente por camada ou ciclo obrigatório de aprofundamento. |
| **QS-4** | **REQUEST_EVIDENCE** | **B:** observações sobre imports; **P:** implementação de transferências; **G:** limites do compilador e ownership concreto. A disciplina de geração e vários controles estão sustentados, mas E2, E3, E5 e E6 ainda afetam afirmações de engenharia. |
| **QS-5** | **REQUEST_EVIDENCE** | **B/P/G:** “Evidence and gaps” e afirmações pendentes. O escopo de prova está bem declarado; a revisão precisa dos complementos finitos E1–E6 para fechar as afirmações estáticas, sem exigir nesta rodada os controles operacionais pendentes. |
| **QS-6** | **PASS** | **B/P/G:** escopo e gaps; recibo E. Há reaproveitamento de contexto identificado, derivação mecânica delimitada e preservação de desconhecidos. Não foi proposto retry/refinement automático. |
| **CC-1** | **PASS** | Pacote A e cabeçalhos **B/P/G**. Os três artefatos, pins, limites e obrigações remanescentes estão fixados. A transmissão parcial das fontes foi explicitada e está refletida nos pedidos de evidência. |
| **CC-2** | **PASS** | **B/P/G:** corpos completos e referências de ledger fornecidas. O componente de utilidade direta dos L1 está presente. Persistência operacional e alcance pelo índice/skill reais continuam obrigações externas a este PASS documental. |
| **CC-3** | **REQUEST_EVIDENCE** | **B:** funcionamento de SDK; **P:** detalhes de transferência; **G:** limites e inventário gerado. Há conteúdo substantivo sobre comportamento e manutenção, mas E1–E6 impedem confirmar todo o conjunto de afirmações. |
| **CC-7** | **PASS** | **B:** diretrizes de Schema e limites de composição; **P:** divergências de documentação e declaração; **G:** disciplina de geração e observer. Compatibilidade, superfícies geradas e obrigações históricas recebem disposições explícitas. |
| **GO-I1** | **PASS** | **B/P/G:** identificação histórica, baseline atual, hashes e gaps históricos rotulados. Os sucessores não substituem votos ou recibos históricos nem herdam aceitação semântica. |
| **GO-I2** | **REQUEST_EVIDENCE** | **B:** frase sobre transporte embutido; **P/G:** afirmação de mudança de SSE; **G:** condição sobre adaptador. A maior parte da separação epistemológica é adequada; esses pontos precisam do suporte delimitado para não converter intenção ou documentação em observação de implementação. |
| **GO-I7** | **PASS** | **B:** autoridade de dependências; **P:** tratamento de headers e redirects; **G:** geração governada. Os corpos preservam limites de projeto e não atribuem autoridade executiva a texto importado nem misturam Knowledge e Memory. |
| **GO-I8** | **PASS** | **B/P/G:** declarações de status, “Evidence and gaps” e holds retidos. Hashes, inventários e estrutura não são apresentados como completude semântica ou liberação da campanha. |

## Aplicabilidade e compatibilidade dos casos históricos

A avaliação abaixo registra somente aplicabilidade e compatibilidade documental. Não representa um novo experimento cego, resultado de reader ou consumo pelo índice.

| ID | Aplicabilidade | Compatibilidade documental |
|---|---|---|
| `S1-04-D01` | Aplicável a `s1.api.boundaries` | Compatível no cotejo textual recebido; admissão do artefato permanece pendente de E1 e E2. |
| `S1-04-D06` | Aplicável a `s1.api.client-projection` | Compatível no cotejo textual recebido; admissão do artefato permanece pendente de E2–E4. |
| `S1-04-D07` | Aplicável a `s1.api.codegen` | Compatível no cotejo textual recebido; admissão do artefato permanece pendente de E2 e E4–E6. |

## Sugestões opcionais

Estas sugestões não condicionam a decisão:

- **B:** incluir uma linha explícita para Core na tabela de responsabilidades, distinguindo o papel admitido pelo guia de Schema do recorte efetivamente observado em `host.ts`. Isso reduziria a necessidade de inferir seu papel a partir das demais linhas.
- **P:** junto à contagem de 69 acréscimos, nomear resumidamente a população delimitada pelo recibo mecânico. O texto já evita afirmar paridade runtime; essa precisão facilitaria reutilizar o número sem ampliar seu alcance.

## Obrigações preservadas

Permanecem pendentes execução de testes, builds, geração e freshness, conformidade com schemas e consumidores tipados, isolamento transitivo de browser, upload/binário/SSE reais, qualificação do observer, binding/publicação Atlas, consumo efetivo por índice/skill, controles negativos, recuperação e integração. O guard que não iniciou por ausência de Bun continua **NOT_RUN**, com `exit127`.

Os 29 critérios fora deste lote mantêm suas obrigações. Nenhuma decisão deste parecer libera a camada S1 de 69 documentos ou lotes dependentes. O fechamento desta revisão exige resolver os pedidos documentais delimitados acima sobre os mesmos corpos, ou submeter sucessores com novas identidades caso a redação seja alterada.