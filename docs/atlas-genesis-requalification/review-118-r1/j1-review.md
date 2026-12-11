# Parecer documental — S1-118 — J1

**Veredito global: REQUEST_EVIDENCE.**

Os três corpos preservam adequadamente a distinção entre declarações de fonte, intenção de manutenção, evidência histórica e validação operacional pendente. Os recortes recebidos sustentam várias afirmações centrais, incluindo a proibição de imports de Core/Server no runtime Client, o conflito entre o README e a leitura binária gerada, a autoridade do build de Client e a exclusão de outputs a partir do manifesto de ownership.

Entretanto, algumas afirmações positivas dos corpos dependem de fontes ou ligações entre fontes que não foram transmitidas. Elas impedem um PASS documental neste pacote efetivamente recebido. Os pedidos abaixo são localizados e podem ser respondidos com recortes de fonte e registros históricos pertinentes; **não exigem executar testes, geração, bindings, consumidores ou runtime**.

## Identificação e escopo

- **batch_id:** `S1-118`
- **Papel:** `J1`, `parallel-v3-fresh/S1/J1`
- **Pacote público congelado:** `efee531e82109807998de5cc4ba5d130bdfbc251`
- **Baseline de comparação:** `96f273df8a5896e6aef0343b60d5a424ba5e2f66`
- **Material efetivamente considerado:** blocos A, B, correção B-1, C, D e E.
- **Natureza:** revisão dos corpos documentais e da evidência transmitida. As partes omitidas dos arquivos, do request, dos manifests e dos registros não foram consideradas lidas.

| Artefato | SHA-256 exato do candidato | Veredito |
|---|---|---|
| `s1.api.boundaries` | `74ae7b7a836d25d3930060f5b932b1fcab56a150fac54a832922d67d8f90c232` | **REQUEST_EVIDENCE** |
| `s1.api.client-projection` | `96a2d0ab123e80d938522aef2287dcd2b95b7a0fedc415c57eb99b3d489b8ed5` | **REQUEST_EVIDENCE** |
| `s1.api.codegen` | `63795a7fdb9e00af7c9e78965a66e655d6040d553fbc42e3b2e6f560b2b74aac` | **REQUEST_EVIDENCE** |

## Conclusões sustentadas pelos recortes públicos

1. **A direção autorizada das dependências e a restrição de Client estão documentadas.** `AGENTS.md`, linhas 1–2, estabelece a regeneração após mudanças públicas em HttpApi, proíbe edição manual das duas famílias geradas e veda imports de runtime de Core/Server por Client. Os manifests transmitidos corroboram as dependências declaradas; não demonstram o grafo transitivo de um bundle. O corpo `boundaries` conserva essa limitação.

2. **A composição por identidades de middleware está demonstrada no nível de fonte recebido.** `packages/protocol/src/api.ts`, linhas 61–80, 126–142 e 171–181, recebe identidades e compõe os grupos mostrados. `packages/client/src/contract.ts`, linhas 5–24, e `packages/server/src/api.ts`, linhas 1–10, fornecem os respectivos tags. Isso sustenta a descrição da fronteira de composição, sem estabelecer comportamento dos handlers.

3. **O conflito entre README e leitura binária está sustentado diretamente.** A omissão em `packages/client/src/contract.ts`, linhas 126–134, não contém `fs.read`; `packages/protocol/src/groups/fs.ts` declara a resposta `Uint8Array`; `packages/client/src/generated/client.ts`, linhas 1606–1619, emite `files.read` com `binary: true`. O README transmitido mantém a afirmação sobre omissão de raw file reads. O corpo `client-projection` preserva o desacordo.

4. **As distinções de tratamento de respostas no Promise client estão sustentadas.** O trecho de `generated/client.ts`, seleção 591–708, mostra o caminho de no-content, o `arrayBuffer()` sem o catch do leitor JSON e o tratamento de status. A função `json`, seleção 4412–4450, mostra validação de tipo de mídia, leitura de texto e parsing. A ressalva sobre falhas do corpo binário é adequada ao código recebido.

5. **A autoridade de geração e vários limites do compilador estão demonstrados.** `packages/client/package.json`, linhas 12–37, e `script/build.ts`, linhas 7–55, sustentam comando, política de nomes/omissões, produtos Promise/Effect e configuração de split groups. Os trechos de `tooling/httpapi-codegen/src/index.ts` sustentam colisões, restrições de formatos, rejeição de múltiplos schemas e classificação de input.

