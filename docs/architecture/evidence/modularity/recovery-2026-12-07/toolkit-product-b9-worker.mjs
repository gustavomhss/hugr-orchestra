import fs from "node:fs"
import path from "node:path"
import { createHash } from "node:crypto"
import { pathToFileURL } from "node:url"

// This worker reads source only. It never imports a product module, builds, or runs a product test.
const hash = (value) => createHash("sha256").update(value).digest("hex")
const ordered = (values) => [...new Set(values)].sort()
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const eager = (edge) => !edge.typeOnly && ["import", "export", "import-equals"].includes(edge.syntax)
const sections = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]
const safeRelative = (value) => typeof value === "string" && value.length > 0 && !value.startsWith("/") &&
  !value.includes("\\") && !value.split("/").some((part) => part === ".." || part === "." || part === "") && !/[\0-\x1f\x7f]/.test(value)

function components(nodes, edges) {
  const all = new Set(nodes)
  const next = new Map()
  const back = new Map()
  for (const [from, to] of edges) {
    all.add(from); all.add(to)
    if (!next.has(from)) next.set(from, new Set())
    if (!back.has(to)) back.set(to, new Set())
    next.get(from).add(to); back.get(to).add(from)
  }
  // Iterative Kosaraju avoids call-stack limits on the actual whole-source graph.
  const seen = new Set(), finish = []
  for (const start of [...all].sort()) {
    if (seen.has(start)) continue
    seen.add(start)
    const stack = [{ node: start, children: [...(next.get(start) ?? [])].sort(), at: 0 }]
    while (stack.length) {
      const frame = stack[stack.length - 1]
      if (frame.at === frame.children.length) { finish.push(frame.node); stack.pop(); continue }
      const target = frame.children[frame.at++]
      if (!seen.has(target)) {
        seen.add(target)
        stack.push({ node: target, children: [...(next.get(target) ?? [])].sort(), at: 0 })
      }
    }
  }
  const assigned = new Set(), groups = []
  for (const start of finish.reverse()) {
    if (assigned.has(start)) continue
    const group = [], stack = [start]
    assigned.add(start)
    while (stack.length) {
      const node = stack.pop(); group.push(node)
      for (const target of back.get(node) ?? []) if (!assigned.has(target)) { assigned.add(target); stack.push(target) }
    }
    groups.push(group.sort())
  }
  const cycles = groups.filter((group) => group.length > 1).sort((a, b) => a.join("\0").localeCompare(b.join("\0")))
  return { nodes: all.size, edges: ordered(edges.map(([a, b]) => JSON.stringify([a, b]))).length,
    cycles, selfEdges: ordered(edges.filter(([a, b]) => a === b).map(([a]) => a)) }
}

function reach(nodes, edges, target) {
  const next = new Map()
  for (const [from, to] of edges) {
    if (!next.has(from)) next.set(from, new Set())
    next.get(from).add(to)
  }
  const queue = [], previous = new Map()
  for (const node of nodes) { if (!previous.has(node)) { previous.set(node, null); queue.push(node) } }
  for (let at = 0; at < queue.length; at++) {
    const node = queue[at]
    if (target(node)) {
      const chain = []
      for (let item = node; item !== null; item = previous.get(item)) chain.push(item)
      return chain.reverse()
    }
    for (const to of next.get(node) ?? []) if (!previous.has(to)) { previous.set(to, node); queue.push(to) }
  }
  return null
}

function targetLeaves(value, conditions = []) {
  if (typeof value === "string") return [{ target: value, conditions }]
  if (value === null || value === undefined) return []
  if (Array.isArray(value)) return value.flatMap((item, index) => targetLeaves(item, [...conditions, "array:" + index]))
  if (typeof value === "object") return Object.entries(value).flatMap(([key, item]) => targetLeaves(item, [...conditions, key]))
  throw new Error("Unsupported package target shape")
}

function matchMap(map, request) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return null
  if (Object.prototype.hasOwnProperty.call(map, request)) return { key: request, value: map[request], capture: null }
  const keys = Object.keys(map).filter((key) => {
    const star = key.indexOf("*")
    return star >= 0 && key.indexOf("*", star + 1) < 0 && request.startsWith(key.slice(0, star)) &&
      request.endsWith(key.slice(star + 1)) && request.length >= key.length
  }).sort((a, b) => b.indexOf("*") - a.indexOf("*") || b.length - a.length)
  const key = keys[0]
  if (key === undefined) return null
  return { key, value: map[key], capture: request.slice(key.indexOf("*"), request.length - (key.length - key.indexOf("*") - 1)) }
}

