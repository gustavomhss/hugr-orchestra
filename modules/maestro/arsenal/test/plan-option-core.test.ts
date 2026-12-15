import { expect, test } from "bun:test"
import tool from "../src/tools/plan-option-core"
import { optionCore } from "../src/option-core"
import type { OptionCoreInput } from "../src/option-core"

const items = [
  { id: "R1", source: "counter:print-any-receipt-within-two-seconds-offline" },
  { id: "R2", source: "invoice:exact-final-tax-total" },
  { id: "R3", source: "branch:no-persistent-tax-table" },
  { id: "R4", source: "freeze:no-terminal-binary-change" },
]

function alternative(id: string, violations: string[], missing: string[] = []): OptionCoreInput["options"][number] {
  return {
    id, artifactSha256: id.toLowerCase().repeat(64),
    cells: items.map((item) => ({
      item: item.id, ref: "counter-example/" + id + "/" + item.id,
      state: violations.includes(item.id) ? "violates" : missing.includes(item.id) ? "unknown" : "meets",
    })),
  }
}

// Synthetic offline ERP counter. A needs both a new terminal and a cached table.
// B waits for central confirmation. C prints a provisional, not a final, amount.
const a = alternative("A", ["R3", "R4"])
const b = alternative("B", ["R1"])
const c = alternative("C", ["R2"])
const erp: OptionCoreInput = { revision: "counter-1", coverage: "complete", items, options: [a, b, c] }

test("minimum blocking core is distinct from full reopening sets, including tied cores", async () => {
  expect(tool.effects).toEqual([])
  const response = await tool.handler(erp)
  expect(response.isError).toBeUndefined()
  const report = JSON.parse(response.content[0].text)
  expect(report).toMatchObject({
    scope: "declared-options-only", revision: erp.revision, status: "all-blocked", items, byOption: erp.options,
    core: ["R1", "R2", "R3"],
    necessity: [{ item: "R1", optionId: "B" }, { item: "R2", optionId: "C" }, { item: "R3", optionId: "A" }],
    minimalReopenings: [
      { items: ["R3", "R4"], options: [{ id: "A", missing: [] }] },
      { items: ["R1"], options: [{ id: "B", missing: [] }] },
      { items: ["R2"], options: [{ id: "C", missing: [] }] },
    ],
  })
  expect(optionCore({
    ...erp, items: items.toReversed(),
    options: erp.options.toReversed().map((option) => ({ ...option, cells: option.cells.toReversed() })),
  })).toEqual(report)
  // Resolve R3 alone: R4 is still fatal. Only changing both leaves A unrefuted.
  expect(optionCore({ ...erp, options: [alternative("A", ["R4"]), b, c] })).toMatchObject({ core: ["R1", "R2", "R4"] })
  expect(optionCore({ ...erp, options: [alternative("A", []), b, c] })).toMatchObject({
    status: "unrefuted", survivors: [{ id: "A", missing: [] }],
  })
})

test("inclusion minimal is not minimum cardinality; equal sets group without erasing unknowns", () => {
  const d = alternative("D", ["R3", "R4"], ["R2"])
  const e = alternative("E", ["R1", "R2"])
  expect(optionCore({ ...erp, options: [a, b, c, d, e] })).toMatchObject({
    minimalReopenings: [
      { items: ["R3", "R4"], options: [{ id: "A", missing: [] }, { id: "D", missing: ["R2"] }] },
      { items: ["R1"], options: [{ id: "B", missing: [] }] },
      { items: ["R2"], options: [{ id: "C", missing: [] }] },
    ],
  })
})

test("unknown is never a counterexample and partial coverage never certifies a core", () => {
  const unresolved = optionCore({ ...erp, options: [a, b, alternative("C", [], ["R2"])] })
  expect(unresolved).toMatchObject({ status: "needs-evidence", survivors: [{ id: "C", missing: ["R2"] }] })
  expect(unresolved).not.toHaveProperty("core")
  const partial = optionCore({ ...erp, coverage: "partial" })
  expect(partial).toMatchObject({ status: "UNKNOWN" })
  expect(partial).not.toHaveProperty("minimalReopenings")
  expect(partial).not.toHaveProperty("core")
})

test("reject duplicate identities, missing, orphaned, repeated and uncited cells", () => {
  for (const input of [
    { ...erp, items: [...items, items[0]] },
    { ...erp, options: [a, { ...b, id: a.id }] },
    { ...erp, options: [a, { ...b, artifactSha256: a.artifactSha256 }] },
  ]) expect(optionCore(input)).toEqual({ error: "duplicate_identity" })
  const first = (cells: typeof a.cells) => optionCore({ ...erp, options: [{ ...a, cells }, b] })
  expect(first(a.cells.slice(1))).toEqual({ error: "incomplete_matrix" })
  expect(first([...a.cells, a.cells[0]])).toEqual({ error: "invalid_matrix" })
  expect(first([...a.cells, { ...a.cells[0], item: "absent" }])).toEqual({ error: "invalid_matrix" })
  expect(first([{ ...a.cells[0], ref: " " }])).toEqual({ error: "invalid_reference" })
})

test("search bounds and UTF-8 budgets reject rather than returning a truncated certificate", async () => {
  const expanded = Array.from({ length: 13 }, (_, index) => ({ id: "R" + index, source: "spec" }))
  expect(optionCore({ ...erp, items: expanded })).toEqual({ error: "invalid_arguments" })
  const options = Array.from("abcdef0123456789", (id) => ({
    ...alternative(id, ["R1"]), cells: a.cells.map((entry) => ({ ...entry, ref: "円".repeat(220) })),
  }))
  const nearLimit = { ...erp, options: options.map((option) => ({
    ...option, cells: option.cells.map((entry) => ({ ...entry, ref: "x" })),
  })) }
  // Fill exactly the input budget, leaving no room for even the certificate's scope label.
  let remaining = 32768 - Buffer.byteLength(JSON.stringify(nearLimit))
  for (const entry of nearLimit.options.flatMap((option) => option.cells)) {
    const bytes = Math.min(remaining, 750)
    entry.ref += "円".repeat(Math.floor(bytes / 3)) + "x".repeat(bytes % 3)
    remaining -= bytes
  }
  expect(remaining).toBe(0)
  expect(optionCore(nearLimit)).toEqual({ error: "output_limit" })
  const rejected = await tool.handler({ ...erp, options })
  expect(rejected.isError).toBe(true)
  expect(JSON.parse(rejected.content[0].text)).toMatchObject({ error: "input_limit" })
})
