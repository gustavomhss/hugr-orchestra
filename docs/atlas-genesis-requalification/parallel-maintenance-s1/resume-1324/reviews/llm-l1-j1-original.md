# Parecer J1 — dois L1 LLM

**Decisão: PASS documental para os dois corpos, no alcance histórico e de comparação estática declarado.** Os deltas em C são compatíveis com os excertos e notas recebidos. Não encontrei correção obrigatória para este gate.

**CC-2 final permanece HOLD:** a contribuição documental destes L1 está atendida, mas o pacote não demonstra acesso pelo leitor real, consumo, fechamento dos níveis necessários ou aceite global. O parecer também preserva os oito holds e cinco gaps, sem convertê-los em condições já satisfeitas.

## 1. Objeto e evidência recebida

| Corpo | Identidade informada no despacho | Decisão |
|---|---|---|
| `s1.runtime.llm_turns.l1` | 4.071 bytes; SHA-256 `6efa37405e10f8d232b60a34e8272fb70d7046e95609c2bddf0a028bd908a8cf` | **PASS documental** |
| `s1.runtime.llm_providers.l1` | 5.100 bytes; SHA-256 `91863411fe45db63875ee1986f2250898017a92af9a025afb8c521f1b3a88010` | **PASS documental** |

Li as **sete partes de mensagem**, considerando canônica a parte 1 retransmitida. Não identifiquei seção faltante ou interrupção não continuada: os corpos estão completos, e os excertos divididos entre partes têm continuação.

O pacote foi identificado por ROOT como 68.835 bytes, SHA-256 `c932a5ca96441b30c552b5d706796e237a70e1cbc688faf23a48c31b750d4840`. **Não calculei esses hashes nem atestei a concatenação do transporte.** Minha decisão refere-se aos textos recebidos e às identidades informadas.

Os pins examinados são:

- **Histórico H:** `1cde2ff7a71bcf7aecb5d030917b577165135d38`.
- **Comparação C:** `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.
- **Protocolo:** `ee2521a5b966bd505cc95bd1c733e09e12f33531`.

O suporte recebido compreende o pedido, os 21 critérios, os dois corpos, o índice dos quatro patches existentes, os holds e gaps literais, C01–C11, a tabela de identidades das 13 fontes de facades, as notas dos 14 deltas únicos e C-current-01–09. Os pareceres históricos são **referências atribuídas**: não li seus arquivos nesta onda nem usei seus hashes como substituto do conteúdo semântico.

## 2. Fundamentação por corpo

### `s1.runtime.llm_turns.l1` — PASS documental

O corpo distingue adequadamente construção do request, preparação sem transporte, execução de um turno e settlement local de ferramentas. C01 sustenta a fronteira de `compile`/`prepare` e a recusa de `generate` sem conclusão terminal. C02–C03 sustentam a diferença entre codecs Effect e ferramentas dinâmicas com validação atribuída ao handler, além da responsabilidade do chamador pela distinção `providerExecuted`. C04 sustenta a chamada sintética de `generateObject` e suas recusas. **Esses contratos não são apresentados como execução de uma Session.** [Pacote: corpo Turns; C01–C04.]

O delta de conclusão do stream está apoiado diretamente por C-current-01: o estado terminal nasce por consumo, reconhece `finish` ou `providerError` e preserva causas compostas somente de interrupção. A seleção do serviço de admissão também aparece no excerto, com fallback explícito. Isso sustenta a observação estática do corpo; não demonstra fairness, release, cancelamento ou conformance em execução. [C-current-01; S1-R-1496.]

A delegação de `GenerationOptions` e `ProviderOptions` ao schema compartilhado é visível em C-current-02. O documento mantém aberta a equivalência desse schema e dos consumidores. As afirmações sobre README e call-sites são atribuídas à documentação, enquanto os transportes e retry têm suporte nas notas e nos excertos correspondentes. Não encontrei promoção desses materiais a prova de billing, memória limitada ou comportamento remoto. [C-current-02–05; S1-R-1450, S1-R-1452, S1-R-1498, S1-R-1500–1510.]

### `s1.runtime.llm_providers.l1` — PASS documental

A tabela de facades continua expressamente histórica e descreve configuração em fonte. A identidade H/C informada para as 13 fontes permite o reúso documental delimitado; o corpo não a transforma em disponibilidade de credenciais, implantação ou roteamento do Core. C11 mantém a distinção entre implementação na camada de modelos e o inventário de rotas documentado historicamente. [Corpo Providers; tabela de identidades; C11.]

Os limites implementacionais estão descritos com precisão suficiente: recusa de overlays e ordem de auth em C05; classes de retry distintas em C06; fallback textual e restrições de posição/modelo em C07–C08; recusa estruturada em C09; dependência do serviço WebSocket em C10. O alcance histórico desses trechos permanece identificado. [C05–C10.]

Os deltas atuais são compatíveis com os ramos recebidos: Bedrock separa uso de motivo terminal e classifica exceções; Gemini registra bloqueio e seu fallback de motivo; Responses converte itens hosted com status `failed`/`incomplete` em resultado de erro. Retry, timeout de inatividade e lifecycle/buffering são descritos como mudanças de fonte. O corpo não promete deadline global, limite de memória do processo, throughput ou sucesso de chamada. [C-current-03–09; S1-R-1461–1467, S1-R-1498, S1-R-1502 e S1-R-1504.]

## 3. Matriz dos 21 critérios por corpo

**Legenda:** PASS significa atendimento no gate documental delimitado. Em CC-2, a contribuição L1 é adequada, mas a obrigação final permanece HOLD.

| Critério | Turns | Providers | Evidência e fundamento |
|---|---|---|---|
| **GO-A1** | PASS | PASS | Turns explica request, preparação, terminal e ferramentas em C01–C04. Providers explica configuração, lowering e recusas em C05–C11. |
| **GO-A2** | PASS | PASS | Reúso cumulativo dos corpos históricos, ledger 92 e quatro patches identificados. Nenhum aceite histórico é tratado como novo voto. |
| **GO-A3** | PASS | PASS | Corpos compactos, referências por assunto e IDs de evidência permitem aprofundamento delimitado. A fronteira com Core e consumidores está indicada. |
| **GO-A4** | PASS | PASS | A comparação separa identidades preservadas dos deltas H→C. Turns mantém ferramentas/helpers no alcance histórico; Providers limita o reúso das facades e helpers. |
| **GO-A5** | PASS | PASS | Autoridade histórica, baseline C, validade registrada e decisão atual são distintos. “Current” está delimitado a C pelo pedido. |
| **GO-A6** | PASS | PASS | Replay, identidades e seleção são apresentados como operações mecânicas; interpretação dos deltas permanece objeto deste julgamento. |
| **GO-A7** | PASS | PASS | Uso dos ledgers e protocolo existentes. Os corpos não introduzem plataforma, store, API ou gate adicional. |
| **QS-1 — Fidelidade** | PASS | PASS | Turns: C01–C04 e C-current-01–05. Providers: C05–C11 e C-current-03–09. Histórico, observação estática, documentação atribuída e lacunas ficam distinguíveis. |
| **QS-2 — Utilidade** | PASS | PASS | Turns permite localizar construção e settlement sem confundir continuação. Providers permite localizar configuração, transporte e recusas sem inferir routing ou disponibilidade. |
| **QS-3 — Simplicidade** | PASS | PASS | Reúso dos preparados com dois patches existentes por corpo; nenhum mecanismo produtivo novo. |
| **QS-4 — Engenharia** | PASS | PASS | Turns preserva contratos de schema e validação. Providers preserva fronteiras de protocolo, auth e transporte. Delegação e responsabilidades do chamador permanecem explícitas. |
| **QS-5 — Evidência** | PASS | PASS | Os excertos sustentam os claims documentais decisivos. Testes declarados, notas e contratos não são relatados como execução bem-sucedida. |
| **QS-6 — Economia** | PASS | PASS | Revisão finita de aplicabilidade, com reúso de evidência e sem nova autoria geral. Tokens/custos não medidos permanecem desconhecidos. |
| **CC-1** | PASS local | PASS local | Pedido reconcilia estes dois objetos: Turns, 24+9+1 ocorrências; Providers, 30+8+1. As contagens são do ledger, não novo censo de S1 nem arquivos únicos. |
| **CC-2** | **HOLD final; contribuição L1 atendida** | **HOLD final; contribuição L1 atendida** | Acesso real, consumidores e fechamento dos níveis necessários não foram demonstrados. Este parecer não aceita L2 ou missão global. |
| **CC-3** | PASS | PASS | Há substância sobre comportamento, contratos, decisões e consequências: compile/terminal/dispatch em Turns; configuração/lowering/retry/recusa em Providers. |
| **CC-7** | PASS | PASS | Turns dispõe sobre DESIGN draft, call-sites históricos, schema delegado e testes. Providers dispõe sobre guia histórico, routing, protocolos e limites. Oito holds e cinco gaps são preservados. |
| **GO-I1** | PASS | PASS | Originais, receitas, referências e pedidos/respostas são preservados como proveniência atribuída. Candidatos e substituições possuem identidades próprias; zero patch novo nesta preparação. |
| **GO-I2** | PASS | PASS | Igualdade de fonte não vira equivalência de composição, adoção ou operação. Intenção dos guias e README permanece separada da implementação observada. |
| **GO-I7** | PASS | PASS | Revisão restrita ao material público recebido, sem operação governada. C07 descreve conteúdo rebaixado a texto de usuário; o documento não lhe concede autoridade executável. |
| **GO-I8** | PASS | PASS | O julgamento considera conteúdo e suporte. Hashes, contagens, estrutura e referências históricas não foram tratados como prova suficiente de comportamento ou aceite global. |

## 4. Achados obrigatórios e limites

**Correções obrigatórias: nenhuma identificada para este gate.** Não há pedido adicional de evidência necessário para decidir a aplicabilidade documental delimitada dos dois corpos. Não acrescento sugestões opcionais como condições de liberação.

Permanecem abertas, com o alcance literal recebido:

- **Turns:** equivalência do schema compartilhado e comportamento dos consumidores; execução de ferramentas; distinção entre draft/call-sites históricos e exports; admissão, conclusão terminal, lifecycle e cancelamento. Os gaps de Core, variantes não exaustivamente inspecionadas e ausência de recibos de execução continuam.
- **Providers:** regressões de admissão, transporte, cancelamento e retry; roteamento atual do Core; conformance dos protocolos e eventos terminais; configuração implantada e disponibilidade remota. A compatibilidade remota e a inspeção não exaustiva de protocolos/multimodal continuam lacunas.

Essas disposições correspondem aos quatro holds e três gaps de Turns e aos quatro holds e dois gaps de Providers transcritos em **“Holds e gaps preservados literalmente”**.

As notas `COMPLETE_STATIC_TEXT_COMPARISON` foram usadas como evidência estática atribuída. Não converti esse rótulo em inspeção exaustiva própria, teste de conformance ou quitação de seus campos `remaining`.

**Este PASS aceita documentalmente os dois corpos identificados, com seus limites.** Não cria binding, admissão nativa, aceite de L2, prova de provider/Session em execução, consumo, manutenção M0/M1/M5, CC-2 completo ou aceite global. Nesta onda não utilizei ferramentas, arquivos, rede, produto, testes, oracle, delegação ou opinião atual do outro juiz.