function graphSet(files, edges, members, packageEdges) {
  const literal = edges.filter((edge) => edge.target !== null && files.has(edge.target))
  const select = {
    value: literal.filter(eager),
    type: literal.filter((edge) => edge.typeOnly),
    combined: literal.filter((edge) => eager(edge) || edge.typeOnly),
    allLiteral: literal
  }
  const fileGraphs = Object.fromEntries(Object.entries(select).map(([key, selected]) =>
    [key, components([...files], selected.map((edge) => [edge.file, edge.target]))]))
  const importPackageEdges = edges.filter((edge) => edge.toOwner !== null && edge.fromOwner !== edge.toOwner)
  const packageGraphs = Object.fromEntries(Object.entries({
    valueImports: importPackageEdges.filter(eager),
    typeImports: importPackageEdges.filter((edge) => edge.typeOnly),
    combinedImports: importPackageEdges.filter((edge) => eager(edge) || edge.typeOnly),
    allLiteralImports: importPackageEdges
  }).map(([key, selected]) => [key, components(members.map((member) => member.alias), selected.map((edge) => [edge.fromOwner, edge.toOwner]))]))
  for (const section of sections) packageGraphs[section] = components(members.map((member) => member.alias),
    packageEdges.filter((edge) => edge.section === section).map((edge) => [edge.from, edge.to]))
  packageGraphs.allManifestSections = components(members.map((member) => member.alias), packageEdges.map((edge) => [edge.from, edge.to]))
  packageGraphs.importAndManifestUnion = components(members.map((member) => member.alias), [...importPackageEdges.map((edge) => [edge.fromOwner, edge.toOwner]), ...packageEdges.map((edge) => [edge.from, edge.to])])
  const roots = [...files].filter((file) => file.startsWith("packages/core/"))
  const products = new Set(members.filter((member) => member.spec.layer === "product").map((member) => member.alias))
  const toolkit = "backend-toolkit"
  // The cut specifically forbids the new Toolkit product. Existing unrelated product edges remain visible.
  const targetOwners = new Set([toolkit])
  const ownerPairs = importPackageEdges.map((edge) => [edge.fromOwner, edge.toOwner])
  const pathPairs = literal.map((edge) => [edge.file, edge.target])
  const direct = edges.filter((edge) => edge.fromOwner === "core" && targetOwners.has(edge.toOwner))
  const fileChain = reach(roots, pathPairs, (file) => file.startsWith("modules/backend-toolkit/"))
  const importOwnerChain = reach(["core"], ownerPairs, (owner) => targetOwners.has(owner))
  const manifestChain = reach(["core"], packageEdges.map((edge) => [edge.from, edge.to]), (owner) => targetOwners.has(owner))
  const combinedChain = reach(["core"], [...ownerPairs, ...packageEdges.map((edge) => [edge.from, edge.to])], (owner) => targetOwners.has(owner))
  return { file: fileGraphs, package: packageGraphs, direction: {
    forbiddenProduct: toolkit, registeredProductOwners: [...products].sort(),
    direct: direct.map(({ file, specifier, syntax, typeOnly, target, fromOwner, toOwner }) =>
      ({ file, specifier, syntax, typeOnly, target, fromOwner, toOwner })),
    fileChain, importOwnerChain, manifestChain, combinedChain,
    rejected: direct.length > 0 || fileChain !== null || importOwnerChain !== null || manifestChain !== null || combinedChain !== null
  } }
}

async function imports(root, resolver) {
  const architecture = await import(pathToFileURL(path.join(root, "packages/script/src/module-architecture.ts")).href)
  const checker = await import(pathToFileURL(path.join(root, "packages/script/src/check-module-boundaries.ts")).href)
  const bridge = await import(pathToFileURL(resolver).href)
  return { architecture, checker, resolveEdge: bridge.resolveEdge }
}