6. **A exclusão de stale outputs segue a lista anterior de ownership no trecho recebido.** `tooling/httpapi-codegen/src/index.ts`, linhas 692–744, lê e valida o manifesto anterior e remove entradas antigas ausentes do conjunto novo. A ordem das operações não sustenta atomicidade; o corpo declara expressamente esse limite.

7. **As contagens do recibo E podem ser utilizadas como contagens estáticas delimitadas.** Os métodos e limitações transmitidos sustentam a leitura dos valores `497/22/131/0` e das `69` adições como resultados do recibo para sua população declarada. Eles não sustentam equivalência comportamental, paridade de schemas ou geração reproduzida.

## Pedidos de evidência localizados

### J1-E01 — Implementação e composição afirmadas em `s1.api.boundaries`

**Localização pública:** tabela “Authorized intent and observed declarations”, linha de `@orchestra/sdk-next`; parágrafo seguinte sobre handlers e exports; seção “Evidence and gaps”.

**Esperado:** uma afirmação sobre execução de serviços e autorização deve apontar a implementação pertinente ou ser explicitamente apresentada como intenção/limite ainda não observado.

**Observado:** a tabela afirma que o transporte embutido de SDK Next executa serviços de aplicação e autorização. O material recebido contém seu manifesto e a permissão de composição em `AGENTS.md`, mas não contém a implementação desse transporte. O próprio corpo registra que `packages/sdk-next/src/orchestra.ts` não é referência direta deste artefato.

**Pergunta exata:** qual fonte diretamente vinculada a este artefato sustenta que o transporte embutido de SDK Next executa esses serviços e a autorização?

**Trecho necessário:** a composição do transporte embutido e a ligação aos serviços e middleware de autorização, com identidade de fonte no baseline. Se isso depender de `packages/sdk-next/src/orchestra.ts`, é necessário também esclarecer sua inclusão na evidência direta deste sucessor.

Outras afirmações localizadas nessa seção precisam dos seguintes recortes:

- `packages/server/src/handlers.ts`: imports e composição efetiva de `ActivityHandler` e `InboxHandler`.
- Seções `exports` dos manifests citados: entradas `activity-private-channel` e `node-server` de Server e entradas adicionais de Schema/Protocol. Para sustentar **“additional/current” como mudança**, fornecer também o comparativo histórico pertinente.
- Definições canônicas de Schema que contêm as anotações e brand enumerados como observação de código. O guia recebido reconhece nomes publicados com `V2`, mas não substitui a definição específica do brand `ModelV2.ID`.

**Fechamento:** fornecer esses recortes ou restringir as afirmações ao que as autoridades e declarações efetivamente transmitidas demonstram. As dependências declaradas, sozinhas, não fecham a afirmação sobre execução do transporte.

### J1-E02 — Ligação entre codecs de produção e projeções de Client

**Localização pública:** `client-projection`, “Shared contract, different value models” e “Promise transport and errors”.

**Esperado:** distinguir os modelos encoded/decoded com suporte no contrato de produção e no adaptador que o utiliza; testes declarados podem corroborar intenção, mas não substituem a ligação de fonte.

**Observado:** os tipos numéricos gerados, `wire.ts`, o README e `HttpApiClient.make(ClientApi, ...)` sustentam a distinção geral entre as projeções. O teste transmitido declara uma expectativa com `DateTime.toEpochMillis`, mas o codec de produção desse campo e sua ligação ao endpoint não foram mostrados.

**Pergunta exata:** qual codec do contrato de produção utilizado por `sessions.get` transforma o campo temporal citado em `DateTime`, e qual schema de sucesso liga esse codec ao endpoint?

**Trecho necessário:** a definição canônica do campo temporal, o schema de sucesso de `sessions.get` e a ligação pertinente ao contrato utilizado por `HttpApiClient.make`.

Também faltam recortes pequenos para duas afirmações adjacentes:

- O mapa de nomes em `packages/client/src/contract.ts` que atribui os nomes públicos aos grupos Activity e Inbox.
- O entrypoint Effect que reexporta/utiliza o adaptador gerado, caso se mantenha a afirmação específica sobre esse entrypoint.

**Fechamento:** completar a ligação de fonte. A revisão não solicita executar o teste nem demonstrar paridade operacional Promise/Effect.

### J1-E03 — Comportamentos de transferências e SSE descritos como implementação

**Localização pública:** `client-projection`, parágrafos sobre Actions transfer, SSE e “Handwritten streaming transfers”; `codegen`, parágrafo sobre o template SSE.

