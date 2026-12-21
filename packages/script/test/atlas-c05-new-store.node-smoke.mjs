// Hosted-only preparation of a NEW evaluation store, using the public Atlas disk producer
// and the installed public snapshot consumer. No historical store is recovered or certified.
// CI route follows atlas-scip-memory.node-smoke.mjs; no workflow or generated file is changed.
import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const candidateCodeSource = "d2a9be8849cc18f24cdfd6bcce18fd615c9348ed"
const candidateBlobs = {
  "modules/atlas/packages/adapter-io/src/store.ts": "0685c37ff7eef7e0af09896f214cf9a1e772251f",
  "modules/atlas/packages/adapter-io/src/sidecar.ts": "bbbe8c94bf6cf9a866c61232609e360ce16b5c38",
  "modules/atlas/packages/adapter-io/src/sidecar-commit.ts": "b2e63dbf6bc61e55a46c0c49a8eee4bfa33ec5de",
  "modules/atlas/packages/adapter-io/src/store-provenance.ts": "6f7c46ecc16349553203a0c3da42d83cc6b0aaac",
  "modules/atlas/packages/adapter-io/src/index.ts": "848c74b926f3e412587e011e19e260e3a4b1b1d3",
  "modules/atlas/packages/adapter-io/src/identity-schema.ts": "71eccebbef85bb71b177ef6b64ee57d8c947851a",
  "modules/atlas/packages/adapter-io/package.json": "a18f668a4aa10741bc8d9244425cf2c210423336",
  "modules/atlas/boundary/src/generated/surface.js": "de5948c0ca8c877d64bf917cceb592fc4728b9d9",
  "modules/atlas/boundary/package.json": "0f01473b2047421e61071f76f3e2704d4b79cbfa"
}
const testPath = "test/atlas-c05-new-store.node-smoke.mjs"
const corpus = [
  { id: "C01", path: "packages/server/src/handlers/atlas.ts", category: "technical-name" },
  { id: "C02", path: "modules/atlas/packages/adapter-io/src/surface/index.ts", category: "homonym-index-1" },
  { id: "C03", path: "modules/atlas/packages/index/src/index.ts", category: "homonym-index-2" },
  { id: "C04", path: "packages/app-shell/src/orchestra/chapters/atlas/kit/dialog.tsx", category: "shared-component" },
  { id: "C05", path: "packages/app-shell/src/orchestra/chapters/atlas/atlas-api.ts", category: "object-without-facts" },
  { id: "C06", path: "packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx", category: "screen-entry",
    originalBasePath: "packages/app-shell/src/orchestra/chapters/atlas/views/ownership.tsx",
    adaptationDecision: "C06-2026-12-01" },
]

