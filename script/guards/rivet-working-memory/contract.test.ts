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
