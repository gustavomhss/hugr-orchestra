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

test("two distinct quoted lines do not attest a swapped Task pairing, even under a matching artifact pin", async () => {
  const second = { id: "AC-10", test: "bun test header" }
  const other = { item: second.id, instruction: "Keep the header." }
  const items = [item, second]
  const links = [link, other]
  const proof = (lines: string[]) => {
    const artifact = lines.join("\r\n")
    return read({ ...task, items, links, artifact, expectedSha256: digest(artifact) })
  }
  expect(await proof([link.instruction, item.test, other.instruction, second.test])).toMatchObject({
    rows: [{ oracle: "quoted" }, { oracle: "quoted" }],
  })
  expect(await proof([link.instruction, second.test, other.instruction, item.test])).toMatchObject({
    identity: "matched", rows: [{ oracle: "unassociated" }, { oracle: "unassociated" }],
  })
  expect(await proof([link.instruction, "unrelated", item.test, other.instruction, second.test])).toMatchObject({
    rows: [{ oracle: "unassociated" }, { oracle: "quoted" }],
  })
})

test("a manual Task cannot bind a repeated label even when the adjacent oracle and artifact pin match", async () => {
  const instruction = "[AC-1] Preserve cents."
  const check = (last: string, separator: string) => {
    const artifact = [instruction, item.test, last].join(separator)
    return read({ ...task, artifact, expectedSha256: digest(artifact), links: [{ ...link, instruction }] })
  }
  for (const separator of ["\n", "\r\n"]) {
    expect(await check("[AC-1] Round cents.", separator)).toMatchObject({
      identity: "matched", rows: [{ instruction: "ambiguous", oracle: "ambiguous" }],
    })
    expect(await check("[AC-10] Keep the header.", separator)).toMatchObject({
      identity: "matched", rows: [{ instruction: "quoted", oracle: "quoted" }],
    })
  }
})

test("a rendered Task binds the exact criterion label, grading kind and immediately following line", async () => {
  const second = { id: "AC-10", test: "Compare the export.", judged: true }
  const items = [item, second]
  const links = [
    { item: item.id, instruction: "[AC-1] Preserve cents." },
    { item: second.id, instruction: "[AC-10] Keep the header." },
  ]
  const firstHeader = "Proposed check for AC-1 (project-root command):"
  const secondHeader = "Proposed check for AC-10 (independent judgment):"
  const proof = (checks: string[]) => read({
    ...task, items, links, artifact: [...links.map((entry) => entry.instruction), ...checks].join("\n"),
  })
  expect(await proof([firstHeader, item.test, secondHeader, second.test])).toMatchObject({
    rows: [{ oracle: "quoted" }, { oracle: "quoted" }],
  })
  expect(await proof([firstHeader, second.test, secondHeader, item.test])).toMatchObject({
    rows: [{ oracle: "unassociated" }, { oracle: "unassociated" }],
  })
  expect(await proof([firstHeader, item.test, secondHeader.replace("independent judgment", "project-root command"), second.test]))
    .toMatchObject({ rows: [{ oracle: "quoted" }, { oracle: "unassociated" }] })
  expect(await proof([firstHeader, item.test, secondHeader, second.test, firstHeader, "other"]))
    .toMatchObject({ rows: [{ oracle: "ambiguous" }, { oracle: "quoted" }] })
  expect(await proof([firstHeader, item.test, secondHeader, second.test, "[AC-1] Different."]))
    .toMatchObject({ rows: [{ instruction: "ambiguous", oracle: "ambiguous" }, { oracle: "quoted" }] })
  expect(await proof([firstHeader.slice(0, -1), item.test, secondHeader, second.test]))
    .toMatchObject({ rows: [{ oracle: "ambiguous" }, { oracle: "ambiguous" }] })
  const shared = "Proposed check for AC-10 (project-root command), AC-1 (project-root command):"
  expect(await read({
    ...task, items: [item, { ...item, id: second.id }], links,
    artifact: [...links.map((entry) => entry.instruction), shared, item.test].join("\n"),
  })).toMatchObject({ rows: [{ oracle: "quoted" }, { oracle: "quoted" }] })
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

test("only an exact ordered raw judge scope can witness a scoped declaration; paths stay private", async () => {
  const paths = ["private-a.json", "private-b.json"]
  const parameter = ["${spec_dir}/private-a.json"]
  const judge = { id: cmd.id, assert: full.assert, judge: item.test, blocking: true }
  const cases: [unknown, string[] | undefined, string][] = [
    [paths, paths, "blocking-scoped-judge-quoted"],
    [paths, undefined, "scope-unpinned"],
    [paths, paths.toReversed(), "scope-drift"],
    [paths, [paths.join(" ")], "scope-drift"],
    [paths, [paths[0]], "scope-drift"],
    [undefined, paths, "scope-drift"],
    [[], paths, "scope-drift"],
    [[], undefined, "blocking-judge-quoted"],
    [parameter, parameter, "parameterized"],
    [parameter, undefined, "parameterized"],
    [["private-a.json\0other"], undefined, "invalid-scope"],
    [[1], undefined, "invalid-scope"],
    ["private-a.json", undefined, "invalid-scope"],
  ]
  for (const [actual, expected, oracle] of cases) {
    const value = JSON.stringify({ work_packages: [{ ...first, checklist: [{ ...judge, paths: actual }] }] })
    const result = await execute("plan-proof-map", {
      ...relay, artifact: value, expectedSha256: digest(value), items: [{ ...item, judged: true }],
      links: [expected ? { ...full, paths: expected } : full],
    })
    expect(result.isError).toBeUndefined()
    expect(JSON.stringify(result)).not.toContain("private-a.json")
    expect(JSON.parse(result.content[0].text)).toMatchObject({ rows: [{ oracle }] })
  }
})

test("judge scope cannot upgrade advisory evidence, bind a Task or change command classification", async () => {
  const paths = ["example.json"]
  const advisory = { id: cmd.id, assert: full.assert, judge: item.test, paths }
  const value = JSON.stringify({ work_packages: [{ ...first, checklist: [advisory] }] })
  const judged = { ...relay, artifact: value, items: [{ ...item, judged: true }] }
  expect(await read({ ...judged, links: [{ ...full, paths }] })).toMatchObject({ rows: [{ oracle: "advisory" }] })
  expect(await sprint({ work_packages: [{ ...first, checklist: [{ ...cmd, paths: ["x\0y"] }] }] })).toMatchObject({
    rows: [{ oracle: "command-quoted" }],
  })
  await denied({ ...task, items: judged.items, links: [{ ...link, paths }] }, "invalid_links")
  await denied({ ...relay, links: [{ ...full, paths }] }, "invalid_links")
  await denied({ ...judged, links: [{ ...full, paths: ["x\0y"] }] })
  await denied({ ...judged, links: [{ ...full, paths: Array(33).fill("x") }] })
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
