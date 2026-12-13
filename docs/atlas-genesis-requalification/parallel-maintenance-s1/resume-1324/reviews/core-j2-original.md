# Parecer independente J2 — primeira onda Core

**Decisão: PASS documental para os três artefatos**, exclusivamente como corpos L1 históricos com deltas atuais delimitados. Não encontrei defeito obrigatório concreto que impeça esse aceite local. **Os holds de aplicação atual, runtime, consumidores, camadas superiores e conclusão global permanecem abertos.**

Este parecer pertence à execução `/root/resume_j2`. Os pareceres históricos incluídos no pacote são evidência atribuída, vinculada aos respectivos bytes e escopos; não são minhas avaliações anteriores nem substituem este julgamento.

## 1. Material efetivamente lido e identidade

Li integralmente o conteúdo do pacote canônico, incluindo os três corpos, critérios, contrato histórico, pareceres atribuídos, trechos atuais e os 15 diffs completos apresentados. Li os bytes completos do recibo e examinei seus campos pertinentes à recuperação e às identidades.

| Arquivo autorizado | Bytes lidos | SHA-256 efetivamente calculado |
|---|---:|---|
| [review-packet.md](sandbox:/workspace/scratch/1324cbe454b9/g1-s1-recovery/public/s1/core-next/review-packet.md) | 143.415 | `231846e57f589687809821048eaa56778b251b55476b8efc5bf29dd369f82532` |
| [verification.json](sandbox:/workspace/scratch/1324cbe454b9/g1-s1-recovery/verification.json) | 42.021 | `ea3ae4dea8f1cf0a3077918a6f9ec9eebb228b9b126ed29f4d5221870177ee41` |

O hash do pacote confere com a identidade recebida. Também calculei os hashes dos corpos incorporados, delimitados por seus marcadores:

| Artefato | Bytes | SHA-256 calculado | Decisão |
|---|---:|---|---|
| `s1.core.session-admission` | 6.010 | `6105aa67108e80f7091ee71839ef6cb2f5dff024097f6deb8a2c0f04cb69cc6d` | **PASS documental** |
| `s1.core.session-execution` | 5.963 | `7aa097d4de37d20d1361b9566ebddd0b3e1b124b5c539653c944e7b7dbf478c2` | **PASS documental** |
| `s1.core.persistence` | 7.530 | `d16d4ac4136a9b64a1d42a340954cdf772c97c39a533800ee73527a7b9ae9e8d` | **PASS documental** |

O recibo informa reprodução exata pelos patches e ausência de identidades divergentes; essas verificações mais amplas são **resultados atribuídos ao recibo**, não verificações minhas dos arquivos originais.

Mantive as identidades declaradas: fonte **C** `96f273df8a5896e6aef0343b60d5a424ba5e2f66`, runtime **R** `34da8aa2aa2685324894aa3f8c52cfcf6d525b12` e protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. O `source_commit` do recibo identifica a recuperação e não substitui C ou R. Não li outros arquivos, não editei, não executei produto/testes e não consultei oracle ou parecer da dupla atual.

## 2. Fundamentação por artefato

### Session admission — PASS documental

O corpo explica identidade existente, admissão durável anterior ao wake, equivalência de retry, reconciliação histórica e diferença entre entrada admitida e mensagem visível. Esses detalhes permitem interpretar um recibo sem confundi-lo com conclusão de turno ou efeito externo exatamente uma vez.

**Localização:** corpo `s1.core.session-admission`, seções “Observed historical implementation”, “Historical normative intent and limits” e “Bounded current-baseline observations”; registros históricos próprios desse corpo em “Historical reviews”.

Os deltas novos têm suporte literal: `session/input.ts` acrescenta opções de commit e chamadas de recuperação na admissão/reconciliação; `session/sql.ts` acrescenta `wake_requested` e índice; `session/projector.ts` altera limites de revert, chama o rebase de contexto e modifica a seleção da shell; `session/message-updater.ts` conserva proveniência opcional de uso e reconhece falha de compaction. O texto não transforma essas mudanças em garantia de migração, replay ou entrega de wake.

A comparação incompleta da fachada está claramente identificada. Não encontrei promoção indevida das alegações históricas de criação, hooks ou retry a comportamento atual integralmente requalificado.

### Session execution — PASS documental

O corpo oferece um fluxo útil: coordenação por Session, propriedade de cancelamento, wake coalescido, exclusividade, promoção de inputs, escolha de stream, publicação e settlement, continuação e interrupção. Identifica também os limites da coordenação local e dos hosts delegados.

**Localização:** corpo `s1.core.session-execution`; diffs de `session/execution.ts`, `session/execution/local.ts` e `session/run-coordinator.ts`; trechos selecionados de `session/runner/llm.ts`.

Os deltas declarados são verificáveis: o erro tipado está na assinatura de `resume`; o arquivo local torna-se reexport de `../../host/session-execution`; `discardPending` passa a ser opção explícita; a operação exclusiva espera sua fiber proprietária e trata a ausência de resultado quando interrompida antes do trabalho começar.

O documento preserva a distinção decisiva: o import compatível não prova continuidade da implementação histórica. Tampouco usa os trechos de composição do runner para certificar todos os caminhos atuais de provider, settlement ou efeitos.

### Persistence — PASS documental

O corpo distingue banco, migração, evento durável, projeção, replay, notificação e seals. Explica consequências relevantes da ordem histórica de replay, sem convertê-las em cenários executados.

**Localização:** corpo `s1.core.persistence`; diffs de `database/database.ts`, `database/migration.ts`, `event.ts`, `session/store.ts`, `session/history.ts`, README e manifest.

A nova identidade do banco deriva do caminho principal aberto e canonicalizado; a migração reúne classificação, validação e lote em transação imediata e delega captura/recuperação. O texto evita transportar a antiga poda inline ou as antigas transações por migração para a implementação atual.

