import { expect, test } from "bun:test"
import { files, invariants, groups, parseChanges, select } from "./contract"

const changed = (paths: readonly string[]) => paths.map((path) => ({ path, before: "100644", after: "100644", status: "M" }))

test("Rivet gate selects N/A only for harmless ordinary prose", () => {
  expect(select(changed(["docs/guides/prose.md"]))).toEqual({ mode: "na", judge: [] })
  for (const file of ["packages/llm/src/llm.ts", "packages/core/src/session.ts", "modules/continuity/src/v2/strategy.ts", "new-source.ts", "bun.lock", "docs/specs/rivet/identity.md"])
    expect(select(changed([file])).mode).toBe("affected")
})
test("Rivet gate treats workflow, protected oracle and deleted/renamed original paths as judge changes", () => {
  const paths = ["docs/guides/prose.md", ".github/workflows/unrelated.yml", "modules/continuity/test/working-memory-conformance.test.ts"]
  expect(select(changed(paths))).toEqual({ mode: "affected", judge: paths.slice(1).sort() })
  expect(select(changed(["script/guards/rivet-working-memory/contract.ts", "CODEOWNERS", "packages/core/test/fixture/native.ts"])).judge).toHaveLength(3)
})
test("Rivet gate rejects missing or ambiguous changed-path receipts", () => {
  expect(() => parseChanges("not-terminated")).toThrow()
  for (const paths of [[], [""], ["../escape.md"], ["same", "same"], ["/outside"], ["a\\b"], ["docs/x\n.md"]])
    expect(() => select(changed(paths))).toThrow()
})
test("Rivet gate fixed inventory contains twelve obligations, distinct files and real required anchors on both hosts", () => {
  expect(invariants).toHaveLength(12); expect(new Set(files).size).toBe(files.length)
  expect(groups.filter((group) => !group.linuxOnly).some((group) => group.passes.some((anchor) => anchor.name.startsWith("F4 WM09:")))).toBe(true)
  expect(groups.filter((group) => group.linuxOnly).map((group) => group.cwd)).toEqual(["apps/cli"])
  expect(groups.every((group) => group.files.length > 0 && group.passes.length > 0 && group.passes.every((anchor) => group.files.some((file) => anchor.file === "test/" + file)) && new Set(group.passes.map((anchor) => JSON.stringify(anchor))).size === group.passes.length)).toBe(true)
})

test("Rivet gate proves regular non-executable prose from Git mode receipt, not filename", () => {
  const file = "docs/guides/prose.md"
  const sha = "a".repeat(40)
  const record = (before: string, after: string, status: string) => `:${before} ${after} ${sha} ${sha} ${status}\0${file}\0`
  expect(select(parseChanges(record("100644", "100644", "M"))).mode).toBe("na")
  expect(select(parseChanges(record("000000", "100644", "A"))).mode).toBe("na")
  expect(select(parseChanges(record("100644", "000000", "D"))).mode).toBe("na")
  for (const [before, after, status] of [["100644", "100755", "M"], ["100644", "120000", "T"], ["120000", "000000", "D"]])
    expect(select(parseChanges(record(before, after, status))).mode).toBe("affected")
  for (const config of ["bunfig.toml", "packages/core/test/lib/effect.ts", "modules/continuity/package.json", "script/windows-core-runtime.ps1", "packages/core/script/fix-node-pty.ts", "modules/atlas/scripts/fix-scip-types.mjs", ".husky/pre-commit"])
    expect(select(changed([config])).judge).toEqual([config])
})

test("Rivet requires both ownership and mixed-delta cases by exact file, suite and case on both hosts", () => {
  const continuity = groups.filter((group) => group.cwd === "modules/continuity" && !group.linuxOnly)
  expect(continuity).toHaveLength(1)
  const passes = continuity[0].passes
  const requireCase = (file: string, suite: string, name: string) =>
    expect(passes.filter((entry) => entry.name === name)).toEqual([{ file, suite, name }])
  for (const owner of ["user", "agreed"]) {
    requireCase("test/working-memory-domain/domain.test.ts", "working memory domain",
      `guarded ${owner} decision retirement requires fresh owner evidence and allocates a replacement ID`)
    requireCase("test/v2-maintenance.test.ts", "Native Rivet maintenance",
      `native ${owner} decision replacement survives a database reopen without altering independent guarded items`)
  }
  for (const order of ["valid then invalid", "invalid then valid"])
    requireCase("test/v2-maintenance.test.ts", "Native Rivet maintenance",
      `native mixed ${order} exact delta preserves the prior checkpoint without partial coverage`)
})

