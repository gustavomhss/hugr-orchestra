import { expect, test } from "bun:test"
import { execute } from "../src/registry"

const task = (id: string, ...deps: string[]) => ({ id, depends_on: deps, fingerprint: "a".repeat(64) })
const changed = (id: string, ...deps: string[]) => ({ ...task(id, ...deps), fingerprint: "b".repeat(64) })
const compare = (before: ReturnType<typeof task>[], after = before) => ({
  baseline: { revision: "v1", coverage: "complete", nodes: before },
  candidate: { revision: "v2", coverage: "complete", nodes: after },
})
const run = (input: unknown) => execute("plan-revision-diff", input)
async function receipt(input: unknown) {
  const result = await run(input)
  expect(result.isError).toBeUndefined()
  return JSON.parse(result.content[0].text) as unknown
}
async function denied(input: unknown, error: string) {
  const result = await run(input)
  expect(result.isError).toBe(true)
  expect(JSON.parse(result.content[0].text)).toMatchObject({ error })
}
const empty = { seeds: [], steps: [] }
const base = {
  scope: "declared-revisions", baseline: "v1", candidate: "v2", coverage: "complete",
  witnessTrees: { baseline: empty, candidate: empty },
}

test("dropped obligations propagate in the baseline, new ones in the candidate, not upstream", async () => {
  const stable = [task("lib"), task("test", "build"), task("ship", "test"), task("lint", "lib")]
  const withEdge = [...stable, task("build", "lib")]
  const without = [...stable, task("build")]
  for (const drop of [true, false]) {
    const side = drop ? "baseline" : "candidate"
    const input = drop ? compare(withEdge, without) : compare(without, withEdge)
    const tree = { seeds: ["build"], steps: [{ id: "ship", via: "test", depth: 2 }, { id: "test", via: "build", depth: 1 }] }
    expect(await receipt(input)).toEqual({
      ...base, direct: [{ id: "build", reasons: [drop ? "dependency_removed" : "dependency_added"] }],
      transitive: [
        { id: "ship", via: "test", depth: 2, seed: "build", side },
        { id: "test", via: "build", depth: 1, seed: "build", side },
      ],
      witnessTrees: { baseline: drop ? tree : empty, candidate: drop ? empty : tree },
      preserved: ["lib", "lint"], unknown: [], next: "review-impact",
    })
  }
})

test("distinguish replacements, changed evidence and dependency rewiring without guessing renames", async () => {
  const before = [task("old"), task("api", "old"), task("app", "api"), task("ui", "app")]
  const after = [task("new"), changed("api", "new"), changed("app", "api"), task("ui", "app")]
  expect(await receipt(compare(before, after))).toEqual({
    ...base, direct: [
      { id: "api", reasons: ["fingerprint", "dependency_removed", "dependency_added"] },
      { id: "app", reasons: ["fingerprint"] },
      { id: "new", reasons: ["added"] },
      { id: "old", reasons: ["removed"] },
    ],
    transitive: [{ id: "ui", via: "app", depth: 1, side: "candidate", seed: "app" }],
    witnessTrees: {
      baseline: { seeds: ["api", "app", "old"], steps: [{ id: "ui", via: "app", depth: 1 }] },
      candidate: { seeds: ["api", "app", "new"], steps: [{ id: "ui", via: "app", depth: 1 }] },
    },
    preserved: [], unknown: [], next: "review-impact",
  })
})

test("fingerprint changes reach the shortest deterministic witness regardless of presentation", async () => {
  const before = [task("a"), task("b"), task("c", "b", "a"), task("d", "a"), task("e", "d", "c")]
  const reordered = [task("e", "c", "d"), task("d", "a"), task("c", "a", "b"), task("b"), task("a")]
  expect(await receipt(compare(before, reordered))).toEqual({
    ...base, direct: [], transitive: [], preserved: ["a", "b", "c", "d", "e"], unknown: [], next: "no-declared-impact",
  })
  const modify = (item: ReturnType<typeof task>) => item.id === "a" ? changed("a") : item
  const result = await receipt(compare(before, reordered.map(modify)))
  expect(result).toEqual(await receipt(compare(reordered, before.map(modify))))
  expect(result).toMatchObject({
    direct: [{ id: "a", reasons: ["fingerprint"] }],
    transitive: [
      { id: "c", via: "a", depth: 1, side: "candidate", seed: "a" },
      { id: "d", via: "a", depth: 1, side: "candidate", seed: "a" },
      { id: "e", via: "c", depth: 2, side: "candidate", seed: "a" },
    ],
    preserved: ["b"],
  })
})

