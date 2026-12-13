# Parecer independente J2 — manutenção e aplicabilidade em R2

**Decisão: PASS para a reconciliação mecânica M0–M7 do sucessor R2 e para a aplicabilidade das provas de AC07/AC09 à unidade exata API+Domains deste pedido.**

A evidência é suficiente para fechar esta pendência delimitada: combina controles executados sobre o candidato real, admissão e reabertura do target, e provas anteriores dos mecanismos cuja aplicabilidade a R2 foi conferida. **Os resultados históricos permanecem intactos:** os M0/M1 antigos continuam falhas de preparação; o `CURRENT-M5` antigo continua `NOT_MET_RECONCILIATION_REQUIRED`.

Este parecer não cria binding, não qualifica a resposta de D10 ou outros consumidores e não encerra a campanha.

## 1. Identidade e leitura efetiva

| Objeto | Identidade vinculada a este parecer |
|---|---|
| Fonte C | `96f273df8a5896e6aef0343b60d5a424ba5e2f66` |
| Runtime R2 | `6bbb5dfb61d003b88ae5414a37605b442e95ece9` |
| Baseline | `ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44` |
| Target | `e840992d0f6262721a20c49c26fed91414670422feb9c292f019fd837ea92912` |
| Plano do target | `ec3b9ed6c2452f653a5fed37ab028d8745ff4360645eab1e9e7a52bd31cfbe68` |
| Geração do target | `0e26bac9173d59ae55c4ff7a1ad922bffe1ba91640853210f7f514e0d0783427` |
| Manifesto efetivamente admitido | `d60366d94d1bc6c3702abc2215b2127d4b3ad61fd4320872879f3e7bcba28774` |

Conferi o [pedido](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability-review/request.md), com **3.870 bytes**, SHA-256 `663ddf8e1d2191cd985943d220517bceea6521fa51970a382b2b156f33984e4b`, e o [manifesto de entradas](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability-review/input-manifest.json), com **58.803 bytes**, SHA-256 `f96e5d011a3744870a45c439a432768300f763949f233199efa8edd1bdd9076e`. A conferência própria dos **161 arquivos enumerados, totalizando 4.798.158 bytes**, não encontrou divergência de tamanho/hash nem arquivo symlink.

A leitura semântica concentrou-se na norma, no contrato prospectivo, nos controles e recibos decisivos, nas implementações e diferenças pertinentes, no teste NR1 completo, nos trechos RP/IFIT/RB/TC aplicáveis e nos registros de CI e proteção de branches. A leitura para hash dos 161 arquivos não é apresentada como auditoria semântica integral de todo o conteúdo. A [verificação do coordenador](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability-review/coordinator-verification.json) foi tratada como registro atribuído de integridade.

Não executei produto ou testes, não alterei arquivos e não consultei oracle, arquivo privado ou opinião atual do outro juiz.

## 2. Disposição M0–M7

**PASS de um controle negativo significa que a recusa prevista foi observada.** Não converte o HOLD retornado pelo sistema em uma operação aceita.

