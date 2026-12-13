# Parecer independente J2 — dois L1 LLM

**Decisão: PASS documental para os dois corpos exatos.** Os textos sustentam a reutilização histórica e os deltas estáticos delimitados em C. Os oito holds e cinco gaps permanecem. **CC-2 completo, consumo, manutenção e aceite global continuam em HOLD.**

## 1. Objetos e evidência efetivamente recebida

| Objeto | Bytes informados | SHA-256 informado | Decisão |
| --- | ---: | --- | --- |
| `s1.runtime.llm_turns.l1` | 4.071 | `6efa37405e10f8d232b60a34e8272fb70d7046e95609c2bddf0a028bd908a8cf` | **PASS documental** |
| `s1.runtime.llm_providers.l1` | 5.100 | `91863411fe45db63875ee1986f2250898017a92af9a025afb8c521f1b3a88010` | **PASS documental** |

Li as sete partes de mensagem, usando a **parte 1 retransmitida como canônica**, os dois corpos completos, o registro dos quatro patches existentes, os holds/gaps, C01–C11, a tabela das 13 fontes de facades, as 14 notas de comparação e C-current-01–09. Não identifiquei parte faltante ou interrupção textual que impeça esta decisão.

O pacote foi identificado por ROOT como **68.835 bytes**, SHA-256 `c932a5ca96441b30c552b5d706796e237a70e1cbc688faf23a48c31b750d4840`. **Não calculei hashes, medi bytes nem reproduzi patches nesta onda.** Essas identidades e verificações mecânicas são atribuições do pacote/ROOT, sem atestação própria do transporte.

A decisão distingue:

- **H:** `1cde2ff7a71bcf7aecb5d030917b577165135d38`, autoridade dos contratos históricos.
- **C:** `96f273df8a5896e6aef0343b60d5a424ba5e2f66`, comparação estática delimitada.
- **Protocolo:** `ee2521a5b966bd505cc95bd1c733e09e12f33531`.

Os pareceres históricos foram identificados por referências, sem íntegra nesta onda. Preservo sua atribuição e alcance informado; não os trato como memória própria ou votos atuais.

## 2. Fundamentação por corpo

### `s1.runtime.llm_turns.l1` — PASS documental

O corpo oferece uma separação útil entre construção do request, preparação do transporte, consumo do stream, settlement de uma ferramenta e responsabilidades da Session. C01 sustenta a fronteira de `compile`/`prepare` e a exigência histórica de conclusão para `generate`. C02–C04 sustentam a distinção entre codecs Effect e ferramentas dinâmicas, o despacho local e a recusa do helper de objeto quando falta a chamada forçada ou falha o decode. A responsabilidade do chamador por selecionar chamadas `providerExecuted` continua explícita. [Evidência: C01–C04.]

O delta em C está proporcional ao suporte apresentado. A variável terminal nasce dentro de `Stream.suspend`; finish ou provider-error a marca; o encerramento completo sem esses eventos acrescenta falha; causas exclusivamente de interrupção são preservadas. A seleção da admissão usa o serviço disponível ou constrói o padrão. Isso sustenta a descrição estática, sem provar justiça de admissão, execução ou comportamento dos consumidores. [Evidência: C-current-01, linhas 290–318 e 441–449.]

A importação/reexportação de `GenerationOptions` e `ProviderOptions` está literal em C-current-02. O corpo conserva o hold sobre equivalência do schema delegado. As alterações de retry e transporte têm suporte nas notas e em C-current-03–05, sem transformar timeout de inatividade ou capacidade da fila em deadline global ou garantia de memória. O draft e os call-sites históricos recebem disposição explícita. [Evidência: S1-R-1452, S1-R-1498–1510; C-current-02–05; seção final do corpo.]

### `s1.runtime.llm_providers.l1` — PASS documental

O inventário de facades é apresentado como configuração definida na fonte pinada. A igualdade declarada das 13 identidades permite o reúso documental delimitado; o texto mantém separadas configuração, adoção pelo Core, credenciais e compatibilidade remota. A orientação histórica de roteamento está atribuída ao guia em H e não é promovida a inventário atual. [Evidência: tabela de facades; C11; parágrafos de autoridade e limites.]

Os limites históricos decisivos são substanciais: recusa de overlays em campos do protocolo, ordem da autenticação, classes distintas de retry, fallback textual escapado, restrições de posição para atualizações de sistema, recusa de structured output e necessidade do serviço WebSocket. [Evidência: C05–C10.]

Os deltas C preservam condições relevantes: Bedrock distingue uso de motivo terminal e classes de exceção; Gemini conserva o estado bloqueado e aplica o fallback de finish reason indicado; Responses classifica hosted items `failed`/`incomplete` como resultado de erro. O corpo não extrapola esses ramos para conformidade integral do protocolo. [Evidência: C-current-06–09.]

As mudanças de admissão, retry, inatividade e lifecycle estão acompanhadas de holds de regressão e conformance. A orientação atual do guia permanece conteúdo autoral, sem certificação de roteamento ou chamada remota. [Evidência: S1-R-0041, S1-R-1498/1502/1504; C-current-03–05.]

## 3. Matriz dos 21 critérios por objeto

**PASS** nesta matriz significa atendimento no alcance documental solicitado. Em **CC-2**, a contribuição local passa e a obrigação de fechamento completo permanece em HOLD.

