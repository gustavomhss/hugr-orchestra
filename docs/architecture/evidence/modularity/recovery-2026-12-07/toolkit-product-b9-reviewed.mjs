import fs from "node:fs"
import path from "node:path"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { fileURLToPath, pathToFileURL } from "node:url"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, "toolkit-product-b9-config.json"), "utf8"))
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex")
const blob = (bytes) => createHash("sha1").update(Buffer.from("blob " + bytes.length + "\0")).update(bytes).digest("hex")
const assert = (value, message) => { if (!value) throw new Error(message) }
const json = (value) => JSON.stringify(value)
const equal = (a, b) => json(a) === json(b)
const sorted = (values) => [...new Set(values)].sort()
const ordered = sorted
const SCOPED_CASES = Object.freeze([
  "source-admission",
  "frozen-preimage-and-composed-baseline",
  "generated-source-provenance",
  "composed-baseline-boundary",
  "composed-baseline-graph",
  "real-freeze-graph",
  "candidate-physical-and-projected-graph",
  "self-edge-comparator-controls",
  "reject-core-value-product",
  "reject-core-type-product",
  "reject-core-dev-product",
  "reject-product-private-core",
  "accept-public-core-1",
  "accept-public-core-2",
  "accept-public-core-3",
  "accept-public-core-4",
  "accept-public-core-5",
  "accept-public-core-6",
  "accept-public-core-7",
  "accept-public-core-8",
  "generic-guard-real-admission",
  "whole-tracked-reader-inventory"
])
const REQUIRED_CASES = Object.freeze([...SCOPED_CASES, "canonical-boundaries-and-guards", "final-clean-candidate-verification"])
const relativeSafe = (value) => typeof value === "string" && value.length > 0 && !path.posix.isAbsolute(value) &&
  !value.includes("\\") && !value.split("/").some((part) => part === "" || part === "." || part === "..") && !/[\0-\x1f\x7f]/.test(value)