| Caso | Decisão atual | Evidência e alcance |
|---|---|---|
| **M0** | **PASS** | O preparo real devolveu `evaluation-reuse`, manifesto baseline exato, `affected: []`, `calls: []` e zero pedidos de evidência semântica. A leitura inicial de Domains foi READY. [Preparo M0](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/02-MEMBERSHIP2-M0-preparation.json) |
| **M1** | **PASS** | O LF acrescentado ao README produziu quatro afetados e exatamente três chamadas: Boundaries, SDK e Surface. Domains não executou receita; os dez resultados completos permaneceram iguais. Mudaram a observação do README e os três bindings diretos. O alcance é o adapter fixo deste delta. [Preparo M1](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/06-MEMBERSHIP2-M1-preparation.json), [preservação de identidades](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/07-MEMBERSHIP2-M1-identity-preservation.json) |
| **M2** | **PASS** | A omissão da dependência SDK de Domains produziu `ownership-dependency-changed` antes de qualquer receita. Isso demonstra a recusa da aresta omitida; a prova de versão incompatível é tratada separadamente em AC09. [M2](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/03-MEMBERSHIP2-M2-preparation.json) |
| **M3** | **PASS** | A retirada do input real `file:genesis-stage2/domains/request-original.md` produziu `ownership-input-unavailable`, com `undeclared-input`, sem chamadas de receita. [M3](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/04-MEMBERSHIP2-M3-preparation.json) |
| **M4** | **PASS** | O symlink do README tornou a fonte indisponível e provocou HOLD antes das receitas. A indisponibilidade não foi convertida em ausência ou reúso bem-sucedido. [M4](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/05-MEMBERSHIP2-M4-preparation.json) |
| **M5** | **PASS para o sucessor prospectivo** | Com drift, SDK e Domains retornaram HOLD; Session permaneceu READY e indexável **no mesmo candidato**. A consulta histórica incompatível também foi recusada. Após restauração compatível, SDK retornou READY com `historical: true`. O `CURRENT-M5` original continua não atendido. [Localidade e histórico](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/11-MEMBERSHIP2-M5-scope-locality-and-historical-compatibility.json), [checkpoint histórico compatível](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/12-MEMBERSHIP2-M5-ADDITIONAL-compatible-checkpoint-historical.json) |
| **M6** | **PASS** | O target inicialmente continha somente CAS, sem autoridade de leitura. Posteriormente, o run `49075795746` realizou a admissão exata e duas leituras em processos distintos sobre o mesmo store, sem reset de contador. [Estado anterior à admissão](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/08-MEMBERSHIP2-M6-private-target-only.json), [reabertura efetiva](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/process-reopen-evidence.json) |
| **M7** | **PASS** | Wrong scope, ausência do artefato requerido, política com geração incompatível e falhas da projeção/manifesto compartilhados foram recusados. A falha local preservou Session; as falhas compartilhadas bloquearam ambas as seleções. O checkpoint restaurado voltou a ser legível, com contadores preservados. [Artefato ausente](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/14-MEMBERSHIP2-M7-required-artifact-missing.json), [geração/política](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/15-MEMBERSHIP2-M7-invalid-generation-policy.json), [manifesto compartilhado](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/17-MEMBERSHIP2-M7-shared-manifest-missing.json), [restauração](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/18-MEMBERSHIP2-M7-checkpoint-restored.json) |

### Reconciliação de M1 e M5

A mudança da expectativa de **duas para três receitas em M1** foi declarada antes dos controles do sucessor: completar os bindings tornou Boundaries um leitor direto do README. A expectativa antiga e sua falha não foram reescritas. O resultado executado coincide com o contrato prospectivo e preserva a condição necessária de igualdade do resultado completo. [Decisão de compatibilidade](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/references/payload/evaluation-plan-membership-v2/compatibility-decision.md), [controles prospectivos](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/controls/controls-prospective.json)

Em **M5**, a disposição prospectiva explicita a leitura por fechamento obrigatório e a manutenção da autoridade de avaliação nas consultas históricas. A norma exige que conhecimento antigo incompatível não seja servido como atual e que leituras históricas sejam rotuladas; não exige que toda seleção histórica incompatível seja retornada READY. A recusa observada e a leitura rotulada após restauração sustentam a reconciliação atual. O experimento antigo continua `NOT_MET_RECONCILIATION_REQUIRED`. [Norma, §3 e AC07/AC09](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-closeout-map/sources/genesis-ownership-plan.md)

## 3. Ponte das provas anteriores para R2

O [log histórico](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/ci-43077167418-job-130719912965.log) do run **43077167418**, job **130719912965**, registra **220 testes aprovados em 23 arquivos**, incluindo individualmente NR1-01 a NR1-04. O mesmo log registra depois **dois gates de arquivos scratch/tool-output**, encerrando o workflow com falha. Ambos os resultados permanecem atribuídos ao commit `a3f224843321f2c18fb9532ef275411c6a0f617e`.

A aplicabilidade não se apoia somente nessa contagem:

- **NR1-01** interrompe a ativação pela fronteira real de publicação, verifica CAS/candidato duráveis, HOLD sem publicação anterior ou manifesto anterior ainda válido, e retoma sem repetir o callback de autoria.
- **NR1-02** combina drift real, falha de ativação, recusa de rollback incompatível e preservação da projeção aceita.
- **NR1-04** usa um Worker separado carregando o runtime compilado e lendo o store real. Além da barreira, exige que uma invocação de leitura sobreponha temporalmente o intervalo efetivo de serialização/link/commit. Cada READY deve coincidir com o resultado completo de um dos dois manifestos esperados; o escopo independente permanece READY. [Teste NR1 completo](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/adapter-io/test/genesis-native-recovery.test.ts)

