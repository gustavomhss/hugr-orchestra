import { strictEqual, deepStrictEqual, throws } from "node:assert"
import { test } from "node:test"
import { changes, coverage, inventory, parseTree, partition } from "./own-inventory-core.mjs"

const hash = "a".repeat(40)
const project = (paths, content = {}) => {
  const tree = parseTree(Buffer.from(paths.map(path => "100644 blob " + hash + "\t" + path + "\0").join("")))
  const scope = partition(tree)
  return { scope, units: inventory(scope, path => content[path] ?? "{}").units }
}

test("same-size substitution, boundary rename, new file, nested manifest, dependent closure", () => {
  const content = {
    "packages/a/package.json": '{"name":"a"}',
    "packages/b/package.json": '{"dependencies":{"a":"workspace:*"},"name":"b"}',
    "apps/x/package.json": '{"dependencies":{"b":"*"}}',
  }
  const old = project([...Object.keys(content), "packages/b/original.ts"], content)
  const head = project(["packages/z/package.json", "packages/b/package.json", "apps/x/package.json",
    "packages/b/replacement.ts", "packages/z/inner/package.json"], content)
  const result = changes(old.scope, head.scope, old.units, head.units)
  deepStrictEqual(result.added, ["packages/z", "packages/z/inner"])
  deepStrictEqual(result.removed, ["packages/a"])
  deepStrictEqual(result.dependents, ["apps/x"])
  deepStrictEqual(result.changed, ["packages/b"])
  strictEqual(result.affected.includes("packages/a"), false)
  strictEqual(result.files.added.includes("packages/b/replacement.ts"), true)
  strictEqual(result.files.removed.includes("packages/b/original.ts"), true)
  const removed = project(Object.keys(content).slice(1), content)
  const base = project(Object.keys(content), content)
  deepStrictEqual(changes(base.scope, removed.scope, base.units, removed.units).dependents, ["apps/x", "packages/b"])
})

test("exact ID sets and current anchors, independent of generated outputs and input order", () => {
  const path = "apps/one/new.ts"
  const input = [path, "apps/one/test/fixtures/mock.json", "docs/notes.md", "OWN-SNAPSHOT.json", "docs/atlas-ownership/inventory.json",
    "TERRITORY-CATALOG.json", "modules/atlas/TERRITORY-CATALOG.json"]
  const old = project([path])
  const head = project(input)
  deepStrictEqual(head.units, project(input.toReversed()).units)
  deepStrictEqual(changes(old.scope, head.scope, old.units, head.units).affected, [])
  strictEqual(head.scope.files.size, 1)
  strictEqual(head.scope.excluded.get("TERRITORY-CATALOG.json"), "territory-control")
  strictEqual(head.scope.excluded.get("modules/atlas/TERRITORY-CATALOG.json"), "territory-control")
  deepStrictEqual(head.units[0].members, [path])
  const entry = id => ({ unit: { id }, sourceBlobs: { [path]: hash } })
  const orphan = coverage(head.scope, { units: [entry("apps/two")] }, { units: ["apps/two"] })
  deepStrictEqual(orphan.extra, ["apps/two"])
  deepStrictEqual(orphan.missing, ["apps/one"])
  deepStrictEqual(orphan.unanchored, [path])
  const row = entry("apps/one")
  const catalogue = { units: ["apps/one"] }
  deepStrictEqual(coverage(head.scope, { units: [row] }, catalogue).unanchored, [])
  row.sourceBlobs[path] = "b".repeat(40)
  deepStrictEqual(coverage(head.scope, { units: [row] }, catalogue).unanchored, [path])
  throws(() => coverage(head.scope, { units: [row, row] }, catalogue))
})

test("only a source-bound drill chain is auxiliary; orphan symbols are not units", () => {
  const path = "apps/one/a.ts"
  const current = project([path])
  const ids = ["apps/one", path, path + "::main", path + "::other"]
  const units = ids.map((id, i) => ({
    unit: { id }, sourceBlobs: { [path]: hash },
    pack: { drill: { finer: i < 2 ? [{ id: ids[i + 1] }] : [] } },
  }))
  const result = coverage(current.scope, { units }, { units: ids })
  deepStrictEqual(result.extra, [ids[3]])
  deepStrictEqual(result.missing, [])
  deepStrictEqual(result.unanchored, [])
})

test("changed drill source stays in repair scope even after its owning unit was refreshed", () => {
  const path = "apps/one/a.ts"
  const old = project([path])
  const head = project([path])
  const newHash = "d".repeat(40)
  head.scope.tree.get(path).hash = newHash
  const ids = ["apps/one", path, path + "::entry"]
  const units = ids.map((id, i) => ({
    unit: { id }, sourceBlobs: { [path]: i === 0 ? newHash : hash },
    pack: { drill: { finer: i < 2 ? [{ id: ids[i + 1] }] : [] } },
  }))
  const snapshot = { units }
  deepStrictEqual(changes(old.scope, head.scope, old.units, head.units, snapshot).affected, ["apps/one"])
  const report = () => coverage(head.scope, snapshot, { units: ids })
  deepStrictEqual(report().extra, [])
  deepStrictEqual(report().unanchored, [path])
  units[1].sourceBlobs[path] = newHash
  units[2].sourceBlobs[path] = newHash
  deepStrictEqual(report().unanchored, [])
  delete units[2].sourceBlobs[path]
  deepStrictEqual(report().extra, [ids[2]])
})

test("malformed input cannot become an empty queue, filenames retain whitespace", () => {
  throws(() => parseTree(Buffer.alloc(0)))
  throws(() => project(["../x"]))
  throws(() => project(["apps/a/x", "apps/a/x"]))
  deepStrictEqual([...project(["apps/a/has\na tab\t"]).scope.files.keys()], ["apps/a/has\na tab\t"])
})

test("modified source is reported even when regenerated correctly; auxiliary evidence also invalidates", () => {
  const path = "apps/one/a.ts"
  const guide = "docs/decision.md"
  const old = project([path, guide])
  const head = project([path, guide])
  head.scope.tree.get(guide).hash = "b".repeat(40)
  const row = { unit: { id: "apps/one" }, sourceBlobs: { [path]: hash, [guide]: "b".repeat(40) } }
  const snapshot = { units: [row] }
  const diff = () => changes(old.scope, head.scope, old.units, head.units, snapshot)
  deepStrictEqual(diff().changed, ["apps/one"])
  deepStrictEqual(diff().files.modified, [])
  head.scope.tree.get(path).hash = "c".repeat(40)
  row.sourceBlobs[path] = "c".repeat(40)
  deepStrictEqual(diff().files.modified, [path])
  deepStrictEqual(coverage(head.scope, snapshot, { units: ["apps/one"] }).unanchored, [])
})

test("directory drill binds descendant witnesses without absorbing another unit", () => {
  const path = "apps/one/lib/a.ts"
  const current = project([path])
  const ids = ["apps/one", "apps/one/lib", path, path + "::entry"]
  const units = ids.map((id, i) => ({
    unit: { id }, sourceBlobs: { [path]: hash },
    pack: { drill: { finer: i < 3 ? [{ id: ids[i + 1] }] : [] } },
  }))
  deepStrictEqual(coverage(current.scope, { units }, { units: ids }).extra, [])
  const split = project([path, "apps/one/lib/other/package.json", "apps/one/lib/other/x.ts"])
  const report = coverage(split.scope, { units }, { units: ids })
  deepStrictEqual(report.extra, [ids[1], ids[2], ids[3]])
})
