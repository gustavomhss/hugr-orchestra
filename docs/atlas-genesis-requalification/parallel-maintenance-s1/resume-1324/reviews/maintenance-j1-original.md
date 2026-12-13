# Parecer independente J1 — manutenção e aplicabilidade em R2

**Decisão: PASS no escopo mecânico solicitado para M0–M7, AC‑07 e AC‑09.** A evidência executada, a comparação dos mecanismos pertinentes e os controles atuais sustentam o encerramento desta pendência de manutenção. As 14 subcláusulas mapeadas de AC‑07/AC‑09 recebem disposição abaixo.

Este parecer preserva os resultados anteriores: **M0/M1 antigos continuam recusados, CURRENT‑M5 continua registrado como `NOT_MET_RECONCILIATION_REQUIRED`, e o workflow histórico que passou 220 testes continua com conclusão de falha nos guards.** A reconciliação corrente tem identidade, contrato prospectivo e evidências próprios.

Não emito novo binding, ratificação, aceite de consumidores ou aceite global.

## 1. Identidade e leitura efetiva

**Juiz:** `/root/resume_j1`.

| Objeto | Identidade julgada |
| --- | --- |
| Fonte C | `96f273df8a5896e6aef0343b60d5a424ba5e2f66` |
| Runtime R2 | `6bbb5dfb61d003b88ae5414a37605b442e95ece9` |
| Baseline | `ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44` |
| Target | `e840992d0f6262721a20c49c26fed91414670422feb9c292f019fd837ea92912` |
| Plano do target | `ec3b9ed6c2452f653a5fed37ab028d8745ff4360645eab1e9e7a52bd31cfbe68` |
| Geração do target | `0e26bac9173d59ae55c4ff7a1ad922bffe1ba91640853210f7f514e0d0783427` |
| Manifesto efetivamente admitido | `d60366d94d1bc6c3702abc2215b2127d4b3ad61fd4320872879f3e7bcba28774` |

Conferi o [pedido](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability-review/request.md), de **3.870 bytes**, SHA‑256 `663ddf8e1d2191cd985943d220517bceea6521fa51970a382b2b156f33984e4b`, e o [manifesto autorizado](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability-review/input-manifest.json), de **58.803 bytes**, SHA‑256 `f96e5d011a3744870a45c439a432768300f763949f233199efa8edd1bdd9076e`. Calculei tamanhos e hashes dos **161 arquivos manifestados, totalizando 4.798.158 bytes**, sem divergências ou symlinks nos itens verificados. Isso é conferência de integridade; não significa leitura semântica integral de todos esses bytes.

A leitura semântica compreendeu:

- A norma original, particularmente §3, AC‑07/AC‑09 e os limites de reúso; o README e o mapa de cláusulas da curadoria.
- O contrato de manutenção original e a decisão prospectiva de compatibilidade; as observações públicas dos controles M0–M7, preservando as comparações já realizadas nesta revisão persistente.
- O teste NR1 completo; os testes de publicação, atualização e observação de inputs; os trechos decisivos de RP‑1, IFIT‑5, RB‑03/RB‑14/RB‑19/TC‑04 e preparação nativa.
- Os três diffs completos de `store.ts`, `governed-emit.ts` e `read.ts`, comparados mecanicamente aos arquivos fornecidos; os caminhos pertinentes de commit, leitura e admissão.
- O log histórico nos testes e na falha posterior dos guards; os resultados das regressões R2 e seu recibo de guards.
- Os recibos públicos de admissão e das duas leituras do target, metadados, snapshots de orçamento, evidência de reabertura e os trechos do executor que produzem e verificam esses registros.
- A configuração pública de branches, separadamente dos resultados de CI.

Não executei produto ou testes, não alterei arquivos e não consultei oracle, arquivo privado ou parecer atual do colega.

## 2. Fundamento da aplicabilidade histórica

A aplicação a R2 resulta de uma comparação delimitada, apoiada em comportamento e código.

