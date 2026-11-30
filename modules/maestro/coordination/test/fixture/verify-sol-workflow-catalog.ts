export * as SolWorkflowCatalog from "./verify-sol-workflow-catalog"

// The actual read-only C11 collector runs after the next plan, against its original Session.
// AFTER_SEQ is the independently captured pre-admission boundary for the new case, never a prior plan's boundary.
// bun verify-sol-workflow-catalog.ts NATIVE_DB SESSION PLAN_ID CASE_HEAD CASE_TREE AFTER_SEQ CALL_EVENT_ID
import { deepStrictEqual, equal, ok } from "node:assert/strict"
import { Database } from "bun:sqlite"
import { Schema } from "effect"
import { MaestroEvent } from "@orchestra/schema/maestro-event"

export const projectID = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
export const documentID = "894f3fb3-d039-4286-95b0-bc612a133ea1"
export const versionID = "ccb17349-52dd-41a1-ab0b-a87e673b80c4"
export const catalogCallOutsideWindow = "The retained native catalog call is absent from the pinned Session window"
export const parameterNames = [
  "SOL_BASE_SOURCE_BLOB",
  "SOL_BASE_TEST_BLOB",
  "SOL_GUARD_BASE",
  "SOL_PLAN_HEAD",
  "SOL_PLAN_TREE",
  "SOL_WORKTREE",
]
const Catalog = Schema.Struct({
  projectID: Schema.Literal(projectID),
  workflows: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      description: Schema.String,
      publishedVersionID: Schema.String,
      parameters: Schema.Array(Schema.String),
    }),
  ),
  unavailable: Schema.Array(Schema.Unknown),
})

const CallData = Schema.Struct({
  sessionID: Schema.String,
  assistantMessageID: Schema.String,
  callID: Schema.String,
  tool: Schema.String,
  input: Schema.Record(Schema.String, Schema.Unknown),
})
const SuccessData = Schema.Struct({
  sessionID: Schema.String,
  assistantMessageID: Schema.String,
  callID: Schema.String,
  content: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
})
const json = Schema.decodeUnknownSync(Schema.UnknownFromJsonString)

export function verifyWorkflowCatalog(value: unknown) {
  const catalog = Schema.decodeUnknownSync(Catalog)(value, { onExcessProperty: "error" })
  equal(catalog.workflows.length, 1, "The exact publication query must resolve one runnable workflow")
  const workflow = catalog.workflows[0]
  ok(workflow)
  equal(workflow.id, documentID)
  equal(workflow.publishedVersionID, versionID)
  deepStrictEqual(workflow.parameters, parameterNames, "Native discovery must expose all six SOL parameters")
  deepStrictEqual(catalog.unavailable, [])
  return catalog
}

export function requireNativeCatalogPins(sequence: string | undefined, callEventID: string | undefined) {
  const afterSeq = Number(sequence)
  ok(sequence && /^[1-9][0-9]*$/.test(sequence) && Number.isSafeInteger(afterSeq),
    "The new case needs its own pre-admission sequence pin")
  ok(callEventID && /^evt_[a-zA-Z0-9_]+$/.test(callEventID),
    "The independently retained native catalog call event pin is required")
  return { afterSeq, callEventID }
}

export function readNativeWorkflowCatalog(
  database: string,
  expected: {
    readonly sessionID: string
    readonly planID: string
    readonly caseHead: string
    readonly caseTree: string
    readonly afterSeq: number
    readonly callEventID: string
  },
) {
  const pins = requireNativeCatalogPins(String(expected.afterSeq), expected.callEventID)
  using db = new Database(database, { readonly: true, strict: true })
  db.exec("BEGIN")
  const session = db
    .query<{ project_id: string }, [string]>("select project_id from session where id = ?")
    .get(expected.sessionID)
  equal(session?.project_id, projectID)
  const plan = db
    .query<
      { seq: number; type: string; data: string },
      [string, string]
    >("select seq, type, data from event where aggregate_id = ? and id = ?")
    .get(expected.sessionID, expected.planID)
  ok(plan, "The exact new plan must exist in the original Session")
  ok(plan.type.startsWith("maestro.plan_revision.recorded."), "The exact new plan event must record a revision")
  const planBody = Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV3.data)(json(plan.data))
  ok(planBody.workflowBinding)
  equal(planBody.id, expected.planID)
  equal(planBody.sessionID, expected.sessionID)
  equal(planBody.workflowBinding.publication.documentID, documentID)
  equal(planBody.workflowBinding.publication.activeVersionID, versionID)
  equal(planBody.workflowBinding.parameters.SOL_PLAN_HEAD, expected.caseHead)
  equal(planBody.workflowBinding.parameters.SOL_PLAN_TREE, expected.caseTree)
  const rows = db
    .query<
      { seq: number; id: string; type: string; data: string },
      [string, number, number]
    >("select seq, id, type, data from event where aggregate_id = ? and seq > ? and seq < ? order by seq")
    .all(expected.sessionID, expected.afterSeq, plan.seq)
  const retained = rows.find((row) => row.id === pins.callEventID && row.type.startsWith("session.next.tool.called."))
  ok(retained, catalogCallOutsideWindow)
  const call = { ...retained, rawData: retained.data, data: Schema.decodeUnknownSync(CallData)(json(retained.data)) }
  equal(call.data.tool, "maestro_workflows", "The retained event is not the native catalog tool call")
  equal(call.data.sessionID, expected.sessionID)
  deepStrictEqual(call.data.input, { workflow: documentID })
  const outcomes = rows
    .filter(
      (row) =>
        row.seq > call.seq &&
        (row.type.startsWith("session.next.tool.success.") || row.type.startsWith("session.next.tool.failed.")),
    )
    .filter(
      (row) =>
        Schema.decodeUnknownSync(Schema.Struct({ callID: Schema.String }))(json(row.data)).callID === call.data.callID,
    )
  equal(outcomes.length, 1, "The exact catalog call must have one durable outcome before plan binding")
  const settled = outcomes[0]
  ok(settled?.type.startsWith("session.next.tool.success."), "Native catalog discovery did not succeed")
  const success = { ...settled, rawData: settled.data, data: Schema.decodeUnknownSync(SuccessData)(json(settled.data)) }
  equal(success.data.sessionID, expected.sessionID)
  equal(success.data.assistantMessageID, call.data.assistantMessageID)
  equal(success.data.content.length, 1, "Catalog output must be one complete text result")
  const text = success.data.content[0]
  ok(text)
  const catalog = verifyWorkflowCatalog(json(text.text))
  const selected = catalog.workflows[0]
  ok(selected)
  deepStrictEqual(Object.keys(planBody.workflowBinding.parameters).toSorted(), selected.parameters)
  return {
    result: "PASS" as const,
    scope: "actual-original-Session-native-catalog-before-new-plan",
    ...expected,
    ...pins,
    projectID,
    documentID,
    publishedVersionID: versionID,
    parameterNames: selected.parameters,
    catalog,
    call,
    success,
    plan: { id: expected.planID, seq: plan.seq, type: plan.type },
  }
}

