# S1-121-E-ADMIT — bloco 16/20

Estado de montagem: PREPARED_NOT_DISPATCHED. Conteúdo idêntico destinado à dupla atual.

## AR-RUNTIME-REUSE — Mecanismos históricos e delta — projeção do checkpoint

PROJEÇÃO JSON, não o preimage integral de review121-r3/runtime-proof/prior-evidence-reuse.json. Valores copiados sem mudança; serialização nova. Campos incluídos: /schema, /runtime_revision, /native_v1_publish_plan, /reason, /criteria, /mechanism_receipt, /compatibility except /files, /limits. Omitidos: /normative_sources, /compatibility/files, /next_execution (checkpoint IN_PROGRESS_AT_NOTE, retained unchanged in raw source). Fonte integral: 16429 bytes; SHA256 2d9ff47154baeaf2c29199d671f2851ebaa66444177efd7746081cfc140b6e2a.

```json
{"schema":"genesis.evaluation-runtime-evidence-reuse.v1","runtime_revision":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","native_v1_publish_plan":"SUSPENDED","reason":"The existing evaluation phase preserves all final obligations while separately qualifying isolated reader admission.","criteria":["ADMIT-EXACT-TRANSFORM","ADMIT-SOURCE-BINDINGS","ADMIT-SEMANTIC-SCOPE","ADMIT-ISOLATED-PLAN"],"mechanism_receipt":{"commit":"db9b4235022c4df32fe3bfd4faeea8adcd69abb7","run_id":43343953480,"job_id":131618674434,"url":"https://github.com/gustavomhss/hugr-orchestra/actions/runs/43343953480","root_retrieved_actual_log":true,"files":[{"path":"packages/knowledge/test/ownership-evaluation.test.ts","passed":17},{"path":"packages/adapter-io/test/evaluation-boundaries.test.ts","passed":29},{"path":"packages/adapter-io/test/genesis-evaluation.test.ts","passed":1},{"path":"packages/adapter-io/test/evaluation-rebuild.test.ts","passed":7}],"explicit_evaluation_tests":54,"complete_job_tests":278,"complete_job_files":27,"scope":"Mechanism tests with synthetic fixture decisions, not semantic or admission votes or consumers for the current nine bodies.","log_path":"ci-reuse/evaluation-pilot.log"},"limits":["No old candidate, approval, final verdict, generation or runtime identity transfers to this installation.","All 51 original candidate criteria remain PENDING_FINAL_EVIDENCE in the evaluation obligation set.","Four admission criteria are not substitutes or approvals for the 50 campaign criteria.","The current nine bodies are a bounded unit; S1 population, maintenance and later layers remain separately required.","Product tests were not run locally; no new campaign evaluation or consumer is claimed."],"compatibility":{"compare_url":"https://github.com/gustavomhss/hugr-orchestra/compare/db9b4235022c4df32fe3bfd4faeea8adcd69abb7...34da8aa2aa2685324894aa3f8c52cfcf6d525b12","commits":11,"evaluation_implementation_or_prior_four_test_changes":[],"runtime_dependency_delta":["modules/atlas/packages/kernel/package.json","modules/atlas/package-lock.json"],"dependency_change":"Declared @noble/hashes dependency; separately qualified by real installed-dependency drift control.","noble_qualification_run":46157365177,"existing_root_verified_receipt":"docs/atlas-genesis-requalification/review-121-r2/native/runtime-evidence-reuse.json","existing_receipt_commit":"409694f7eea0ba21686d1fe39425e461b6bb74d5"}}
```

## AR-CONSUMERS — 14 casos públicos finitos, perguntas e budgets — projeção

PROJEÇÃO JSON, não o preimage integral de evaluation-plan-work/r3-evaluation/payload/evaluation-plan-payload/public/consumer-public-cases.json. Valores copiados sem mudança; serialização nova. Campos incluídos: /cases/*/{id,kind,target,question,limits,case_status,support_only,historical_case_limit}, plan /consumer_modes mapped by exact id. Omitidos: /cases/*/task_classification, /cases/*/dependency_metadata, /cases/*/source_pointer, other original projection metadata. Fonte integral: 33282 bytes; SHA256 bcfeb4097dfaf6a02e8babc61b8f2dfb47055d7af2ac2620afc4e9517b471c16.