**Esperado:** as declarações sobre branches de implementação devem ser sustentadas pelos branches pertinentes, distinguindo-as de comentários e README.

**Observado:** os recortes demonstram a construção da URL de upload, `redirect: "manual"`, configuração `duplex`, captura de erro limitada a 16 KiB e prazo de cinco segundos. Entretanto, o branch da sondagem de streaming, o parsing de erro/retry e a implementação SSE pertinente não foram transmitidos. A fonte recebida da sondagem é um comentário explicativo.

**Perguntas e trechos exatos necessários:**

| Afirmação do corpo | Pergunta a fechar | Trecho necessário |
|---|---|---|
| A sondagem de upload produz `UnsupportedStreaming` quando falha | Qual branch executa a sondagem e produz esse resultado? | Implementação de upload e helper de detecção de streaming em `actions-transfer.ts`, incluindo o caminho de falha. |
| Os erros preservam estado de resultado desconhecido e interpretam retry | Onde esses valores são interpretados e preservados? | Parsing/decodificação em `actions-transfer-error.ts`, incluindo construção de `outcome` e interpretação de retry. O construtor recebido apenas atribui valores já fornecidos. |
| O handler de read usa binding compartilhado e query tipada | Qual composição/handler demonstra essa ligação? | Trecho do handler Server de Actions transfer read com resolução de binding e consumo da query. |
| A fonte gerada e o template atual removeram o teto fixo de SSE | Qual alteração e controle de acumulação demonstram a remoção? | Parser SSE gerado e template correspondente, com o delta pertinente à remoção do teto e contexto suficiente para identificar os limites remanescentes. |

**Fechamento:** transmitir esses branches ou qualificar as afirmações mantidas apenas como documentação/intenção. A ausência de garantia de memória limitada já está adequadamente preservada nos corpos.

### J1-E04 — Ligação do unwrapping e limites exatos do compilador

**Localização pública:** `codegen`, “Compiler constraints”.

**Esperado:** a regra de unwrapping precisa conectar a identificação do envelope ao resultado emitido. Os limites do compilador precisam refletir as condições efetivamente mostradas.

**Observado:** `isDataEnvelope`, linhas 946–955, identifica um objeto com uma única propriedade chamada `data`, sem index signatures. O pacote recebido não mostra os usos desse predicado nem os trechos que aplicam o unwrapping nas projeções. A rejeição de referências recursivas também é afirmada no corpo sem o branch pertinente.

**Perguntas exatas e trechos necessários:**

- **Como o resultado de `isDataEnvelope` determina o output público?** Fornecer os call sites no compilador e os trechos de emissão/adaptação que utilizam essa decisão nas projeções Promise e Effect.
- **Qual branch rejeita referências recursivas na emissão estrutural de tipos?** Fornecer o trecho de detecção/rejeição e o contexto de sua chamada.
- **O compilador oferece uma forma de fornecer adapter para middleware obrigatório?** O trecho recebido, linhas 88–123, lança erro quando encontra qualquer `requiredForClient`; não mostra uma condição de adapter fornecido. Para manter a formulação “without a supplied adapter”, fornecer o caminho que estabelece essa condição. Se não houver esse caminho, a formulação deve acompanhar o guard observado: rejeição de middleware marcado como obrigatório para Client no fluxo inspecionado.

**Fechamento:** demonstrar as ligações de fonte ou ajustar as formulações às condições recebidas. A revisão não requer exercitar os branches de schemas não suportados.

### J1-E05 — Manifests, deltas históricos e declarações de cobertura

**Localização pública:** `codegen`, “Output ownership and layout” e “Evidence and gaps”; `client-projection`, “Evidence and gaps”; `boundaries`, parágrafos sobre planning cards e referências declaradas.

**Esperado:** afirmações de adição, retenção, ausência de remoções, identidade histórica e profundidade de leitura devem apontar os respectivos conteúdos ou registros, com população delimitada.

**Observado:** o recibo E sustenta as contagens transmitidas para sua população, mas os manifests completos, parte das identidades por operação e os registros de leitura não foram fornecidos. O candidato contém afirmações adicionais sobre esses elementos.

**Perguntas e trechos necessários:**

