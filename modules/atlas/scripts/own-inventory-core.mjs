import { dirname } from "node:path/posix"

// No workspace globs, filesystem traversal or knowledge-store reads. The two trees
// include both halves of a rename even when diff.renameLimit or heuristics differ.
export function parseTree(bytes) {
  const text = new TextDecoder("utf8", { fatal: true }).decode(bytes)
  if (!text.endsWith("\0")) throw Error("missing or truncated ls-tree -rz input")
  const tree = new Map()
  for (const record of text.slice(0, -1).split("\0")) {
    const match = /^(100644|100755|120000|160000) (blob|commit) ([a-f0-9]{40})\t(.+)$/s.exec(record)
    if (!match || (match[1] === "160000") !== (match[2] === "commit")) throw Error("invalid Git entry")
    const path = match[4]
    if (tree.has(path) || path.split("/").some(part => ["", ".", "..", ".git"].includes(part))) {
      throw Error("ambiguous Git path")
    }
    tree.set(path, { mode: match[1], hash: match[3] })
  }
  return tree
}

const manifest = /(^|\/)(package\.json|Cargo\.toml|go\.mod|pyproject\.toml)$/
const auxiliary = /(^|\/)(docs|specs|tests?|e2e|fixtures?)(\/|$)/
const generated = /^(packages\/client\/src\/generated(-effect)?|modules\/atlas\/boundary\/src\/generated|packages\/script\/generated)\//
const controls = ["packages/core/src/session", "script/guards", "modules/atlas/harness", ".github/workflows"]

function isManifest(path) {
  return manifest.test(path) && (!auxiliary.test(path) || path === "modules/atlas/packages/e2e/package.json")
}