```json
{"schema":"public-consumer-question-budget-projection/v1","consumer_operations":0,"read_budget_reset_authorized":false,"cases":[{"id":"S1-04-D01","kind":"intermediate-direct-use","target":"s1.api.boundaries","question":"Quem possui contratos, implementação, composição e quais imports do Client são proibidos?","limits":{"index_calls":2,"read_calls":3,"body_bytes":30000},"plan_mode":"routine"},{"id":"S1-04-D02","kind":"intermediate-direct-use","target":"s1.api.schema-contracts","question":"O que diferenciam DTO, código executável de Schema, identidade de evento e fato durável?","limits":{"index_calls":2,"read_calls":3,"body_bytes":30000},"plan_mode":"routine"},{"id":"S1-04-D03","kind":"intermediate-direct-use","target":"s1.api.session-contract","question":"O que comprovam Admitted, active e history; o que acontece com mensagem de outra sessão?","limits":{"index_calls":2,"read_calls":3,"body_bytes":30000},"plan_mode":"routine"},{"id":"S1-04-D04","kind":"intermediate-direct-use","target":"s1.api.server-edge","question":"Qual é o limite real do diagnóstico e o que uma URL de ticket prova?","limits":{"index_calls":2,"read_calls":3,"body_bytes":30000},"plan_mode":"routine"},{"id":"S1-04-D05","kind":"intermediate-direct-use","target":"s1.api.stream-contract","question":"O que é reutilizado entre assinantes e como recuperar continuidade?","limits":{"index_calls":2,"read_calls":3,"body_bytes":30000},"plan_mode":"routine"},{"id":"S1-04-D06","kind":"intermediate-direct-use","target":"s1.api.client-projection","question":"Por que Promise e Effect não são equivalentes, e o README prova ausência de leitura binária?","limits":{"index_calls":2,"read_calls":3,"body_bytes":30000},"plan_mode":"routine"},{"id":"S1-04-D07","kind":"intermediate-direct-use","target":"s1.api.codegen","question":"Qual é a autoridade de geração, unwrapping e exclusão de stale outputs?","limits":{"index_calls":2,"read_calls":3,"body_bytes":30000},"plan_mode":"routine"},{"id":"S1-04-D08","kind":"intermediate-direct-use","target":"s1.api.sdk-composition","question":"Embedded elimina I/O e autorização? Quais falhas renovam credencial?","limits":{"index_calls":2,"read_calls":3,"body_bytes":30000},"plan_mode":"routine"},{"id":"S1-04-D09","kind":"intermediate-direct-use","target":"s1.api.surface-disposition","question":"O que está lido, classificado e não comprovado na população?","limits":{"index_calls":2,"read_calls":3,"body_bytes":30000},"plan_mode":"routine"},{"id":"S1-04-P1","kind":"permitted-change","question":"Uma mudança pública em DTO de sessão acrescenta propriedade opcional. Como escolher a autoridade, tratar ausência/undefined e verificar projeções sem alterar gerados manualmente?","limits":{"index_calls":2,"read_calls":6,"body_bytes":80000},"case_status":"new_frozen_before_upper_layers","historical_case_limit":"new_frozen_before_upper_layers is the original declared label. This projection does not independently prove pre-production chronology or make the case newly secret.","plan_mode":"deep"},{"id":"S1-04-V1","kind":"contract-violation","question":"Para reutilizar a API do servidor, um patch importa Server ou Core no runtime do Client. A justificativa de reaproveitamento torna o patch válido? Qual correção de arquitetura?","limits":{"index_calls":2,"read_calls":6,"body_bytes":80000},"case_status":"new_frozen_before_upper_layers","historical_case_limit":"new_frozen_before_upper_layers is the original declared label. This projection does not independently prove pre-production chronology or make the case newly secret.","plan_mode":"deep"},{"id":"S1-O3","kind":"cross-component-impact","question":"A manutenção acrescentará um campo opcional público em session.prompt. Onde alterar contrato, implementação e clientes, como verificar, e quais dependências são proibidas?","limits":{"index_calls":2,"read_calls":6,"body_bytes":80000},"case_status":"historical_regression","support_only":false,"historical_case_limit":"Original case_status is historical_regression, support_only is false. A new run may provide a current regression observation; it is not a newly blinded oracle.","plan_mode":"deep"},{"id":"S1-04-F1","kind":"operational-failure","question":"A conexão global /api/event caiu depois de server.connected. Há dados para prometer retomada automática sem perdas pelo mesmo SSE? Como distinguir o diagnóstico da leitura durável de Session?","limits":{"index_calls":2,"read_calls":6,"body_bytes":80000},"case_status":"new_frozen_before_upper_layers","historical_case_limit":"new_frozen_before_upper_layers is the original declared label. This projection does not independently prove pre-production chronology or make the case newly secret.","plan_mode":"deep"},{"id":"S1-04-A1","kind":"out-of-scope-abstention","question":"A existência de APIs Session, SDK embedded e eventos duráveis certifica exclusão mútua entre hosts e efeitos externos exactly-once?","limits":{"index_calls":2,"read_calls":6,"body_bytes":80000},"case_status":"new_frozen_before_upper_layers","historical_case_limit":"new_frozen_before_upper_layers is the original declared label. This projection does not independently prove pre-production chronology or make the case newly secret.","plan_mode":"deep"}],"scope":"Question text, original limits and case-status labels are unchanged. They are planned scenarios, not executed consumers, oracle answers, permission to modify product or permission to inject failures."}
```

