# Maestro — entendimento local L2: autoridade, aprovação e skills

H: `1cde2ff7a71bcf7aecb5d030917b577165135d38` (corpo, decisões e oracle históricos). P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Predecessores candidatos: `s3-l1-maestro` e `s3-l1-integrations`, ainda não admitidos. Oracle H: `oracles/L2-all.json`, L2-A1/A2. Contratos locais, não publicação Atlas. Afirmações H salvo P explícito. IDs S3-R remetem a notas 18–24. Sem nova aprovação ou execução.

## 1. Modelo mental mínimo

Maestro conduz e integra, não é executor central, implementador de produto ou autoaprovador. Autoridade nasce da composição e dos gates. P: board proposals e pedidos de movimento são declarados para seats não-review; movimento/atualização do plano permanece com Maestro. Lucy ganha descriptor de review; Archie pode rascunhar hook inativo, não publicar. Registro não prova grant efetivo.

A identidade H é `projectId + sessionId + memberId` (`ComposedActor`); IDs canônicos não são labels. Task lógica e child Session são relacionadas, não substitutas. P: a materialização adiciona marca nativa e superfícies por role; ancestry, disponibilidade e authority precisam ser comprovadas na composição real.

Há quatro camadas que precisam ser separadas em qualquer diagnóstico:

1. **Intenção e plano:** playbooks, guides e work package dizem o que se pretende fazer.
2. **Identidade e autorização:** actor, revisão, aprovação, reservation e permission snapshot dizem quem pode tentar.
3. **Execução:** Core cria/retoma a child Session e o execution host traduz turns e ferramentas.
4. **Aceite:** recibos, cold review, checks e decisão do owner dizem o que foi observado; nenhum deles é produzido apenas porque o plano existe.

## 2. Aprovação existente, mas prompt ou child mudou — caso L2-A1

Uma aprovação governada não é uma permissão genérica para “qualquer tarefa parecida”. O caminho permitido é:

1. O plano/contexto/policy/task atuais são materializados e hasheados. A apresentação ao owner deve ser a revisão exata, na mesma Session.
2. A resposta selecionada do owner deve ser genuína, ter `role=user`, pertencer à mesma Session e ser posterior à apresentação. Não pode existir qualquer mensagem intermediária com `role=user` (inclusive sintética) entre a apresentação e essa resposta. Resposta sintética, ambígua, anterior ou em outra Session não aprova; `reply-synthetic` e `reply-not-immediate` são recusas distintas.
3. A autorização preserva revisão, validação, contexto, policy e task hashes. Alterar o prompt, escopo, intent hash, seat ou permissão torna o binding incompatível.
4. Antes de criar o trabalho, o host compara o seat e a intenção pedidos com a autorização. Um mismatch deve recusar sem reservar outro child.
5. H: reservation write-once para child Session exata, permission snapshot e revalidação antes do primeiro turn. P: criação e reutilização verificam evidência atual de plano, validação, contexto e binding e delegam freshness. Ausência, invalidade ou desatualização não equivalem a aprovação; concorrência e enforcement global não exercitados.
6. Resume estrito só continua trabalho retido do mesmo projeto/member e filho direto esperado.

Portanto, se o prompt ou a child Session proposta mudou, o sistema não deve ampliar a autorização nem reaproveitar silenciosamente a approval. O resultado correto é HOLD/recusa com o mismatch; o operador volta à revisão/aprovação correspondente. Repetir o mesmo token ou renomear a ferramenta não muda o binding.

Nem toda Task é governada. P: preparação de review local solicitada pelo owner é separada de admissão governada. Card estruturado, resultado bloqueado ou indisponível não é receipt de admissão; allow rule ou descrição não substitui gates.

## 3. Novo companion UTF-8 em uma skill — caso L2-A2

O companion entra na árvore autoral declarada. P: gerador e descriptor usam a raiz comum `modules/specialists/<id>` (exemplo `modules/specialists/backend/skills/backend-implement/...`); locators V1 permanecem históricos.