Comparei diretamente as capturas históricas/R2 de `sidecar-commit.ts`: **29.968 bytes idênticos**, SHA-256 `89042790cf9b6065af58205887a565f1aa1208e977831ee1745d04118c815d9b`, blob `37049c8ebd8dba2c8b387ef4f459f66bf446fe64`. Esse SHA também coincide com a entrada do runtime qualificado. Em `store.ts`, o delta é registro de identidade do store; a chamada `commitProjection → commitSidecar` permanece. Os deltas de `governed-emit.ts` acrescentam recusas/contexto de avaliação antes e dentro do caminho existente de commit. [Diferença de store](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/diffs/store.ts.diff), [diferença de emissão](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/diffs/governed-emit.ts.diff)

O leitor mudou: R2 acrescenta identidade de avaliação e seleção por fechamento obrigatório, mantendo as comparações de resultados das dependências e a recusa de root/need incompatível. O caminho governado aplica a validação compartilhada antes dessa seleção. Esses deltas recebem suporte dos controles atuais M5/M7 e das regressões R2; não transferi automaticamente o bypass histórico de currentness do leitor V1 para V2. [Diferença do leitor](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/diffs/read.ts.diff), [porta governada em R2](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/runtime/implementation/modules/atlas/packages/adapter-io/src/ownership-access.ts)

Calculei também os blobs das quatro capturas de testes R2 apontadas no vínculo histórico; coincidem com as identidades registradas para ambos os pins. Isso vincula o código dos testes ao relato de execução, sem alegar que NR1 foi reexecutado em R2. [Vínculo de CI e fontes](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/historical-ci-link.json)

## 4. Matriz das 14 subcláusulas de AC07/AC09

Os rótulos abaixo identificam a decomposição pública do pedido; não criam critérios adicionais. **AC07: PASS de aplicabilidade mecânica. AC09: PASS de aplicabilidade mecânica**, nos limites indicados.

| Subcláusula | Decisão | Origem da prova e aplicação a R2 |
|---|---|---|
| **AC07 — falha entre geração e ativação** | **PASS** | NR1-01 executado no CI histórico, com publicação real e falha na fronteira. O commit durável permanece idêntico; os guardas acrescentados em R2 não removem essa fronteira. Não houve nova injeção no target. |
| **AC07 — interrupção/retomada e completions duráveis** | **PASS** | NR1-01 preserva candidato/CAS e evita nova autoria. O target atual acrescenta admissão e reabertura efetivas. **RB-19 isoladamente não seria prova de disco**, pois usa store em memória e reseeding. |
| **AC07 — leitor concorrente** | **PASS** | NR1-04 contém Worker real e condição contra aprovação sem sobreposição efetiva. A ponte é o mecanismo de publicação conservado, com diferenças de R2 examinadas. As duas leituras atuais são sequenciais. |
| **AC07 — manifesto atual válido ou HOLD; sem fallback stale** | **PASS** | NR1-02 recusa current após drift/falha. M5 atual recusa SDK/Domains incompatíveis; o target admitido é lido sob seu manifesto e geração exatos. |
| **AC07 — rollback incompatível e histórico rotulado** | **PASS** | NR1-02 recusa fonte/binding incompatíveis e conserva a projeção. M5 V2 mantém HOLD histórico incompatível; o checkpoint compatível retorna `historical: true`. |
| **AC09 — input declarado alterado** | **PASS** | M5 usa drift real do README; RP-5 verifica versões por bytes efetivos. A recusa não depende de repetir o recibo como observação. |
| **AC09 — novo input em escopo registrado** | **PASS** | RP-5 cria arquivo real e detecta mudança de membership; RB-03 vincula a adição, RB-14 recusa cobertura ausente e TC-04 recusa churn posterior ao planejamento. Estes últimos usam observações controladas e foram executados em R2. |
| **AC09 — artefato ausente** | **PASS** | M7 remove o artefato Domains e obtém `evaluation-artifact-integrity`; Session independente permanece READY. |
| **AC09 — referência de índice quebrada** | **PASS** | RP-1 força root apontando para artefato de outro need; index/read, check e emissão recusam. A condição permanece em R2; o controle nativo `wrong root need` também passa no run R2. |
| **AC09 — versão de dependência incompatível** | **PASS** | IFIT-5 substitui o resultado do predecessor mantendo o vínculo antigo do dependente. `ownership-update` confirma a recusa pela emissão governada, inclusive para mudança somente de autoridade. M2 não foi usado como substituto dessa prova. |
| **AC09 — geração inválida** | **PASS** | M7 real recusa a política incompatível antes da autoridade de consumo. O CI R2 cobre separadamente geração/contexto alterados e plano incompatível. Não denomino a primeira recusa “manifesto corrompido”. |
| **AC09 — invalidade local versus compartilhada** | **PASS** | M5/M7 observam fechamento afetado em HOLD e Session independente READY; perda de manifesto ou corrupção da projeção compartilhados bloqueiam ambas as seleções. |
| **AC09 — entradas reais, controles positivos e negativos** | **PASS** | Fixtures históricas usam compose/check/emit e disco reais, com autoridade sintética identificada. Os runs atuais acrescentam admissão e leitura do candidato real; não converti votos de fixture em decisões da campanha. |
| **AC09 — workflow versus proteção de branch** | **PASS para o reporte exigido** | Resultados históricos e R2 são separados da configuração observada. O ruleset consultado não exige status checks; a leitura administrativa legada é incompleta por 403. Não há alegação de enforcement completo. |