test("Atlas C05: a newly published empty evaluation store binds the six real source objects", { timeout: 600_000 }, async (context) => {
  assert.equal(process.platform, "linux")
  assert.equal(process.env.CI, "true", "Only an ephemeral Linux Actions checkout may run this preparation")
  assert.equal(process.env.GITHUB_ACTIONS, "true")
  assert.ok(process.env.GITHUB_WORKSPACE)
  assert.match(process.env.GITHUB_SHA ?? "", /^[a-f0-9]{40}$/)
  const root = realpathSync(process.env.GITHUB_WORKSPACE)
  assert.equal(realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..")), root)
  const snapshot = process.env.GITHUB_SHA
  assert.equal(git(root, ["rev-parse", "HEAD"]).trim(), snapshot)
  const request = JSON.parse(readFileSync(path.join(root, ".ci-run.json"), "utf8"))
  assert.equal(request.package, "script")
  assert.equal(request.directory, "packages/script")
  assert.equal(request.runner, "node")
  assert.deepEqual(request.args, [testPath])
  const originalStore = inventory(path.join(root, ".atlas"))
  const originalDiff = sha256(git(root, ["diff", "--binary", "HEAD"]))
  const scratch = mkdtempSync(path.join(tmpdir(), "atlas-c05-new-store-"))
  const directory = path.join(scratch, "evaluation")
  const atlas = realpathSync(path.join(root, "modules/atlas"))
  const artifact = path.join(root, "test-ci-evidence/atlas-c05-new-store")
  mkdirSync(artifact, { recursive: false })
  const receipt = {
    schemaVersion: 1, kind: "NEW_EVALUATION_STORE", candidateCodeSource, executedSnapshot: snapshot,
    runId: process.env.GITHUB_RUN_ID ?? null, runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
    status: "NOT_VERIFIED", qualified: false, stage: "setup",
    historicalStoreRecovered: false, historicalC05FactCount: null,
    c05: { status: "NOT_VERIFIABLE", factCount: null },
    humanSessions: { completed: 0, required: 5 }, humanEvaluationReady: false,
    contractRevision: "AT2-R1", contractCommit: "5feb6851cada9e1a763cb6cb4c71c99bd8339391",
    corpusObjectsChanged: false, tasksChanged: false, targetsChanged: false,
    knowledgeProfile: "NEW_EMPTY_EVALUATION_STORE", evaluationAdoption: "PENDING_REVIEW",
    runtimes: { node: process.version, platform: process.platform, architecture: process.arch },
    sourceBlobs: candidateBlobs, commands: [], cleanup: { completed: false },
    limitations: [
      "New evaluation store only; no recovered or preexisting project knowledge is asserted.",
      "Zero facts belongs only to this deliberately new, enumerated projection.",
      "No fact, model result, CAS object, policy grant, knowledge event or historical log is synthesized.",
      "The installed public snapshot is read directly; no HTTP, UI, Ownership journey or human success is established.",
      "The structural catalog uses the exact checkout; no SCIP index or dependency completeness is asserted.",
      "A reviewed evaluation binding and the actual UI stimulus remain required before the five human sessions.",
      "The global campaign and performance acceptance are not granted by this preparation.",
    ],
  }
  const persist = () => writeFileSync(path.join(artifact, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n")
  const verifySources = () => Object.entries(candidateBlobs).map(([file, expected]) => {
    const bytes = readFileSync(path.join(root, file))
    assert.equal(gitBlob(bytes), expected, `Candidate input changed: ${file}`)
    return { path: file, gitBlob: expected, sha256: sha256(bytes), bytes: bytes.length }
  })
  const run = async (args) => {
    const command = { program: "npm", args, cwd: "modules/atlas", status: "running" }
    receipt.commands.push(command)
    persist()
    const start = performance.now()
    try {
      const result = await new Promise((resolve, reject) => {
        const child = spawn("npm", args, { cwd: atlas, stdio: "inherit", signal: context.signal, killSignal: "SIGKILL" })
        child.once("error", reject)
        child.once("close", (code, signal) => resolve({ code, signal }))
      })
      Object.assign(command, result, { elapsedMs: performance.now() - start })
      assert.equal(result.signal, null, "The native package command was interrupted")
      assert.equal(result.code, 0, `npm ${args.join(" ")} failed`)
      command.status = "passed"
    } catch (error) {
      Object.assign(command, { status: "failed", error: String(error), elapsedMs: performance.now() - start })
      throw error
    } finally { persist() }
  }
  let registered = false
  let failure
  try {
    receipt.sourceFiles = verifySources()
    receipt.stage = "official-native-build"
    await run(["ci"])
    await run(["run", "typecheck"])
    const nativeRequire = createRequire(path.join(atlas, "package.json"))
    const producerEntry = realpathSync(nativeRequire.resolve("@atlas/adapter-io"))
    assert.equal(producerEntry, path.join(atlas, "packages/adapter-io/dist/src/index.js"))
    const producer = await import(pathToFileURL(producerEntry).href)
    const kernelEntry = realpathSync(nativeRequire.resolve("@atlas/kernel"))
    const kernel = await import(pathToFileURL(kernelEntry).href)
    const hostRequire = createRequire(path.join(root, "packages/core/package.json"))
    const consumerEntry = realpathSync(hostRequire.resolve("@orchestra/atlas-boundary/surface"))
    assert.equal(consumerEntry, path.join(root, "modules/atlas/boundary/src/generated/surface.js"))
    const consumer = await import(pathToFileURL(consumerEntry).href)
    assert.equal(typeof producer.createDiskStore, "function")
    assert.equal(typeof producer.gitSidecarTrust, "function")
    assert.equal(typeof consumer.openSurface, "function")
    receipt.modules = {
      producer: { publicImport: "@atlas/adapter-io", entry: path.relative(root, producerEntry), sha256: sha256(readFileSync(producerEntry)) },
      consumer: { publicImport: "@orchestra/atlas-boundary/surface", entry: path.relative(root, consumerEntry),
        sha256: sha256(readFileSync(consumerEntry)), gitBlob: gitBlob(readFileSync(consumerEntry)) },
    }
    receipt.stage = "isolated-checkout"
    git(root, ["worktree", "add", "--detach", directory, snapshot])
    registered = true
    assert.equal(git(directory, ["rev-parse", "HEAD"]).trim(), snapshot)
    assert.equal(realpathSync(git(directory, ["rev-parse", "--show-toplevel"]).trim()), realpathSync(directory))
    assert.equal(git(directory, ["diff", "--binary", "HEAD"]), "")
    const evaluationBefore = inventory(path.join(directory, ".atlas"))
    const durableBefore = evaluationBefore.filter((item) => producer.isDurableStorePath(`.atlas/${item.path}`))
    assert.deepEqual(durableBefore, [], "Refusing any preexisting projection, staging generation or CAS object")
    assert.equal(existsSync(path.join(directory, ".atlas/cas")), false, "Refusing a preexisting CAS root")
    assert.equal(existsSync(path.join(directory, ".atlas/blobs")), false, "Refusing portable knowledge requiring replay")
    assert.ok(!evaluationBefore.some((item) => /(^|\/)knowledge(\/|\.|$)/.test(item.path)),
      "Refusing preexisting knowledge logs; they must not be silently omitted")
    assert.ok(!evaluationBefore.some((item) => item.type === "symlink"), "Evaluation store paths must be owned regular files")
    const trusted = producer.gitSidecarTrust(directory)
    assert.equal(trusted(), true)
    const options = { projectId: `atlas-ux-find-new-store-${snapshot.slice(0, 12)}`,
      accessContextId: "atlas-ux-find-new-evaluation-store-inspection" }
    receipt.binding = { projectId: options.projectId, projectIdKind: "declared-evaluation-identity",
      sourceRepository: "gustavomhss/hugr-orchestra", revision: snapshot,
      tree: git(directory, ["rev-parse", "HEAD^{tree}"]).trim(), hostRuntimeBound: false }
    const before = consumer.openSurface(directory, options).snapshot()
    if (before.state === "ok") assert.equal(before.readManifest.knowledge.projection.state, "missing")
    else assert.equal(before.state, "empty")
    receipt.before = { state: before.state, projectionPresent: false, factCount: null,
      manifestId: before.state === "ok" ? before.readManifest.manifestId : null }
    receipt.stage = "public-empty-publication"
    const disk = producer.createDiskStore(path.join(directory, ".atlas/cas"), () => producer.headSha(directory), trusted)
    assert.equal(disk.loadProjection(), undefined, "No durable projection may be overwritten")
    const published = disk.commitProjection((projection, pending) => {
      assert.equal(projection.current.size, 0, "Refusing a concurrently populated projection")
      assert.equal(projection.cas.size, 0)
      assert.equal(pending.length, 0)
      return { out: "NEW_EVALUATION_STORE", next: projection }
    })
    assert.deepEqual(published, { settled: true, out: "NEW_EVALUATION_STORE" })
    const mirrorPath = path.join(directory, ".atlas/projection.json")
    const generationPath = path.join(directory, ".atlas/projection.1.json")
    const mirror = readFileSync(mirrorPath)
    assert.deepEqual(readFileSync(generationPath), mirror, "Published mirror must equal the durable generation")
    const wire = JSON.parse(mirror.toString("utf8"))
    assert.deepEqual(wire.current, [])
    assert.deepEqual(wire.cas, [])
    assert.equal(wire.gen, 1)
    assert.equal(wire.builtAt, snapshot)
    assert.equal(wire.identity, producer.IDENTITY_SCHEMA)
    const loaded = disk.loadProjection()
    assert.ok(loaded, "The official producer must rehydrate a present projection")
    assert.equal(loaded.current.size, 0)
    assert.equal(loaded.cas.size, 0)
    assert.equal(loaded.builtAt, snapshot)
    receipt.publication = { operation: "createDiskStore.commitProjection", result: published,
      file: ".atlas/projection.json", generationFile: ".atlas/projection.1.json",
      bytes: mirror.length, sha256: sha256(mirror), originalUtf8: mirror.toString("utf8"),
      generatedIdentity: wire.identity, generatedRevision: wire.builtAt, generation: wire.gen }
    receipt.stage = "installed-consumer-enumeration"
    const observed = consumer.openSurface(directory, options).snapshot()
    assert.equal(observed.state, "ok")
    const manifest = observed.readManifest
    assert.equal(manifest.projectId, options.projectId)
    assert.equal(manifest.code.revision, snapshot)
    assert.equal(manifest.code.tree, receipt.binding.tree)
    assert.equal(manifest.code.enumeration, "complete")
    assert.equal(manifest.code.workingTreeConsumed, false)
    assert.equal(manifest.knowledge.projection.state, "available")
    assert.equal(manifest.knowledge.projection.bytes, mirror.length)
    assert.equal(manifest.knowledge.projection.generation, 1)
    assert.equal(manifest.knowledge.projection.sourceRevision, snapshot)
    assert.ok(manifest.knowledge.projection.digest)
    assert.equal(manifest.knowledge.projection.digest, String(kernel.id({ bytes: mirror.toString("hex") })),
      "The installed consumer must identify the exact officially published bytes")
    const { manifestId, ...manifestInput } = manifest
    assert.equal(consumer.identifyReadManifest(manifestInput).manifestId, manifestId)
    assert.deepEqual(manifest.knowledge.casArtifacts, [])
    assert.equal(observed.identity, producer.IDENTITY_SCHEMA)
    assert.equal(observed.casAudit.referenced, 0)
    assert.equal(observed.casAudit.missing, 0)
    assert.deepEqual(observed.facts, [])
    assert.deepEqual(observed.candidates, [])
    assert.equal(observed.catalog.manifestId, manifest.manifestId)
    assert.equal(observed.readOperation.manifestId, manifest.manifestId)
    assert.equal(observed.catalog.coverage.universe.enumerated, true)
    assert.ok(!manifest.consistency.limitations.includes("git-state-changed-during-read"))
    assert.ok(!manifest.consistency.limitations.includes("git-index-not-bound-to-head"))
    receipt.corpus = corpus.map((item) => {
      const node = observed.catalog.nodes.find((entry) => entry.id === item.path)
      assert.ok(node, `Missing real corpus object ${item.id}`)
      assert.equal(node.kind, "file")
      assert.equal(node.path, item.path)
      assert.equal(node.tracked, true)
      const bytes = readFileSync(path.join(directory, item.path))
      assert.deepEqual(bytes, readFileSync(path.join(root, item.path)), `Checkout source changed: ${item.id}`)
      const nativeBlob = git(directory, ["rev-parse", `HEAD:${item.path}`]).trim()
      assert.equal(gitBlob(bytes), nativeBlob, `Working-tree bytes diverged from HEAD: ${item.id}`)
      return { ...item, canonicalId: node.id, projectId: options.projectId, manifestId: manifest.manifestId,
        gitBlob: nativeBlob, sha256: sha256(bytes), bytes: bytes.length, catalogNode: node,
        matchingFactKeys: observed.facts.filter((fact) => fact.file === item.path ||
          fact.file.startsWith(item.path + "::") || fact.anchor?.qualifiedPath === item.path ||
          fact.anchor?.qualifiedPath.startsWith(item.path + "::")).map((fact) => fact.key) }
    })
    assert.equal(receipt.corpus.length, 6)
    assert.deepEqual(receipt.corpus.find((item) => item.id === "C05").matchingFactKeys, [])
    receipt.readManifest = manifest
    receipt.readOperation = observed.readOperation
    receipt.knowledgeEnumeration = { projectionRows: wire.current, referencedCas: wire.cas,
      facts: observed.facts, candidates: observed.candidates, casAudit: observed.casAudit,
      completeWithinProjection: true, historicalCoverage: "NOT_VERIFIABLE" }
    receipt.catalog = { nodes: observed.catalog.nodes.length, edges: observed.catalog.edges.length,
      sha256: sha256(JSON.stringify(observed.catalog)), coverage: observed.catalog.coverage }
    const evaluationAfter = inventory(path.join(directory, ".atlas"))
    const expectedNewPaths = new Set(["projection.1.json", "projection.json"])
    assert.deepEqual(evaluationAfter.filter((item) => !expectedNewPaths.has(item.path)), evaluationBefore,
      "Existing evaluation-store bytes must remain unchanged")
    assert.deepEqual(evaluationAfter.filter((item) => expectedNewPaths.has(item.path)).map((item) => item.path),
      ["projection.1.json", "projection.json"])
    assert.equal(existsSync(path.join(directory, ".atlas/cas")), false)
    assert.equal(git(directory, ["diff", "--binary", "HEAD"]), "")
    assert.equal(git(directory, ["rev-parse", "HEAD"]).trim(), snapshot)
    receipt.evaluationStorePreserved = { original: evaluationBefore, created: evaluationAfter.filter((item) => expectedNewPaths.has(item.path)) }
    assert.deepEqual(verifySources(), receipt.sourceFiles)
    // Preserve the original consumer manifest in the receipt; do not replace its mixed/partial classifications.
    assert.ok(Buffer.byteLength(JSON.stringify(receipt)) < 1_500_000, "Receipt exceeds retained-log budget")
    receipt.stage = "cleanup"
  } catch (error) {
    failure = error
    receipt.error = String(error)
  } finally {
    try {
      if (registered) git(root, ["worktree", "remove", "--force", directory])
      rmSync(scratch, { recursive: true, force: true })
      assert.deepEqual(inventory(path.join(root, ".atlas")), originalStore, "The caller's store changed")
      assert.equal(sha256(git(root, ["diff", "--binary", "HEAD"])), originalDiff, "The source checkout changed")
      receipt.cleanup = { completed: true, isolatedWorktreeRemoved: !existsSync(directory), callerStorePreserved: true }
    } catch (error) {
      receipt.cleanup = { completed: false, error: String(error) }
      failure = failure === undefined ? error : new AggregateError([failure, error], "C05 preparation and cleanup failed")
    }
    if (failure === undefined) {
      receipt.status = "PASS_NEW_EVALUATION_STORE_ONLY"
      receipt.qualified = true
      receipt.c05 = { status: "VERIFIED_ZERO_IN_NEW_EVALUATION_STORE_ONLY", factCount: 0 }
      receipt.stage = "completed"
    }
    persist()
    // This existing Node lane preserves its job log. The exact small projection and full read manifest are
    // embedded here so a later reviewer can recover the receipt without assuming an artifact upload exists.
    console.log(`ATLAS_C05_NEW_STORE_RECEIPT ${JSON.stringify(receipt)}`)
  }
  if (failure !== undefined) throw failure
})

function git(root, args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", timeout: 60_000,
    maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] })
}
function sha256(bytes) { return createHash("sha256").update(bytes).digest("hex") }
function gitBlob(bytes) { return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex") }
function inventory(directory) {
  if (!existsSync(directory)) return []
  const owner = lstatSync(directory)
  assert.ok(owner.isDirectory() && !owner.isSymbolicLink(), "Store root must be an owned directory")
  const rows = []
  const walk = (relative) => {
    for (const name of readdirSync(path.join(directory, relative)).sort()) {
      const file = path.join(relative, name)
      const absolute = path.join(directory, file)
      const stat = lstatSync(absolute)
      const rel = file.split(path.sep).join("/")
      if (stat.isDirectory()) walk(file)
      else if (stat.isSymbolicLink()) rows.push({ path: rel, type: "symlink", target: readlinkSync(absolute) })
      else {
        assert.ok(stat.isFile(), `Unsupported store entry: ${rel}`)
        const bytes = readFileSync(absolute)
        rows.push({ path: rel, type: "file", bytes: bytes.length, sha256: sha256(bytes) })
      }
    }
  }
  walk("")
  return rows.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
}

