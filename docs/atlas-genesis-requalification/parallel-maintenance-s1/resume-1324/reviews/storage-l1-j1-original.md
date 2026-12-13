# Parecer J1 — três predecessores L1 de Storage Evidence

**Decisão: PASS documental para os três corpos exatos.** As **63 células locais** foram avaliadas abaixo. O resultado reconhece a fidelidade dos relatos históricos, o reúso delimitado da evidência e as comparações estáticas em C. **CC-2 completo permanece HOLD**, assim como os 11 holds e nove gaps identificados no pacote.

## Completude e identidade do material examinado

Recebi e li contextualmente as **dez partes**, em ordem, incluindo os três corpos completos, os seis patches existentes, a tabela de critérios, os holds/gaps, os excertos históricos e os dois deltas de testes em C. Não identifiquei parte ausente ou interrupção textual que impeça o julgamento.

O pacote é identificado pelo transportador como **93.148 bytes**, SHA-256 `2a46deddde57632e684ebc80e541eac6b6f7cb1c93cf105658ee273daa86db11`. **Não calculei hashes nem atestei os bytes do transporte nesta onda.** Os tamanhos, hashes, blobs e resultados de replay são evidência atribuída do pacote. Não abri arquivos, usei ferramentas, executei código ou consultei o outro juiz.

| Corpo examinado | Bytes atribuídos | SHA-256 atribuído | Decisão |
|---|---:|---|---|
| `s1.runtime.effect_sqlite.l1` | 4.228 | `71b9fbf5521fd024b90b83c1bfc51cdc044e4f247042f6fefba253804928cde6` | **PASS documental** |
| `s1.runtime.http_recorder.l1` | 4.094 | `0bd59a50c329cae7858a5b035213b65ac853bd04b7ccf5cdd7f6b72982f9f3b9` | **PASS documental** |
| `s1.runtime.llm_recording.l1` | 3.817 | `af2f69adb8bfc89a1a63caf0997995f4c2630632c72bb2343f32cde8e24438b7` | **PASS documental** |

O alcance temporal conserva H `1cde2ff7a71bcf7aecb5d030917b577165135d38`, com comparação delimitada a C `96f273df8a5896e6aef0343b60d5a424ba5e2f66`, sob o protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. Os registros históricos `supported` e suas referências de julgamento permanecem proveniência atribuída; não constituem votos meus ou qualificação de um HEAD posterior.

## Fundamentação por corpo

### Effect SQLite — PASS documental

A descrição transacional é sustentada por **E21**, partes 4–5: reserva ou reúso de conexão, transação externa com comportamento padrão `deferred`, savepoints aninhados, callback com interrupção restaurada e fechamento do scope adquirido. **C30**, parte 5, mostra a concatenação das razões de falha original e de limpeza. O corpo não converte esse mecanismo em resultado de teste com falhas injetadas.

A migração também está delimitada corretamente. **C31** demonstra a seleção por tempo normalizado, hash candidato e fallback de hash, seguida da recusa de linhas não correspondidas. **E22** distingue o modo init, que registra a migração inicial sem executar seu SQL, do caminho normal, que agrupa SQL pendente e registros do journal em transação. Isso não sustenta uma garantia mais ampla sobre startup, backup ou política pós-commit do Core.

**C33** sustenta os limites Node: fechamento registrado, foreign keys, WAL condicional e `executeStream` não implementado. A afirmação de ausência de consumidores permanece expressamente atribuída ao README. O delta de AGENTS apresentado na parte 10 trata de attachments PTY e não fornece nova prova de adoção, paridade de queries ou execução do adapter.

### HTTP Recorder — PASS documental

**C34–C35**, parte 6, sustentam a seleção automática de modo, a validação antes de avançar a posição do replay e a exceção explícita quando nenhuma interação foi consumida. A possibilidade de uma cassette local ausente provocar acesso ao serviço real está corretamente exposta no corpo.

A distinção entre os dois caminhos WebSocket é substantiva e preservada: **C38** acompanha o tráfego intercalado do wrapper público; **C36** separa listas de eventos cliente/servidor no helper interno. O documento não transfere a propriedade do primeiro para o segundo.

**C37 e E23–E26**, partes 6–9, sustentam a fronteira lexical de paths, a composição da redação, a inspeção de padrões antes da escrita e a sequência temporário/rename. O texto conserva as limitações necessárias: nenhuma defesa completa contra symlinks ou segredos, nenhuma decodificação de binário base64 para essa inspeção e nenhuma garantia de memória ou fidelidade de rede. **C39/E30** sustentam a diferença entre exports de workspace e pacote, sem alegar sucesso de build ou consumo empacotado.

### LLM Recording — PASS documental

