import { arraySchema, objectSchema } from "./contract"
import type { JsonSchema } from "./contract"

interface Scenario { id: string; seeds: string[] }
export interface WindTunnelInput {
  graph: { coverage: "complete" | "partial"; nodes: { id: string; depends_on: string[] }[] }
  scenarios: Scenario[]
}

const id: JsonSchema = { type: "string", minLength: 1, maxLength: 64, pattern: "^[A-Za-z0-9][A-Za-z0-9_.:-]*$" }
const node = objectSchema({ id, depends_on: { ...arraySchema(id, 0, 127), uniqueItems: true } }, ["id", "depends_on"])
export function scenarioSchema(maxSeeds: number) {
  return objectSchema({ id, seeds: { ...arraySchema(id, 1, maxSeeds), uniqueItems: true } }, ["id", "seeds"])
}

export const windTunnelSchema = objectSchema({
  graph: objectSchema({
    coverage: { type: "string", enum: ["complete", "partial"] },
    nodes: arraySchema(node, 1, 128),
  }, ["coverage", "nodes"]),
  scenarios: arraySchema(scenarioSchema(128), 1, 8),
}, ["graph", "scenarios"])

type Consumers = Map<string, string[]>

// Check the whole projection, including components unreachable from every seed.
function cyclic(consumers: Consumers, graph: WindTunnelInput["graph"]) {
  const counts = new Map(graph.nodes.map((task) => [task.id, task.depends_on.length]))
  const ready = graph.nodes.filter((task) => !task.depends_on.length).map((task) => task.id)
  for (const provider of ready) {
    for (const child of consumers.get(provider) ?? []) {
      const remaining = (counts.get(child) ?? 0) - 1
      counts.set(child, remaining)
      if (!remaining) ready.push(child)
    }
  }
  return ready.length !== graph.nodes.length
}

function project(consumers: Consumers, ids: string[], complete: boolean, input: Scenario) {
  // Sorted roots and outgoing edges visit equal-length paths in lexical path
  // order. First discovery wins. A single predecessor per reached non-root
  // suffices to reconstruct each shortest witness without copying long paths.
  const direct = [...input.seeds].sort()
  const depths = new Map(direct.map((seed) => [seed, 0]))
  const queue = [...direct]
  const transitive: { id: string; via: string; depth: number }[] = []
  for (const via of queue) {
    const depth = (depths.get(via) ?? 0) + 1
    for (const child of consumers.get(via) ?? []) {
      if (depths.has(child)) continue
      depths.set(child, depth)
      queue.push(child)
      transitive.push({ id: child, via, depth })
    }
  }
  const unreached = ids.filter((key) => !depths.has(key))
  return { id: input.id, direct, transitive, unaffected: complete ? unreached : [], unknown: complete ? [] : unreached }
}

/** Registry validates windTunnelSchema first. Neither coverage mode allows dangling references. */
export function projectScenarios(input: WindTunnelInput) {
  const graph = input.graph
  const ids = graph.nodes.map((task) => task.id).sort()
  if (new Set(ids).size !== ids.length) return { error: "duplicate_node" }
  const scenarios = new Map(input.scenarios.map((item) => [item.id, item]))
  if (scenarios.size !== input.scenarios.length) return { error: "duplicate_scenario" }
  if (graph.nodes.reduce((sum, task) => sum + task.depends_on.length, 0) > 1024) return { error: "edge_limit" }
  const consumers: Consumers = new Map(ids.map((key) => [key, []]))
  for (const task of graph.nodes) {
    for (const provider of task.depends_on) {
      if (provider === task.id) return { error: "self_dependency" }
      const children = consumers.get(provider)
      if (!children) return { error: "unknown_dependency" }
      children.push(task.id)
    }
  }
  if (cyclic(consumers, graph)) return { error: "cycle" }
  if (input.scenarios.some((item) => item.seeds.some((key) => !consumers.has(key)))) return { error: "unknown_seed" }
  for (const children of consumers.values()) children.sort()
  return {
    scope: "declared-graph",
    coverage: graph.coverage,
    scenarios: [...scenarios.values()]
      .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      .map((item) => project(consumers, ids, graph.coverage === "complete", item)),
  }
}
