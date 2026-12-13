# J1 — parecer independente da onda Core

**Decisão: PASS documental para os três artefatos**, limitado à fidelidade dos corpos históricos preservados e às observações delimitadas sobre a baseline atual. Não identifiquei defeito obrigatório concreto nos candidatos.

Este parecer é novo e independente. Os pareceres históricos incluídos no pacote constituem evidência atribuída aos seus autores, bytes e escopo; não são avaliações minhas nem autorizam transportar suas conclusões para a implementação atual. **CC-2 permanece HOLD quanto à obrigação final de produzir, persistir e demonstrar o acesso real aos níveis L1–L4.** Os demais limites operacionais e as obrigações finais também permanecem abertos.

## 1. Material efetivamente lido e identidade

Li integralmente os bytes dos dois arquivos autorizados, sem abrir outros arquivos, editar, delegar ou executar produto, testes, CI ou generators:

| Arquivo | Bytes lidos | SHA-256 calculado nesta avaliação |
|---|---:|---|
| [review-packet.md](sandbox:/workspace/scratch/1324cbe454b9/g1-s1-recovery/public/s1/core-next/review-packet.md) | 143.415 | `231846e57f589687809821048eaa56778b251b55476b8efc5bf29dd369f82532` |
| [verification.json](sandbox:/workspace/scratch/1324cbe454b9/g1-s1-recovery/verification.json) | 42.021 | `ea3ae4dea8f1cf0a3077918a6f9ec9eebb228b9b126ed29f4d5221870177ee41` |

Extraí os corpos diretamente dos delimitadores do pacote, sem normalização, e calculei também suas identidades:

| Artefato | Bytes | SHA-256 calculado | Decisão |
|---|---:|---|---|
| `s1.core.session-admission` | 6.010 | `6105aa67108e80f7091ee71839ef6cb2f5dff024097f6deb8a2c0f04cb69cc6d` | **PASS documental** |
| `s1.core.session-execution` | 5.963 | `7aa097d4de37d20d1361b9566ebddd0b3e1b124b5c539653c944e7b7dbf478c2` | **PASS documental** |
| `s1.core.persistence` | 7.530 | `d16d4ac4136a9b64a1d42a340954cdf772c97c39a533800ee73527a7b9ae9e8d` | **PASS documental** |

Esses resultados coincidem com as identidades declaradas. A reprodução dos 19 patches e a verificação dos arquivos de origem são resultados **reportados por `verification.json`**, não procedimentos que refiz. Não recalcularei identidade de fontes que não li.