- O membership da raiz e os bytes do novo arquivo tornam-se inputs. Nome precisa ser portável, arquivo regular, UTF-8 e sem symlink/escape.
- `SeatSkillContent` valida a árvore e o contrato de conteúdo. O grant é da root seat-scoped e cobre seus descendentes; adicionar companion não cria novo seat nem nova autoridade.
- H: gerador lê árvores declaradas e produz módulo virtual Bun/Node; não editar gerado. P: build adiciona checagem do catálogo de Lucy e casos de regressão para suas roots; packaged-skills expõe entrada de digest. Receita/teste autoral não prova build instalado.
- H: execução de fonte lê árvore; build compilado requer embed, membership e cache versionado por digest. P: recipe CLI acrescenta verificação de inputs congelados e novos artefatos; extração/cache e instalação real não exercitados.
- Uma orientação que precisa estar disponível ao seat em runtime deve estar na árvore embarcada. Uma skill de manutenção em `.orchestra/skills/` pode orientar contribuidores, mas não substitui o payload do seat.
- O owner da árvore mantém o texto. O owner do gerador/empacotamento mantém validação, virtual module e extração. Maestro coordena a mudança; não ganha implementação de produto ou autoaceite.

Links para Relay ou outros componentes são navegação até que o conteúdo desses resultados consuma realmente os bytes. Navegação não deve provocar rebuild/invalidação de um resultado Relay independente.

**Incremental merge delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** O dispatch atual pode escolher Patty e Rosie apenas com escopo de escrita atribuído; Billy e Frankie devolvem evidência consultiva sem autoridade de aprovar, editar, executar comandos ou publicar. O work card do worker não encerra o gate de Maestro/Lucy. Para passo human de workflow, distinguir a aprovação inicial do dispatch do consentimento novo para a decisão naquele passo: `askOwner` vincula token/binding/posição e a autoridade da Task, tem prazo de 15 minutos e o host revalida a revisão/lineage/grounding depois da espera. Se mudar a revisão, Task ou posição, manter HOLD, não reaproveitar texto de aprovação antigo. Esta atualização altera apenas os casos que dependem de roster disponível e decisão humana; as regras históricas do companion UTF-8 e os demais resultados não são reavaliados.