O teste **NR1‑01** injeta uma exceção na fronteira real anterior à ativação, verifica HOLD quando ainda não existe publicação, preservação da projeção anterior quando ela existe e retomada pelo candidato/CAS durável sem repetir a geração. **NR1‑04** usa um worker que carrega o runtime construído, exige sobreposição temporal com o intervalo de ativação e compara cada resposta READY aos manifestos completos esperados; também verifica a seleção independente. Esses testes constam como executados no log histórico. [Teste NR1](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/adapter-io/test/genesis-native-recovery.test.ts), [log de CI](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/ci-43077167418-job-130719912965.log).

Calculei as identidades Git dos arquivos fornecidos: `sidecar-commit.ts` permanece byte a byte igual, blob `37049c8ebd8dba2c8b387ef4f459f66bf446fe64`. Em R2, `store.ts` acrescenta registro de identidade; `governed-emit.ts` acrescenta controles de avaliação antes e dentro do mesmo caminho de `commitProjection`; a publicação continua por `commitSidecar`. Os diffs completos conferem com os pares de fontes. As comparações de resultado esperado das dependências e de `need`/root permanecem no leitor. [Diff de store](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/diffs/store.ts.diff), [diff de emissão](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/diffs/governed-emit.ts.diff), [diff de leitura](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/diffs/read.ts.diff).

A diferença de leitura histórica foi tratada expressamente: o READY histórico sob drift permitido no teste V1 **não foi transportado como garantia da porta V2**. Os controles atuais demonstram HOLD para histórico incompatível e READY histórico rotulado depois da restauração compatível. O mesmo conjunto demonstra a separação entre invalidez local e autoridade compartilhada. [Compatibilidade prospectiva](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/references/payload/evaluation-plan-membership-v2/compatibility-decision.md), [controle M5](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/11-MEMBERSHIP2-M5-scope-locality-and-historical-compatibility.json).

## 3. Disposição de M0–M7

Os controles correntes pertencem ao run **49072942680**; a admissão e reabertura do target pertencem ao run posterior **49075795746**. O estado “admissão pendente” preservado no primeiro run foi seguido por uma operação real com identidade própria. [Resumo dos controles](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/admission-ci-49072942680/public/control-summary.json), [estado final do target](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/state.json).

| Caso | Decisão corrente | Evidência decisiva e disposição histórica |
| --- | --- | --- |
| **M0** | **PASS** | Baseline completo retorna `evaluation-reuse`, sem afetados, receitas ou novos pedidos semânticos. A recusa anterior por membership/input permanece histórica. |
| **M1** | **PASS** | O LF no README produz três chamadas previstas: Boundaries, SDK e Surface. Domains pertence ao conjunto afetado, mas seus predecessores conservam o resultado completo; os dez resultados permanecem iguais. O contrato anterior de duas receitas e sua execução frustrada não foram reclassificados. |
| **M2** | **PASS** | Remover a aresta SDK de Domains mantendo o recibo aceito produz `ownership-dependency-changed`, antes de executar receitas. |
| **M3** | **PASS** | Omissão do input congelado do pedido do produtor, nas declarações do registry, produz `ownership-input-unavailable`/`undeclared-input`, sem receitas. |
| **M4** | **PASS** | Input indisponível por symlink no controle descartável produz HOLD antes das receitas; a indisponibilidade não é tratada como ausência válida. |
| **M5** | **PASS — reconciliação corrente R2** | SDK/Domains com drift ficam HOLD; a seleção Session independente permanece READY. Histórico incompatível fica HOLD; após restauração, a leitura histórica compatível fica READY e rotulada. **CURRENT‑M5 original permanece `NOT_MET_RECONCILIATION_REQUIRED`.** |
| **M6** | **PASS** | Preparação privada inicialmente só com CAS, seguida de admissão nativa exata e duas leituras reais em processos distintos sobre o mesmo store. A evidência agora supera a expectativa prospectiva de reabertura. |
| **M7** | **PASS** | Escopo errado, artefato obrigatório ausente, política com geração inválida e corrupção compartilhada são recusados nos pontos correspondentes. A restauração retorna READY sem zerar os contadores anteriores. |

