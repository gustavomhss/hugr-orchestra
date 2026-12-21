import { expect, test } from "bun:test"
import { comparePrepared, parsePrepared } from "../src/commands/handlers/genesis-refresh"

function receipt(digit: string) {
  return {
    schema: "genesis-native-prepared/v1",
    candidate_id: digit.repeat(64),
    candidate: {
      kind: "genesis-native-candidate",
      version: 1,
      repo_root: "/isolated",
      scope: "core",
      transport: { path: "S1/package.json" },
      contract: "c".repeat(64),
      criteria: ["runtime-import-binding"],
      entries: ["stable", "direct", "dependent", "removed"].map((key) => ({
        key, artifact: { result: "a".repeat(64) }, inputs_id: "b".repeat(64),
      })),
    },
  }
}

test("refresh isolates changed results, dependency-only changes and key movement", () => {
  const next = receipt("2")
  next.candidate.entries[1].artifact.result = "e".repeat(64)
  next.candidate.entries[2].inputs_id = "d".repeat(64)
  next.candidate.entries[3].key = "new"
  const report = comparePrepared(parsePrepared(receipt("1")), parsePrepared(next))
  expect(report.identicalTuples).toBe(1)
  expect(report.changes).toEqual([
    { key: "direct", change: "result" }, { key: "dependent", change: "inputs-or-dependencies" },
    { key: "new", change: "added" }, { key: "removed", change: "removed" },
  ])
  expect(report.publication).toBe("not-requested")
})

test("an empty tuple delta does not make a different candidate identical", () => {
  const a = parsePrepared(receipt("1"))
  expect(comparePrepared(a, parsePrepared(receipt("1"))).kind).toBe("unchanged")
  const b = receipt("2")
  b.candidate.criteria.push("more evidence")
  expect(comparePrepared(a, parsePrepared(b))).toMatchObject({ kind: "prepared", changes: [], contractChanged: true })
})

test("invalid previous receipts and inconsistent identities fail closed", () => {
  const a = parsePrepared(receipt("1"))
  const b = receipt("1")
  b.candidate.entries[1].inputs_id = "e".repeat(64)
  expect(() => comparePrepared(a, parsePrepared(b))).toThrow("identity")
  b.candidate.scope = "other"
  expect(() => comparePrepared(a, parsePrepared(b))).toThrow("scope")
  b.candidate.transport.path = "../elsewhere"
  expect(() => parsePrepared(b)).toThrow("relative")
  const duplicate = receipt("3")
  duplicate.candidate.entries.push(duplicate.candidate.entries[0])
  expect(() => parsePrepared(duplicate)).toThrow("duplicate")
  expect(() => parsePrepared(receipt("x"))).toThrow()
})
