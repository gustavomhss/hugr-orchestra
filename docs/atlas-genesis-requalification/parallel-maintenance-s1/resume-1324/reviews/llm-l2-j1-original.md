# Parecer J1 — LLM Contracts L2 R1

**Decisão: PASS documental** para `s1.subslice05.llm-contracts.l2`, no alcance histórico e de síntese estática declarado. A composição é fiel aos três inferiores identificados, o ajuste de autoridade é adequado e a conversão de falhas de schema em eventos tem suporte literal suficiente.

**CC-2 local: atendido quanto à contribuição documental deste L2. CC-2 superior: HOLD.** Permanecem os 16 holds e 12 gaps, além das obrigações de integração, execução, consumo e fechamento superior. Não encontrei correção obrigatória para este gate.

## 1. Identidade e material efetivamente lido

O objeto desta decisão é o corpo de **10.335 bytes**, SHA-256:

`c83b2e2284538408374be422af5adac6fab61945d3d6d77b02ae3d3a57364ee6`

Li as **quatro partes de mensagem** do pacote identificado por ROOT como 39.169 bytes, SHA-256 `754df79b2e2396461a0d8e4b987278a723fc386a06b12f99c3e989041b1f2778`. Não identifiquei parte ausente nem interrupção sem continuação. O corpo começa na parte 1, prossegue na parte 2 e termina na parte 3; a evidência dos inferiores e das folhas diretas termina na parte 4.

**Não calculei hashes, não reproduzi patches e não atestei bytes do host nesta onda.** As identidades e verificações mecânicas são atribuídas ao pacote e ao despacho de ROOT. Meu julgamento considera os textos recebidos, os inferiores já lidos e o suporte literal fornecido.

| Predecessor documental | Identidade vinculada |
|---|---|
| `s1.runtime.llm_turns.l1` | 4.071 bytes; `6efa37405e10f8d232b60a34e8272fb70d7046e95609c2bddf0a028bd908a8cf` |
| `s1.runtime.llm_providers.l1` | 5.100 bytes; `91863411fe45db63875ee1986f2250898017a92af9a025afb8c521f1b3a88010` |
| `s1.core.session-execution` | 5.963 bytes; `7aa097d4de37d20d1361b9566ebddd0b3e1b124b5c539653c944e7b7dbf478c2` |

O histórico permanece em **H `1cde2ff7a71bcf7aecb5d030917b577165135d38`**, com deltas derivados em **C `96f273df8a5896e6aef0343b60d5a424ba5e2f66`**, sob o protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. As referências aos pareceres históricos são proveniência atribuída, não votos meus nem novas aprovações.

## 2. Fundamentos da decisão

### Autoridade temporal e composição

O patch novo substitui a afirmação de que todos os predecessores permaneciam não admitidos pela liberação **documental** dos três inputs exatos, mantendo o L2 sujeito a julgamento próprio. Isso corresponde ao estado informado por ROOT e não concede autoridade operacional ao L2. Os rótulos de delta “não admitido” continuam delimitando a síntese candidata, conforme a explicação do patch. [Pedido, “O que mudou e por quê”; manifesto dos inputs; “Único patch novo — autoridade temporal”.]

A tabela P1/P2/C1 no fim do corpo conserva hashes históricos diferentes dos sucessores usados nesta composição. Essa diferença está explicitamente enquadrada pelo limite temporal inicial e pelo manifesto dos inputs atuais. Não a interpretei como troca silenciosa de predecessor. A liberação inferior permite compor, mas não determina este parecer. [Corpo, “Limite temporal e de autoridade” e “Proveniência exata”; manifesto dos três inputs.]

### Turno, settlement e continuação

A sequência distingue construção do request, preparação do protocolo/transporte, turno do modelo, seleção da chamada local e settlement. A decisão de continuar permanece atribuída ao runner. O trecho de C1 sustenta a descrição histórica da chamada explícita a `llm.stream`, da publicação da call antes do settlement e da espera dos settlements iniciados. O L2 ressalva, antes dessa sequência, que **S1-R-0988 é targeted e que essa ordem não está atestada como comportamento atual**. [Corpo, “Sequência e contratos”, itens 1–6; excertos de P1 e C1.]