test("one-sided omissions are unknown unless the absent side is complete", async () => {
  const before = [task("old"), task("a", "old"), task("z")]
  const after = [task("new"), task("a"), task("z")]
  const input = compare(before, after)
  const partial = { ...input.candidate, coverage: "partial" }
  expect(await receipt({ ...input, candidate: partial })).toEqual({
    ...base, coverage: "partial", direct: [{ id: "new", reasons: ["added"] }],
    witnessTrees: { baseline: empty, candidate: { seeds: ["new"], steps: [] } },
    transitive: [], preserved: [], unknown: ["a", "old", "z"], next: "complete-projections",
  })
  expect(await receipt({ baseline: { ...input.baseline, coverage: "partial" }, candidate: partial })).toEqual({
    ...base, coverage: "partial", direct: [], transitive: [], preserved: [], unknown: ["a", "new", "old", "z"], next: "complete-projections",
  })
  expect(await receipt({ baseline: { ...input.baseline, coverage: "partial" }, candidate: input.candidate })).toMatchObject({
    direct: [{ id: "a", reasons: ["dependency_removed"] }, { id: "old", reasons: ["removed"] }],
    preserved: [], unknown: ["new", "z"],
  })
})

test("two partial projections cannot be spliced into an invented witness", async () => {
  const input = compare([task("a"), task("b", "a"), task("c")], [changed("a"), task("b"), task("c", "b")])
  expect(await receipt({
    baseline: { ...input.baseline, coverage: "partial" },
    candidate: { ...input.candidate, coverage: "partial" },
  })).toEqual({
    ...base, coverage: "partial", direct: [{ id: "a", reasons: ["fingerprint"] }],
    transitive: [{ id: "b", via: "a", depth: 1, seed: "a", side: "baseline" }],
    witnessTrees: {
      baseline: { seeds: ["a"], steps: [{ id: "b", via: "a", depth: 1 }] },
      candidate: { seeds: ["a"], steps: [] },
    },
    preserved: [], unknown: ["c"], next: "complete-projections",
  })
})

test("reject stale hints, missing fingerprints, payload changes outside the schema and reused labels", async () => {
  const input = compare([task("a")])
  await denied({ ...input, candidate: input.baseline }, "same_revision")
  await denied({ ...input, plan: {} }, "invalid_arguments")
  for (const node of [
    { id: "a", depends_on: [] }, { ...task("a"), fingerprint: "x".repeat(64) },
    { ...task("a"), stale: true }, { ...task("a"), approve: true }, task("a", "a", "a"),
  ]) await denied({ ...input, candidate: { ...input.candidate, nodes: [node] } }, "invalid_arguments")
})

test("validate both DAGs even without impact seeds and fail the entire comparison", async () => {
  await denied(compare([task("x", "y"), task("y", "x")]), "cycle")
  await denied(compare([task("a")], [task("a", "a")]), "self_dependency")
  await denied(compare([task("a")], [task("a", "missing")]), "unknown_dependency")
  await denied(compare([task("a"), task("a")]), "duplicate_node")
  await denied(compare(Array.from({ length: 129 }, (_, i) => task(String(i)))), "invalid_arguments")
  const roots = Array.from({ length: 32 }, (_, i) => "r" + i)
  const dense = [...roots.map((key) => task(key)), ...roots.map((key) => task("child-" + key, ...roots))]
  await receipt(compare(dense))
  await denied(compare(dense, [...dense, task("extra", "r0")]), "edge_limit")
})

test("a baseline path remains reconstructible when its intermediate selects a different candidate root", async () => {
  const input = compare(
    [task("a"), task("b"), task("m", "a"), task("t", "m")],
    [changed("a"), changed("b"), task("m", "b"), task("t")],
  )
  const result = await receipt({
    baseline: { ...input.baseline, coverage: "partial" },
    candidate: { ...input.candidate, coverage: "partial" },
  })
  expect(result).toEqual({
    ...base, coverage: "partial",
    direct: [{ id: "a", reasons: ["fingerprint"] }, { id: "b", reasons: ["fingerprint"] }],
    transitive: [
      { id: "m", side: "candidate", seed: "b", via: "b", depth: 1 },
      { id: "t", side: "baseline", seed: "a", via: "m", depth: 2 },
    ],
    witnessTrees: {
      baseline: { seeds: ["a", "b"], steps: [{ id: "m", via: "a", depth: 1 }, { id: "t", via: "m", depth: 2 }] },
      candidate: { seeds: ["a", "b"], steps: [{ id: "m", via: "b", depth: 1 }] },
    },
    preserved: [], unknown: [], next: "complete-projections",
  })
})

test("two maximum chains retain bounded linear predecessor forests", async () => {
  const ids = Array.from({ length: 128 }, (_, i) => String(i).padStart(64, "0"))
  const chain = ids.map((key, i) => i ? task(key, ids[i - 1]) : task(key))
  const result = await run(compare(chain, [changed(ids[0]), ...chain.slice(1)]))
  expect(result.isError).toBeUndefined()
  expect(result.content[0].text.length).toBeLessThan(128 * 1024)
  const tree = { seeds: [ids[0]], steps: ids.slice(1).map((key, i) => ({ id: key, via: ids[i], depth: i + 1 })) }
  expect(JSON.parse(result.content[0].text).witnessTrees).toEqual({ baseline: tree, candidate: tree })
})