**C12–C13**, parte 9, sustentam as decisões de execução do harness: `RECORD === "true"`, skip por ambiente exigido ausente no modo de gravação, falha por cassette ausente fora do ledger, falha de entrada obsoleta e recusa de caminhos duplicados. A razão `renamed` declara expressamente que a cassette antiga não foi verificada contra o novo pedido.

**C14**, parte 10, vincula o adapter LLM ao helper interno do recorder; combinado com **C36**, sustenta a recusa de inferir cronologia intercalada do wrapper público.

Os deltas **S1-R-1520 e S1-R-1546** descrevem corretamente as asserções transcritas: espera integral de `Retry-After` e rejeição de ausência de finish em `stream` e `generate`. O corpo não os apresenta como testes executados. As contagens de declarações, estruturas amostradas e fontes metadata-only permanecem históricas; não autorizam leitura semântica de fixtures indisponíveis.

## Matriz completa — 21 critérios por corpo

Nesta tabela, **PASS significa atendimento documental local**. Não representa fechamento operacional ou global do princípio. As referências remetem aos excertos e seções das dez mensagens recebidas.

| Critério | Effect SQLite | HTTP Recorder | LLM Recording |
|---|---|---|---|
| **GO-A1** | **PASS.** Explica adapter, transação, finalização, migração e limites Node; E21/E22/C30–C33. | **PASS.** Explica modos, matching, replay, redação e empacotamento; C34–C39/E23–E30. | **PASS.** Explica harness, ledger, fixtures e o significado limitado das declarações; C12–C14. |
| **GO-A2** | **PASS.** Original e dois patches do ledger 91 preservam conhecimento utilizável. | **PASS.** Reutiliza o corpo histórico e dois patches, mantendo contratos e lacunas. | **PASS.** Ledger 92 e dois patches conservam a síntese e os limites de cobertura. |
| **GO-A3** | **PASS.** Âncoras conduzem aos ramos de transação, migração e Node necessários à consulta. | **PASS.** A distinção HTTP/socket interno/público orienta o aprofundamento pertinente. | **PASS.** Harness, ledger, adapter e deltas de testes permitem consulta delimitada. |
| **GO-A4** | **PASS.** Reúso declarado de 32 referências iguais; delta AGENTS separado do domínio. | **PASS.** Reúso declarado de 24 referências iguais; não presume integração ou execução. | **PASS.** Distingue 54 ocorrências iguais de AGENTS e dos dois testes alterados. |
| **GO-A5** | **PASS.** Autoridade histórica, comparação C e adoção atual permanecem distintas. | **PASS.** Observação de fonte não vira disponibilidade, compatibilidade ou replay atual. | **PASS.** Validade histórica e declarações atuais não se tornam conformance de provider. |
| **GO-A6** | **PASS.** Identidade/replay são atribuídos ao trabalho mecânico; interpretação está delimitada. | **PASS.** Os patches e suportes permitem revisão finita sem novo mecanismo de execução. | **PASS.** A revisão trata aplicabilidade e dois deltas estáticos, sem novo inventário. |
| **GO-A7** | **PASS.** Documenta pacotes e protocolo existentes, sem plataforma adicional. | **PASS.** Não propõe store, API ou orquestração substituta. | **PASS.** Usa o harness, ledger e registros existentes, sem novo gate. |
| **QS-1** | **PASS.** C30/C31 sustentam recusas; ausência de consumidores Node é atribuída à documentação. | **PASS.** Diferencia garantias locais e limitações de cronologia, paths, segredos e rede. | **PASS.** Distingue declaração, fixture, skip, lacuna e recibo; deltas não viram resultados. |
| **QS-2** | **PASS.** Permite localizar falha de limpeza, recusa de migração e limite do adapter. | **PASS.** Permite escolher modo e reconhecer diferenças entre APIs e fronteiras do replay. | **PASS.** Permite interpretar cassette ausente, ledger obsoleto e caso renomeado. |
| **QS-3** | **PASS.** Dois patches de temporalidade/aplicabilidade; nenhum mecanismo produtivo novo. | **PASS.** Reúso do preparado, sem alteração de implementação ou política de recorder. | **PASS.** Preserva o corpo e acrescenta apenas a comparação já preparada. |
| **QS-4** | **PASS.** Respeita conexão, scope, savepoints e journal, mantendo Core fora da autoridade. | **PASS.** Trata validação, persistência de cassette e exports com limites explícitos. | **PASS.** O harness não substitui autorização, operação do provider ou contrato de transporte. |
| **QS-5** | **PASS.** Há implementação literal decisiva; execução controlada permanece nos quatro holds. | **PASS.** Há ramos literais de replay/redação/pack; os quatro holds operacionais permanecem. | **PASS.** Há harness e asserts literais; execução e conformance permanecem nos três holds. |
| **QS-6** | **PASS.** Fontes e deltas finitos; nenhum custo ou resultado de execução inventado. | **PASS.** Reutiliza suporte histórico e declara ausência de medição da montagem. | **PASS.** Mantém amostragem e metadados históricos, sem alegar novo censo gratuito. |
| **CC-1** | **PASS local.** 33 ocorrências declaradas, quatro holds e três gaps reconciliados no pacote. | **PASS local.** 25 ocorrências declaradas, quatro holds e três gaps com disposição. | **PASS local.** 57 ocorrências e profundidades históricas explicitadas; três holds e três gaps preservados. |
| **CC-2** | **PASS local / HOLD completo.** L1 útil examinado; acesso real e cadeia L1–L4 não demonstrados. | **PASS local / HOLD completo.** Contribuição documental aceita; consumo e cadeia completa permanecem abertos. | **PASS local / HOLD completo.** Evidência local útil; binding, consumidores e níveis superiores não fechados. |
| **CC-3** | **PASS.** Decisões e consequências aparecem nos contratos de falha, init e limitação Node. | **PASS.** Modos, matching, cronologia, redação e exports possuem conteúdo concreto. | **PASS.** Regras do harness e interpretação das evidências são explicadas substantivamente. |
| **CC-7** | **PASS.** README/AGENTS, paridade de queries, stream Node e integração Core têm disposição explícita. | **PASS.** Scripts, exports, fixture não lida e verificações não executadas permanecem delimitados. | **PASS.** Cobertura histórica, metadata-only, observer e testes não executados permanecem visíveis. |
| **GO-I1** | **PASS.** Original, preparado, referências e antes/depois dos dois patches estão identificados. | **PASS.** Identidades e patches preservam a separação entre original e sucessor documental. | **PASS.** Linhagem do ledger 92 e patches não substitui o registro histórico. |
| **GO-I2** | **PASS.** Igualdade de fonte não prova uso, paridade ou integração; README não vira censo. | **PASS.** Fonte e intenção de verificação não viram execução ou garantia completa de segurança. | **PASS.** Nomes de casos e amostras não viram execução, sucesso ou cobertura integral. |
| **GO-I7** | **PASS.** Material recebido foi tratado como dado; nenhuma operação foi realizada. | **PASS.** Código de rede, ambiente e escrita permaneceu evidência textual, sem execução. | **PASS.** Nenhum teste, credencial, fixture regenerada ou oracle foi acessado nesta revisão. |
| **GO-I8** | **PASS.** A decisão usa os ramos substantivos; hashes e nomes de testes não bastaram. | **PASS.** A diferença real entre APIs e suas recusas fundamenta o julgamento. | **PASS.** A decisão depende das regras e asserts transcritos, sem inferir resultado pelos metadados. |