O suporte específico de RP-1/IFIT-5 e da comparação de dependências está nos testes [ownership-read](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/knowledge/test/ownership-read.test.ts), [ownership-publication](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/adapter-io/test/ownership-publication.test.ts) e [ownership-update](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/adapter-io/test/ownership-update.test.ts). As provas de observação e reconstrução estão em [ownership-input](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/adapter-io/test/ownership-input.test.ts), [ownership-rebuild](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/ownership-rebuild.test.ts.txt) e no [resultado Vitest de R2](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/runtime/proof/results3/vitest.json).

## 5. O que o target atual efetivamente acrescentou

O run **49075795746**, job **150959404942**, registra admissão com os quatro gates aprovados e emissão nativa. A admissão ocorreu no PID **2304**; as leituras ocorreram nos PIDs **3593** e **3632**, depois da saída do processo anterior. Ambas retornaram Domains READY, `historical: false`, manifesto `d60366…`, resultado `307538…` e corpo de **43.669 bytes**, SHA-256 `a44e914acf45e985405a8dbde74eddc62b39cd7f123d5445a4e3ff679fea10f4`. [Admissão](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/admission-native-metadata.json), [leitura 1](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/read-1-metadata.json), [leitura 2](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/read-2-metadata.json)

Os snapshots mantêm root, device/inode, descriptor e política de leitura. O ledger passa de uma leitura/43.669 bytes para **duas leituras/87.338 bytes, zero index**, dentro do teto de 100.000 bytes. O executor aguarda cada processo e confere o estado entre eles. Isso sustenta persistência entre saídas/reaberturas no mesmo host. [Evidência de processo](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/process-reopen-evidence.json), [executor examinado estaticamente](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/executor.py)

Os contadores do baseline permanecem separados: **17 tentativas de leitura, 16 leituras debitadas, um index e 121.968 bytes**, distribuídos pelos casos finitos. Não reutilizei esses saldos como orçamento novo do target. [Reconciliação do run baseline](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/admission-ci-49072942680/qualification.json)

## 6. CI, proteção de branches e limites preservados

R2 possui build, typechecks e **96 testes afetados aprovados**, sem falhas ou pendências, no run `49065186221`. O guard do checkout exato, run `49065906357`, registra **78 regras, 1.488 paths, zero gates, oito warnings e zero errors**. O alcance é o runtime e as regressões indicadas; não é aprovação automática de outros gates da campanha. [Qualificação R2](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/runtime/proof/qualification.json), [guard exato](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/runtime/proof/guard-exact-runtime.json)

Na observação de configuração de **2026-12-13**, `dev-safety` está ativo para impedir exclusão e non-fast-forward de `dev`, sem regra de required-status-check no ruleset consultado. Os detalhes de branch informam checks legados com enforcement off; o endpoint completo de proteção legada respondeu 403. O reporte é suficiente para esta cláusula, mantendo a limitação administrativa explícita. [Configuração observada](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/branch-configuration.json)

Permanecem fora da conclusão:

- D10 e demais respostas independentes de consumidores;
- concorrência executada especificamente sobre o novo target — a prova aceita é o reúso qualificado de NR1-04;
- crash de sistema operacional, power loss, migração de host e durabilidade universal;
- garantias de provider/produto, lacunas documentais herdadas e encerramento dos demais critérios;
- publicação operacional, promoção ou aceite global.

### Achados obrigatórios

**Nenhum achado obrigatório ou pedido adicional de evidência para este escopo.** A pendência mecânica atual está reconciliada. Os resultados antigos não atendidos e todas as limitações acima devem continuar registrados com suas identidades e alcances originais.

### Sugestões opcionais

Nenhuma sugestão necessária para a decisão.
