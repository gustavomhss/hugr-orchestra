import { expect, test } from "bun:test"
import { MaestroToolResult } from "@orchestra/schema/maestro-tool-result"
import type { SessionMessageToolStateCompleted } from "@/v2-wire"
import { normalizeSessionMessages } from "@/utils/session-message"
import { readDelegations, readGovernance } from "./orchestra-governance-data"

const sessionID = "ses_parent"

// The server persists Tool.make's structured projection beside model content. The normalizer and
// reader see that real boundary here, including old primitive results wrapped by record({ value }).
function observe(input: {
  name: string
  structured?: Record<string, unknown>
  metadata?: SessionMessageToolStateCompleted["metadata"]
  output: string
  outputPaths?: string[]
}) {
  const source = [
    { id: "msg_user", type: "user" as const, time: { created: 1 }, text: "Review this change" },
    {
      id: "msg_parent",
      type: "assistant" as const,
      agent: "maestro",
      model: { id: "m", providerID: "p" },
      time: { created: 2 },
      content: [
        {
          type: "tool" as const,
          id: "call_result",
          name: input.name,
          time: { created: 3, completed: 4 },
          state: {
            status: "completed" as const,
            input: {},
            ...(input.structured ? { structured: input.structured } : {}),
            ...(input.metadata ? { metadata: input.metadata } : {}),
            ...(input.outputPaths ? { outputPaths: input.outputPaths } : {}),
            content: [{ type: "text", text: input.output }] satisfies SessionMessageToolStateCompleted["content"],
          },
        },
      ],
    },
  ]
  const normalized = normalizeSessionMessages(sessionID, source)
  const data = {
    sessionID,
    working: false,
    source,
    messages: normalized.messages,
    parts: (id: string) => normalized.parts.get(id),
  }
  return { governance: readGovernance(data), delegations: readDelegations(data) }
}

test("compact native plan and context projections retain useful content without a text field", () => {
  const plan = {
    goal: "Export reports",
    acceptance: ["Downloads CSV"],
    scope: ["reports"],
    constraints: ["Keep existing formats"],
    assumptions: [],
    risks: ["Large reports"],
  }
  const record = MaestroToolResult.Plan.make({
    schema: "maestro-plan-result-v1",
    planRevisionID: "evt_plan",
    revisionHash: "a".repeat(64),
    plan,
  })
  expect(
    observe({
      name: "maestro_record_plan_revision",
      structured: { ...record },
      output: 'PROPOSED: evt_plan\n\nBindings: {"planRevisionID":"evt_plan"}',
    }).governance.plan,
  ).toMatchObject({ state: "recorded", id: "evt_plan", plan, turnID: "msg_user" })
  const context = MaestroToolResult.Context.make({
    schema: "maestro-context-result-v1",
    contextRecordID: "evt_context",
    contextHash: "b".repeat(64),
    mode: "GROUNDED",
    skillCount: 2,
  })
  expect(
    observe({ name: "maestro_record_context", structured: { ...context }, output: "GROUNDED: evt_context" }).governance
      .context,
  ).toMatchObject({ state: "recorded", id: "evt_context", context: { mode: "GROUNDED", skillCount: 2 } })
})

test("native multiline review findings read from the confirmed projection, not an exact-text verdict guess", () => {
  const finding = { path: "src/drain.ts", line: 41, message: "Two wakes can publish the same result." }
  const result = MaestroToolResult.Review.make({
    schema: "maestro-review-result-v1",
    reviewReceiptID: "evt_review",
    childSessionID: "ses_lucy",
    verdict: "FIX_FIRST",
    findings: [finding],
  })
  const output = "FIX_FIRST: evt_review\n- src/drain.ts:41: Two wakes can publish the same result."
  expect(
    observe({ name: "maestro_request_review", structured: { ...result }, output }).governance.evidence[0],
  ).toMatchObject({
    state: "recorded",
    outcome: "FIX_FIRST",
    id: "evt_review",
    review: { findings: [finding] },
    output,
  })
})

test("old strings and non-receipt reports are retained without a business HOLD or inferred authority", () => {
  const output = 'PROPOSED: evt_text_only\n\nBindings: {"planRevisionID":"evt_text_only"}'
  const plan = observe({ name: "maestro_record_plan_revision", structured: { value: output }, output }).governance.plan
  expect(plan).toMatchObject({ state: "unavailable", reason: "unreadable", output })
  expect(plan?.id).toBeUndefined()
  expect(plan?.plan).toBeUndefined()
  const report = observe({
    name: "maestro_request_review",
    structured: { schema: "maestro-review-text-v1" },
    output: "LUCY_NO_RECEIPT: APPROVE: evt_model_claim",
  }).governance.evidence[0]
  expect(report).toMatchObject({
    state: "unavailable",
    reason: "noReceipt",
    output: "LUCY_NO_RECEIPT: APPROVE: evt_model_claim",
  })
  expect(report.id).toBeUndefined()
  expect(report.outcome).toBeUndefined()
})

