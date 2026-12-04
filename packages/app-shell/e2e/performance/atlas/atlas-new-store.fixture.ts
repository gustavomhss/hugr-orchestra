import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs"
import { createRequire } from "node:module"
import { join, relative } from "node:path"
import { pathToFileURL } from "node:url"

/** A new empty knowledge projection in this Actions checkout; never recovered project history. */
export async function prepareNewEvaluationStore(directory: string) {
  assert.ok(process.platform === "linux" && process.env.CI === "true" && process.env.GITHUB_ACTIONS === "true")
  assert.ok(process.env.GITHUB_WORKSPACE && process.env.GITHUB_SHA)
  assert.equal(realpathSync(directory), realpathSync(process.env.GITHUB_WORKSPACE))
  const git = (...args: string[]) => execFileSync("git", ["-C", directory, ...args], { encoding: "utf8", timeout: 60_000, maxBuffer: 16 * 1024 * 1024 }).trim()
  assert.equal(git("rev-parse", "--show-toplevel"), realpathSync(directory))
  assert.equal(git("rev-parse", "HEAD"), process.env.GITHUB_SHA)
  const store = join(directory, ".atlas")
  assert.ok(lstatSync(store).isDirectory() && !lstatSync(store).isSymbolicLink())
  const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
  const inventory = () => readdirSync(store, { encoding: "utf8", recursive: true }).sort().map((path) => {
    const stat = lstatSync(join(store, path))
    assert.ok(!stat.isSymbolicLink() && (stat.isDirectory() || stat.isFile()), `Unsupported store entry: ${path}`)
    return { path, sha256: stat.isFile() ? hash(readFileSync(join(store, path))) : null }
  })
  const original = inventory()
  const originalDiff = git("diff", "--binary", "HEAD")
  assert.equal(originalDiff, "", "A clean source checkout is required")
  const atlas = join(directory, "modules/atlas")
  for (const args of [["ci"], ["run", "typecheck"]])
    execFileSync("npm", args, { cwd: atlas, stdio: "inherit", timeout: 180_000 })
  const nativeRequire = createRequire(join(atlas, "package.json"))
  const entry = realpathSync(nativeRequire.resolve("@atlas/adapter-io"))
  assert.equal(entry, join(atlas, "packages/adapter-io/dist/src/index.js"))
  const producer = await import(pathToFileURL(entry).href)
  const kernel = await import(pathToFileURL(nativeRequire.resolve("@atlas/kernel")).href)
  assert.deepEqual(inventory(), original, "Native build changed the original store")
  assert.ok(original.every(({ path }) => !producer.isDurableStorePath(`.atlas/${path}`) && !/(^|\/)knowledge(\/|\.|$)/.test(path)))
  for (const path of ["cas", "blobs"]) assert.equal(existsSync(join(store, path)), false, "Existing knowledge must not be replaced")
  const receipt: Record<string, unknown> = {
    kind: "NEW_EVALUATION_STORE", knowledgeProfile: "NEW_EMPTY_EVALUATION_STORE",
    revision: process.env.GITHUB_SHA, tree: git("rev-parse", "HEAD^{tree}"), originalStore: original,
    historicalStoreRecovered: false, historicalC05FactCount: null, beforeFactCount: null,
    producer: { publicImport: "@atlas/adapter-io", entry: relative(directory, entry), sha256: hash(readFileSync(entry)) },
    commands: ["npm ci", "npm run typecheck"], humanEvaluationReady: false,
    evaluationAdoption: "PENDING_REVIEW", cleanup: "PENDING",
  }
  const created = ["projection.1.json", "projection.json"]
  const wire = { current: [], cas: [], gen: 1, identity: producer.IDENTITY_SCHEMA, builtAt: process.env.GITHUB_SHA }
  let ownsProjection = false
  let publishedBytes: Buffer | undefined
  const close = () => {
    for (const path of created) {
      if (!existsSync(join(store, path))) continue
      assert.ok(ownsProjection && !original.some((entry) => entry.path === path), "Refusing to remove preexisting bytes")
      assert.ok(lstatSync(join(store, path)).isFile() && !lstatSync(join(store, path)).isSymbolicLink())
      assert.ok(!publishedBytes || readFileSync(join(store, path)).equals(publishedBytes), "Refusing to remove altered publication bytes")
      assert.deepEqual(JSON.parse(readFileSync(join(store, path), "utf8")), wire, "Refusing to remove changed knowledge")
      rmSync(join(store, path))
    }
    assert.deepEqual(inventory(), original, "The original store was not restored")
    assert.equal(git("diff", "--binary", "HEAD"), originalDiff, "Tracked source bytes changed")
    receipt.cleanup = { originalStorePreserved: true, trackedSourcesPreserved: true, onlyNewProjectionRemoved: true }
  }
  try {
    const disk = producer.createDiskStore(join(store, "cas"), () => producer.headSha(directory), producer.gitSidecarTrust(directory))
    assert.equal(disk.loadProjection(), undefined, "No projection may be overwritten")
    ownsProjection = true
    const result = disk.commitProjection((projection: { current: Map<unknown, unknown>; cas: Map<unknown, unknown> }, pending: readonly unknown[]) => {
      assert.equal(projection.current.size, 0); assert.equal(projection.cas.size, 0); assert.equal(pending.length, 0)
      return { out: "NEW_EVALUATION_STORE", next: projection }
    })
    assert.deepEqual(result, { settled: true, out: "NEW_EVALUATION_STORE" })
    const bytes = readFileSync(join(store, "projection.json"))
    publishedBytes = bytes
    assert.deepEqual(readFileSync(join(store, "projection.1.json")), bytes)
    assert.deepEqual(JSON.parse(bytes.toString("utf8")), wire)
    assert.deepEqual(inventory().filter((row) => !created.includes(row.path)), original)
    receipt.publication = { operation: "createDiskStore.commitProjection", result, files: created, bytes: bytes.length, sha256: hash(bytes), originalUtf8: bytes.toString("utf8") }
    return { receipt, close, projectionDigest: String(kernel.id({ bytes: bytes.toString("hex") })) }
  } catch (error) {
    try { close() } catch (cleanup) { throw new AggregateError([error, cleanup], "New evaluation store preparation failed") }
    throw error
  }
}