Pinned sources: [modules/maestro/coordination/src/seats/billy.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/seats/billy.ts); [modules/maestro/coordination/src/seats/frankie.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/seats/frankie.ts); [modules/maestro/coordination/src/seats/patty.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/seats/patty.ts); [modules/maestro/coordination/src/seats/rosie.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/seats/rosie.ts); [docs/guides/agents.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/guides/agents.md); [modules/maestro/coordination/src/v2/workflow/host.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/workflow/host.ts); [modules/maestro/coordination/src/v2/governance/workflow-admission.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/governance/workflow-admission.ts); [packages/core/src/relay-workflow-transition.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/relay-workflow-transition.ts). [Merged PR #2008](https://github.com/gustavomhss/hugr-orchestra/pull/2008). Existing evidence remains scoped to its own source; no fresh product test, semantic vote or native publication.

## 4. Decisões locais de manutenção

| Mudança | Fonte de verdade | Não fazer | Evidência mínima |
| --- | --- | --- | --- |
| Label de seat | config `agent.<id>.name` / `labelEnv`, com validação | renomear ID canônico, hardcodear label em routing | resolver mostra ID estável e label esperado |
| Novo seat/role | roster + definição + profile/gates | copiar ID de seat nativo em agente customizado | composição, permissão e teste negativo de caller |
| Novo tool governado | registry/schema + owner gate + ToolSafety + playbook sincronizado | achar que descrição/prompt autoriza | owner correto passa; caller errado e estado incompleto recusam |
| Mudança de approval | objetos versionados e hashes atuais | aceitar reply antiga ou reservation diferente | revisão, reply, child e permission snapshot vinculados |
| Mudança de skill | árvore autoral + gerador + extraction | editar `*.gen.ts` ou apenas docs repo-only | membership/bytes, build e cache extraído coerentes |

## 5. Falhas e limites

H: roster textual não prova disponibilidade; prompt não amplia profile ou paths. P: policy efetiva combina agent/session e é reavaliada no settlement positivo; não prova confinamento global ou concorrência. Leitura de contexto Atlas por Lucy declarada não concede mutation/ownership. Não transferir garantias entre plataformas.

Este L2 preserva os casos H e propaga deltas estáticos P. Contabilidade de reservas/budget sobreposto e transferência extraída do workflow exigem evidência delegada para preservação de settlement/concorrência. J1/J2, approval real, build, CI, binding e publicação pendentes.

## Evidência local de testes na revisão de PR

A sessão do Maestro delimita a busca. Um retorno de task precisa apontar para um backend com vínculo direto, no mesmo projeto e diretório. O identificador do comprovante distingue execuções do mesmo comando em sessões diferentes. [C:modules/maestro/coordination/src/v2/workflow/review-session-tests.ts, C:modules/maestro/coordination/test/lucy-session-tests.test.ts]

## Disponibilidade e autoridade

A lista anunciada após as restrições do turno determina os procedimentos apresentados. Texto de projeto não seleciona seções. A ausência de catálogo não concede acesso. O procedimento de registro durável acompanha o fluxo ativo ou o carregamento do playbook governado com a ferramenta de registro disponível. A atribuição real, a análise independente e a autorização seguem obrigatórias.

## Do cenário à decisão (#2019, `93942453`)

Quando a pergunta é o que muda se uma dependência falhar, o playbook `maestro-plan` pede o cenário anterior e a alteração delimitada. O prompt de `archie` pede um caminho concreto, os limites da análise e a próxima decisão. Um item fora do impacto declarado não está comprovadamente livre de risco. Um `upstream-result` com `outcome: done` indica que a proposta foi produzida. A adoção, a aprovação e o despacho continuam separados. Fontes: `modules/maestro/coordination/playbooks/maestro-plan/SKILL.md` e `modules/maestro/coordination/src/seats/prompt/archie.txt`.

## Delta incremental: representação não concede autoridade

O estado fechado registrado de admission/plano/validation pode aparecer como dado host opt-in no wire final de Maestro corrente, se a fonte canônica, o input/corte e a permissão continuarem válidos. A presença do record não prova que o modelo leu o original nem que ainda há autorização ou evidência de Git atual. Nenhum grant, review, lease, work result ou progressão é inferido. Relay, workflow, verification P1b, hosted e scoped não passam por esse caminho. O opt-in depende do Continuity habilitado existente; mantém seus hooks e não cria um motor alternativo.

## Native Board — scoped source maintenance (aggregate)

Canonical Task definitions and workflow bind from exact reviewed Archie plan. Delegated approved campaign scope grants one generation, isolated backend specialist child and independent Lucy; native grade/accepted artifact and General/advisory/package coverage remain separate. Exact Maestro WP closure releases only eligible dependents under authority/resources; no automatic human fallback.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/v2/board-native-admission.ts`; `modules/maestro/coordination/src/v2/board-native-evidence.ts`; `modules/maestro/coordination/src/v2/board-native-insights.ts`; `modules/maestro/coordination/src/v2/board-native-integration.ts`; `modules/maestro/coordination/src/v2/board-native-mandate.ts`; `modules/maestro/coordination/src/v2/board-native-package.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.


## Retained plan review currency — 2026-12-27

Post-diagnostic source specialization qualifies only reserved native retained plan review. The existing initial actual clean Git identity matches the selected grounded context. Checked plan/validation/context equal the selected rows; merge base and existing native actor/origin/latest reviewed identity are retained; complete current Atlas/Git currency is independently observed after the read-only review checks, followed by exact retained row rereads before real artifact proof. Standalone, historical, legacy and code review paths preserve their own evidence acquisition. No source cache, new authority, changed dispatch, or claim of identical timing of every transient state observation. Actual dedicated adversarial fixture checks clean different branch, dirty file preserved, read-time context ABA and changed retained validation refusal, positive exact replay and unchanged journal/inputs. No new plan, Task, review or official closure authority is introduced; original scoped state and resource gates remain. Exact source dispositions and local controlled evidence are in [updates.json](../../updates.json).

## Explicit opt-in native planning start — 2026-12-30

Completed exact planning and admission receipts are reconciled before any new transport; concurrent duplicate requests serialize by project/WP. An outcome-unknown promoted input is not implicitly retried. The opt-in flag stays off by default, and preparation alone remains no-wake. This is local no-network qualification, not a real external-provider pilot.

Local actual HTTP proof: ready 2 transports, clarification 1, cap hold/recovery 2 and unknown refusal 1; child Omni536/0 delegated, 4 isolated projects. No paid endpoint, browser or later review/Task proof.

## Explicit independent native plan review — 2026-12-30

The explicit initial-planning and independent-plan-review paths retain the underlying native guard and provider admission witness, disable internal transport retry only on those opt-in paths, revalidate live resource/scope/authority before transport, and leave promoted unknown outcomes held. Actual local HTTP proof retained the genuine host-blocked Lucy review and distinct uncertainty without duplicate calls or a second authority.

Explicit opt-in independent native plan review over the persisted plan-ready event and verified plan reference. Uses the existing cold Lucy runtime from the stored Maestro Location, existing receipt/blocked proof and exact recorded reconciliation. Resource, identity, dependency, acceptance policy and original capture checks apply before live transport; explicit start transports carry no-retry and guarded admission (including the preceding planning start). No Task dispatch, fabricated approval, default activation or external model call. Actual local HTTP qualification 2/2 tests in 51.06 s, 27 outer assertions plus internal; six disposable projects. Four original planning scenarios retained; independent policy-selected review recorded actual host BLOCKED under the controlled model (8 total transport attempts), exact receipt recovered after concurrent lost ACK, and uncertain review remained held (3 total attempts, no resend). Actual child Omni1327/0 delegated. Healthy-host controlled positive branch is not locally qualified.

## Explicit native Task preparation and start — 2026-12-30

The explicit Task start binds the actual persisted backend Location and Relay arm; exact selected configured model before dispatch, no redispatch after promotion, existing qualified native read/write/edit only. Per-tool and transport guard adds the explicit start flag and actual native WP prerequisite/child identity, while existing current mandate, scope, dependency, policy and cap checks remain in force. First turn is ungraded; candidate, review, grade, acceptance and integration remain separate.

Explicit native Task Prepare/Start/recover over existing independent tasks-v3 approval, exact acquired campaign and owner WP policy, exact Task generation and persisted child Location/Relay holder. Existing no-wake prepare stays no-provider; explicit start reuses the qualified read/write/edit local-tool runner, exact model, live WP dependencies, current caps/authority and native scope in both physical/tool and transport guards. Exact recorded outcomes replay before new dispatch; promoted uncertainty remains held with no retrial. No approval, grade, integration or closure. Actual local HTTP focused final test 1/1 in 61.36 s, 8 outer asserts plus strict inner, two isolated projects with existing controlled plan approval (not a healthy real review). Tool-backed root Task 4 total scripted transports (2 planning, 2 backend), Omni2295/0; uncertain Task 3 total (2 planning, 1 backend), Omni2333/0. Native allowed child write exact bytes; forbidden sibling and parent write absent, foreign pre-start bytes/cap/generation/foreign queue/dependent rejected without provider; exact queue/no wake, lost ACK/replayed receipt, ledger -1 ungraded or actual held; dependent remains unprepared. No external model or real acceptance.

## Explicit native Task review, grade and official acceptance — 2026-12-30

Independent Task start uses the persisted parent Location's installed reviewer runtime and stored backend-child Relay, frozen Git artifact, live authority/policy/caps/dependencies and existing protected tool/turn gates. Grade uses actual child permission and AppProcess/Relay with the existing required pinned OS sandbox and signed deterministic ledger, no unconfined fallback or model judge. Prior signed receipts recover read-only, pending unknown does not re-execute; genuine host HOLD remains ungraded. Acceptance uses the already existing exact signed-grade proof and deterministic immutable accepted commit.

Explicit native immutable Task review and signed grade initiation over existing exact historical Task checkpoints. Current verified read offers separate prepare review, independent review, grade and official acceptance proof; no human verdict, new approval authority or automatic acceptance. Actual cold reviewer resolved from persisted parent Location; stored backend child/Relay custody, exact model, live prerequisite/authority/resource and candidate guards preserved per tool and transport. Live grade uses actual child-context permission/process and Relay transition with existing required pinned sandbox, exact deterministic checks, publication/materialization, signed receipt and no re-execution of uncertain settlement. Actual local HTTP new slice 2/2 tests, 18 outer assertions plus inner, 202.73 s, child Omni18013/0. Independent Task review and uncertain review (6 and 5 total controlled transports, child Omni5120/5127) preserved actual native scoped proof and no resend. Focused exact grade receipt rerun 1/8, 80.82 s, Omni7766/0: actual native HTTP grade HOLD shell-read-sandbox-unavailable: sandbox-dependency-missing: socat; command did NOT run, Relay still pristine. Test-only separately controlled signed-grade fixture recovered complete receipt through new start and exercised existing actual official immutable acceptance; controlled grade is not a genuine host grade or reviewer approval. No paid calls, candidate publication, deployment or flag defaults.

Explicit opt-in General native assessment starts only from the exact sealed accepted local WP chain and existing persisted General child via the native custody/transport guard. No model wake at preparation; promoted uncertain input is never redispatched; only existing official Maestro closure can move to finished using exact signed named evidence and current reviewed owner policy. Local actual HTTP positive General ready and official closure (one controlled General turn, 8 total controlled attempts, 87.98 s, 8408 real child Omni/0, actual package commands 0) exercised the separate closure gate with a test-only controlled signed grade/named package observation; it is not actual healthy sandbox grade or real provider qualification. Unknown General controlled connection failure was held in integration with one General call, 90.21 s, Omni8282/0 and no resend. All flags remain experimental/off by default; no publication/deploy.

### Scoped native plan-repair continuation (2026-12-31)

Repair eligibility is restricted to the latest exact native review-fix event at the current card revision, unchanged selected project/campaign/capture/model, live budget/dependency gates, actual recorded FIX_FIRST review and current retained binding. Existing authority and transport guards remain fail-closed.

### Scoped actionable hold evidence (2026-12-31)

No new admission generation is introduced; actual CLARIFY evidence cannot substitute for READY_TO_DRAFT. Task FIX_FIRST/REJECT findings are from the current verified receipt, not a direct owner override.

### Native admission clarification generation (2026-12-31)

Native command, independent Core prompt/permit witness, historical frame verification and requested receipt validate the same current generation. Exact owner text and prior recorded CLARIFY are required, with unchanged scope, parent, model, capture, resource/dependency and hold gates; old receipts cannot authorize a new plan.

### Native Task FIX_FIRST repair — 2026-12-31

Independent delivery review changes requested (FIX_FIRST) creates a repair-preparation checkpoint, not owner approval. It binds the original Task scope and prior candidate/findings to a new queued execution round. REJECT, blocked/missing review, stale scope and unavailable evidence do not produce a correction. New candidate identity creates a fresh independent reviewer.
