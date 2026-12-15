import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Effect, Schema } from "effect"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { UpstreamArsenal } from "@orchestra/core/tool/upstream-arsenal"
import { Arsenal } from "@orchestra/maestro-arsenal"
import { AuthoringGraph } from "@orchestra/relay/authoring/graph"
import { AuthoringLint } from "@orchestra/relay/authoring/lint"
import { RelayAuthoring } from "@orchestra/schema/relay-authoring"
import { UpstreamProposal } from "../src/upstream-proposal"

const first = { id: "AC-1", source: "spec:1", instruction: "Preserve café labels.", test: "node labels.mjs" }
const later = { id: "AC-2", source: "spec:2", instruction: "Retain CSV column order.", test: "node columns.mjs" }
const judge = { id: "AC-3", source: "spec:3", instruction: "Check the export against the legacy rows.",
  test: "Compare values and exact column order.", judged: true, context: ["export.mjs", "legacy.csv"] }
const request = {
  target: "relay", coverage: "complete", baselineSha: "a".repeat(40),
  goal: "Preserve export compatibility.", exclusions: "No API changes.",
  reads: ["labels.mjs", "columns.mjs", "export.mjs", "legacy.csv"], writes: ["export.mjs"],
  items: [first, later, judge],
  scenarios: [{ id: "normalize-unavailable", seeds: ["labels"] }],
  slices: [
    {
      id: "labels", title: "Normalize labels", reads: ["labels.mjs"], writes: ["export.mjs"],
      covers: [first.id], inputs: [], output: { id: "rows", description: "Normalized records" },
      stop: "Return the first divergent label.",
    },
    {
      id: "verify", title: "Compare columns", reads: ["export.mjs", "columns.mjs", "legacy.csv"], writes: [],
      covers: [later.id, judge.id], inputs: [{ from: "labels", output: "rows" }],
      output: { id: "report", description: "Column comparison" }, stop: "Report column drift.",
    },
  ],
}

async function invoke(name: "plan-handoff" | "plan-proof-map", input: unknown) {
  const descriptor = await Arsenal.describe(name)
  const selected = await Effect.runPromise(Effect.fromResult(UpstreamArsenal.selected(name, descriptor)))
  const result = await Arsenal.execute(selected.name, input)
  expect(result.isError).toBeUndefined()
  return Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(result.content[0].text)
}

const compose = async () => Schema.decodeUnknownSync(Schema.Struct({
  scope: Schema.Literal("proposal-only"),
  artifact: Schema.String,
  sha256: Schema.String,
  links: Schema.Array(Schema.Unknown),
  impact: Schema.Unknown,
}))(await invoke("plan-handoff", request))

// A local inactive document, not a publication. Admission checks the same graph the
// authoring surface would project. No store, execution Session, arm or shell is opened.
async function draft(proposal: ReturnType<typeof UpstreamProposal.inspect>) {
  const graph = await Effect.runPromise(AuthoringGraph.project("Export compatibility", proposal.sprint))
  const stamp = "2026-01-01T00:00:00.000Z"
  return Schema.decodeUnknownSync(RelayAuthoring.Document)({
    ...graph, id: "local-proposal", versionId: "draft", versionCounter: 1,
    isArchived: false, active: false, activeVersionId: null, createdAt: stamp, updatedAt: stamp,
  })
}
const noSkill: AuthoringGraph.SkillResolver = () => Effect.die("Unexpected skill dependency")

