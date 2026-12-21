import { expect, test } from "bun:test"
import { execute } from "../src/registry"

const run = (input: unknown) => execute("plan-wind-tunnel", input)
const task = (id: string, ...deps: string[]) => ({ id, depends_on: deps })
const trial = (id: string, ...seeds: string[]) => ({ id, seeds })
const nodes = [task("e", "b", "c"), task("c", "z"), task("z"), task("a"), task("b", "a"), task("q")]
const graph = { coverage: "complete", nodes }
const scenarios = [trial("single", "c"), trial("both", "z", "a")]
const input = { graph, scenarios }

async function receipt(value: unknown) {
  const result = await run(value)
  expect(result.isError).toBeUndefined()
  return JSON.parse(result.content[0].text) as unknown
}

async function denied(value: unknown, code = "invalid_arguments") {
  const result = await run(value)
  expect(result.isError).toBe(true)
  expect(JSON.parse(result.content[0].text)).toMatchObject({ error: code })
}

test("downstream impact is isolated per scenario and stable under all input orderings", async () => {
  const expected = {
    scope: "declared-graph", coverage: "complete",
    scenarios: [
      {
        id: "both", direct: ["a", "z"],
        transitive: [{ id: "b", via: "a", depth: 1 }, { id: "c", via: "z", depth: 1 }, { id: "e", via: "b", depth: 2 }],
        unaffected: ["q"], unknown: [],
      },
      { id: "single", direct: ["c"], transitive: [{ id: "e", via: "c", depth: 1 }], unaffected: ["a", "b", "q", "z"], unknown: [] },
    ],
  }
  expect(await receipt(input)).toEqual(expected)
  const reversed = nodes.map((item) => task(item.id, ...[...item.depends_on].reverse())).reverse()
  const flipped = scenarios.map((item) => trial(item.id, ...[...item.seeds].reverse())).reverse()
  expect(await run({ graph: { ...graph, nodes: reversed }, scenarios: flipped })).toEqual(await run(input))
})

test("partial never asserts independence; direct outranks indirect and shortest outranks lexical", async () => {
  const partial = { coverage: "partial", nodes: [...nodes, task("f", "a", "z"), task("g", "b", "z")] }
  expect(await receipt({ graph: partial, scenarios: [trial("x", "z", "a", "c")] })).toEqual({
    scope: "declared-graph", coverage: "partial",
    scenarios: [{
      id: "x", direct: ["a", "c", "z"],
      transitive: [
        { id: "b", via: "a", depth: 1 }, { id: "f", via: "a", depth: 1 },
        { id: "e", via: "c", depth: 1 }, { id: "g", via: "z", depth: 1 },
      ],
      unaffected: [], unknown: ["q"],
    }],
  })
})

test("reject invalid graphs even outside the affected component, with no partial receipts", async () => {
  for (const coverage of ["partial", "complete"]) {
    const extra = (...more: typeof nodes) => ({ graph: { coverage, nodes: [...nodes, ...more] }, scenarios })
    await denied(extra(task("a")), "duplicate_node")
    await denied(extra(task("bad", "bad")), "self_dependency")
    await denied(extra(task("u", "v"), task("v", "u")), "cycle")
    await denied(extra(task("bad", "missing")), "unknown_dependency")
    await denied(extra(task("dup", "q", "q")))
    await denied({ graph: { coverage, nodes }, scenarios: [...scenarios, trial("x", "missing")] }, "unknown_seed")
    await denied({ graph: { coverage, nodes }, scenarios: [...scenarios, trial("both", "q")] }, "duplicate_scenario")
  }
})

test("reject malformed inputs, implicit coverage, extra authority and over-budget projections", async () => {
  for (const value of [
    { ...input, plan: {} }, { ...input, dispatch: true }, { graph: { nodes }, scenarios },
    { graph: { coverage: "live", nodes }, scenarios }, { graph: { ...graph, nodes: [] }, scenarios },
    { graph: { ...graph, nodes: [{ ...task("a"), command: "build" }] }, scenarios },
    { graph, scenarios: [] }, { graph, scenarios: [trial("x")] }, { graph, scenarios: [trial("x", "a", "a")] },
    { graph, scenarios: [{ ...trial("x", "a"), approve: true }] },
    { graph, scenarios: Array.from({ length: 9 }, (_, i) => trial(String(i), "a")) },
    { graph: { ...graph, nodes: Array.from({ length: 129 }, (_, i) => task(String(i))) }, scenarios },
  ]) await denied(value)
  for (const id of ["", " ", "a\nb", "a".repeat(65)]) await denied({ graph, scenarios: [trial(id, "a")] })
})

test("1024 edges allowed, one more refused", async () => {
  const roots = Array.from({ length: 32 }, (_, i) => "r" + i)
  const leaves = roots.map((key) => task("child-" + key, ...roots))
  const dense = [...roots.map((key) => task(key)), ...leaves]
  const bounded = { graph: { ...graph, nodes: dense }, scenarios: [trial("dense", "r0")] }
  await receipt(bounded)
  await denied({ ...bounded, graph: { ...graph, nodes: [...dense, task("extra", "r0")] } }, "edge_limit")
})

test("maximum chain stores one predecessor per step instead of quadratic witness arrays", async () => {
  const ids = Array.from({ length: 128 }, (_, i) => String(i).padStart(64, "0"))
  const chain = ids.map((key, i) => i ? task(key, ids[i - 1]) : task(key))
  const trials = ids.slice(0, 8).map((key) => trial(key, ids[0]))
  const result = await run({ graph: { ...graph, nodes: chain }, scenarios: trials })
  expect(result.isError).toBeUndefined()
  expect(result.content[0].text.length).toBeLessThan(256 * 1024)
  expect(JSON.parse(result.content[0].text)).toEqual({
    scope: "declared-graph", coverage: "complete",
    scenarios: trials.map((item) => ({
      id: item.id, direct: [ids[0]], unknown: [], unaffected: [],
      transitive: ids.slice(1).map((key, i) => ({ id: key, via: ids[i], depth: i + 1 })),
    })),
  })
})