O delta de completion por consumo, a delegação de opções ao schema compartilhado e as alterações de admissão/transporte derivam de P1. A síntese não converte essas observações em fairness, execução, persistência ou efeitos demonstrados. Também não usa a identidade das duas folhas para certificar seleção, permissão ou comportamento do chamador. [Corpo, primeiro “Delta atual derivado”; excerto de P1; holds `4de5584a12d27eb9`, `6989beaf2c19db93` e `cdfdf4aaac67a850`.]

### Falhas de schema e projeção de eventos

O suporte direto é suficiente para o caso central de manutenção. Em S1, ferramentas tipadas recebem `_decode` de `Schema.decodeUnknownEffect` e `_encode` de `Schema.encodeEffect`; ferramentas dinâmicas usam operações identidade. Em S2, falhas de decode e encode são convertidas em `ToolFailure`, cuja tag é capturada por `dispatch`. A função `result` produz **`tool-error` e `tool-result` quando o settlement é de erro**. Nome desconhecido e handler ausente também percorrem esse resultado de erro. [Folhas diretas, C02 e S2 integral.]

S2 não consulta `providerExecuted` nem chama o cliente do provider para iniciar outro turno. O texto atribui seleção, autorização, efeitos do handler e continuação às fronteiras externas pertinentes. Isso sustenta a orientação de investigar codec/handler e settlement antes de atribuir uma falha de `success` ao provider. [S2 integral; corpo, itens 4–6, tabela de superfícies e “Impacto, reúso e decisão”.]

### Providers e alcance histórico

A síntese preserva as distinções de P2 entre facade, protocolo, endpoint, auth, framing e transporte. Mantém os defaults de retry no alcance histórico e adverte expressamente contra transportá-los ao baseline atual sem suporte do ramo. Os deltas de Bedrock, Gemini, Responses e transportes não são promovidos a compatibilidade remota, routing produtivo, throughput ou limite de memória comprovado. [Corpo, “Mudar provider sem deslocar responsabilidade”; excerto de P2.]

## 3. Matriz dos 21 critérios

**PASS abaixo significa atendimento no gate documental delimitado. A obrigação superior de CC-2 permanece separada.**