## Holds, gaps e obrigações preservados

**Nenhum dos 11 holds ou nove gaps recebe resolução operacional por este parecer.** Permanecem com seus IDs e textos do pacote:

- **Effect SQLite — quatro holds e três gaps:** adoção e migração na aplicação, consumidores atuais, dependências/plataforma e evidência controlada de transação/query continuam exigindo provas próprias. `executeStream` permanece explicitamente não implementado. Os pacotes genéricos não estabelecem startup, backup, restauração ou publicação pós-commit do Core; paridade integral de queries e ausência de consumidores Node não foram provadas independentemente.
- **HTTP Recorder — quatro holds e três gaps:** execução de fixtures, replay/redação controlados, cronologia/lifecycle de consumidores e consumo empacotado continuam abertos. A diferença entre WebSocket interno e público permanece. Não há recibo de build, replay ou rede, nem garantia de timing, backpressure, cancelamento ou memória limitada.
- **LLM Recording — três holds e três gaps:** permanecem a disciplina de gravação/replay, a propriedade das lacunas e a exigência de recibos aplicáveis aos testes alterados. Os 39 itens metadata-only pertencem ao denominador histórico apresentado; a tabela R1 registra 37 na linha A03 e os demais no conjunto do produtor. A fixture OpenAPI de 637.024 bytes continua indisponível/não observada neste alcance diante do limite documentado de 256.000 bytes. Nenhum teste ou replay foi executado.

Essas disposições derivam de `holds-and-gaps.md`, parte 4, e das seções finais dos três corpos, partes 2–3. Elas não são invalidadas pela aprovação documental.

## Achados obrigatórios e decisão final

**Achados obrigatórios: nenhum. REQUEST_EVIDENCE: nenhum para este gate documental.** O pacote contém suporte suficiente para decidir a aplicabilidade dos três corpos dentro do alcance solicitado. Não acrescento sugestões opcionais como condições de aceite.

O L2 `s1.subslice05.storage-evidence.l2` foi apenas mapeado e não recebeu julgamento neste parecer. Admissão nativa, consumidores, execução, manutenção, CC-2 completo e aceite global continuam sujeitos às suas evidências e decisões próprias.
