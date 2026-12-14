import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import type { RelaySprint } from "@orchestra/schema/relay-sprint"
import { execute } from "../src/registry"

const item = { id: "AC-1", test: "bun test cents" }
const link = { item: item.id, instruction: "Preserve cents in the CSV." }
const full = { ...link, step: "csv", control: "money", assert: "No rounding" }
const cmd = { id: full.control, assert: full.assert, cmd: item.test }
const first = { id: full.step, instructions: link.instruction, checklist: [cmd] }
const artifact = JSON.stringify({ work_packages: [first] })
const digest = (value: string) => createHash("sha256").update(value).digest("hex")
const task = { target: "task", coverage: "complete", artifact: [link.instruction, item.test].join("\n"), items: [item], links: [link] }
const relay = { ...task, target: "relay", artifact, expectedSha256: digest(artifact), links: [full] }

async function read(input: unknown) {
  const result = await execute("plan-proof-map", input)
  expect(result.isError).toBeUndefined()
  expect(JSON.stringify(result)).not.toContain(item.test)
  return JSON.parse(result.content[0].text) as unknown
}

async function denied(input: unknown, error = "invalid_arguments") {
  const result = await execute("plan-proof-map", input)
  expect(result.isError).toBe(true)
  expect(JSON.parse(result.content[0].text)).toMatchObject({ error })
}

function sprint(value: RelaySprint.Sprint) {
  return read({ ...relay, artifact: JSON.stringify(value) })
}

test("an exact witness is a supplied quote, never a verdict; the pin covers the original bytes", async () => {
  expect(await read(relay)).toEqual({
    scope: "declaration-only", target: "relay", coverage: "complete", identity: "matched", sha256: digest(artifact),
    rows: [{ id: item.id, step: first.id, control: cmd.id, instruction: "quoted", oracle: "command-quoted" }],
  })
  expect(await read({ ...relay, artifact: artifact + "\n", coverage: "partial" })).toMatchObject({
    coverage: "partial", identity: "stale", sha256: digest(artifact + "\n"),
  })
})

test("a proposed Task uses exact distinct lines, not substrings or inferred checks", async () => {
  expect(await read(task)).toMatchObject({ identity: "unknown", rows: [{ instruction: "quoted", oracle: "quoted" }] })
  expect(await read({ ...task, artifact: task.artifact + "\n" + item.test })).toMatchObject({ rows: [{ oracle: "ambiguous" }] })
  expect(await read({ ...task, artifact: "Never " + task.artifact + " --skip" })).toMatchObject({
    rows: [{ instruction: "absent", oracle: "absent" }],
  })
  expect(await read({ ...task, links: [{ ...link, instruction: item.test }] })).toMatchObject({
    rows: [{ instruction: "ambiguous", oracle: "ambiguous" }],
  })
  const extra = { ...item, id: "AC-10" }
  const extended = { ...task, items: [extra, item] }
  expect(await read(extended)).toEqual(await read({ ...extended, items: [item, extra] }))
  expect(await read(extended)).toMatchObject({ rows: [{ id: item.id }, { id: extra.id, instruction: "unlinked", oracle: "unlinked" }] })
})

test("global brief, self-check, legacy dod and unrelated gates cannot fill a step-local gap", async () => {
  const other = { id: first.id, self_check: [link.instruction], dod: [{ cmd: item.test }], checklist: [{ id: "download", cmd: "bun test download" }] }
  expect(await sprint({ brief: link.instruction, work_packages: [other] })).toMatchObject({
    rows: [{ instruction: "brief-only", oracle: "absent" }],
  })
  expect(await sprint({ work_packages: [other, { ...first, id: "later" }] })).toMatchObject({
    rows: [{ instruction: "other-step", oracle: "other-step" }],
  })
  expect(await sprint({ work_packages: [{ ...first, checklist: null }] })).toMatchObject({ rows: [{ oracle: "absent" }] })
  expect(await sprint({ work_packages: [{ ...first, id: "elsewhere" }] })).toMatchObject({ rows: [{ instruction: "step-absent", oracle: "step-absent" }] })
})

test("macro instructions count only for their own steps and repeated quotes stay ambiguous", async () => {
  const macros = [{ id: "phase", instructions: link.instruction }]
  const wp = { ...first, macro: "phase" }
  expect(await sprint({ macros, work_packages: [{ ...wp, instructions: "Export" }] })).toMatchObject({ rows: [{ instruction: "quoted" }] })
  expect(await sprint({ macros, work_packages: [wp] })).toMatchObject({ rows: [{ instruction: "ambiguous" }] })
})

test("explicit assertion and oracle survive independently; host checks and mixed routes cannot stand in", async () => {
  const judge = { id: cmd.id, assert: full.assert, judge: item.test }
  const cases: [RelaySprint.Control, boolean, string][] = [
    [{ ...cmd, assert: "other" }, false, "assert-drift"],
    [{ ...cmd, cmd: "bun test different" }, false, "oracle-drift"],
    [cmd, true, "kind-drift"],
    [judge, true, "advisory"],
    [{ ...judge, blocking: true }, true, "blocking-judge-quoted"],
    [{ ...cmd, judge: item.test }, false, "conflicting"],
    [{ ...cmd, host_check: "bound" }, false, "conflicting"],
    [{ id: cmd.id, host_check: "bound" }, false, "host-unattested"],
  ]
  for (const [control, judged, oracle] of cases) {
    const value = JSON.stringify({ work_packages: [{ ...first, checklist: [control] }] })
    expect(await read({ ...relay, artifact: value, items: [{ ...item, judged }] })).toMatchObject({ rows: [{ oracle }] })
  }
})

test("ambiguous reference targets, escaped duplicate JSON keys and malformed fields fail closed", async () => {
  for (const value of [
    { work_packages: [first, { id: first.id }] },
    { work_packages: [first], macros: [{ id: "x" }, { id: "x" }] },
    { work_packages: [{ ...first, macro: "missing" }] },
    { work_packages: [{ ...first, checklist: [cmd, cmd] }] },
    { work_packages: [first, { ...first, id: "other" }] },
    { work_packages: [{ ...first, checklist: [{ ...cmd, blocking: 1 }] }] },
    { work_packages: [{ ...first, instructions: 1 }] },
    { work_packages: Array.from({ length: 129 }, (_, i) => ({ id: String(i) })) },
  ]) await denied({ ...relay, artifact: JSON.stringify(value) }, "invalid_relay_projection")
  for (const value of ["{", "[]", '{"work_packages":[{"id":"first","\\u0069d":"last"}]}'])
    await denied({ ...relay, artifact: value }, "invalid_relay_projection")
})

test("bounded arguments reject undeclared data, invalid cross-mode links and duplicate identities", async () => {
  await denied({ ...task, approval: true })
  await denied({ ...task, items: Array(33).fill(item) })
  await denied({ ...task, artifact: "é".repeat(32769) }, "invalid_artifact")
  await denied({ ...task, items: [item, item] }, "invalid_criteria")
  await denied({ ...task, links: [link, link] }, "invalid_links")
  await denied({ ...task, links: [{ ...link, item: "missing" }] }, "invalid_links")
  await denied({ ...task, links: [full] }, "invalid_links")
  await denied({ ...relay, links: [link] }, "invalid_links")
})