test("the byte-pinned proposal retains ordered step-local controls through native Relay draft admission", async () => {
  const handoff = await compose()
  const bytes = Buffer.from(handoff.artifact, "utf8")
  const inspected = UpstreamProposal.inspect(bytes)
  expect(inspected.schemaIdentifier).toBe("RelaySprint.Sprint")
  expect(inspected.byteLength).toBe(bytes.byteLength)
  expect(inspected.byteLength).toBeGreaterThan(handoff.artifact.length)
  expect(inspected.digest).toBe(createHash("sha256").update(bytes).digest("hex"))
  expect(inspected.digest).toBe(handoff.sha256)
  expect(handoff.impact).toMatchObject({
    scope: "only-this-proposed-workflow", artifactSha256: inspected.digest,
    scenarios: [{ id: "normalize-unavailable", affectedItems: [first.id, later.id, judge.id] }],
  })
  expect(AuthoringLint.lint(inspected.sprint)).toEqual([])

  const document = await draft(inspected)
  const admitted = await Effect.runPromise(RelayWorkflowBinding.admission(document, noSkill))
  expect(AuthoringLint.lint(admitted)).toEqual([])
  expect(admitted.work_packages).toEqual(inspected.sprint.work_packages)
  expect(admitted.work_packages.map((wp) => wp.id)).toEqual(["labels", "verify"])
  const [start, finish] = admitted.work_packages
  expect(start.checklist).toEqual([{ id: first.id, assert: first.instruction, cmd: first.test }])
  expect(finish.checklist).toEqual([
    { id: later.id, assert: later.instruction, cmd: later.test },
    { id: judge.id, assert: judge.instruction, judge: judge.test, blocking: true, paths: judge.context, context: judge.context },
  ])
  expect(start.instructions).toContain(first.instruction)
  expect(finish.instructions).toContain("Require labels/rows: Normalized records")
  expect(finish.instructions).toContain(later.instruction)
  // Check only the brief and first WP. The complete draft intentionally contains all WPs.
  const initial = JSON.stringify([admitted.brief, start])
  for (const value of [later.id, later.source, later.instruction, "columns.mjs", "Compare columns", "Column comparison", "Report column drift.",
    judge.id, judge.source, judge.test, "legacy.csv"])
    expect(initial).not.toContain(value)

  const proof = (artifact: string) => invoke("plan-proof-map", {
    target: "relay", coverage: "complete", artifact, expectedSha256: inspected.digest, links: handoff.links,
    items: [{ id: first.id, test: first.test }, { id: later.id, test: later.test },
      { id: judge.id, test: judge.test, judged: true }],
  })
  expect(await proof(handoff.artifact)).toMatchObject({
    identity: "matched", sha256: inspected.digest,
    rows: [
      { id: first.id, step: start.id, control: first.id, instruction: "quoted", oracle: "command-quoted" },
      { id: later.id, step: finish.id, control: later.id, instruction: "quoted", oracle: "command-quoted" },
      { id: judge.id, step: finish.id, control: judge.id, instruction: "quoted", oracle: "blocking-scoped-judge-quoted" },
    ],
  })
  // Structural equivalence does not rescue a byte pin.
  const changed = handoff.artifact + "\n"
  const rewritten = UpstreamProposal.inspect(Buffer.from(changed))
  expect(rewritten.sprint).toEqual(inspected.sprint)
  expect(rewritten.digest).not.toBe(inspected.digest)
  expect(await proof(changed)).toMatchObject({ identity: "stale", sha256: rewritten.digest })

  // A different, still nontrivial command passes draft lint but loses its exact witness.
  const swapped = handoff.artifact.replace(first.test, "node replacement.mjs")
  expect(AuthoringLint.lint(UpstreamProposal.inspect(Buffer.from(swapped)).sprint)).toEqual([])
  expect(await proof(swapped)).toMatchObject({
    identity: "stale",
    rows: [
      { id: first.id, oracle: "oracle-drift" },
      { id: later.id, oracle: "command-quoted" },
      { id: judge.id, oracle: "blocking-scoped-judge-quoted" },
    ],
  })
})

test("a decodable proposal stripped of a command fails both lint and native admission", async () => {
  const handoff = await compose()
  const damaged = UpstreamProposal.inspect(Buffer.from(handoff.artifact.replace(first.test, "")))
  expect(damaged.digest).not.toBe(handoff.sha256)
  expect(AuthoringLint.lint(damaged.sprint)).toContainEqual(expect.objectContaining({
    wp: "labels", severity: "error", category: "ungated",
  }))
  const document = await draft(damaged)
  const refusal = await Effect.runPromise(RelayWorkflowBinding.admission(document, noSkill).pipe(Effect.flip))
  expect(refusal.code).toBe("control-empty")
})