1. **Quais outputs constam dos manifests nos dois pins e quais entradas anteriores foram retidas?** Fornecer o valor de `manifestName` e os manifests dos diretórios `packages/client/src/generated` e `packages/client/src/generated-effect` nos pins histórico e atual, ou um comparativo exato de seu conteúdo que preserve todas as entradas.
2. **Quais identidades adicionadas sustentam a atribuição das adições aos grupos citados?** Fornecer a lista delimitada de chaves públicas adicionadas do recibo E e suas identidades correspondentes. Isso complementa os nomes/grupos afirmados; não solicita nova derivação das contagens.
3. **Qual registro sustenta os 462.732 bytes históricos e a reutilização de fontes “exact unchanged”?** Fornecer os registros de tamanho e comparação de identidade de `layout.ts`, `error-symbol.ts` e da extensão de transferência descrita como inalterada.
4. **Quais são as declarações de teste e as fontes históricas enumeradas?** Fornecer os trechos das declarações de testes mencionadas — import boundary, contract identity, Session busy-error, lifecycle e type conformance — e os registros delimitados que identificam as quatro planning cards e os níveis históricos de leitura reivindicados.

**Fechamento:** completar esses registros ou restringir as afirmações de histórico e cobertura ao material demonstrado. Os hashes fornecidos identificam objetos; não substituem o conteúdo omitido necessário para verificar essas afirmações.

## Avaliação dos 21 critérios públicos

Nesta tabela, **B** significa `s1.api.boundaries`, **P** significa `s1.api.client-projection` e **G** significa `s1.api.codegen`. Cada **PASS** se refere exclusivamente ao componente documental autorizado nesta revisão; não encerra o critério operacional da campanha.

| ID | Decisão | Localização e motivo |
|---|---|---|
| **GO-A1** | **REQUEST_EVIDENCE** | **B:** tabela de ownership, especialmente SDK Next; **P:** codecs e transferências; **G:** unwrapping e manifests. Os corpos oferecem conhecimento útil de responsabilidades e manutenção, mas as afirmações identificadas em E01–E05 precisam de suporte para serem transferidas com a autoridade declarada. |
| **GO-A2** | **PASS** | **B/P/G:** cabeçalhos, corpos individualizados e identidades de ledger fornecidas. Os três artefatos são unidades documentais persistidas e reutilizáveis; não são apresentados como scratch descartável. |
| **GO-A3** | **PASS** | **B:** mapa de autoridades e fronteira Host; **P:** projeções, transporte e transferências; **G:** comando, restrições e ownership. A organização permite consulta delimitada e aprofundamento por assunto. Os corpos não apresentam sua entrega inline como prova de uso do índice, skill ou orçamento do consumidor. |
| **GO-A4** | **REQUEST_EVIDENCE** | **B:** disposição das mudanças de contratos e nomes; **P/G:** afirmações de fontes inalteradas, adições e reutilização. A semântica de manutenção é adequada, mas os deltas e identidades reivindicados exigem os registros de E05. |
| **GO-A5** | **PASS** | **B/P/G:** pins e seções de limites; **G:** regeneração e `check:generated`. Os textos distinguem evolução em Git, freshness, validade semântica e publicação, preservando CI e execução como obrigações pendentes. |
| **GO-A6** | **PASS** | **B/P/G:** escopo estático delimitado; **P/G:** contagens apoiadas pelo recibo E. A derivação mecânica tem método e limitações explícitos e não promove inventário a equivalência semântica. |
| **GO-A7** | **PASS** | **B/P/G:** corpos completos. Não introduzem novo store, sistema de governança, framework de orquestração ou mecanismo paralelo para obter a aprovação documental. |
| **QS-1** | **REQUEST_EVIDENCE** | **B:** E01; **P:** E02–E03; **G:** E04–E05. Os desacordos e gaps estão preservados, mas há afirmações positivas cujo suporte não foi transmitido. |
| **QS-2** | **PASS** | **B:** responsabilidades, imports proibidos e guard Host; **P:** modelos de valores, conflito README/fonte e lifetime de transferências; **G:** regeneração, envelopes e ownership. Os corpos são legíveis, delimitados e úteis para as perguntas públicas. A aceitação factual permanece sujeita aos pedidos acima. |
| **QS-3** | **PASS** | **B/P/G:** conjunto dos corpos. Não há mecanismo novo sem necessidade de aceitação identificada, loop obrigatório de aprofundamento ou framework especulativo. |
| **QS-4** | **REQUEST_EVIDENCE** | **B:** disciplina de dependências e Schema sustentada; **P:** implementação de sondagem e parsing de transferências ainda incompleta em E03; **G:** writer sustentado, mas ownership declarado dos outputs requer E05. Não há autorização implícita para editar outputs gerados. |
| **QS-5** | **REQUEST_EVIDENCE** | **B/P/G:** “Evidence and gaps”. O escopo de prova e a ausência de execução são explícitos. Faltam os suportes localizados de implementação e declarações de teste apontados em E01–E05; testes operacionais não são exigidos para fechar este parecer documental. |
| **QS-6** | **PASS** | **B/P/G:** pacote delimitado e reaproveitamento declarado; **P/G:** recibo mecânico. Há separação entre inventário determinístico e julgamento semântico, sem campanha automática de retries ou contabilidade inventada. |
| **CC-1** | **REQUEST_EVIDENCE** | **B/P/G:** escopo de três artefatos e pins está congelado; **B/G:** população de fontes, planning cards, manifests e cobertura declarada ainda requer os elementos localizados de E05 para conferir o inventário afirmado. |
| **CC-2** | **PASS** | **B/P/G:** corpos fornecidos e identidades de persistência. No componente documental, são unidades diretamente utilizáveis. A acessibilidade pelo caminho real de índice/skill permanece expressamente fora da prova fornecida. |
| **CC-3** | **REQUEST_EVIDENCE** | **B:** execução de SDK Next; **P:** ligação de codecs e branches de transferência; **G:** aplicação de unwrapping e restrições adicionais. O conteúdo vai além de títulos, mas esses pontos ainda precisam de suporte de fonte, conforme E01–E04. |
| **CC-7** | **REQUEST_EVIDENCE** | **B:** exports e composição atuais; **P:** grupos, declarações de testes e deltas; **G:** manifests e famílias geradas. As disposições e obrigações antigas estão explícitas, mas parte das mudanças declaradas precisa dos recortes de E01/E05. |
| **GO-I1** | **PASS** | **B/P/G:** identificação separada dos pins e referências históricas; blocos de gaps históricos preservados. Nenhum voto antigo é promovido a aceitação atual e nenhum registro histórico é apresentado como reescrito por esta revisão. |
| **GO-I2** | **REQUEST_EVIDENCE** | **B:** a afirmação de execução do transporte SDK excede o suporte recebido; **P/G:** alguns comportamentos e deltas dependem de recortes omitidos. A separação epistemológica é geralmente explícita, mas esses enunciados precisam dos suportes de E01–E05. |
| **GO-I7** | **PASS** | **B/P/G:** fronteiras de pacotes, autoridade de manutenção e limites da revisão. Fontes e instruções incorporadas foram tratadas como dados; não há claim de ativação Atlas, alteração de governança ou passagem de conhecimento documental a autoridade de execução. |
| **GO-I8** | **PASS** | **B/P/G:** aberturas, “Evidence and gaps” e holds retidos. Nenhum corpo declara completude semântica ou operacional a partir de hashes, contagens, seções, manifests ou testes declarados. |