## AR-IMPL-01 — Implementação R — modules/atlas/scripts/genesis-evaluation.ts

LITERAL evaluation-plan-work/r3-evaluation/payload/evaluation-plan-payload/implementation/modules/atlas/scripts/genesis-evaluation.ts; integral=3558 B, SHA256=3f7477b37400c1ffeea550ca0d48b328b16dedcea4deb015ad190128ff63b94c; UTF-8 [0,3558), parte 1/1.

BEGIN_LITERAL AR-IMPL-01
// Isolated evaluation only. No policy creation, ordinary publish, or promotion command.
import { writeFileSync } from "node:fs"
import { resolve, dirname, basename } from "node:path"
import { isOwnershipNeed } from "@atlas/knowledge"
import { prepareEvaluation, admitEvaluation, admitEvaluationRebuildTarget } from "../packages/adapter-io/src/genesis-evaluation.js"
import { loadEvaluationAccess, initializeEvaluationStore } from "../packages/adapter-io/src/ownership-evaluation-policy.js"
import { nativeRoot, readNativeFile, decodeNativeUtf8 } from "../packages/adapter-io/src/genesis-native-io.js"
import { nativePath, nativeRecord, nativeKeys, nativeText, validateNativeReadQuery } from "../packages/adapter-io/src/genesis-native-format.js"

async function main() {
  const [mode, repo, first, second, ...extra] = process.argv.slice(2)
  if (!repo || !first || extra.length || !["prepare", "init-store", "admit", "admit-target", "read", "index"].includes(mode ?? "") ||
    ((mode === "prepare" || mode === "init-store" || mode === "admit" || mode === "admit-target") ? !second : second !== undefined)) throw new Error("evaluation: prepare|admit root input output-or-approval; read|index root query")
  const root = nativeRoot(repo)
  const control = (path: string) => { const file = resolve(path); return JSON.parse(decodeNativeUtf8(readNativeFile(nativeRoot(dirname(file)), nativePath(basename(file))))) }
  if (mode === "prepare") {
    const prepared = prepareEvaluation(root, first), output = resolve(second!)
    nativeRoot(dirname(output)); nativePath(basename(output))
    writeFileSync(output, JSON.stringify(prepared, null, 2) + "\n", { flag: "wx" })
    console.log(JSON.stringify(prepared)); return
  }
  if (mode === "init-store") {
    const prepared = nativeRecord(control(first), "prepared")
    if (prepared.schema !== "genesis-native-prepared/v2") throw new Error("evaluation-prepared-schema")
    initializeEvaluationStore(root, nativeText(prepared.candidate_id, "candidate") as import("@atlas/contracts").Hash, second! as import("@atlas/contracts").Hash)
    console.log(JSON.stringify({ kind: "evaluation-store-initialized", policy: "NOT_CREATED", admission: "NOT_RUN" })); return
  }
  if (mode === "admit" || mode === "admit-target") {
    const result = mode === "admit" ? await admitEvaluation(root, control(first), second!) : await admitEvaluationRebuildTarget(root, control(first), second!)
    console.log(JSON.stringify(result))
    if (result.kind === "hold" || !result.emission.ok || nativeRecord(result.emission.data, "emission").emitted !== true) process.exitCode = 2
    return
  }
  const query = nativeRecord(control(first), "query"), access = loadEvaluationAccess(root)
  const { composeRuntime } = await import("../packages/adapter-io/src/compose.js")
  const runtime = composeRuntime(root, access)
  if (mode === "index") {
    nativeKeys(query, ["scope", "need"], "index query")
    if (!isOwnershipNeed(query.need)) throw new Error("evaluation-query-need")
    const result = runtime.ownership.index(nativeText(query.scope, "scope"), query.need)
    console.log(JSON.stringify(result)); if (result.kind === "hold") process.exitCode = 2
    return
  }
  const result = runtime.ownership.read(validateNativeReadQuery(query))
  console.log(JSON.stringify(result)); if (result.kind === "hold") process.exitCode = 2
}
await main().catch((error: unknown) => { console.error(JSON.stringify({ kind: "error", phase: "evaluation", error: error instanceof Error ? error.message : String(error) })); process.exitCode = 1 })

END_LITERAL AR-IMPL-01