export function readHistoricalNativeCatalogCall(
  database: string,
  current: ReturnType<typeof readNativeWorkflowCatalog>,
) {
  using db = new Database(database, { readonly: true, strict: true })
  // Select a different actual call and its success from before the current case's lower bound.
  const historical = db.query<{ id: string; seq: number }, [string, number, string, string]>(`
    select called.id, called.seq
    from event as called join event as settled
      on settled.aggregate_id = called.aggregate_id
      and settled.seq > called.seq
      and json_extract(settled.data, '$.callID') = json_extract(called.data, '$.callID')
    where called.aggregate_id = ? and settled.seq <= ?
      and called.type glob 'session.next.tool.called.*'
      and settled.type glob 'session.next.tool.success.*'
      and json_extract(called.data, '$.tool') = 'maestro_workflows'
      and json_extract(called.data, '$.input.workflow') = ?
      and case when json_valid(json_extract(settled.data, '$.content[0].text'))
        then json_extract(json_extract(settled.data, '$.content[0].text'), '$.workflows[0].publishedVersionID')
      end = ?
    order by called.seq desc
    limit 1
  `).get(current.sessionID, current.afterSeq, documentID, versionID)
  ok(historical && historical.seq > 1 && historical.id !== current.callEventID,
    "The current case needs a different successful native catalog call for the same publication")
  // Reuse the positive collector to validate the actual rival and its unique successful outcome.
  const verified = readNativeWorkflowCatalog(database, {
    sessionID: current.sessionID,
    planID: current.planID,
    caseHead: current.caseHead,
    caseTree: current.caseTree,
    afterSeq: historical.seq - 1,
    callEventID: historical.id,
  })
  ok(verified.call.seq === historical.seq && verified.success.seq <= current.afterSeq,
    "The different catalog call and success must precede the current case")
  return verified
}

if (import.meta.main) {
  if (process.env.GITHUB_ACTIONS !== "true" || process.env.RUNNER_OS !== "Linux" || process.platform !== "linux")
    throw new Error("Collect native catalog proof only on the actual GitHub Actions Linux operator host")
  for (const coordinate of [
    process.env.GITHUB_RUN_ID,
    process.env.ORCHESTRA_REVIEW_CI_JOB_ID,
    process.env.GITHUB_RUN_ATTEMPT,
  ])
    ok(coordinate && /^[1-9][0-9]*$/.test(coordinate), "Actual Actions run, Linux job and attempt are required")
  const [, , database = "", sessionID = "", planID = "", caseHead = "", caseTree = "", sequence, callEventID] =
    Bun.argv
  const proof = readNativeWorkflowCatalog(database, {
    sessionID,
    planID,
    caseHead,
    caseTree,
    ...requireNativeCatalogPins(sequence, callEventID),
  })
  console.log(
    JSON.stringify({
      ...proof,
      collectorSHA256: new Bun.CryptoHasher("sha256")
        .update(await Bun.file(import.meta.path).arrayBuffer())
        .digest("hex"),
      actions: {
        run: process.env.GITHUB_RUN_ID,
        job: process.env.ORCHESTRA_REVIEW_CI_JOB_ID,
        attempt: process.env.GITHUB_RUN_ATTEMPT,
      },
    }),
  )
}