async function measure(request) {
  const { architecture, resolveEdge } = await imports(request.canonicalRoot, request.resolver)
  const workspace = architecture.loadWorkspace(request.target)
  const all = new Set(workspace.files)
  assert(workspace.files.length === all.size, "Canonical workspace contains duplicate paths")
  for (const file of request.requiredVisible ?? []) assert(all.has(file), "Canonical reader omitted required overlay path: " + file)
  const scanned = workspace.files.filter((file) => {
    const member = workspace.memberOf(file)
    return member !== undefined && architecture.SOURCE.test(file) &&
      !/(^|\/)node_modules\//.test(file) && !file.startsWith(member.path + "/dist/") &&
      (!file.startsWith("modules/atlas/") || file.startsWith("modules/atlas/boundary/"))
  }).sort()
  const files = new Set(scanned)
  const edges = [], additions = [], unknown = [], sources = [], parseErrors = [], unresolvedAliases = []
  const compressed = (edge, item, extra = {}) => ({
    file: edge.file, specifier: item.specifier, syntax: item.kind, typeOnly: item.typeOnly,
    start: item.start, end: item.end, fromOwner: edge.from.alias, toOwner: edge.to?.alias ?? null,
    target: edge.target ?? null, resolution: edge.kind, ...extra
  })
  const resolveLeaf = (member, file, original, value, conditions, depth = 0) => {
    assert(depth < 8, "Conditional alias recursion exceeded bounded depth")
    if (value.startsWith("#")) {
      const hit = matchMap(member.manifest.imports, value)
      if (!hit) { unresolvedAliases.push({ file, specifier: original.specifier, nested: value }); return [] }
      return targetLeaves(hit.value).flatMap((leaf) => resolveLeaf(member, file, original,
        hit.capture === null ? leaf.target : leaf.target.replaceAll("*", hit.capture), [...conditions, ...leaf.conditions], depth + 1))
    }
    // An imports/exports leaf is relative to the owning package, not to the consumer.
    const anchor = value.startsWith(".") ? member.path + "/__b9_resolve__.ts" : file
    const item = { ...original, specifier: value }
    const resolved = resolveEdge(workspace, all, member, anchor, item)
    resolved.file = file
    const typeOnly = original.typeOnly || conditions.includes("types")
    return [compressed(resolved, { ...original, typeOnly }, { resolution: "conditional-union", conditions, leaf: value })]
  }
  for (const file of scanned) {
    const bytes = fs.readFileSync(path.join(request.target, file))
    const member = workspace.memberOf(file)
    const parsed = architecture.specifiersOf(file, bytes.toString("utf8"))
    sources.push({ path: file, sha256: hash(bytes), bytes: bytes.length, owner: member.alias })
    parseErrors.push(...parsed.errors.map((error) => ({ file, error })))
    unknown.push(...parsed.indeterminate.map(({ kind, start }) => ({ file, kind, start, owner: member.alias })))
    for (const item of parsed.found) {
      const edge = resolveEdge(workspace, all, member, file, item)
      edges.push(compressed(edge, item))
      if (item.specifier.startsWith("#")) {
        const hit = matchMap(member.manifest.imports, item.specifier)
        if (!hit) { unresolvedAliases.push({ file, specifier: item.specifier }); continue }
        for (const leaf of targetLeaves(hit.value)) additions.push(...resolveLeaf(member, file, item,
          hit.capture === null ? leaf.target : leaf.target.replaceAll("*", hit.capture), ["imports:" + hit.key, ...leaf.conditions]))
      } else if (edge.kind === "workspace" && edge.to?.manifest.exports !== undefined) {
        const name = edge.to.name
        const subpath = item.specifier === name ? "." : "./" + item.specifier.slice(name.length + 1)
        const hit = matchMap(architecture.exportsObject(edge.to.manifest.exports), subpath)
        if (!hit) continue
        for (const leaf of targetLeaves(hit.value)) {
          const value = hit.capture === null ? leaf.target : leaf.target.replaceAll("*", hit.capture)
          for (const extra of resolveLeaf(edge.to, file, item, value, ["exports:" + hit.key, ...leaf.conditions]))
            additions.push({ ...extra, fromOwner: member.alias })
        }
      }
    }
  }
  assert(parseErrors.length === 0, "Actual canonical parser reported errors: " + JSON.stringify(parseErrors.slice(0, 5)))
  assert(unresolvedAliases.length === 0, "Unresolved conditional aliases: " + JSON.stringify(unresolvedAliases.slice(0, 5)))
  const names = new Map(workspace.members.map((member) => [member.name, member.alias]))
  const packageEdges = workspace.members.flatMap((member) => sections.flatMap((section) =>
    Object.entries(member.manifest[section] ?? {}).flatMap(([name, value]) => names.has(name) ?
      [{ from: member.alias, to: names.get(name), section, name, value, file: member.path + "/package.json" }] : [])))
  const expanded = [...new Map([...edges, ...additions].map((edge) =>
    [JSON.stringify([edge.file, edge.target, edge.toOwner, edge.specifier, edge.syntax, edge.typeOnly, edge.conditions ?? []]), edge])).values()]
  const omittedSourcePaths = workspace.files.filter((file) => architecture.SOURCE.test(file) && !files.has(file)).sort()
  const primary = graphSet(files, edges, workspace.members, packageEdges)
  const conservative = graphSet(files, expanded, workspace.members, packageEdges)
  return {
    format: 1, label: request.label, sourceCommit: request.sourceCommit, composed: request.composed === true,
    canonical: { reader: "loadWorkspace/specifiersOf/resolveExport", resolverSha256: request.resolverSha256,
      parsed: scanned.length, workspaceFiles: workspace.files.length, sourcesDigest: hash(JSON.stringify(sources)),
      parseErrors: 0, defaultScanScope: true, minFilesUnchanged: 4000, minCrossEdgesUnchanged: 2000 },
    members: workspace.members.map((member) => ({ alias: member.alias, name: member.name, path: member.path, layer: member.spec.layer })),
    sources, edges, conditionalAdditions: additions, expandedEdges: expanded, packageEdges, primary, conservative,
    omittedSourcePaths, indeterminate: unknown,
    targetLimits: edges.filter((edge) => edge.target !== null && !files.has(edge.target)).map((edge) => ({ file: edge.file, specifier: edge.specifier, syntax: edge.syntax, typeOnly: edge.typeOnly, target: edge.target, reason: all.has(edge.target) ? "existing-non-source-or-outside-canonical-scan" : "target-not-found-in-workspace" })),
    unresolvedOwners: edges.filter((edge) => edge.toOwner !== null && edge.target === null).map((edge) => ({ file: edge.file, specifier: edge.specifier, toOwner: edge.toOwner })),
    limits: [
      "The primary graph follows the actual canonical resolver; the separate conservative graph includes every conditional imports/exports alternative.",
      "Conditional union edges can overapproximate a particular runtime. Neither graph proves arbitrary computed loaders.",
      "Value SCCs use static import/export/import-equals. Type and combined graphs are separate; all literal loaders are also measured.",
      "Unregistered source, package dist, node_modules and Atlas non-boundary source are outside the canonical graph scope. Whole-tracked inventory separately retains every tracked file.",
      "Generated provenance is metadata and never supplies a fictitious runtime dependency edge.",
      "The whole-package import graph is conservative: imports from unrelated entry points in one owner can form a path that no single execution traverses."
    ]
  }
}