A orientação de três receitas para M1 foi fixada antes da execução no contrato completo de inputs. O resultado observado preserva as identidades dos dez resultados e registra apenas a mudança de input do README. [Plano original](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/references/payload/evaluation-plan-stage2/maintenance-case-plan.json), [preservação de M1](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/controls/07-MEMBERSHIP2-M1-identity-preservation.json).

### Alcance específico de M6

A admissão terminou no PID **2304**. Os leitores **3593** e **3632** começaram em sequência, depois da conclusão dos processos anteriores. Ambos retornaram Domains READY, `historical:false`, com o mesmo manifesto, resultado e corpo de **43.669 bytes**, SHA‑256 `a44e914acf45e985405a8dbde74eddc62b39cd7f123d5445a4e3ff679fea10f4`. O ledger final registra **0 index, 2 reads e 87.338 bytes**, abaixo do teto próprio de 100.000, sem reset. Conferi os recibos, os metadados e as verificações correspondentes no executor. [Reabertura](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/process-reopen-evidence.json), [leitura 1](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/read-1-metadata.json), [leitura 2](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/read-2-metadata.json), [snapshot final](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-ci-49075795746/public/snapshots/after-read-2/metadata.json).

Isso prova saída/reabertura de processos no mesmo host. A prova de concorrência é NR1‑04, com a aplicabilidade delimitada acima.

## 4. AC‑07 — cinco subcláusulas

**Disposição: PASS no alcance mecânico original.** A [norma original](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-closeout-map/sources/genesis-ownership-plan.md) fornece a barra; o mapa público organiza as correspondências.

| Subcláusula | Decisão | Evidência e limite |
| --- | --- | --- |
| **1. Falha entre geração e ativação** | **PASS** | NR1‑01 injeta falha na fronteira real, após preparação durável e antes da ativação. Confere HOLD ou manifesto anterior válido e projeção preservada. O mecanismo de commit conserva aplicabilidade em R2. |
| **2. Interrupção/retomada e reúso durável** | **PASS** | NR1‑01 reabre o preparado/CAS e verifica que a geração não se repete. M6 acrescenta reabertura real de processos do target R2 e orçamento persistente. RB‑19, isoladamente baseado em reseed de store, não foi usado como prova de disco. |
| **3. Leituras concorrentes** | **PASS por reúso aplicável** | NR1‑04 tem worker separado, barreira e asserção de sobreposição com a ativação efetiva; aceita apenas manifestos completos esperados ou HOLD. Não alego nova execução concorrente do target atual. |
| **4. Manifesto atual válido e ausência de fallback stale** | **PASS** | NR1‑02 recusa leitura corrente após drift e falha de ativação; M5 R2 confirma HOLD do fechamento afetado e READY independente. A admissão/leitura corrente do target vincula manifesto, plano e geração exatos. |
| **5. Rollback incompatível recusado; histórico rotulado** | **PASS** | NR1‑02 recusa source drift, binding antigo e republicação incompatível. M5 V2 mantém histórico incompatível em HOLD e retorna histórico compatível explicitamente rotulado após restauração. |

Esses controles não demonstram power loss ou migração entre hosts. Nenhuma dessas ampliações foi introduzida como requisito adicional para esta decisão.

## 5. AC‑09 — nove subcláusulas

**Disposição: PASS no alcance mecânico original.**