const inside = (parent, child) => { const p = path.relative(parent, child); return p.length > 0 && !p.startsWith(".." + path.sep) && p !== ".." && !path.isAbsolute(p) }
const prefix = ["ORCHESTRA", "OMNI"].join("_")
const localOverride = ["ORCHESTRA", "LOCAL", "TESTS"].join("_")
const privateValues = Object.entries(process.env).filter(([key, value]) => key.startsWith(prefix) && /(?:NONCE|TOKEN|SCOPE|SECRET|KEY)/.test(key) && value && value.length >= 16).map(([, value]) => value)
function scrub(value) {
  if (typeof value === "string") {
    let out = value.replace(new RegExp(prefix + "[A-Z0-9_]*", "g"), "[private-key]").split(localOverride).join("[owner-local-override]")
    for (const secret of privateValues) out = out.split(secret).join("[private-value]")
    return out
  }
  if (Array.isArray(value)) return value.map(scrub)
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scrub(item)]))
  return value
}
const writeJson = (file, value, fresh = false) => fs.writeFileSync(file, JSON.stringify(scrub(value), null, 2) + "\n", fresh ? { flag: "wx" } : undefined)
function remember(evidence, error, phase) {
  const file = path.join(evidence, "first-failure.json")
  if (!fs.existsSync(file)) writeJson(file, { phase, message: String(error?.message ?? error), time: new Date().toISOString() }, true)
}
let sequence = 0, experimentDeadline = null, inheritedEnvironment = null
function mandatory(run) { const prior = experimentDeadline; experimentDeadline = null; try { return run() } finally { experimentDeadline = prior } }
function command(cwd, executable, args, options = {}) {
  const { evidence, input, env, timeout = CONFIG.limits.commandMs, allowFailure = false, binary = false, quiet = false } = options
  if (experimentDeadline !== null) assert(Date.now() < experimentDeadline, "B9 overall deadline before command")
  if (inheritedEnvironment !== null) assert(json(process.env) === inheritedEnvironment, "Inherited environment changed")
  const started = Date.now()
  const out = spawnSync(executable, args, { cwd, input, env: env ?? process.env, timeout: experimentDeadline === null ? timeout : Math.max(1, Math.min(timeout, experimentDeadline - Date.now())), killSignal: "SIGKILL", maxBuffer: CONFIG.limits.workerResultBytes, encoding: null })
  const status = { sequence: ++sequence, executable, args, cwd, durationMs: Date.now() - started,
    exitCode: out.status, signal: out.signal, error: out.error?.message ?? null,
    stdoutBytes: out.stdout?.length ?? 0, stderrBytes: out.stderr?.length ?? 0 }
  if (evidence) {
    fs.appendFileSync(path.join(evidence, "commands.ndjson"), json(scrub(status)) + "\n")
    if (!quiet && !binary) {
      const logs = path.join(evidence, "logs"); fs.mkdirSync(logs, { recursive: true })
      const body = "STDOUT\n" + (out.stdout ?? Buffer.alloc(0)).toString("utf8") + "\nSTDERR\n" + (out.stderr ?? Buffer.alloc(0)).toString("utf8")
      fs.writeFileSync(path.join(logs, String(sequence).padStart(4, "0") + ".log"), scrub(body))
    }
  }
  if (!allowFailure) assert(out.status === 0 && !out.error && !out.signal, "Command failed: " + executable + " " + args.join(" ") + " (" + (out.status ?? out.signal ?? out.error?.message) + ")")
  if (inheritedEnvironment !== null) assert(json(process.env) === inheritedEnvironment, "Command changed inherited environment")
  if (experimentDeadline !== null) assert(Date.now() < experimentDeadline, "B9 overall deadline after command")
  return { ...status, stdout: out.stdout ?? Buffer.alloc(0), stderr: out.stderr ?? Buffer.alloc(0) }
}
const git = (root, args, options = {}) => command(root, "git", ["--no-optional-locks", "--no-replace-objects", ...args], { quiet: true, ...options })
const textGit = (root, args, options = {}) => git(root, args, options).stdout.toString("utf8").trim()
function tree(root, commit, evidence) {
  const out = git(root, ["ls-tree", "-r", "-l", "-z", commit], { evidence, binary: true }).stdout
  const rows = out.toString("utf8").split("\0").filter(Boolean).map((row) => {
    const tab = row.indexOf("\t"), meta = row.slice(0, tab).trim().split(/\s+/), file = row.slice(tab + 1)
    assert(tab > 0 && relativeSafe(file) && meta.length === 4, "Malformed or unsafe Git tree row")
    const [mode, type, id, size] = meta
    assert(/^[a-f0-9]{40}$/.test(id) && ["100644", "100755", "120000", "160000"].includes(mode), "Unsupported Git tree entry: " + file)
    return { path: file, mode, type, blob: id, bytes: size === "-" ? null : Number(size) }
  }).sort((a, b) => a.path.localeCompare(b.path))
  assert(rows.length === new Set(rows.map((row) => row.path)).size, "Duplicate Git tree paths")
  return rows
}
function objects(root, ids, evidence) {
  const unique = sorted(ids)
  if (!unique.length) return new Map()
  assert(unique.every((id) => /^[a-f0-9]{40}$/.test(id)), "Invalid object request")
  const buffer = git(root, ["cat-file", "--batch"], { evidence, input: unique.join("\n") + "\n", binary: true }).stdout
  let cursor = 0
  const result = new Map()
  for (const id of unique) {
    const end = buffer.indexOf(10, cursor); assert(end >= cursor, "Missing cat-file header")
    const header = buffer.subarray(cursor, end).toString("ascii").split(" ")
    assert(header[0] === id && header[1] === "blob" && /^\d+$/.test(header[2]), "Unexpected cat-file object")
    const length = Number(header[2]), start = end + 1, stop = start + length
    assert(stop < buffer.length && buffer[stop] === 10, "Truncated Git blob")
    const bytes = Buffer.from(buffer.subarray(start, stop))
    assert(blob(bytes) === id, "Git object content hash mismatch")
    result.set(id, bytes); cursor = stop + 1
  }
  assert(cursor === buffer.length, "Unexpected trailing Git batch output")
  return result
}
function safeFile(root, file) {
  assert(relativeSafe(file), "Unsafe repository path")
  const absolute = path.join(root, file)
  for (let parent = path.dirname(absolute); parent !== root; parent = path.dirname(parent)) {
    assert(inside(root, parent), "Repository path escaped root")
    if (fs.existsSync(parent)) assert(fs.lstatSync(parent).isDirectory() && !fs.lstatSync(parent).isSymbolicLink(), "Symlinked ancestor: " + file)
  }
  return absolute
}
function physical(root, row, terms = []) {
  if (row.type === "commit") return { ...row, sha256: null, kind: "gitlink", searched: false, matches: [], pathMatches: terms.filter((term) => row.path.includes(term)) }
  const absolute = safeFile(root, row.path), stat = fs.lstatSync(absolute)
  const symlink = row.mode === "120000"
  assert(symlink ? stat.isSymbolicLink() : stat.isFile() && !stat.isSymbolicLink(), "Physical kind differs: " + row.path)
  if (!symlink) assert(Boolean(stat.mode & 0o111) === (row.mode === "100755"), "Physical executable bit differs: " + row.path)
  const bytes = symlink ? Buffer.from(fs.readlinkSync(absolute)) : null
  const length = bytes?.length ?? stat.size
  assert(length === row.bytes, "Physical length differs: " + row.path)
  const h = createHash("sha256"), g = createHash("sha1").update(Buffer.from("blob " + length + "\0"))
  const needles = terms.map((term) => ({ term, bytes: Buffer.from(term) }))
  const tailSize = Math.max(0, ...needles.map((needle) => needle.bytes.length - 1))
  let tail = Buffer.alloc(0), offset = 0, lineBeforeTail = 1, binary = false
  const matches = [], seen = new Set()
  const consume = (chunk) => {
    h.update(chunk); g.update(chunk)
    if (chunk.includes(0)) binary = true
    const data = Buffer.concat([tail, chunk]), start = offset - tail.length
    for (const needle of needles) {
      for (let at = data.indexOf(needle.bytes); at >= 0; at = data.indexOf(needle.bytes, at + 1)) {
        const absoluteOffset = start + at, key = needle.term + "\0" + absoluteOffset
        if (seen.has(key)) continue
        seen.add(key)
        let line = lineBeforeTail
        for (let i = 0; i < at; i++) if (data[i] === 10) line++
        matches.push({ term: needle.term, byteOffset: absoluteOffset, line })
      }
    }
    const retain = Math.min(tailSize, data.length), cut = data.length - retain
    for (let i = 0; i < cut; i++) if (data[i] === 10) lineBeforeTail++
    tail = Buffer.from(data.subarray(cut)); offset += chunk.length
  }
  if (bytes) consume(bytes)
  else {
    const descriptor = fs.openSync(absolute, "r"), buffer = Buffer.alloc(1024 * 1024)
    try { for (;;) { const count = fs.readSync(descriptor, buffer, 0, buffer.length, null); if (!count) break; consume(buffer.subarray(0, count)) } }
    finally { fs.closeSync(descriptor) }
  }
  const id = g.digest("hex"); assert(id === row.blob && offset === length, "Physical Git blob differs: " + row.path)
  return { ...row, sha256: h.digest("hex"), permissions: stat.mode & 0o777, kind: symlink ? "symlink" : "file",
    searched: true, binary, matches: matches.sort((a, b) => a.byteOffset - b.byteOffset || a.term.localeCompare(b.term)),
    pathMatches: terms.filter((term) => row.path.includes(term)) }
}
function inventory(root, rows, file, terms = []) {
  const descriptor = fs.openSync(file, "wx"), result = [], digest = createHash("sha256")
  try {
    for (const row of rows) {
      const found = physical(root, row, terms), line = json(found) + "\n"
      fs.writeSync(descriptor, line); digest.update(line); result.push(found)
    }
  } finally { fs.closeSync(descriptor) }
  return { rows: result, sha256: digest.digest("hex"), files: result.length, bytes: result.reduce((sum, row) => sum + (row.bytes ?? 0), 0) }
}
function gitState(root, evidence) {
  const index = textGit(root, ["rev-parse", "--git-path", "index"], { evidence })
  const absolute = path.resolve(root, index), stat = fs.statSync(absolute), bytes = fs.readFileSync(absolute)
  return {
    head: textGit(root, ["rev-parse", "HEAD"], { evidence }),
    tree: textGit(root, ["rev-parse", "HEAD^{tree}"], { evidence }),
    symbolic: textGit(root, ["symbolic-ref", "-q", "HEAD"], { evidence, allowFailure: true }) || null,
    refs: textGit(root, ["for-each-ref", "--format=%(refname) %(objectname) %(symref)"], { evidence }),
    status: git(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all"], { evidence }).stdout.toString("utf8"),
    index: { path: absolute, bytes: bytes.length, sha256: sha(bytes), mode: stat.mode & 0o777 },
    entries: sha(git(root, ["ls-files", "--stage", "-z"], { evidence }).stdout)
  }
}
function writeEntry(root, file, entry, bytes) {
  const absolute = safeFile(root, file)
  if (fs.existsSync(absolute) || (() => { try { fs.lstatSync(absolute); return true } catch { return false } })()) {
    const stat = fs.lstatSync(absolute); assert(stat.isFile() || stat.isSymbolicLink(), "Refusing to replace a non-file: " + file); fs.unlinkSync(absolute)
  }
  if (entry === null) return
  assert(entry.type === undefined || entry.type === "blob", "Only blob entries can be overlaid")
  assert(blob(bytes) === entry.blob && bytes.length === entry.bytes, "Restoration blob mismatch: " + file)
  fs.mkdirSync(path.dirname(absolute), { recursive: true })
  if (entry.mode === "120000") fs.symlinkSync(bytes.toString("utf8"), absolute)
  else { assert(["100644", "100755"].includes(entry.mode), "Unsupported restored mode"); fs.writeFileSync(absolute, bytes); fs.chmodSync(absolute, entry.permissions ?? (entry.mode === "100755" ? 0o755 : 0o644)) }
}
function restoreFiles(root, candidateRows, files, sourceRoot, evidence) {
  const byPath = new Map(candidateRows.map((row) => [row.path, row]))
  const selected = files.map((file) => ({ file, entry: byPath.get(file) ?? null }))
  const contents = objects(sourceRoot, selected.flatMap(({ entry }) => entry ? [entry.blob] : []), evidence)
  for (const { file, entry } of selected) writeEntry(root, file, entry, entry ? contents.get(entry.blob) : null)
}
function verifySnapshot(root, rows, before, evidence, label) {
  assert(equal(gitState(root, evidence), before), label + " HEAD/refs/index/status changed")
  for (const row of rows) {
    const actual = physical(root, row)
    if (row.sha256 !== undefined && row.sha256 !== null) assert(actual.sha256 === row.sha256, label + " source SHA256 changed: " + row.path)
    if (row.permissions !== undefined) assert(actual.permissions === row.permissions, label + " source mode changed: " + row.path)
  }
}
function saveJournal(evidence, journal) { writeJson(path.join(evidence, "restore-journal.json"), journal) }

export async function restore({ root, evidence }) {
  const deadline = experimentDeadline; experimentDeadline = null
  try {
  const commandsFile = path.join(evidence, "commands.ndjson")
  if (fs.existsSync(commandsFile)) sequence = Math.max(sequence, fs.readFileSync(commandsFile, "utf8").split("\n").filter(Boolean).length)
  const journalPath = path.join(evidence, "restore-journal.json")
  if (!fs.existsSync(journalPath)) return { status: "NO_MUTATION_JOURNAL", originalCheckoutWritten: false }
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"))
  assert(fs.realpathSync(root) === journal.root && journal.format === 1, "Restore journal belongs to another checkout")
  const temp = fs.realpathSync(process.env.RUNNER_TEMP)
  assert(inside(temp, journal.work) && inside(temp, fs.realpathSync(evidence)), "Restore paths escaped runner temporary storage")
  const failure = [], result = []
  for (const clone of journal.clones.filter((item) => item.ready)) {
    try {
      assert(inside(journal.work, clone.path) && fs.realpathSync(clone.path) === clone.path, "Clone path changed")
      if (clone.restorePaths.length) restoreFiles(clone.path, clone.rows, clone.restorePaths, root, evidence)
      const source = clone.rows
      verifySnapshot(clone.path, source, clone.state, evidence, clone.label)
      result.push({ label: clone.label, restored: true, filesVerified: source.length, originalCheckout: false })
    } catch (error) { failure.push({ label: clone.label, error: String(error?.message ?? error) }); remember(evidence, error, "restore:" + clone.label) }
  }
  try {
    const rows = fs.readFileSync(path.join(evidence, journal.originalInventory), "utf8").trimEnd().split("\n").filter(Boolean).map((line) => JSON.parse(line))
    verifySnapshot(root, rows, journal.originalState, evidence, "original checkout")
    result.push({ label: "original checkout", restored: true, filesVerified: rows.length, written: false })
  } catch (error) { failure.push({ label: "original checkout", error: String(error?.message ?? error) }); remember(evidence, error, "restore:original") }
  const receipt = { status: failure.length ? "RESTORATION_FAILED" : "RESTORED_AND_VERIFIED", result, failure, originalCheckoutWritten: false }
  writeJson(path.join(evidence, "restoration.json"), receipt)
  if (failure.length) throw new Error("B9 restoration or immutable-source verification failed; see first-failure.json")
  return receipt
  } finally { experimentDeadline = deadline }
}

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


function graphEdges(measurement, kind, graph) {
  const source = kind === "primary" ? measurement.edges : measurement.expandedEdges
  const files = new Set(measurement.sources.map((item) => item.path))
  const eager = (edge) => !edge.typeOnly && ["import", "export", "import-equals"].includes(edge.syntax)
  const predicates = { value: eager, type: (edge) => edge.typeOnly, combined: (edge) => eager(edge) || edge.typeOnly, allLiteral: () => true }
  return source.filter((edge) => edge.target !== null && files.has(edge.target) && predicates[graph](edge)).map((edge) => [edge.file, edge.target])
}
function compareGraphs(before, after, config) {
  const reverse = new Map(config.renames.map((item) => [item.to, item.from]))
  assert(reverse.size === config.renames.length && new Set(config.renames.map((item) => item.from)).size === config.renames.length, "Rename normalization is not bijective")
  const normal = (node) => reverse.get(node) ?? node
  const generated = new Set(Object.keys(config.sourceOrigins).filter((file) => file.endsWith(".ts")))
  const checks = [], deltas = {}
  const compare = (prior, current, name, normalize, rawCurrent) => {
    const oldMembership = new Map()
    for (const [index, component] of prior.cycles.entries()) for (const node of component) oldMembership.set(node, index)
    for (const cycle of current.cycles) {
      const members = cycle.map(normalize), first = oldMembership.get(members[0])
      assert(first !== undefined && members.every((node) => oldMembership.get(node) === first),
        "New or enlarged SCC in " + name + ": " + members.slice(0, 12).join(", "))
    }
    if (rawCurrent) {
      for (const cycle of rawCurrent.cycles) {
        assert(!cycle.some((node) => generated.has(node)), "Generated source entered a physical cycle in " + name)
        assert(new Set(cycle.map(normalize)).size === cycle.length, "Physical cycle collapsed under source projection in " + name)
      }
    }
    const priorSelfEdges = new Set(prior.selfEdges)
    for (const node of current.selfEdges)
      assert(priorSelfEdges.has(normalize(node)), "New self-edge in " + name + ": " + normalize(node))
    checks.push({ graph: name, beforeCycles: prior.cycles.length, afterCycles: current.cycles.length,
      beforeSelfEdges: prior.selfEdges.length, afterSelfEdges: current.selfEdges.length,
      noNewOrEnlargedScc: true, noNewSelfEdge: true })
  }
  for (const kind of ["primary", "conservative"]) {
    deltas[kind] = {}
    assert(after[kind].direction.rejected === false, "Candidate Core reaches Toolkit in " + kind + " graph: " + json(after[kind].direction))
    for (const graph of ["value", "type", "combined", "allLiteral"]) {
      const rawBefore = before[kind].file[graph], rawAfter = after[kind].file[graph]
      const beforePairs = graphEdges(before, kind, graph)
      const afterPairs = graphEdges(after, kind, graph)
      // Preserve and check physical SCC membership before constructing any projected graph.
      for (const file of rawAfter.selfEdges)
        assert(!generated.has(file), "Physical generated-source self-edge: " + kind + "." + graph + ": " + file)
      for (const cycle of rawAfter.cycles) {
        assert(!cycle.some((file) => generated.has(file)), "Physical generated-source cycle: " + graph)
        assert(new Set(cycle.map(normal)).size === cycle.length, "Non-bijective physical SCC projection")
      }
      const projected = components(after.sources.map((item) => normal(item.path)), afterPairs.map(([a, b]) => [normal(a), normal(b)]))
      compare(rawBefore, projected, kind + ".file." + graph, (node) => node, rawAfter)
      const oldEdges = new Set(beforePairs.map((pair) => json(pair)))
      const newEdges = new Set(afterPairs.map(([a, b]) => json([normal(a), normal(b)])))
      deltas[kind][graph] = {
        beforePhysical: rawBefore, afterPhysical: rawAfter, afterProjected: projected,
        added: [...newEdges].filter((edge) => !oldEdges.has(edge)).sort().map((edge) => JSON.parse(edge)),
        removed: [...oldEdges].filter((edge) => !newEdges.has(edge)).sort().map((edge) => JSON.parse(edge))
      }
    }
    for (const [name, current] of Object.entries(after[kind].package))
      compare(before[kind].package[name], current, kind + ".package." + name, (node) => node, null)
  }
  const previousUnknown = new Map(before.indeterminate.filter((item) => item.file.startsWith("packages/core/"))
    .map((item) => [json([item.file, item.kind, item.start]), item]))
  const sourceBefore = new Map(before.sources.map((item) => [item.path, item]))
  const sourceAfter = new Map(after.sources.map((item) => [item.path, item]))
  const retainedUnknown = []
  for (const item of after.indeterminate.filter((item) => item.file.startsWith("packages/core/"))) {
    assert(!item.file.startsWith("packages/core/generated/backend-toolkit/"), "Generated source has an indeterminate loader")
    assert(previousUnknown.has(json([normal(item.file), item.kind, item.start])), "New Core indeterminate loader: " + item.file)
    assert(sourceBefore.get(normal(item.file))?.sha256 === sourceAfter.get(item.file)?.sha256, "Changed Core source retains an unproved computed loader: " + item.file)
    retainedUnknown.push({ ...item, sourceSha256: sourceAfter.get(item.file).sha256 })
  }
  return { status: "PASS", baseline: "P with the explicit B overlay inverted; not a published commit", checks, deltas,
    retainedCoreIndeterminate: retainedUnknown, sourceOrigins: config.sourceOrigins,
    originProjectionIsMetadataOnly: true, generatedNodesWereNotContracted: true,
    physicalSccCheckedBeforeProjection: true }
}
function selfEdgeComparatorControls() {
  // These are isolated comparator inputs, not product graphs or product mutation fixtures.
  const measurement = (files, pairs, packagePairs = []) => {
    const edges = pairs.map(([file, target]) => ({ file, target, syntax: "import", typeOnly: false }))
    const file = {
      value: components(files, pairs), type: components(files, []),
      combined: components(files, pairs), allLiteral: components(files, pairs)
    }
    const packages = components(["owner"], packagePairs)
    const graphs = { file, package: { value: packages, dependencies: packages }, direction: { rejected: false } }
    return { sources: files.map((path) => ({ path, sha256: "isolated-comparator-input" })), edges,
      expandedEdges: edges, primary: graphs, conservative: graphs, indeterminate: [] }
  }
  const config = { renames: [], sourceOrigins: {} }, results = []
  const accepted = (name, before, after, rules = config) => {
    const result = compareGraphs(before, after, rules)
    assert(result.status === "PASS" && result.checks.every((item) => item.noNewSelfEdge === true), "Comparator positive was incomplete")
    results.push({ name, expected: "ACCEPT", observed: "ACCEPT", checks: result.checks.length })
  }
  const rejected = (name, before, after, message, rules = config) => {
    let observed = null
    try { compareGraphs(before, after, rules) } catch (error) { observed = String(error?.message ?? error) }
    assert(observed !== null && observed.startsWith(message), "Comparator negative did not reject for the expected reason: " + name)
    results.push({ name, expected: "REJECT", observed: "REJECT", message: observed })
  }
  const prior = measurement(["prior.ts"], [["prior.ts", "prior.ts"]])
  accepted("unchanged-file-self-edge", prior, prior)
  accepted("bijective-rename-self-edge", prior, measurement(["renamed.ts"], [["renamed.ts", "renamed.ts"]]),
    { renames: [{ from: "prior.ts", to: "renamed.ts" }], sourceOrigins: {} })
  rejected("new-file-self-edge", measurement(["prior.ts"], []), prior, "New self-edge in primary.file.value:")
  const generated = measurement(["generated.ts"], [["generated.ts", "generated.ts"]])
  rejected("generated-physical-self-edge-even-if-baseline-contained-it", generated, generated,
    "Physical generated-source self-edge: primary.value:", { renames: [], sourceOrigins: { "generated.ts": {} } })
  const packageBefore = measurement(["prior.ts"], [], [["owner", "owner"]])
  accepted("unchanged-package-self-edge", packageBefore, packageBefore)
  rejected("new-package-self-edge", measurement(["prior.ts"], []), packageBefore, "New self-edge in primary.package.value:")
  return { scope: "Pure comparator controls only; these are not product measurements.", controls: results,
    productFilesReadOrWritten: false, actualComparatorInvoked: "compareGraphs", generatedRejectedBeforeProjection: true }
}
function provenanceCheck(root, candidateRows, config) {
  const file = "packages/core/generated/backend-toolkit/provenance.json"
  const provenance = JSON.parse(fs.readFileSync(path.join(root, file), "utf8"))
  assert(provenance.format === 1 && provenance.producer === "modules/backend-toolkit/script/generate.ts", "Wrong generated provenance producer")
  assert(provenance.toolchain?.bun === config.bun, "Generated provenance Bun differs")
  assert(Array.isArray(provenance.inputs) && Array.isArray(provenance.outputs), "Missing generated provenance lists")
  const index = new Map(candidateRows.map((row) => [row.path, row]))
  const inputs = new Map()
  for (const record of provenance.inputs) {
    assert(!inputs.has(record.path), "Duplicate provenance input")
    const entry = index.get(record.path); assert(entry, "Provenance input is not tracked: " + record.path)
    const current = physical(root, entry)
    for (const key of ["blob", "mode", "bytes", "sha256"]) assert(current[key] === record[key], "Stale provenance input " + record.path + ":" + key)
    inputs.set(record.path, record)
  }
  const outputs = []
  for (const record of provenance.outputs) {
    const entry = index.get(record.path); assert(entry, "Provenance output is not tracked")
    const current = physical(root, entry)
    for (const key of ["blob", "mode", "bytes", "sha256"]) assert(current[key] === record[key], "Stale provenance output " + record.path + ":" + key)
    outputs.push(record)
  }
  assert(equal(outputs.map((item) => item.path).sort(), [
    "packages/core/generated/backend-toolkit/compatibility.ts",
    "packages/core/generated/backend-toolkit/defaults.ts",
    "packages/core/src/backend-toolkit/entry-skills.gen.ts"
  ]), "Unexpected provenance output population")
  for (const origin of Object.values(config.sourceOrigins))
    for (const input of [...(origin.data ?? []), ...(origin.sharedIdentity ?? []), ...(Array.isArray(origin.skillEntries) ? origin.skillEntries : [])]) assert(inputs.has(input), "Declared source origin absent from generated provenance: " + input)
  assert(provenance.valueClosure && Array.isArray(provenance.valueClosure.files) && Array.isArray(provenance.valueClosure.edges), "Missing generated value closure")
  for (const input of provenance.valueClosure.files) assert(inputs.has(input), "Provenance value-closure file absent from input hashes")
  for (const edge of provenance.valueClosure.edges) {
    assert(inputs.has(edge.from), "Provenance edge source absent")
    if (relativeSafe(edge.target) && !edge.target.startsWith("locked:") && !edge.target.startsWith("node:"))
      assert(inputs.has(edge.target), "Provenance edge target absent")
  }
  return { file, blob: index.get(file).blob, sha256: sha(fs.readFileSync(path.join(root, file))),
    inputs: provenance.inputs, outputs, valueClosure: provenance.valueClosure,
    inputDigest: provenance.inputDigest, toolchain: provenance.toolchain, originMap: config.sourceOrigins,
    meaning: "All producer metadata binds current tracked bytes; source origins are not executable import edges." }
}
async function worker(root, evidence, target, resolver, request, label) {
  assert(/^[a-z0-9-]+$/.test(label), "Unsafe worker evidence label")
  const input = path.join(evidence, label + ".request.json"), output = path.join(evidence, label + ".json")
  const full = { ...request, canonicalRoot: root, target, resolver, output, resolverSha256: CONFIG.resolver.sha256 }
  writeJson(input, full, true)
  const processResult = command(root, process.execPath, [path.join(HERE, CONFIG.worker.file), input],
    { evidence, timeout: CONFIG.limits.measurementMs, allowFailure: true })
  assert(processResult.exitCode === 0 && processResult.signal === null && processResult.error === null, "B9 worker failed: " + label)
  const stat = fs.statSync(output); assert(stat.size > 0 && stat.size <= CONFIG.limits.workerResultBytes, "Unexpected worker result size")
  return JSON.parse(fs.readFileSync(output, "utf8"))
}
function approvalForViolation(result, rule, file, specifier) {
  assert(result.violations.every((item) => item.rule !== "R13"), "Control introduced a parser failure")
  assert(result.violations.some((item) => item.rule === rule && item.file === file && item.specifier === specifier),
    "Expected canonical " + rule + " rejection was not observed")
}
function assertNoNewViolations(result, baseline) {
  const keys = new Set(baseline.violations.map((item) => json([item.rule, item.file, item.specifier])))
  assert(result.violations.every((item) => keys.has(json([item.rule, item.file, item.specifier]))), "Approved public dependency introduced a canonical violation")
  assert(result.parsed >= 4000 && result.edges >= 2000, "Positive control scan was incomplete")
}


export async function qualify({ root, evidence, expectedCommit, expectedTree, freeze }) {
  const begun = Date.now()
  experimentDeadline = begun + CONFIG.limits.totalMs
  inheritedEnvironment = json(process.env)
  assert(typeof Bun !== "undefined" && process.platform === "linux", "B9 requires real Bun on Linux")
  assert(CONFIG.bindingStatus === "BOUND_FOR_REVIEWED_RUNTIME", "B9 final source bindings are pending independent review")
  assert(/^[a-f0-9]{40}$/.test(CONFIG.expectedCommit) && /^[a-f0-9]{40}$/.test(CONFIG.expectedTree) && /^[a-f0-9]{40}$/.test(CONFIG.expectedBase), "B9 contains unbound source placeholders")
  assert(expectedCommit === CONFIG.expectedCommit && expectedTree === CONFIG.expectedTree && freeze === CONFIG.freeze, "Caller source identity differs from reviewed config")
  assert(process.env.CI === "true" && process.env.GITHUB_REPOSITORY === CONFIG.repository && /^\d+$/.test(process.env.GITHUB_RUN_ID ?? ""), "B9 requires the real repository CI run")
  assert(process.env.GITHUB_EVENT_NAME === "push" && process.env.GITHUB_REF === "refs/heads/" + CONFIG.qualificationBranch, "B9 workflow event/ref mismatch")
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) assert(process.env[key] === undefined, "Inherited Git override is unsupported")
  root = fs.realpathSync(root)
  const runner = fs.realpathSync(process.env.RUNNER_TEMP)
  evidence = path.resolve(evidence)
  assert(inside(runner, evidence) && !inside(root, evidence), "Evidence must be outside the checkout in RUNNER_TEMP")
  if (fs.existsSync(evidence)) assert(fs.lstatSync(evidence).isDirectory() && !fs.lstatSync(evidence).isSymbolicLink() && fs.readdirSync(evidence).length === 0, "Evidence directory must be fresh and empty")
  else fs.mkdirSync(evidence, { recursive: false })
  assert(fs.realpathSync(evidence) === evidence, "Evidence path is not canonical")
  assert(CONFIG.requiredCases === 24 && REQUIRED_CASES.length === 24 && SCOPED_CASES.length === 22, "B9 case allowlist differs")
  const cases = [], summary = { format: 1, status: "RUNNING", source: expectedCommit, tree: expectedTree, freeze, base: CONFIG.expectedBase, cases }
  const record = async (name, run) => {
    assert(REQUIRED_CASES[cases.length] === name, "B9 case is duplicated, omitted or outside the exact allowlist: " + name)
    assert(Date.now() - begun < CONFIG.limits.totalMs, "B9 overall deadline exceeded")
    const started = Date.now()
    try {
      const result = await run()
      assert(Date.now() - begun < CONFIG.limits.totalMs, "B9 overall deadline after case")
      const receipt = { name, status: "PASS", durationMs: Date.now() - started, result }
      cases.push(receipt); fs.appendFileSync(path.join(evidence, "cases.ndjson"), json(scrub(receipt)) + "\n")
      return result
    } catch (error) {
      const receipt = { name, status: "FAIL", durationMs: Date.now() - started, error: String(error?.message ?? error) }
      cases.push(receipt); fs.appendFileSync(path.join(evidence, "cases.ndjson"), json(scrub(receipt)) + "\n")
      remember(evidence, error, name); throw error
    }
  }
  let journal = null, failure = null, restoration = null
  try {
    const candidateRows = tree(root, expectedCommit, evidence)
    const freezeRows = tree(root, freeze, evidence)
    const candidateByPath = new Map(candidateRows.map((row) => [row.path, row]))
    const freezeByPath = new Map(freezeRows.map((row) => [row.path, row]))
    const admission = await record("source-admission", async () => {
      const q = process.env.GITHUB_SHA
      assert(/^[a-f0-9]{40}$/.test(q ?? ""), "Missing event commit")
      const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"))
      assert(event.after === q && event.deleted !== true && event.repository?.full_name === CONFIG.repository, "Push payload differs from runtime identity")
      const parent = textGit(root, ["rev-list", "--parents", "-n", "1", q], { evidence }).split(" ")
      assert(parent.length === 2 && parent[0] === q && parent[1] === expectedCommit, "Q is not a single child of P")
      assert(equal(CONFIG.qualificationPaths, [".github/workflows/modular-toolkit-controls.yml"]), "Unexpected qualification footprint")
      const changes = git(root, ["diff-tree", "--no-commit-id", "--name-status", "-r", "-z", expectedCommit, q], { evidence }).stdout.toString("utf8").split("\0").filter(Boolean)
      assert(equal(changes, ["A", CONFIG.qualificationPaths[0]]), "Q has unexpected changes")
      const head = textGit(root, ["rev-parse", "HEAD"], { evidence })
      assert([expectedCommit, q].includes(head), "Checkout is neither exact P nor admitted Q")
      assert(textGit(root, ["rev-parse", expectedCommit + "^{tree}"], { evidence }) === expectedTree, "Candidate tree mismatch")
      assert(textGit(root, ["rev-parse", freeze + "^{tree}"], { evidence }) === CONFIG.freezeTree, "Frozen preimage tree mismatch")
      assert(textGit(root, ["rev-parse", "origin/dev"], { evidence }) === CONFIG.expectedBase, "origin/dev does not bind the approved live base")
      git(root, ["merge-base", "--is-ancestor", freeze, expectedCommit], { evidence })
      git(root, ["merge-base", "--is-ancestor", CONFIG.expectedBase, expectedCommit], { evidence })
      const initialState = gitState(root, evidence)
      assert(initialState.status === "", "Original checkout must be clean")
      assert(!initialState.refs.split("\n").some((line) => line.startsWith("refs/replace/")), "Replacement refs are not admissible")
      const pinPaths = new Set()
      for (const pin of CONFIG.pins) {
        assert(!pinPaths.has(pin.path), "Duplicate source pin"); pinPaths.add(pin.path)
        const entry = candidateByPath.get(pin.path)
        assert(entry && entry.type === "blob", "Missing pinned source")
        const actual = physical(root, entry)
        for (const key of ["blob", "mode", "bytes", "sha256"]) assert(actual[key] === pin[key], "Source pin drift: " + pin.path + ":" + key)
      }
      const workerBytes = fs.readFileSync(path.join(HERE, CONFIG.worker.file))
      assert(workerBytes.length === CONFIG.worker.bytes && sha(workerBytes) === CONFIG.worker.sha256, "Worker source differs from reviewed config")
      const resolverBytes = fs.readFileSync(path.join(HERE, "toolkit-product-b9-resolver.ts.txt"))
      assert(resolverBytes.length === CONFIG.resolver.bytes && sha(resolverBytes) === CONFIG.resolver.sha256, "Resolver source differs")
      const checkerText = fs.readFileSync(path.join(root, CONFIG.resolver.source), "utf8")
      const begin = checkerText.indexOf("function resolveEdge("), end = checkerText.indexOf("\nfunction edgeRules(", begin)
      assert(begin >= 0 && end > begin && checkerText.slice(begin, end) === resolverBytes.toString("utf8"), "Resolver is not byte-equivalent to canonical private function")
      const frozenChecker = freezeByPath.get(CONFIG.resolver.source)
      assert(frozenChecker, "Frozen canonical checker missing")
      const freezeText = objects(root, [frozenChecker.blob], evidence).get(frozenChecker.blob).toString("utf8")
      const fb = freezeText.indexOf("function resolveEdge("), fe = freezeText.indexOf("\nfunction edgeRules(", fb)
      assert(fb >= 0 && fe > fb && freezeText.slice(fb, fe) === resolverBytes.toString("utf8"), "Canonical resolver changed between freeze and P")
      const bun = command(root, process.execPath, ["--version"], { evidence }).stdout.toString("utf8").trim()
      assert(bun === CONFIG.bun && Bun.version === CONFIG.bun, "Unexpected Bun version")
      const tsPath = Bun.resolveSync("typescript/package.json", path.join(root, "packages/script"))
      const ts = JSON.parse(fs.readFileSync(tsPath, "utf8"))
      assert(ts.version === CONFIG.typescript, "Unexpected canonical TypeScript parser")
      const node = command(root, "node", ["--version"], { evidence }).stdout.toString("utf8").trim()
      assert(/^v24\./.test(node), "Expected installed Node 24.x")
      return { q, head, source: expectedCommit, tree: expectedTree, base: CONFIG.expectedBase, freeze, frozenTree: CONFIG.freezeTree,
        event: { repository: process.env.GITHUB_REPOSITORY, name: process.env.GITHUB_EVENT_NAME, ref: process.env.GITHUB_REF, after: event.after, deleted: event.deleted === true },
        run: { id: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT },
        qualificationPaths: CONFIG.qualificationPaths, pins: CONFIG.pins, bun, installedNode: node, bunCompatibilityVersion: process.version,
        typescript: { version: ts.version, package: tsPath }, environmentOverridden: false,
        helper: { sha256: sha(fs.readFileSync(fileURLToPath(import.meta.url))), configSha256: sha(fs.readFileSync(path.join(HERE, "toolkit-product-b9-config.json"))), worker: CONFIG.worker, resolver: CONFIG.resolver } }
    })
    writeJson(path.join(evidence, "admission.json"), admission, true)
    const originalState = gitState(root, evidence)
    const originalTree = tree(root, originalState.head, evidence)
    const original = inventory(root, originalTree, path.join(evidence, "original-inventory.ndjson"))
    const work = fs.mkdtempSync(path.join(runner, "toolkit-product-b9-"))
    journal = { format: 1, root, work, source: expectedCommit, freeze, originalState, originalInventory: "original-inventory.ndjson",
      originalInventorySha256: original.sha256, candidateRows, freezeRows, clones: [] }
    saveJournal(evidence, journal)
    const clone = (label, commit, restorePaths = []) => {
      const destination = path.join(work, label)
      const item = { label, path: destination, commit, restorePaths, ready: false, state: null }
      journal.clones.push(item); saveJournal(evidence, journal)
      command(work, "git", ["clone", "--shared", "--no-checkout", "--no-tags", root, destination], { evidence, timeout: CONFIG.limits.commandMs })
      git(destination, ["checkout", "--detach", commit], { evidence })
      assert(textGit(destination, ["rev-parse", "HEAD"], { evidence }) === commit, "Temporary clone identity mismatch")
      item.state = gitState(destination, evidence); assert(item.state.status === "", "Fresh clone is not clean")
      item.rows = (commit === freeze ? freezeRows : candidateRows).map((row) => ({ ...row,
        ...(row.type === "blob" ? { permissions: fs.lstatSync(safeFile(destination, row.path)).mode & 0o777 } : {}) }))
      item.ready = true; saveJournal(evidence, journal)
      return item
    }
    const candidate = clone("candidate", expectedCommit)
    const baseline = clone("composed-baseline", expectedCommit, CONFIG.overlay.map((item) => item.path))
    const frozen = clone("real-freeze", freeze)
    const controls = clone("controls", expectedCommit, ["packages/core/src/backend-toolkit/manifest.ts", "packages/core/package.json", "modules/backend-toolkit/src/catalog.ts"])
    const resolver = path.join(work, "canonical-resolver.ts")
    const architectureUrl = pathToFileURL(path.join(root, "packages/script/src/module-architecture.ts")).href
    const dependenciesUrl = pathToFileURL(path.join(root, "packages/script/src/check-module-dependencies.ts")).href
    const resolverBody = fs.readFileSync(path.join(HERE, "toolkit-product-b9-resolver.ts.txt"), "utf8")
    fs.writeFileSync(resolver, "import path from 'node:path'\nimport { resolveExport } from " + json(architectureUrl) + "\n" +
      "import type { Workspace, Member } from " + json(architectureUrl) + "\n" +
      "import type { DependencyEdge } from " + json(dependenciesUrl) + "\n" +
      "type Edge = DependencyEdge & { kind: string; vendored?: string }\n" + resolverBody + "\nexport { resolveEdge }\n", { flag: "wx" })
    const inverse = await record("frozen-preimage-and-composed-baseline", async () => {
      assert(CONFIG.overlay.length === 224 && CONFIG.overlay.filter((item) => item.origin === "B218-authored-source").length === 218, "Wrong inverse population")
      assert(!CONFIG.overlay.some((item) => item.path === "docs/architecture/modularity-contracts.md"), "Contract text is not product overlay")
      const paths = new Set(CONFIG.overlay.map((item) => item.path)); assert(paths.size === 224, "Duplicate inverse paths")
      assert(CONFIG.overlay.filter((item) => item.before !== null).length === 119, "Wrong existing-preimage population")
      assert(CONFIG.renames.length === 90, "Wrong explicit rename population")
      for (const rename of CONFIG.renames) {
        assert(freezeByPath.has(rename.from) && !freezeByPath.has(rename.to), "Rename is not bound to a frozen source/absence")
        assert(!candidateByPath.has(rename.from) && candidateByPath.has(rename.to), "Rename did not remove its old physical source")
        if (rename.class === "skill") {
          const before = freezeByPath.get(rename.from), after = candidateByPath.get(rename.to)
          assert(before.blob === after.blob && before.mode === after.mode && before.bytes === after.bytes, "Skill rename changed bytes or mode")
        }
      }
      const beforeObjects = objects(root, CONFIG.overlay.flatMap((item) => item.before ? [item.before.blob] : []), evidence)
      const proof = []
      for (const item of CONFIG.overlay) {
        const actual = freezeByPath.get(item.path) ?? null
        if (item.before === null) assert(actual === null, "Claimed frozen absence is false: " + item.path)
        else {
          assert(actual !== null, "Frozen preimage missing")
          for (const key of ["blob", "mode", "bytes"]) assert(actual[key] === item.before[key], "Frozen tree preimage drift: " + item.path + ":" + key)
          const bytes = beforeObjects.get(item.before.blob)
          assert(sha(bytes) === item.before.sha256 && bytes.length === item.before.bytes, "Frozen preimage content drift")
          const checked = physical(frozen.path, actual)
          assert(checked.sha256 === item.before.sha256, "Real freeze clone differs from declared preimage")
        }
        const after = candidateByPath.get(item.path) ?? null
        proof.push({ path: item.path, origin: item.origin, before: item.before,
          after: after ? { ...after, sha256: physical(candidate.path, after).sha256 } : null })
        writeEntry(baseline.path, item.path, item.before, item.before ? beforeObjects.get(item.before.blob) : null)
      }
      const baselineRows = candidateRows.filter((row) => !paths.has(row.path)).concat(CONFIG.overlay.flatMap((item) =>
        item.before ? [{ path: item.path, type: "blob", ...item.before }] : [])).sort((a, b) => a.path.localeCompare(b.path))
      const source = inventory(baseline.path, baselineRows, path.join(evidence, "composed-baseline-inventory.ndjson"))
      const state = gitState(baseline.path, evidence)
      assert(state.head === baseline.state.head && state.tree === baseline.state.tree && equal(state.index, baseline.state.index) &&
        state.entries === baseline.state.entries && state.refs === baseline.state.refs && state.symbolic === baseline.state.symbolic,
        "Inverse overlay changed Git identity/index")
      writeJson(path.join(evidence, "inverse-overlay.json"), { composed: true, notAPublishedCommit: true, parent: expectedCommit, frozenPreimages: freeze,
        files: proof, renames: CONFIG.renames, inventory: { files: source.files, bytes: source.bytes, sha256: source.sha256 }, status: state.status }, true)
      return { paths: proof.length, existingPreimages: proof.filter((item) => item.before).length, frozenAbsences: proof.filter((item) => !item.before).length,
        inventorySha256: source.sha256, preservedGitIdentityAndIndex: true, requiredVisible: proof.filter((item) => item.before).map((item) => item.path) }
    })
    const metadata = await record("generated-source-provenance", async () => provenanceCheck(candidate.path, candidateRows, CONFIG))
    writeJson(path.join(evidence, "generated-provenance-map.json"), metadata, true)
    await record("composed-baseline-boundary", async () => {
      const result = await worker(root, evidence, baseline.path, resolver, { mode: "gate", base: CONFIG.expectedBase }, "composed-baseline-gate")
      assert(result.boundary.code === 0, "Canonical boundary gate rejected the explicit composed baseline")
      return result.boundary
    })
    const before = await record("composed-baseline-graph", async () => {
      const result = await worker(root, evidence, baseline.path, resolver,
        { mode: "measure", label: "P with B inverse overlay", sourceCommit: expectedCommit, composed: true, requiredVisible: inverse.requiredVisible }, "composed-baseline-graph")
      assert(result.canonical.parsed >= 4000, "Baseline graph scan incomplete")
      return { file: "composed-baseline-graph.json", parsed: result.canonical.parsed, graphs: result.primary, conservative: result.conservative }
    })
    await record("real-freeze-graph", async () => {
      const result = await worker(root, evidence, frozen.path, resolver,
        { mode: "measure", label: "real frozen preimage", sourceCommit: freeze }, "real-freeze-graph")
      assert(result.canonical.parsed >= 4000, "Frozen graph scan incomplete")
      return { file: "real-freeze-graph.json", parsed: result.canonical.parsed, graphs: result.primary, conservative: result.conservative }
    })
    await record("candidate-physical-and-projected-graph", async () => {
      const result = await worker(root, evidence, candidate.path, resolver,
        { mode: "measure", label: "exact candidate", sourceCommit: expectedCommit }, "candidate-graph")
      assert(result.canonical.parsed >= 4000, "Candidate graph scan incomplete")
      const composed = JSON.parse(fs.readFileSync(path.join(evidence, "composed-baseline-graph.json"), "utf8"))
      const real = JSON.parse(fs.readFileSync(path.join(evidence, "real-freeze-graph.json"), "utf8"))
      const comparison = compareGraphs(composed, result, CONFIG)
      const frozenSources = new Map(real.sources.map((item) => [item.path, item]))
      const composedSourcePaths = new Set(composed.sources.map((item) => item.path))
      const contextDelta = {
        description: "Differences between the real freeze and composed baseline include separately authorized intervening work; they are not attributed to the B cut.",
        added: composed.sources.filter((item) => !frozenSources.has(item.path)),
        changed: composed.sources.filter((item) => frozenSources.has(item.path) && frozenSources.get(item.path).sha256 !== item.sha256),
        removed: real.sources.filter((item) => !composedSourcePaths.has(item.path)),
        frozenGraphs: { primary: real.primary, conservative: real.conservative },
        composedGraphs: { primary: composed.primary, conservative: composed.conservative }
      }
      writeJson(path.join(evidence, "graph-comparison.json"), comparison, true)
      writeJson(path.join(evidence, "freeze-context-delta.json"), contextDelta, true)
      return { checks: comparison.checks, physicalSccBeforeProjection: true, generatedOriginsAreMetadata: true,
        direction: { primary: result.primary.direction, conservative: result.conservative.direction },
        contextSourceChanges: { added: contextDelta.added.length, changed: contextDelta.changed.length, removed: contextDelta.removed.length },
        remainingComputedLoaderLimits: comparison.retainedCoreIndeterminate.length }
    })


    await record("self-edge-comparator-controls", async () => selfEdgeComparatorControls())

    const checkBaseline = await worker(root, evidence, controls.path, resolver, { mode: "check" }, "controls-baseline-check")
    assert(checkBaseline.violations.length === 0, "Negative-control baseline has existing violations")
    const controlObjects = objects(root, controls.restorePaths.map((file) => candidateByPath.get(file).blob), evidence)
    const runControl = async (id, file, transform, inspect) => record(id, async () => {
      const entry = controls.rows.find((row) => row.path === file)
      assert(entry && entry.mode === "100644", "Control input mode differs")
      const originalBytes = controlObjects.get(entry.blob), originalText = originalBytes.toString("utf8")
      const changed = transform(originalText)
      assert(typeof changed === "string" && changed !== originalText, "Control did not change its one input")
      let answer, first = null
      try {
        fs.writeFileSync(safeFile(controls.path, file), changed)
        const status = gitState(controls.path, evidence)
        assert(status.head === controls.state.head && status.refs === controls.state.refs && equal(status.index, controls.state.index) &&
          status.entries === controls.state.entries, "Control altered Git identity/index")
        const paths = git(controls.path, ["diff", "--name-only", "-z"], { evidence }).stdout.toString("utf8").split("\0").filter(Boolean)
        assert(equal(paths, [file]), "Control changed more than its selected file")
        const result = await worker(root, evidence, controls.path, resolver, { mode: "check" }, id + "-check")
        answer = await inspect(result)
        return { ...answer, path: file, before: { blob: entry.blob, bytes: entry.bytes, mode: entry.mode, sha256: sha(originalBytes) },
          after: { blob: blob(Buffer.from(changed)), bytes: Buffer.byteLength(changed), sha256: sha(changed) },
          sourceExecuted: false }
      } catch (error) { first = error; remember(evidence, error, id); throw error }
      finally {
        try {
          mandatory(() => {
            writeEntry(controls.path, file, entry, originalBytes)
            verifySnapshot(controls.path, controls.rows, controls.state, evidence, id + " restored clone")
          })
        } catch (error) {
          remember(evidence, error, id + ":restore")
          if (!first) throw error
        }
      }
    })
    const coreFile = "packages/core/src/backend-toolkit/manifest.ts"
    const productCatalog = "modules/backend-toolkit/src/catalog.ts"
    const productManifest = "modules/backend-toolkit/src/manifest.ts"
    const rel = (from, to) => { const value = path.posix.relative(path.posix.dirname(from), to); return value.startsWith(".") ? value : "./" + value }
    for (const typeOnly of [false, true]) {
      const target = typeOnly ? productManifest : productCatalog
      const specifier = rel(coreFile, target)
      const id = typeOnly ? "reject-core-type-product" : "reject-core-value-product"
      await runControl(id, coreFile,
        (text) => text + "\n" + (typeOnly ? "import type { Pack as B9ForbiddenPack } from " : "import ") + json(specifier) + "\n",
        async (result) => {
          approvalForViolation(result, "R1", coreFile, specifier)
          const graph = await worker(root, evidence, controls.path, resolver,
            { mode: "measure", label: id, sourceCommit: expectedCommit, composed: true }, id + "-graph")
          assert(graph.primary.direction.rejected && graph.conservative.direction.rejected, "Graph did not detect the injected Core edge")
          assert(graph.primary.direction.direct.some((edge) => edge.file === coreFile && edge.specifier === specifier && edge.typeOnly === typeOnly), "Wrong negative edge was observed")
          return { expectedRule: "R1", observed: result.violations.filter((item) => item.file === coreFile), primaryDirection: graph.primary.direction,
            conservativeDirection: graph.conservative.direction }
        })
    }
    await runControl("reject-core-dev-product", "packages/core/package.json", (text) => {
      const manifest = JSON.parse(text)
      assert(!Object.prototype.hasOwnProperty.call(manifest.devDependencies ?? {}, "@orchestra/backend-toolkit"), "Dev-dependency negative already present")
      manifest.devDependencies = { ...manifest.devDependencies, "@orchestra/backend-toolkit": "workspace:*" }
      return JSON.stringify(manifest, null, 2) + "\n"
    }, async (result) => {
      const graph = await worker(root, evidence, controls.path, resolver,
        { mode: "measure", label: "Core development dependency negative", sourceCommit: expectedCommit, composed: true }, "reject-core-dev-product-graph")
      assert(equal(graph.primary.direction.manifestChain, ["core", "backend-toolkit"]), "Manifest graph did not reject exact Core dev edge")
      assert(graph.packageEdges.some((edge) => edge.from === "core" && edge.to === "backend-toolkit" && edge.section === "devDependencies"), "Wrong manifest edge")
      return { manifestDirectionRejected: true, observed: graph.primary.direction, canonicalCheckerResult: result,
        distinction: "The manifest graph rejects this development dependency. The canonical import checker is recorded without attributing this rejection to it." }
    })
    const privateCore = "packages/core/src/backend-toolkit/project-version.ts"
    const privateSpecifier = rel(productCatalog, privateCore)
    await runControl("reject-product-private-core", productCatalog,
      (text) => text + "\nimport " + json(privateSpecifier) + "\n",
      async (result) => {
        approvalForViolation(result, "R7", productCatalog, privateSpecifier)
        return { expectedRule: "R7", observed: result.violations.filter((item) => item.file === productCatalog) }
      })
    const publicImports = [
      ["@orchestra/core/toolkit/manifest", true],
      ["@orchestra/core/toolkit/packs/actionlint", false],
      ["@orchestra/core/toolkit/packs/ast-grep", false],
      ["@orchestra/core/toolkit/packs/gitleaks", false],
      ["@orchestra/core/toolkit/packs/kubeconform", false],
      ["@orchestra/core/toolkit/packs/squawk", false],
      ["@orchestra/core/toolkit/runtimes/node", false],
      ["@orchestra/core/toolkit/runtimes/go", false]
    ]
    for (const [index, [specifier, typeOnly]] of publicImports.entries())
      await runControl("accept-public-core-" + (index + 1), productCatalog,
        (text) => text + "\n" + (typeOnly ? "import type { Pack as B9ApprovedPack } from " : "import ") + json(specifier) + "\n",
        async (result) => { assertNoNewViolations(result, checkBaseline); return { specifier, typeOnly, parsed: result.parsed, crossEdges: result.edges, violations: result.violations.length } })
    await record("generic-guard-real-admission", async () => {
      const owner = path.join(root, "modules/backend-toolkit")
      const configuration = Bun.TOML.parse(fs.readFileSync(path.join(owner, "bunfig.toml"), "utf8"))
      assert(equal(configuration.test?.preload, ["@orchestra/script/test-guard"]), "Owner's real preload configuration changed")
      const resolved = Bun.resolveSync(configuration.test.preload[0], owner)
      const expected = path.join(root, "packages/script/src/test-guard.ts")
      assert(fs.realpathSync(resolved) === fs.realpathSync(expected), "Real owner resolves a different generic guard")
      const fixture = path.join(work, "guard-admission.test.ts"), marker = "B9_GUARD_BODY_RAN"
      fs.writeFileSync(fixture, "import { test, expect } from 'bun:test'\ntest('generic guard admission', () => { expect(process.env.CI).toBe('true'); console.log('" + marker + "') })\n", { flag: "wx" })
      const args = ["test", "--preload", resolved, fixture, "--timeout", "30000", "--only-failures"]
      const normal = command(owner, process.execPath, args, { evidence, timeout: 60000, allowFailure: true })
      const stdout = normal.stdout.toString("utf8"), stderr = normal.stderr.toString("utf8")
      assert(normal.exitCode === 0 && normal.signal === null && normal.error === null, "Generic guard rejected real normal CI")
      assert((stdout.match(new RegExp(marker, "g")) ?? []).length === 1 && !stderr.includes(marker), "Normal CI did not execute exactly one marker body")
      const environment = { ...process.env }; delete environment.CI; delete environment[localOverride]
      const denied = command(owner, process.execPath, args, { evidence, env: environment, timeout: 60000, allowFailure: true })
      const deniedText = denied.stdout.toString("utf8") + denied.stderr.toString("utf8")
      assert(denied.exitCode !== 0 && denied.exitCode !== null && denied.signal === null && denied.error === null, "Generic guard did not reject missing CI")
      assert(deniedText.includes("Local test runs are disabled") && !deniedText.includes(marker), "Negative guard failed for an unrelated reason or reached the body")
      return { configPath: "modules/backend-toolkit/bunfig.toml", preloadSpecifier: configuration.test.preload[0],
        resolvedPath: path.relative(root, fs.realpathSync(resolved)), normalExitCode: normal.exitCode, normalBodyRuns: 1,
        deniedExitCode: denied.exitCode, deniedBodyRuns: 0, negativeEnvironmentChange: "Only CI and owner-local override were removed in the fresh child.",
        privateScopeOrTokenCreated: false, scope: "Actual configured preload implementation and package resolution; explicit preload argument binds this isolated fixture." }
    })
    await record("whole-tracked-reader-inventory", async () => {
      const full = inventory(candidate.path, candidateRows, path.join(evidence, "candidate-inventory.ndjson"), CONFIG.readerTerms)
      const selected = full.rows.filter((row) => row.matches.length || row.pathMatches.length)
      const destination = path.join(evidence, "reader-matches.ndjson"), descriptor = fs.openSync(destination, "wx")
      try {
        for (const row of selected) fs.writeSync(descriptor, json({ ...row, classification: "UNCLASSIFIED_READER_REVIEW_REQUIRED" }) + "\n")
      } finally { fs.closeSync(descriptor) }
      const counts = Object.fromEntries(CONFIG.readerTerms.map((term) => [term, {
        files: selected.filter((row) => row.pathMatches.includes(term) || row.matches.some((match) => match.term === term)).length,
        lines: selected.reduce((sum, row) => sum + new Set(row.matches.filter((match) => match.term === term).map((match) => match.line)).size, 0)
      }]))
      return { files: full.files, bytes: full.bytes, fullInventorySha256: full.sha256,
        matchedFiles: selected.length, readerInventorySha256: sha(fs.readFileSync(destination)), terms: counts,
        docsExcluded: false, binariesExcluded: false, sourceBodiesReemitted: false,
        gitlinks: full.rows.filter((row) => row.kind === "gitlink").map((row) => ({ path: row.path, commit: row.blob, limitation: "Submodule contents are outside this repository tree." })),
        classificationPending: true, semanticClosureClaimed: false }
    })
    await record("canonical-boundaries-and-guards", async () => {
      const result = await worker(root, evidence, candidate.path, resolver, { mode: "gate", base: CONFIG.expectedBase, guard: true }, "candidate-canonical-gates")
      assert(result.boundary.code === 0, "Canonical boundary gate rejected clean P")
      assert(result.guard.code === 0 && result.guard.report.bootstrap === false && result.guard.report.rules > 0, "Canonical guard gate rejected clean P")
      assert(result.guard.report.base === CONFIG.expectedBase, "Canonical guards did not read the bound base")
      const rules = tree(root, CONFIG.expectedBase, evidence).filter((item) => item.path.startsWith("script/guards/") && (item.path.endsWith(".toml") || item.path.endsWith(".ts")))
      writeJson(path.join(evidence, "guard-base-inputs.json"), { base: CONFIG.expectedBase, inputs: rules }, true)
      return { boundary: result.boundary, guard: result.guard, baseRuleFiles: rules.length, noRelaxingFlags: true }
    })
    await record("final-clean-candidate-verification", async () => {
      verifySnapshot(candidate.path, candidate.rows, candidate.state, evidence, "immutable candidate")
      const result = JSON.parse(fs.readFileSync(path.join(evidence, "candidate-canonical-gates.json"), "utf8"))
      assert(result.boundary.code === 0 && result.guard.code === 0, "Clean candidate has no passing canonical gate receipt")
      return { earlierGateReceipt: "candidate-canonical-gates.json", exactCandidateBytesAndGitStateUnchanged: true,
        repeatedGateExecution: false, noTestsExecutedUnderSourceMutation: true }
    })
  } catch (error) {
    failure = error; remember(evidence, error, "qualification")
  } finally {
    // Restoration is deliberately outside the experiment deadline. A deadline failure cannot skip cleanup.
    if (journal) {
      try { restoration = await restore({ root, evidence }) }
      catch (error) { if (!failure) failure = error; remember(evidence, error, "final-restoration") }
    }
    if (Date.now() - begun >= CONFIG.limits.totalMs) {
      const error = new Error("B9 overall deadline exceeded including mandatory restoration")
      if (!failure) failure = error
      remember(evidence, error, "final-deadline")
    }
    if (!failure && (!equal(cases.map((item) => item.name), REQUIRED_CASES) || cases.some((item) => item.status !== "PASS") || restoration?.status !== "RESTORED_AND_VERIFIED")) {
      failure = new Error("B9 case population or mandatory restoration is incomplete")
      remember(evidence, failure, "final-completeness")
    }
    if (json(process.env) !== inheritedEnvironment) { failure ??= new Error("Inherited environment changed"); remember(evidence, failure, "final-environment") }
    const gateCase = cases.find((item) => item.name === "canonical-boundaries-and-guards")
    let gateResult = null
    const gateReceipt = path.join(evidence, "candidate-canonical-gates.json")
    try { if (fs.existsSync(gateReceipt)) gateResult = JSON.parse(fs.readFileSync(gateReceipt, "utf8")) }
    catch (error) { failure ??= error; remember(evidence, error, "full-gate-receipt") }
    const scopedCases = cases.filter((item) => SCOPED_CASES.includes(item.name))
    const scopedComplete = equal(scopedCases.map((item) => item.name), SCOPED_CASES) &&
      equal(cases.map((item) => item.name), REQUIRED_CASES.slice(0, cases.length)) &&
      scopedCases.every((item) => item.status === "PASS") &&
      restoration?.status === "RESTORED_AND_VERIFIED" &&
      json(process.env) === inheritedEnvironment && Date.now() - begun < CONFIG.limits.totalMs
    summary.scopedEvidence = {
      status: scopedComplete ? "COLLECTED_AND_RESTORED" : "INCOMPLETE_OR_FAILED",
      allowlist: SCOPED_CASES, requiredCount: 22, observedCount: scopedCases.length,
      cases: scopedCases.map(({ name, status }) => ({ name, status })),
      completeRestorationRequired: true, restorationStatus: restoration?.status ?? "NOT_RESTORED",
      meaning: "Only this exact graph, control and reader evidence population was collected; this is not integral B9 approval."
    }
    summary.fullGate = {
      status: gateCase?.status ?? "NOT_RUN", receipt: "candidate-canonical-gates.json",
      boundary: gateResult?.boundary ?? null, guard: gateResult?.guard ?? null,
      requiredForIntegralB9: true, approvalsInjectedByHelper: false,
      error: gateCase?.error ?? null
    }
    const first = fs.existsSync(path.join(evidence, "first-failure.json")) ? JSON.parse(fs.readFileSync(path.join(evidence, "first-failure.json"), "utf8")) : null
    summary.status = failure || first ? "FAIL" : "PASS"
    summary.firstFailure = first
    summary.restoration = restoration
    summary.durationMs = Date.now() - begun
    summary.originalCheckoutWritten = false
    summary.referenceOrOriginalIndexMutation = false
    summary.executionBoundary = "Only canonical source readers/checkers and the isolated generic-guard fixture ran; no product test or build ran under a mutation."
    summary.readersRequireSemanticClassification = true
    writeJson(path.join(evidence, "summary.json"), summary)
  }
  if (failure || summary.status !== "PASS") throw new Error("B9 failed; first-failure.json and restoration receipts are preserved")
  assert(restoration?.status === "RESTORED_AND_VERIFIED", "B9 cannot pass without complete restoration")
  return summary
}