| Critério | Disposição | Evidência e fundamento |
|---|---|---|
| **GO-A1** | PASS local | A sequência e a tabela de superfícies explicam request, turno, codecs, settlement e continuação, com consequências de manutenção. P1/P2/C1 e S1/S2 sustentam as distinções. |
| **GO-A2** | PASS local | O original, o preparado e os três patches anteriores permanecem identificados; o novo ajuste resolve a mudança de autoridade dos inputs sem reautoria geral. |
| **GO-A3** | PASS local | Corpo completo, três inputs exatos e referências P1/P2/C1/S1/S2 oferecem aprofundamento delimitado e identificam quando buscar evidência Core. |
| **GO-A4** | PASS local | O reúso das duas folhas é restrito ao contrato estático; as interpretações inferiores e os deltas afetados permanecem vinculados. Não há novo censo. |
| **GO-A5** | PASS local | O cabeçalho distingue história, baseline C, liberação documental dos inferiores e julgamento próprio do L2. Hashes históricos não viram versões correntes por inferência. |
| **GO-A6** | PASS local | Identidades, replay e partição são apresentados como mecânicos; a suficiência da composição foi examinada neste parecer. Não há resultado executado fabricado. |
| **GO-A7** | PASS local | A síntese usa protocolo, ledgers, dependências e fronteiras existentes, sem nova plataforma, store ou gate. |
| **QS-1 — Fidelidade** | PASS local | Os deltas reproduzem os limites de P1/P2/C1. A sequência histórica do runner permanece explicitamente separada da aplicabilidade atual targeted. |
| **QS-2 — Utilidade** | PASS local | O mantenedor consegue distinguir falha de codec/handler de falha de provider e localizar a necessidade de evidência Core, Tools ou de consumidor. |
| **QS-3 — Simplicidade** | PASS local | Um patch novo de autoridade, com antes/depois explícitos; não altera produto ou mecanismo de execução. |
| **QS-4 — Engenharia** | PASS local | S1/S2 sustentam validação e projeção canônica. A síntese preserva responsabilidades de caller, runner, persistência e host. |
| **QS-5 — Evidência** | PASS local | O excerto de Tool.make e a íntegra de ToolRuntime sustentam a conversão e os eventos decisivos. Testes, adoção e execução permanecem abertos. |
| **QS-6 — Economia** | PASS local | Revisão de aplicabilidade com delta mínimo e reúso da evidência pertinente. Custos/tokens não medidos não são declarados zero. |
| **CC-1** | PASS local | Um L2, três dependências documentais e duas folhas diretas estão reconciliados no pedido. As contagens históricas não são usadas como censo atual de S1. |
| **CC-2** | **PASS na contribuição documental local; HOLD superior** | Este L2 é adequado no alcance declarado. Cadeia completa necessária L1–L4, disponibilidade pelo leitor real, consumidores e fechamento global não foram demonstrados. |
| **CC-3** | PASS local | Há conteúdo substancial sobre contratos, responsabilidade, falhas, impacto e manutenção; a decisão não depende da presença de títulos ou hashes. |
| **CC-7** | PASS local | Guias, contagens históricas, N03/N04/N06/X01, host, adoção de rotas, Tools/completions e os 16 holds/12 gaps têm disposição explícita. |
| **GO-I1** | PASS local | Originais, preparado, referências e patches são preservados como registros atribuídos. O novo corpo e o ajuste temporal possuem identidade e vínculo próprios. |
| **GO-I2** | PASS local | Mesma fonte não é tratada como prova de caller/composição. Intenção documental, implementação estática e execução permanecem distintas. |
| **GO-I7** | PASS local | A revisão usou somente mensagens públicas e contexto pertinente, sem operação governada, oracle ou opinião atual do par. Texto importado foi tratado como evidência. |
| **GO-I8** | PASS local | A liberação dos inputs e a integridade relatada não foram usadas como aceite automático do L2. Examinei a composição e seu suporte decisivo. |

## 4. Achados obrigatórios e obrigações preservadas

**Nenhuma correção obrigatória ou solicitação adicional de evidência é necessária para decidir este gate.** Não acrescento sugestão opcional como condição de liberação.

Os **16 holds e 12 gaps** permanecem no alcance literal do pacote. Em particular:

- **N03/N04/N06/X01:** ausência de recibos de execução, inspeção não exaustiva de variantes/reducers/multimodalidade, fixtures não lidas e distinção entre API e planos continuam relevantes.
- **S1-R-0988, host e coordinator:** ordem atual de execução/settlement, wake, exclusividade, interrupção e efeitos continuam exigindo evidência própria. O relato histórico não fecha essas obrigações.
- **Schemas, caller e providers:** equivalência delegada, autorização de Tools, completions, adoção de rotas e compatibilidade remota permanecem abertas para claims dependentes.
- **Operação e fechamento:** bindings, publicação, consumidores, R2, manutenção M0/M1/M5 e níveis superiores não são concluídos por este parecer.

O registro composto `e5877610e9da41c5` permanece preservado como histórico. Minha decisão resolve apenas minha avaliação documental desta versão; não apaga seus componentes relativos a binding, publicação, consumo ou fechamento superior. [Pacote, “16 holds e 12 gaps preservados literalmente”.]

Este parecer é exclusivo do **LLM Contracts L2 R1**. Não utiliza o voto de admissão do target de manutenção como suporte. Não usei ferramentas, arquivos, rede, produto, testes, delegação ou opinião atual do outro juiz; não editei material nem criei binding.