function exclusion(path, mode) {
  if (mode === "120000" || mode === "160000") return "non-regular"
  if (/^(modules\/atlas\/)?TERRITORY-CATALOG\.json$/.test(path)) return "territory-control"
  if (path === "docs/atlas-ownership/inventory.json") return "own-output"
  if (/^(modules\/atlas\/)?(OWN-SNAPSHOT\.json$|\.orchestra\/skills\/own\/)/.test(path)) return "own-output"
  if (/^(\.atlas\/|\.atlas-(usage|knowledge)-run\.json$)/.test(path)) return "state"
  if (/(^|\/)(vendor|node_modules|third_party)\//.test(path)) return "vendor"
  if (generated.test(path)) return "generated"
  if (path.startsWith("modules/relay/test/golden/") && !path.startsWith("modules/relay/test/golden/generate/")) return "fixture"
  if (/(^|\/)(fixtures?|__snapshots__)\//.test(path) && /(^|\/)(test|tests|e2e|docs|harness|readme-check)\//.test(path)
    && !path.endsWith("/build-fixture.mjs")) return "fixture"
  if (path.startsWith("specs/atlas-ui/mock/")) return "fixture"
  if (mode === "100755" || /\.(?:[cm]?[jt]sx?|py|sh|ps1|rb|go|rs|c|cpp|java|sql|nix)$/.test(path)) return
  if (/(^|\/)(docs|specs)\//.test(path)) return "reference"
  if (/^([^/]+\.md|LICENSE|NOTICE)$/.test(path)) return "reference"
}

function unit(path, roots) {
  for (let id = dirname(path); id !== "."; id = dirname(id)) {
    if (roots.has(id)) return id
  }
  const parts = path.split("/")
  if (parts.length < 2) return "."
  if (parts.length > 3 && /^modules\/(specialists|engine-adapters|maestro)\//.test(path)) return parts.slice(0, 3).join("/")
  if (parts.length > 2 && /^(apps|modules|packages|native|tooling)\//.test(path)) return parts.slice(0, 2).join("/")
  return parts[0]
}

export function partition(tree) {
  const entries = [...tree.keys()].sort()
  const excluded = new Map()
  const roots = new Set(controls)
  for (const path of entries) {
    const reason = exclusion(path, tree.get(path).mode)
    if (reason) excluded.set(path, reason)
    if (!reason && isManifest(path)) roots.add(dirname(path))
  }
  const files = new Map()
  const byId = new Map()
  for (const path of entries) {
    if (excluded.has(path)) continue
    const id = unit(path, roots)
    files.set(path, id)
    if (!byId.has(id)) byId.set(id, [])
    byId.get(id).push(path)
  }
  return { tree, files, byId, excluded }
}

function declarations(path, text) {
  if (path.endsWith("package.json")) {
    const pkg = JSON.parse(text)
    return { name: pkg.name, refs: ["dependencies", "optionalDependencies", "peerDependencies", "devDependencies"]
      .flatMap(key => Object.keys(pkg[key] ?? {})) }
  }
  if (path.endsWith("Cargo.toml")) {
    const sections = text.split(/(?=^\[)/m)
    return {
      name: sections.find(part => part.startsWith("[package]"))?.match(/^name\s*=\s*"([^"]+)"/m)?.[1],
      refs: sections.filter(part => /^\[[^\n]*dependencies\]/.test(part))
        .flatMap(part => [...part.matchAll(/^([-\w]+)(?:\.workspace)?\s*=/gm)].map(row => row[1])),
    }
  }
  return { refs: [] }
}

const references = {
  "packages/core/src/session": "AGENTS.md",
  "modules/atlas": ".orchestra/skills/atlas-ownership/SKILL.md",
  "modules/maestro": ".orchestra/skills/maestro-ownership/SKILL.md",
  "modules/specialists/lucy": ".orchestra/skills/lucy-ownership/SKILL.md",
  "script/guards": ".orchestra/skills/guardrail-ownership/SKILL.md",
}

export function inventory(current, read) {
  const declarationsByUnit = new Map()
  const names = new Map()
  for (const [id, files] of current.byId) {
    const rows = files.filter(isManifest)
      .map(path => ({ path, ...declarations(path, read(path)) }))
    declarationsByUnit.set(id, rows)
    for (const row of rows) {
      if (!row.name) continue
      if (!names.has(row.name)) names.set(row.name, new Set())
      names.get(row.name).add(id)
    }
  }
  const units = [...current.byId.keys()].sort().map(id => {
    const rows = declarationsByUnit.get(id)
    const dependencies = new Set(rows.flatMap(row => row.refs.flatMap(ref => [...(names.get(ref) ?? [])])))
    const evidence = Object.entries(references).filter(([root, path]) =>
      (id === root || id.startsWith(root + "/")) && current.tree.has(path))
      .map(([, path]) => path)
    // Cross-process relation; there is deliberately no desktop -> CLI package import.
    const recovery = "apps/desktop/src/main/background-cli.ts"
    if (id === "apps/desktop" && current.files.has(recovery) && current.byId.has("apps/cli") &&
      read(recovery).includes('["service", "start"]')) {
      dependencies.add("apps/cli")
      evidence.push(recovery)
    }
    if (id === "packages/core/src/session" && current.byId.has("packages/core")) {
      dependencies.add("packages/core")
    }
    dependencies.delete(id)
    return {
      id, path: id, scope: id.split("/")[0], members: current.byId.get(id), manifests: rows.map(row => row.path), evidence,
      dependencies: [...dependencies].sort(), relationScope: "partial",
      owner: null, ownerSource: null, criticality: null, criticalitySource: null, facts: [],
      status: "pending", reason: "independent inventory; territory, tier and current facts require governed evidence",
    }
  })
  return { version: 1, units }
}

function unique(ids) {
  return [...new Set(ids)].sort()
}

export function changes(previous, current, oldUnits, units, snapshot = { units: [] }) {
  const added = units.filter(row => !previous.byId.has(row.id)).map(row => row.id)
  const removed = [...previous.byId.keys()].filter(id => !current.byId.has(id)).sort()
  const files = {
    added: [...current.files.keys()].filter(path => !previous.files.has(path)),
    removed: [...previous.files.keys()].filter(path => !current.files.has(path)),
    modified: [...current.files.keys()].filter(path => previous.files.has(path) &&
      (previous.tree.get(path).hash !== current.tree.get(path).hash ||
       previous.tree.get(path).mode !== current.tree.get(path).mode ||
       previous.files.get(path) !== current.files.get(path))),
  }
  const paths = Object.values(files).flat()
  const direct = new Set([...added, ...removed, ...paths.flatMap(path =>
    [previous.files.get(path), current.files.get(path)].filter(Boolean))])
  const edges = new Map()
  for (const row of [...oldUnits, ...units]) {
    for (const target of row.dependencies) {
      if (!edges.has(target)) edges.set(target, new Set())
      edges.get(target).add(row.id)
    }
  }
  // Auxiliary anchors can be outside the executable universe, for instance a guide.
  for (const row of snapshot.units) {
    const id = row.unit.id
    if (!current.byId.has(id)) continue
    if (Object.keys(row.sourceBlobs).some(path => previous.tree.get(path)?.hash !== current.tree.get(path)?.hash)) direct.add(id)
    for (const target of row.pack?.edges?.dependencies ?? []) {
      if (!edges.has(target)) edges.set(target, new Set())
      edges.get(target).add(id)
    }
    if (!edges.has(id)) edges.set(id, new Set())
    for (const consumer of row.pack?.edges?.dependents ?? []) edges.get(id).add(consumer)
  }
  const impact = new Set(direct)
  for (const id of impact) {
    for (const dependent of edges.get(id) ?? []) impact.add(dependent)
  }
  const affected = [...impact].filter(id => current.byId.has(id)).sort()
  const changed = affected.filter(id => direct.has(id) && !added.includes(id))
  const dependents = affected.filter(id => !direct.has(id))
  return { added, removed, changed, dependents, affected, files }
}

export function coverage(current, snapshot, catalogue) {
  const anchors = new Map(snapshot.units.map(row => [row.unit.id, row.sourceBlobs]))
  const listed = new Set(catalogue.units)
  if (anchors.size !== snapshot.units.length || listed.size !== catalogue.units.length) throw Error("duplicate unit")
  const missing = [...current.byId.keys()].filter(id => !listed.has(id) || !anchors.has(id)).sort()
  const rows = new Map(snapshot.units.map(row => [row.unit.id, row]))
  const reachable = new Set([...current.byId.keys()].filter(id => listed.has(id) && rows.has(id)))
  const unresolved = new Set()
  const staleDrill = new Set()
  const spatialOwners = new Map([...current.byId.keys()].map(id => [id, id]))
  const directoryOwners = new Map()
  for (const [path, owner] of current.files) {
    for (let parent = dirname(path); parent !== "."; parent = dirname(parent)) {
      if (!directoryOwners.has(parent)) directoryOwners.set(parent, owner)
      if (directoryOwners.get(parent) !== owner) directoryOwners.set(parent, null)
    }
  }
  for (const id of reachable) {
    for (const child of rows.get(id).pack?.drill?.finer ?? []) {
      const [path, symbol] = child.id.split("::")
      const parent = id.split("::")[0]
      const inside = path === parent || path.startsWith(parent + "/") || parent === "."
      if (!inside || !listed.has(child.id) || !rows.has(child.id)) {
        unresolved.add(child.id)
        continue
      }
      if (current.byId.has(child.id)) continue

      // A file/symbol must bind that file; a directory needs a descendant
      // witness and must not straddle multiple canonical ownership units.
      const owner = current.files.get(path) ?? (symbol === undefined ? directoryOwners.get(path) : undefined)
      const sources = anchors.get(child.id)
      const witnesses = Object.keys(sources ?? {}).filter(anchor =>
        (anchor === path || (symbol === undefined && anchor.startsWith(path + "/"))) && current.files.get(anchor) === owner)
      if (!owner || owner !== spatialOwners.get(id) || witnesses.length === 0) {
        unresolved.add(child.id)
        continue
      }
      // Membership is structural. Old hashes make the drill repairable,
      // whereas missing or ambiguous witnesses make its identity invalid.
      for (const anchor of witnesses) {
        if (sources[anchor] !== current.tree.get(anchor).hash) staleDrill.add(anchor)
      }
      spatialOwners.set(child.id, owner)
      reachable.add(child.id)
    }
  }
  const extra = unique([...listed, ...anchors.keys(), ...unresolved].filter(id =>
    unresolved.has(id) || (!current.byId.has(id) && !reachable.has(id))))
  const unanchored = unique([...staleDrill, ...[...current.files.keys()].filter(path =>
    anchors.get(current.files.get(path))?.[path] !== current.tree.get(path).hash)])
  const orphaned = unique([...anchors.values()].flatMap(row => Object.keys(row).filter(path => !current.tree.has(path))))
  return { missing, extra, unanchored, orphaned }
}