| Subcláusula | Decisão | Evidência e limite |
| --- | --- | --- |
| **6. Input declarado alterado** | **PASS** | M5 pelo leitor governado atual, acompanhado de RP‑5 sobre alteração real de arquivo observado. |
| **7. Input novo em escopo registrado** | **PASS** | RP‑5 observa novo membro real; preparação nativa R2 recusa `member-scope/new.txt` sem binding e o aceita após declaração. RB‑03/RB‑14/TC‑04 complementam consumo, omissão e mudança durante rebuild. |
| **8. Artefato obrigatório ausente** | **PASS** | M7 remove o artefato Domains e obtém HOLD por integridade; Session independente continua READY. |
| **9. Referência de índice quebrada** | **PASS por reúso aplicável** | RP‑1 recusa root ligado a artefato de outro `need` em read/index; o controle de publicação verifica recusa tanto no check quanto no `atlas-emit`. O guard pertinente permanece em R2, cujo teste nativo de root inválido também passou. |
| **10. Versão incompatível de dependência** | **PASS por reúso aplicável** | IFIT‑5 e `ownership-update` substituem o resultado do predecessor mantendo a referência antiga no dependente: leitura/publicação recusam. Alteração somente de autoridade também muda o resultado; revalidação explícita restaura compatibilidade. Isso é distinto de retirar uma aresta em M2. |
| **11. Geração inválida** | **PASS** | M7 recusa a política com geração incompatível em `evaluation-policy-binding`, antes de conceder autoridade. As regressões R2 incluem geração alterada e plano incompatível. Não atribuo a esse controle uma corrupção de manifesto que ele não realizou. |
| **12. Invalidez local versus compartilhada** | **PASS** | M5/M7 preservam a seleção independente quando a falha é local; corrupção da projeção ou manifesto compartilhado segura ambas as seleções. |
| **13. Controles bons/ruins nas portas reais** | **PASS** | Histórico usa runtime composto, check, emissão e disco reais com fixtures identificadas; os controles correntes usam preparação, admissão e leitura nativas do candidato. Fixtures semânticas sintéticas não são apresentadas como votos da campanha. |
| **14. Workflow e proteção de branch separados** | **PASS de relato e delimitação** | Resultados de execução e configuração de proteção estão identificados separadamente, incluindo falhas e limites de acesso administrativo. |

As bases decisivas de 7, 9 e 10 estão nos [testes de preparação nativa](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/adapter-io/test/genesis-native.test.ts), [publicação](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/adapter-io/test/ownership-publication.test.ts), [leitura](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/knowledge/test/ownership-read.test.ts) e [atualização](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/curation-public/R2/modules/atlas/packages/adapter-io/test/ownership-update.test.ts), confrontados com execução histórica e resultados R2 pertinentes.

### Workflow e proteção de branch

O run **43077167418**, commit `a3f224843321f2c18fb9532ef275411c6a0f617e`, passou **23 arquivos/220 testes** e falhou posteriormente nos guards por dois arquivos de scratch/tool-output. R2 tem **96 testes afetados aprovados** e guards no checkout exato: **78 regras, 1.488 paths, zero gates, oito warnings, zero erros**, sem waiver. Esses resultados têm escopos diferentes e permanecem separados. [Resultados R2](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/runtime/proof/results3/vitest.json), [guards exatos](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/runtime/proof/guard-exact-runtime.json).

A observação de configuração mostra `dev-safety` ativo para `dev`, com regras contra exclusão e non-fast-forward, sem required-status-check nessa regra. Os detalhes de branch informam checks legados desligados; o endpoint completo de proteção retornou **403**. A branch da campanha aparece desprotegida. Portanto, não há atestação de enforcement de CI obrigatório, nem de inspeção administrativa integral. Isso satisfaz a obrigação original de relatar separadamente, sem converter CI aprovado em proteção configurada. [Observação de configuração](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/maintenance-applicability/branch-configuration.json).

## 6. Achados obrigatórios e limites remanescentes

**Nenhum FIX‑FIRST ou pedido adicional de evidência é necessário para o gate limitado ora julgado.** Não identifico cláusula original dessas 14 correspondências que permaneça sem suporte suficiente.

Permanecem fora deste PASS:

- D10 e os demais consumidores independentes; as duas leituras `MAINT-TARGET` não respondem ao ensaio de consumidor.
- Aceite global, completude da população S1/L1–L4 e obrigações semânticas/documentais ainda abertas.
- Nova ratificação, binding, ativação produtiva ou autorização de escrita.
- Garantias ampliadas de concorrência do candidato atual, power loss ou recuperação em outro host.
- Reclassificação dos resultados históricos: M0/M1 antigos, CURRENT‑M5 e o workflow histórico com guards falhos conservam seus estados originais.

**A disposição corrente é encerramento da pendência mecânica de manutenção por evidência executada e reúso justificado em R2, com o histórico preservado.**