## Aplicabilidade e compatibilidade dos casos pertinentes

O registro abaixo trata somente de aplicabilidade e compatibilidade documental. Ele não representa execução de consumidores nem um novo experimento cego.

| ID | Aplicabilidade | Compatibilidade com o sucessor |
|---|---|---|
| `S1-04-D01` | Aplicável | Compatível no nível documental; a admissão do artefato permanece sujeita a E01/E05. |
| `S1-04-D06` | Aplicável | Compatível no nível documental; a admissão do artefato permanece sujeita a E02/E03/E05. |
| `S1-04-D07` | Aplicável | Compatível no nível documental; a admissão do artefato permanece sujeita a E04/E05. |

## Limites que permanecem vinculados ao parecer

A revisão conserva os holds e gaps históricos dos três candidatos. Não estabelece execução de testes ou builds, freshness de geração, paridade com schemas autorados, interoperabilidade, isolamento transitivo de browser, comportamento de upload/binário/SSE, aplicabilidade do observer atual, binding ou publicação Atlas, consumo real por índice/reader, recuperação ou integração.

O guard canônico permanece **NOT_RUN**, conforme o registro fornecido de falha de início por ausência de Bun; não há resultado verde. As contagens mecânicas permanecem limitadas à população e ao método do recibo E. Os outros 29 critérios da campanha conservam suas obrigações, e esta decisão não libera a camada S1 de 69 documentos nem batches dependentes.

**Decisão final de J1 para S1-118: REQUEST_EVIDENCE nos três artefatos e no lote, pelos pedidos documentais E01–E05.**