Os deltas de eventos sustentam as mudanças descritas de composição, notificações e leitura paginada. O próprio diff conserva o TODO de versão dos projectors e a chave `definition.type`; isso apoia a observação documental estreita, sem demonstrar compatibilidade de replay. Store e history sustentam os novos metadados, controle serializado de uso e janelas incrementais. O corpo qualifica corretamente a retenção como estimada e mantém memória real, invariantes dos callers e entrega de eventos em aberto.

## 3. Matriz dos 21 critérios

**Legenda:** A = admission; E = execution; P = persistence. **PASS local** significa suficiência para as afirmações e o escopo documental L1 deste pacote. Não representa quitação integral do critério na campanha. **HOLD superior** registra uma obrigação preservada que este gate não demonstra.

| Critério | A | E | P | Evidência e limite |
|---|---|---|---|---|
| **GO-A1** | PASS local | PASS local | PASS local | Corpos explicam contratos, comportamento, consequências e limites concretos. |
| **GO-A2** | PASS local | PASS local | PASS local | Identidades históricas/preparadas, deltas e recibo preservam conhecimento cumulativo. |
| **GO-A3** | PASS local | PASS local | PASS local | Corpos concisos, âncoras e índice de fontes orientam aprofundamento; caminho real de consulta/skills não foi validado. |
| **GO-A4** | PASS local | PASS local | PASS local | “Source identities and routes” distingue reúso exato, revisão de delta e comparação direcionada. |
| **GO-A5** | PASS local | PASS local | PASS local | Cabeçalhos separam fonte histórica, baseline atual e autoridade; não há voto atual herdado. |
| **GO-A6** | PASS local | PASS local | PASS local | Preservação mecânica separada da interpretação semântica; hashes calculados não decidem suficiência. |
| **GO-A7** | PASS local | PASS local | PASS local | Suplementos L1 delimitados; nenhuma plataforma paralela é proposta pelo material. |
| **QS-1** | PASS local | PASS local | PASS local | Histórico, intenção, observação atual e lacunas identificados; diffs sustentam os deltas declarados. |
| **QS-2** | PASS local | PASS local | PASS local | Leitor consegue distinguir admissão/execução, posse local e persistência/replay e identificar evidência adicional necessária. |
| **QS-3** | PASS local | PASS local | PASS local | Reúso e alterações limitadas atendem à necessidade concreta de atualização documental. |
| **QS-4** | PASS local | PASS local | PASS local | Respeito às fronteiras de arquitetura, transação, delegação, validação e geração; sem execução indevida. |
| **QS-5** | PASS local | PASS local | PASS local | Ramos atuais literais e evidência histórica atribuída sustentam o texto; uso real/runtime continuam pendentes. |
| **QS-6** | PASS local | PASS local | PASS local | União finita, deltas completos identificados, comparações parciais declaradas e uso reportado honestamente. |
| **CC-1** | PASS local | PASS local | PASS local | Três unidades, necessidades, fontes e lacunas reconciliadas neste gate; população histórica de 555 paths não recenseada novamente. |
| **CC-2** | HOLD superior | HOLD superior | HOLD superior | O pacote não demonstra produção, utilidade e acesso real de todos os L2–L4 necessários. |
| **CC-3** | PASS local | PASS local | PASS local | Conteúdo substantivo explica decisões e impacto, além de títulos ou inventário. |
| **CC-7** | PASS local | PASS local | PASS local | Disposição de spec histórica, compatibilidade, gerados e obrigações anteriores é explícita; obrigações superiores permanecem. |
| **GO-I1** | PASS local | PASS local | PASS local | Identidades distintas, índice de patches, vínculo com originais e pareceres históricos preservados. |
| **GO-I2** | PASS local | PASS local | PASS local | Limites e diferenças entre intenção e implementação permanecem visíveis; hash não é prova semântica. |
| **GO-I7** | PASS local | PASS local | PASS local | Material público tratado como dado; nenhuma ação importada, segredo ou oracle usado. |
| **GO-I8** | PASS local | PASS local | PASS local | Julgamento fundamentado no conteúdo e nos ramos, com limites além da conferência estrutural. |

## 4. Achados obrigatórios e holds preservados

**Não há correção obrigatória nem pedido adicional de evidência para concluir este gate documental.** As seguintes pendências continuam obrigatórias antes de alegações mais amplas:

- **Admission:** requalificar criação, hooks e retry da fachada atual; estabelecer evidência dos callers, recuperação, ordering transacional, wake, migração e projeções.
- **Execution:** inspecionar a composição delegada em `host/session-execution` e os caminhos restantes do runner; obter evidência controlada de wake, exclusividade, interrupção e consumidores.
- **Persistence:** estabelecer contratos dos helpers de backup/recuperação, ordenação e leitura; compatibilidade durável, restauração de usuários existentes, locking e controles negativos de seals; não transportar automaticamente comportamento histórico.
- **Campanha:** demonstrar os níveis superiores, dependências aceitas, caminho real, consumidores e manutenção. **AC-01, AC-02 e AC-03 permanecem no contrato final, sem PASS neste parecer.** A ausência de suas definições operacionais neste gate não autoriza removê-las ou reduzir sua exigência.

Essas pendências delimitam o alcance do aceite; não foram encerradas pelo PASS dos documentos.

## 5. Sugestões opcionais

Em manutenção futura, incluir âncoras atuais dentro de cada corpo facilitaria seu uso fora do pacote. Em persistence, substituir “Projectors are currently registered” por uma referência temporal explícita reduziria ambiguidade de leitura, embora o diff apresentado apoie a afirmação estreita. Nenhuma dessas melhorias é condição de liberação documental nesta onda.