test("Rivet requires exact native response correction and host refusal cases on both hosts", () => {
  const continuity = groups.filter((group) => group.cwd === "modules/continuity" && !group.linuxOnly)
  expect(continuity).toHaveLength(1)
  const requireCase = (name: string) => expect(continuity[0].passes.filter((entry) => entry.name === name))
    .toEqual([{ file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name }])
  for (const reason of ["invalid-shape", "invalid-source", "protected-item", "invalid-dependency", "invalid-now", "raw-payload", "limit-exceeded"]) {
    requireCase(`native producer corrects ${reason} once on the identical carrier`)
    requireCase(`native producer stops after two ${reason} responses and retains the prior checkpoint`)
  }
  requireCase("native oversized producer stream refuses once without entering response correction")
  requireCase("corrupt wider native closure duplicate hits its fixed local cap and does not fall back to a valid minimum")
  requireCase("actual recall revocation during correction custody prevents second provider and preserves previous checkpoint")
})

test("Rivet requires exact native copied-history cases on both hosts", () => {
  const continuity = groups.filter((group) => group.cwd === "modules/continuity" && !group.linuxOnly)
  expect(continuity).toHaveLength(1)
  const file = "test/working-memory-copied-history.test.ts"
  expect(continuity[0].files.filter((entry) => "test/" + entry === file)).toEqual(["working-memory-copied-history.test.ts"])
  for (const origin of ["fork", "legacy import"]) {
    const name = `native ${origin} retains negative local coverage but never copies owner authority into a new checkpoint`
    expect(continuity[0].passes.filter((entry) => entry.name === name))
      .toEqual([{ file, suite: "Native copied Rivet history", name }])
  }
})

test("Rivet requires exact guarded consumer projection cases on both hosts", () => {
  const continuity = groups.filter((group) => group.cwd === "modules/continuity" && !group.linuxOnly)
  expect(continuity).toHaveLength(1)
  const diagnostic = "test/working-memory-semantic-display-diagnostic.test.ts"
  expect(continuity[0].files.filter((entry) => "test/" + entry === diagnostic)).toEqual(["working-memory-semantic-display-diagnostic.test.ts"])
  expect(files.filter((entry) => entry === "modules/continuity/" + diagnostic)).toHaveLength(1)
  const nativeCases = ["matching", "contradictory"].map((scenario) => ({
    file: diagnostic, suite: "Native Rivet guarded consumer projection",
    name: `native ${scenario} owner paraphrase preserves legacy custody and displays only exact owner quotes on cold and warm consumer turns`,
  }))
  const overlay = { file: "test/working-memory-projection.test.ts", suite: "", name: "native guarded quote-only projection preserves canonical receipt across cold and warm live delegation overlay" }
  for (const anchor of [...nativeCases, overlay]) {
    expect(continuity[0].passes.filter((entry) => entry.name === anchor.name)).toEqual([anchor])
    expect(groups.flatMap((group) => group.passes).filter((entry) => entry.name === anchor.name)).toEqual([anchor])
  }
})


test("Rivet requires exact native directed retirement and three independent owner refusal/custody boundaries on both hosts", () => {
  const continuity = groups.filter((group) => group.cwd === "modules/continuity" && !group.linuxOnly)
  expect(continuity).toHaveLength(1)
  const directed = [
    { file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "native unrelated fresh owner text cannot retire guarded memory" },
    ...["directed owner selection", "owner keeps item", "unrelated question with same choice"].map((scenario) => ({
      file: "test/working-memory-semantic-display-diagnostic.test.ts", suite: "Native Rivet directed retirement",
      name: `native QuestionV2 ${scenario} binds actual durable retirement custody`,
    })),
  ]
  for (const anchor of directed) {
    expect(continuity[0].files.filter((file) => "test/" + file === anchor.file)).toHaveLength(1)
    expect(continuity[0].passes.filter((entry) => entry.name === anchor.name)).toEqual([anchor])
    expect(groups.flatMap((group) => group.passes).filter((entry) => entry.name === anchor.name)).toEqual([anchor])
  }
})