async function gate(request) {
  const { architecture, checker } = await imports(request.canonicalRoot, request.resolver)
  if (request.mode === "check") {
    const result = checker.check(architecture.loadWorkspace(request.target), () => true)
    return { mode: "check", ...result }
  }
  const result = checker.run({ root: request.target, args: ["--json", "--base", request.base] })
  if (request.guard === true) {
    const guards = await import(pathToFileURL(path.join(request.canonicalRoot, "script/guards/run.ts")).href)
    const report = guards.runGuards({ cwd: request.target, baseRef: request.base,
      approved: (process.env.GUARDRAIL_APPROVED ?? "").split(",").filter(Boolean) })
    return { boundary: result, guard: { code: guards.exitCode(report, false), report: guards.toJson(report) } }
  }
  return { boundary: result }
}

export async function execute(request) {
  assert(request.target !== request.canonicalRoot, "Measurements must use an isolated source clone")
  for (const item of [request.target, request.canonicalRoot, request.resolver, request.output])
    assert(path.isAbsolute(item), "Worker paths must be absolute")
  const result = request.mode === "measure" ? await measure(request) : await gate(request)
  const protectedPrefix = ["ORCHESTRA", "OMNI"].join("_")
  const protectedValues = Object.entries(process.env).filter(([key, value]) =>
    key.startsWith(protectedPrefix) && /(?:NONCE|TOKEN|SCOPE|SECRET|KEY)/.test(key) && typeof value === "string" && value.length >= 16).map(([, value]) => value)
  const scrub = (value, key = "") => {
    if (["excerpt", "match", "text", "environmentVariables"].includes(key)) return "[omitted]"
    if (typeof value === "string") {
      let result = value.replace(new RegExp(protectedPrefix + "[A-Z0-9_]*", "g"), "[private-key]")
      for (const secret of protectedValues) result = result.split(secret).join("[private-value]")
      return result
    }
    if (Array.isArray(value)) return value.map((item) => scrub(item))
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, scrub(item, name)]))
    return value
  }
  fs.writeFileSync(request.output, JSON.stringify(scrub(result)) + "\n", { flag: "wx" })
  return { mode: request.mode, output: request.output, bytes: fs.statSync(request.output).size }
}
if (import.meta.main) {
  const request = JSON.parse(fs.readFileSync(process.argv[2], "utf8"))
  await execute(request)
  console.log("B9_WORKER_COMPLETE")
}