Pins do parecer: protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`; fonte C `96f273df8a5896e6aef0343b60d5a424ba5e2f66`; runtime R declarado `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`, sem vinculação operacional verificada aqui.

## 2. Fundamentação por artefato

### Session admission — PASS documental

O corpo explica identidade de Session, precedência da identidade existente, admissão durável, equivalência de retry, promoção e distinção entre inbox e história visível. As afirmações anteriores permanecem sob **“Observed historical implementation”**, com revisão, blobs e âncoras históricas. A distinção entre recibo de admissão e execução concluída é explícita.

As observações atuais são proporcionais ao material fornecido. O diff de `session/input.ts` demonstra opções de commit e chamadas de recuperação nos caminhos de admissão/reconciliação. SQL distingue `wake_requested` do contrato replayable; projector e message updater sustentam as mudanças mencionadas em revert/context epoch, busca de shell e proveniência de uso. O candidato não transforma essas mudanças em prova de migração, concorrência ou entrega de wake.

A comparação incompleta da fachada permanece visível: o corpo não certifica novamente criação, hooks ou retry atuais a partir das notas direcionadas. Isso atende à finalidade documental sem fingir requalificação operacional. **Localização:** corpo admission, “Bounded current-baseline observations”; notas S4-N-060; diffs de input, SQL, projector, message updater, event e database.

### Session execution — PASS documental

O corpo preserva uma descrição histórica útil das portas, coordenação por Session, cancelamento do iniciador, promoção steer/queue, provider/host, settlement e interrupção. Também distingue coordenação em memória, replay owner e ownership distribuído.

Os deltas atuais estão sustentados: o diff da interface adiciona `MissingSessionError` e opções explícitas; `execution/local.ts` torna-se re-export de compatibilidade; o coordenador adiciona `discardPending`, preserva o wake registrado por padrão e passa a aguardar o owner efetivo na operação exclusiva. O tratamento de interrupção anterior ao início do trabalho aparece no ramo de resultado do owner.

A nota direcionada do runner e os trechos atuais justificam registrar mudanças de composição de contexto, recuperação e host. O corpo expressamente impede promover suas antigas afirmações de provider, settlement e efeitos externos a comportamento atual certificado. **Localização:** corpo execution, “Bounded current-baseline observations”; S4-N-063; diffs de execution/local/coordinator; trechos atuais do runner.

### Persistence — PASS documental

O corpo distingue comportamento histórico e mudanças atuais mesmo mantendo uma seção comum de implementação. A alteração da identidade de armazenamento para o caminho canônico aberto está demonstrada no diff de Database. A migração atual reúne classificação, validação e batch em transação imediata, delega backup/recuperação e separa finalização posterior ao commit; o candidato não atribui ao presente a antiga poda inline ou as antigas transações por migração.

O diff de Event demonstra nova composição transacional, notificações pendentes, ordenação delegada, mudanças de replay e paginação durável. A declaração limitada sobre registro de projectors por tipo encontra suporte no `Map<string, Projector[]>`, no TODO preservado e no registro por `definition.type`; isso não prova compatibilidade arbitrária entre versões.

Store, history e manifest sustentam as observações sobre scope, charge/deviation, metadados de ferramentas ocultas, retenção estimada e novas definições. O corpo mantém separados limite estimado e memória medida, registro e emissão, seals e autenticação. **Localização:** corpo persistence e diffs de event, database, migration, store, history, README e durable manifest.

## 3. Matriz dos 21 critérios

**P = PASS quanto ao conteúdo e à disposição exigíveis neste gate documental.** Não significa aceite integral da missão. **HF = HOLD da obrigação final**, sem defeito obrigatório no corpo L1. A coluna de evidência identifica o fundamento local; não substitui a verificação posterior do uso real.

| Critério | Admission | Execution | Persistence | Evidência e limite da conclusão |
|---|---|---|---|---|
| **GO-A1** | P | P | P | Conteúdo explica propósito, comportamento, contratos e consequências: admissão/promoção; execução/cancelamento; persistência/migração. |
| **GO-A2** | P | P | P | Corpos preservados, sucessores identificados e conhecimento histórico reutilizado com limites explícitos. |
| **GO-A3** | P | P | P | Need declarado, seções e âncoras permitem aprofundamento local. Caminho real de consulta e prescrição por skills não foram certificados. |
| **GO-A4** | P | P | P | Revisões e blobs acompanham conhecimento; mudanças relevantes recebem deltas e holds, sem presumir equivalência do código movido. |
| **GO-A5** | P | P | P | Histórico, baseline atual, autoridade e ausência de runtime binding estão separados nos cabeçalhos e limites. |
| **GO-A6** | P | P | P | Reconciliação mecânica distinta de julgamento; identidades verificáveis e interpretação delimitada. |
| **GO-A7** | P | P | P | Documentos e registros pertencem ao Atlas existente; os corpos não introduzem plataforma paralela. |
| **QS-1** | P | P | P | Afirmações históricas identificadas; observações atuais confrontadas com diffs; lacunas atribuídas e explícitas. |
| **QS-2** | P | P | P | Consumidor distingue recibo de resultado, interrupção de descarte e commit de notificação/recuperação. |
| **QS-3** | P | P | P | Correções e qualificações respondem a mudanças concretas; sem mecanismo documental adicional desnecessário. |
| **QS-4** | P | P | P | Fronteiras de serviço, delegação, transação, dados gerados e manutenção tratados sem inventar garantias. |
| **QS-5** | P | P | P | Evidência estática adequada às alegações locais. Uso real, fixtures controladas e runtime permanecem sem aceite. |
| **QS-6** | P | P | P | União finita de fontes, comparação direcionada declarada e ausência de execução reportada honestamente. |
| **CC-1** | P | P | P | População local, needs, fontes, corpos e lacunas reconciliados no pacote; os 555 paths históricos não recebem novo aceite. |
| **CC-2** | HF | HF | HF | Pacote entrega L1; não demonstra todos os níveis L1–L4 nem seu acesso pelo caminho real. Obrigação final preservada. |
| **CC-3** | P | P | P | Há explicação substantiva de contratos, consequências e manutenção; não apenas títulos. |
| **CC-7** | P | P | P | Spec histórica, compatibilidade, geração/migração e obrigações anteriores têm disposição local. Skills e entrega superior continuam fora do aceite. |
| **GO-I1** | P | P | P | Novas identidades ligadas aos históricos; registros de preservação e pareceres originais atribuídos, sem apropriação de autoridade. |
| **GO-I2** | P | P | P | Spec e execução permanecem distintas; TODO/checkbox não vira feature census; hash não é prova semântica. |
| **GO-I7** | P | P | P | Portas e fronteiras descritas; nenhum acesso reservado ou transformação de texto importado em instrução executável. |
| **GO-I8** | P | P | P | Aceite fundamentado no significado dos corpos e deltas, sem converter integridade mecânica em suficiência global. |

## 4. Achados obrigatórios e evidência ainda necessária

**Achados obrigatórios para corrigir estes três corpos: nenhum.** Não emito `FIX-FIRST` nem `REQUEST_EVIDENCE` para este gate.

Os seguintes pedidos continuam vinculados aos holds existentes, caso uma próxima etapa pretenda fechá-los:

- **Admission:** ramos atuais decisivos da fachada e callers para identidade, hooks, retry e recuperação; evidência controlada de transação, migração e entrega de wake. Os trechos direcionados atuais não bastam para declarar o contrato inteiro requalificado.
- **Execution:** implementação delegada de host/session-execution e composição pertinente do runner; fixtures/receipts de wake, exclusividade, cancelamento e interrupção; evidência de rotas e efeitos externos quando essas propriedades forem reivindicadas.
- **Persistence:** contratos delegados de MigrationBackup, EventOrder e leitura durável; compatibilidade de projectors/eventos; evidência autorizada de restauração, locking, falhas e invariantes dos consumidores/cache para as respectivas alegações operacionais.

Essas pendências **não são sugestões opcionais nem novos bloqueios do gate documental**: conservam a obrigação de provar as propriedades quando forem solicitadas.

O contrato histórico também mantém AC-01, AC-02 e AC-03. O pacote identifica esses ACs, mas não transcreve suas definições operacionais; não lhes atribuo PASS. Permanecem igualmente abertas a população final exigida, a closure dos predecessores, os conjuntos esperados de manutenção, consumidores, publicação e conclusão global.

## 5. Sugestões opcionais

- Acrescentar âncoras atuais próximas às observações delimitadas facilitaria a consulta fora do pacote completo.
- Uniformizar em persistence a separação visual entre histórico e atual reduziria o esforço de leitura.

Nenhuma dessas sugestões é condição para os três **PASS documentais** acima.
