import { expect, test } from "bun:test"
import { execute } from "../src/registry"

async function report(name: string, input: unknown) {
  const result = await execute(name, input)
  expect(result.isError).toBeUndefined()
  return JSON.parse(result.content[0].text)
}

test("a dependency change leads to an explicit revision and checkable handoff without adopting either", async () => {
  const nodes = [
    { id: "bank", depends_on: [] },
    { id: "ledger", depends_on: ["bank"] },
    { id: "export", depends_on: ["ledger"] },
    { id: "help", depends_on: [] },
  ]
  const shock = await report("plan-wind-tunnel", {
    graph: { coverage: "complete", nodes },
    scenarios: [{ id: "bank-delayed", seeds: ["bank"] }],
  })
  expect(shock.scenarios).toEqual([{
    id: "bank-delayed",
    direct: ["bank"],
    transitive: [{ id: "ledger", via: "bank", depth: 1 }, { id: "export", via: "ledger", depth: 2 }],
    unaffected: ["help"],
    unknown: [],
  }])

  const signature = "a".repeat(64)
  const revision = await report("plan-revision-diff", {
    baseline: { revision: "bank-api", coverage: "complete",
      nodes: nodes.map((node) => ({ ...node, fingerprint: signature })),
    },
    candidate: { revision: "retained-rates", coverage: "complete", nodes: [
      { id: "rates", depends_on: [], fingerprint: "b".repeat(64) },
      { id: "ledger", depends_on: ["rates"], fingerprint: "c".repeat(64) },
      { id: "export", depends_on: ["ledger"], fingerprint: signature },
      { id: "help", depends_on: [], fingerprint: signature },
    ] },
  })
  expect(revision.direct).toEqual([
    { id: "bank", reasons: ["removed"] },
    { id: "ledger", reasons: ["fingerprint", "dependency_removed", "dependency_added"] },
    { id: "rates", reasons: ["added"] },
  ])
  expect(revision.transitive).toEqual([
    { id: "export", via: "ledger", depth: 1, seed: "ledger", side: "candidate" },
  ])
  expect(revision.preserved).toEqual(["help"])

  // This decision is supplied explicitly. Neither impact tool created it or authorized implementation.
  const items = [
    { id: "AC-01", source: "revision:retained-rates#cents", instruction: "Use only the retained rate for each refund.", test: "node test/cents.mjs" },
    { id: "AC-02", source: "revision:retained-rates#export", instruction: "Preserve the existing CSV shape and exact totals.", test: "node test/export.mjs" },
  ]
  const handoff = await report("plan-handoff", {
    target: "relay",
    coverage: "complete",
    baselineSha: "d".repeat(40),
    goal: "Reconcile refunds with retained rates while the bank API is unavailable.",
    exclusions: "Do not change the help page, lockfile or bank integration.",
    reads: ["test/cents.mjs", "test/export.mjs", "ledger.mjs"],
    writes: ["ledger.mjs", "export.mjs"],
    items,
    slices: [
      { id: "ledger", title: "Use retained rates", reads: ["test/cents.mjs"], writes: ["ledger.mjs"], covers: ["AC-01"],
        inputs: [], output: { id: "rows", description: "Rows match the expected cents for the retained rates." }, stop: "Stop on missing rate." },
      { id: "export", title: "Validate the CSV", reads: ["ledger.mjs", "test/export.mjs"], writes: ["export.mjs"], covers: ["AC-02"],
        inputs: [{ from: "ledger", output: "rows" }], output: { id: "csv", description: "CSV agrees with the accepted rows." }, stop: "Keep prior output if evidence is missing." },
    ],
  })
  expect(handoff.scope).toBe("proposal-only")
  expect(handoff.identity).toBe("unknown")
  expect(handoff).not.toHaveProperty("approved")
  const sprint = JSON.parse(handoff.artifact)
  expect(sprint.work_packages[0].instructions).not.toContain(items[1].instruction)
  expect(sprint.work_packages[1].instructions).toContain("Require ledger/rows")
  expect(sprint.work_packages[1].instructions).toContain("Do not change the help page")

  const proof = {
    artifact: handoff.artifact, target: "relay", coverage: "complete", expectedSha256: handoff.sha256, links: handoff.links,
    items: items.map(({ id, test }) => ({ id, test })),
  }
  expect((await report("plan-proof-map", proof)).rows).toMatchObject([
    { id: "AC-01", step: "ledger", oracle: "command-quoted" },
    { id: "AC-02", step: "export", oracle: "command-quoted" },
  ])
  sprint.work_packages[1].checklist[0].cmd = "node test/download.mjs"
  const moved = await report("plan-proof-map", { ...proof, artifact: JSON.stringify(sprint) })
  expect(moved.identity).toBe("stale")
  expect(moved.rows[1]).toMatchObject({ id: "AC-02", oracle: "oracle-drift" })
})