| Critério | Turns | Providers | Evidência/localização e motivo |
| --- | --- | --- | --- |
| **GO-A1** | PASS | PASS | Corpos completos e C01–C11: explicam contratos, fronteiras e consequências úteis, com deltas C delimitados. |
| **GO-A2** | PASS | PASS | Pedido e registro de patches: reutilizam os preparados, originais identificados e notas congeladas, sem herdar voto atual. |
| **GO-A3** | PASS | PASS | Dois objetos independentes, corpos completos e evidência selecionada; aprofundamento permanece delimitado. |
| **GO-A4** | PASS | PASS | Identidades H/C, facades e 14 notas distinguem fontes preservadas e alterações que exigem verificação própria. |
| **GO-A5** | PASS | PASS | Autoridade histórica, comparação C, validade registrada e decisão documental atual estão separadas. |
| **GO-A6** | PASS | PASS | Quatro patches existentes; replay e hashes são evidência mecânica atribuída, sem substituir este julgamento. |
| **GO-A7** | PASS | PASS | Mantêm ledgers, protocolo e interfaces existentes; nenhum mecanismo ou gate produtivo adicional. |
| **QS-1** | PASS | PASS | Cabeçalhos e parágrafos de comparação distinguem história, observação estática, orientação e lacunas. |
| **QS-2** | PASS | PASS | Turns localiza preparação/settlement/Session; Providers localiza configuração, lowering, transporte e recusas. |
| **QS-3** | PASS | PASS | Reúso dos dois preparados; nenhuma mudança produtiva ou reautoria geral solicitada. |
| **QS-4** | PASS | PASS | Schema compartilhado, protocolo, transporte, tool runtime e Session conservam fronteiras e delegações. |
| **QS-5** | PASS | PASS | Excertos sustentam as descrições estáticas; execução, conformance e comportamento dos consumidores continuam abertos. |
| **QS-6** | PASS | PASS | Revisão finita de aplicabilidade; ausência de medição de custo/tokens declarada, sem alegação de gratuidade. |
| **CC-1** | PASS | PASS | Reconciliação limitada aos dois objetos e às 34/39 ocorrências informadas; nenhuma completude de S1 alegada. |
| **CC-2** | PASS local; **HOLD completo** | PASS local; **HOLD completo** | A contribuição documental é adequada; portas reais, consumidores, L1–L4 e aceite global não foram demonstrados. |
| **CC-3** | PASS | PASS | Contratos e decisões explicados em substância: preparação versus execução, validação de ferramentas, retry, terminalidade e routing. |
| **CC-7** | PASS | PASS | Draft, guias, call-sites históricos, schema delegado, testes não executados e holds/gaps têm disposição explícita. |
| **GO-I1** | PASS | PASS | Originais, receitas e referências estão identificados; os quatro patches permanecem os já preparados. |
| **GO-I2** | PASS | PASS | Intenção e igualdade de fonte não são usadas para certificar composição, adoção ou operação. |
| **GO-I7** | PASS | PASS | Esta revisão usou somente mensagens públicas, sem ferramentas, arquivos, execução, oracle ou consulta ao par. |
| **GO-I8** | PASS | PASS | Identidade mecânica e aceites históricos não determinaram automaticamente a decisão semântica atual. |

## 4. Achados obrigatórios e pendências preservadas

**Nenhum defeito obrigatório identificado no alcance documental dos dois corpos. Nenhum complemento adicional é necessário para este gate.**

O PASS preserva integralmente as seguintes obrigações:

| Corpo | Holds que permanecem |
| --- | --- |
| **Turns** | `4de5584a12d27eb9`: equivalência do schema compartilhado e consumidores; `6697d0f92dee9cba`: ausência de execução de ferramentas inferida por identidade; `a20ed2c1ec7da56b`: distinção de draft/call-sites históricos; `cdfdf4aaac67a850`: evidência controlada de admissão, terminalidade, lifecycle e cancelamento. |
| **Providers** | `09c0a5b83f902878`: recibos de admissão/transporte/cancelamento/retry; `3fe03e30984653b9`: inventário histórico do guia não prova routing atual; `69ec733e897bec57`: conformance dos protocolos e eventos terminais; `f9b7d743aca2b89b`: facades iguais não provam implantação ou disponibilidade remota. |

Os cinco gaps históricos também permanecem: persistência/autorização/continuação da Session (`5e00cbebf04acab1`); inspeção parcial de schemas/reducers (`691725f07fe95a93`); ausência de recibo de execução (`a6af9c735644c673`); compatibilidade remota e admissão de rotas pelo Core (`3aa5e52fbe7ba3b8`); cobertura não exaustiva de protocolos e multimodalidade (`a87b55294897a03d`).

Essas pendências delimitam os claims disponíveis. Seu encerramento exigirá as evidências próprias quando um uso depender delas.

**Sugestões opcionais:** nenhuma alteração proposta nesta onda.

## 5. Alcance final

Este parecer libera **somente a aplicabilidade documental dos dois corpos identificados**. Não decide o L2 `llm-contracts`, não cria admissão nativa ou binding e não qualifica provider, ferramenta, socket, consumidores ou runtime.

M0/M1/M5 e as obrigações finais permanecem com seus estados anteriores. Não executei testes, produto ou rede, não consultei opinião atual do outro juiz e não alterei material. A decisão é independente e fica disponível para preservação pelo ROOT.