test("a malformed typed result cannot fall back to a partial legacy identity", () => {
  const result = observe({
    name: "maestro_record_plan_revision",
    structured: { schema: "maestro-plan-result-v1", planRevisionID: "evt_missing_content" },
    output: "PROPOSED: evt_missing_content",
  })
  expect(result.governance.plan).toMatchObject({ state: "unavailable", reason: "unreadable" })
  expect(result.governance.plan?.id).toBeUndefined()
})

const routing = {
  version: "route-v1",
  catalog: "c".repeat(64),
  profile: { id: "code", source: "request" },
  tier: { id: "standard", source: "risk", signals: [] },
  overlays: [],
  languages: [],
  lenses: [],
  packs: [],
  budget: {
    lensChildren: 3,
    samples: 1,
    verifiers: 1,
    itemsPerLens: 20,
    loadsPerSession: 6,
    candidatesPerChild: 5,
    candidatesPerVerifier: 5,
    toolCallsPerSession: 40,
    probeAttempts: 2,
  },
  deviations: [],
}
const workResult = {
  schema: "review-work-result-v1",
  memberId: "lucy",
  executionSessionId: "ses_lucy",
  authoritySessionId: sessionID,
  mode: "delegated",
  acceptance: { state: "pending" },
  verification: { state: "not-host-verified" },
  card: { parsed: true, messageID: "msg_card" },
  outcome: "done",
  routingDigest: "d".repeat(64),
  review: {
    outcome: "done",
    verdict: "APPROVE",
    profile: "code",
    tier: "standard",
    overlays: [],
    routing,
    scope: { base: "base", head: "head", files: 1, changedLines: 2 },
    findings: [],
    questions: [],
    checks: [],
    coverage: { examined: ["src/drain.ts"], skipped: [] },
    risks: [],
    nextActions: [],
  },
  changes: [],
  checks: [],
  blockers: [],
  risks: [],
  nextActions: [],
  terminal: { reason: "ended" },
  memory: { reads: [], writes: [] },
}
// TaskTool.Output retains its own domain structured result; it is not flattened by Tool.make.
const native = {
  sessionID: "ses_lucy",
  agent: "lucy",
  text: "Review completed.",
  title: "Review the change",
  sessionId: "ses_lucy",
  parentSessionId: sessionID,
  agentId: "lucy",
  structured: { workResult },
}
const modelOutput = `task_id: ses_lucy\n\n<task_result>\n${native.text}\n</task_result>`

test("the exact native Task envelope exposes its retained review card and clean result body", () => {
  const result = observe({ name: "task", structured: native, output: modelOutput })
  expect(result.governance.evidence[0]).toMatchObject({
    kind: "lucy",
    state: "recorded",
    id: "msg_card",
    outcome: "APPROVE",
    extra: "ses_lucy",
    review: { findings: [], routing },
  })
  expect(result.delegations[0]).toEqual({
    key: "call_result",
    messageID: "msg_parent",
    state: "returned",
    output: native.text,
    partial: false,
  })
})

test("native Task parent and execution identities must agree before exposing result details", () => {
  for (const structured of [
    { ...native, parentSessionId: "ses_foreign" },
    { ...native, sessionId: "ses_other" },
    { ...native, structured: { workResult: { ...workResult, executionSessionId: "ses_other" } } },
  ]) {
    const result = observe({ name: "task", structured, output: modelOutput })
    expect(result.governance.evidence[0]).toMatchObject({
      state: "unverified",
      reason: "foreign",
    })
    expect(result.delegations[0]).toMatchObject({ state: "unverified" })
    expect(result.delegations[0].output).toBeUndefined()
  }
  expect(observe({ name: "task", structured: { result: native }, output: modelOutput }).governance.records).toEqual([])
})

test("Claude Agent and legacy Task names read their documented flat host metadata", () => {
  for (const name of ["Agent", "Task"]) {
    const result = observe({
      name,
      metadata: { sessionId: "ses_lucy", parentSessionId: sessionID, claudeCodeDispatch: { seat: "lucy" }, workResult },
      output: "Review returned.",
    })
    expect(result.governance.evidence[0]).toMatchObject({ state: "recorded", id: "msg_card", outcome: "APPROVE" })
    expect(result.delegations[0]).toMatchObject({ state: "returned", output: "Review returned." })
  }
})

test("a background Task contributes call history only and does not claim the child's completion", () => {
  const { structured: ignored, ...handoff } = native
  const result = observe({
    name: "task",
    structured: { ...handoff, background: true, text: "Task started in the background" },
    output: "task_id: ses_lucy\n\n<task_result>\nTask started in the background\n</task_result>",
  })
  expect(result.governance.records).toEqual([])
  expect(result.delegations[0]).toMatchObject({ state: "returned", output: "Task started in the background" })
})

test("retained source text is bounded and canonical output-path truncation stays visible", () => {
  const large = observe({
    name: "task",
    structured: { ...native, text: "x".repeat(20_000) },
    output: "Truncated for model.",
  })
  expect(large.delegations[0].output?.length).toBe(16_384)
  expect(large.delegations[0].partial).toBe(true)
  const old = observe({
    name: "maestro_record_context",
    structured: { value: "Original context" },
    output: "Retained context excerpt",
    outputPaths: ["/managed/context-output"],
  })
  expect(old.governance.context).toMatchObject({
    state: "unavailable",
    output: "Retained context excerpt",
    partial: true,
  })
})
