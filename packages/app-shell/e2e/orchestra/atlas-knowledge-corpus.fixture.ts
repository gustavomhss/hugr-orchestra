import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, rmdirSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { pathToFileURL } from "node:url"
import type { TestInfo } from "@playwright/test"
import { Schema } from "effect"
import { AtlasSnapshotResult } from "@orchestra/schema/atlas-screen"
import type { AtlasNativeReady } from "../performance/atlas/atlas-native.runtime"
import { prepareNewEvaluationStore } from "../performance/atlas/atlas-new-store.fixture"

const MATERIALS = "packages/app-shell/e2e/orchestra/fixtures/atlas-knowledge/"
const Document = Schema.Struct({ path: Schema.String, referenceSha256: Schema.String, currentText: Schema.optional(Schema.String) })
const Declaration = Schema.Struct({
  schemaVersion: Schema.Literal(1), kind: Schema.Literal("DECLARED_EVALUATION_KNOWLEDGE_CORPUS"),
  studyId: Schema.String, taskId: Schema.Literal("K1"), taskLimitMs: Schema.Literal(480000),
  participantPrompt: Schema.Struct({ br: Schema.String, en: Schema.String }), provenanceLabel: Schema.String,
  documents: Schema.Array(Document),
  facts: Schema.Array(Schema.Struct({ anchor: Schema.String, slot: Schema.String, claim: Schema.String })),
})
const Draft = Schema.Struct({
  rev: Schema.String, operation: Schema.Literal("CREATE"),
  fact: Schema.Struct({
    kind: Schema.Literal("advisory"), id: Schema.String, tier: Schema.Literal("T2"),
    claimNorm: Schema.String, freshness: Schema.Literal("FRESH"), authoring: Schema.Literal("ADVISORY"),
    scope: Schema.String, predicateSlot: Schema.String, claims: Schema.Array(Schema.Unknown),
    grounding: Schema.Struct({ entries: Schema.Array(Schema.Struct({
      path: Schema.String, anchor: Schema.Struct({ kind: Schema.String, qualifiedPath: Schema.String, subtreeHash: Schema.String }),
    })) }),
  }),
})
type Inventory = { path: string; sha256: string | null }[]
type Projection = { current: ReadonlyMap<string, unknown>; cas: ReadonlySet<string> }
const digest = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex")

/** Declared evaluation seed, not an emit, a ratification, historical recovery, or a proof of the claim. */
export async function prepareKnowledgeCorpus(directory: string, dataPath: string) {
  assert.ok(process.platform === "linux" && process.env.CI === "true" && process.env.GITHUB_ACTIONS === "true")
  assert.ok(process.env.GITHUB_WORKSPACE && process.env.GITHUB_SHA && process.env.RUNNER_TEMP)
  for (const key of ["GITHUB_TOKEN", "GH_TOKEN", "ATLAS_USAGE_TOKEN", "ATLAS_RATIFY_TOKEN"])
    assert.ok(!process.env[key], `Credential must be removed before corpus preparation: ${key}`)
  const root = realpathSync(directory)
  assert.equal(root, realpathSync(process.env.GITHUB_WORKSPACE))
  const external = realpathSync(dataPath)
  const temp = realpathSync(process.env.RUNNER_TEMP)
  assert.ok(external.startsWith(temp + sep) && !external.startsWith(root + sep), "Declaration must stay outside the indexed checkout")
  assert.ok(lstatSync(dataPath).isFile() && !lstatSync(dataPath).isSymbolicLink())
  const declarationBytes = readFileSync(external)
  assert.ok(declarationBytes.length > 0 && declarationBytes.length <= 65536)
  const data = Schema.decodeUnknownSync(Declaration, { onExcessProperty: "error" })(JSON.parse(declarationBytes.toString("utf8")))
  assert.ok(/^[a-z0-9-]{1,80}$/.test(data.studyId))
  assert.ok(data.documents.length >= 1 && data.documents.length <= 3 && data.facts.length === data.documents.length)
  assert.ok(data.provenanceLabel.length > 0 && data.provenanceLabel.length <= 180)
  for (const prompt of Object.values(data.participantPrompt)) assert.ok(prompt.length > 0 && prompt.length <= 4000)
  assert.equal(new Set(data.documents.map((doc) => doc.path)).size, data.documents.length)
  assert.equal(new Set(data.facts.map((fact) => fact.anchor)).size, data.facts.length)
  const safeMaterial = (path: string) => {
    assert.ok(path.startsWith(MATERIALS) && /^[a-z0-9-]+\.md$/.test(path.slice(MATERIALS.length)))
    assert.ok(!isAbsolute(path) && resolve(root, path).startsWith(root + sep))
    let cursor = join(root, path)
    while (cursor !== root) { assert.ok(!lstatSync(cursor).isSymbolicLink()); cursor = dirname(cursor) }
    assert.ok(lstatSync(join(root, path)).isFile())
    return join(root, path)
  }
  const sources = data.documents.map((doc) => {
    const path = safeMaterial(doc.path)
    const reference = readFileSync(path)
    assert.ok(/^[a-f0-9]{64}$/.test(doc.referenceSha256) && digest(reference) === doc.referenceSha256)
    const current = doc.currentText === undefined ? reference : Buffer.from(doc.currentText, "utf8")
    assert.ok(reference.length > 0 && reference.length <= 8192 && current.length > 0 && current.length <= 8192)
    assert.ok(!reference.includes(0) && !current.includes(0))
    return { path: doc.path, reference, current, referenceSha256: digest(reference), currentSha256: digest(current), applied: false }
  })
  for (const fact of data.facts) {
    assert.ok(sources.some((source) => source.path === fact.anchor))
    assert.ok(Buffer.byteLength(fact.claim, "utf8") > 0 && Buffer.byteLength(fact.claim, "utf8") <= 512)
  }
  // This existing allowlisted fixture owns the native build and the initial clean-checkout assertion.
  const empty = await prepareNewEvaluationStore(root)
  const store = join(root, ".atlas")
  const inventory = (): Inventory => readdirSync(store, { recursive: true, encoding: "utf8" }).sort().map((path) => {
    const stat = lstatSync(join(store, path))
    assert.ok(!stat.isSymbolicLink() && (stat.isDirectory() || stat.isFile()), `Unsupported store entry: ${path}`)
    return { path, sha256: stat.isFile() ? digest(readFileSync(join(store, path))) : null }
  })
  const before = inventory()
  const emptyMirror = readFileSync(join(store, "projection.json"))
  const receipt: Record<string, unknown> = {
    schemaVersion: 1, kind: "DECLARED_EVALUATION_KNOWLEDGE_CORPUS", studyId: data.studyId,
    declarationSha256: digest(declarationBytes), declarationOutsideCheckout: true,
    revision: process.env.GITHUB_SHA, newEmptyStore: empty.receipt,
    historicalStoreRecovered: false, historicalC05FactCount: null, humanSessions: 0,
    publicationKind: "EXPLICIT_NATIVE_STORE_SEED", emitCalled: false, ratificationGranted: false,
    proofProduced: false, evaluationOnly: true, qualification: "PREPARATION_PENDING", cleanup: "PENDING",
    limitations: [
      "The native draft supplies identity and grounding; direct seed publication is not governed emit admission.",
      "T2, ADVISORY, stored FRESH and a source reference are separate from proof; no proven seal is authored.",
      "Git drift compares recorded revision to HEAD, not subsequent working-tree document bytes.",
      "The reader exposes a recorded reference and explicitly requested current bytes, not historical file retrieval.",
    ],
  }
  let published: Inventory | undefined
  let publicationAttempted = false
  let closed = false
  let verified = false
  const restoreSources = () => {
    for (const source of sources) {
      const path = safeMaterial(source.path)
      if (!source.applied) { assert.ok(readFileSync(path).equals(source.reference)); continue }
      assert.ok(readFileSync(path).equals(source.current), "Refusing to overwrite independently changed material bytes")
      writeFileSync(path, source.reference)
      assert.ok(readFileSync(path).equals(source.reference))
      source.applied = false
    }
    receipt.sourceCleanup = { originalBytesRestored: true, paths: sources.map((source) => source.path) }
  }
  const close = () => {
    if (closed) return
    assert.ok(sources.every((source) => !source.applied), "Restore sources before native.close, then close the corpus store")
    for (const source of sources) assert.ok(readFileSync(safeMaterial(source.path)).equals(source.reference))
    if (publicationAttempted) {
      assert.ok(published, "Incomplete publication must be preserved for inspection, not removed speculatively")
      assert.deepEqual(inventory(), published, "Refusing to remove changed or additional native store bytes")
      const created = published.filter((entry) => !before.some((original) => original.path === entry.path))
      writeFileSync(join(store, "projection.json"), emptyMirror)
      for (const entry of created.filter((entry) => entry.sha256 !== null)) rmSync(join(store, entry.path))
      for (const entry of created.filter((entry) => entry.sha256 === null).sort((a, b) => b.path.length - a.path.length))
        rmdirSync(join(store, entry.path))
    }
    assert.deepEqual(inventory(), before)
    empty.close()
    closed = true
    receipt.cleanup = { originalStorePreserved: true, trackedSourcesPreserved: true, onlyDeclaredSeedRemoved: true }
  }
  try {
    const atlas = join(root, "modules/atlas")
    const nativeRequire = createRequire(join(atlas, "package.json"))
    const producer = await import(pathToFileURL(nativeRequire.resolve("@atlas/adapter-io")).href)
    const kernel = await import(pathToFileURL(nativeRequire.resolve("@atlas/kernel")).href)
    const knowledge = await import(pathToFileURL(nativeRequire.resolve("@atlas/knowledge")).href)
    assert.equal(producer.headSha(root), process.env.GITHUB_SHA)
    const runtime = producer.composeRuntime(root)
    const provenance = { source: data.provenanceLabel, trusted: false, sha: process.env.GITHUB_SHA }
    const records = data.facts.map((input) => {
      assert.ok(knowledge.isKnownSlot(input.slot))
      const draft = Schema.decodeUnknownSync(Draft)(runtime.draft(input))
      assert.equal(draft.rev, process.env.GITHUB_SHA)
      assert.equal(draft.fact.claimNorm, input.claim)
      assert.equal(draft.fact.predicateSlot, input.slot)
      assert.equal(draft.fact.grounding.entries.length, 1)
      const anchor = draft.fact.grounding.entries[0]!.anchor
      assert.equal(anchor.kind, "file")
      assert.equal(anchor.qualifiedPath, input.anchor)
      assert.ok(/^[a-f0-9]{16,}$/.test(anchor.subtreeHash))
      const fact = { ...draft.fact, provenance }
      const hash = String(kernel.id(fact))
      assert.ok(/^[a-f0-9]{16,}$/.test(hash) && /^[a-f0-9]{16,}$/.test(fact.id))
      return { input, draft, fact, hash }
    })
    assert.equal(new Set(records.map((record) => record.fact.id)).size, records.length)
    assert.deepEqual(inventory(), before, "The native draft must not write knowledge")
    const disk = producer.createDiskStore(join(store, "cas"), () => producer.headSha(root), producer.gitSidecarTrust(root))
    publicationAttempted = true
    const result = disk.commitProjection((projection: Projection, pending: readonly unknown[]) => {
      assert.equal(projection.current.size, 0); assert.equal(projection.cas.size, 0); assert.equal(pending.length, 0)
      let next = projection
      for (const record of records) {
        const result = knowledge.upsert(next, {
          nodeKey: record.fact.id, contentHash: record.hash, family: "advisory", claimNorm: record.input.claim,
          primaryAnchor: record.input.anchor, slot: record.input.slot, scope: record.fact.scope, tier: record.fact.tier,
          provenanceByClaim: { [record.input.claim]: provenance },
        })
        assert.equal(result.decision, "CREATE")
        next = result.store
      }
      return { out: "DECLARED_EVALUATION_SEED", next, put: records.map((record) => record.fact) }
    })
    assert.deepEqual(result, { settled: true, out: "DECLARED_EVALUATION_SEED" })
    const projectionBytes = readFileSync(join(store, "projection.json"))
    assert.ok(readFileSync(join(store, "projection.2.json")).equals(projectionBytes))
    const wire = JSON.parse(projectionBytes.toString("utf8"))
    assert.equal(wire.gen, 2); assert.equal(wire.identity, producer.IDENTITY_SCHEMA)
    assert.equal(wire.builtAt, process.env.GITHUB_SHA)
    assert.equal(wire.current.length, records.length)
    assert.deepEqual([...wire.cas].sort(), records.map((record) => record.hash).sort())
    const allowed = new Set(["projection.2.json", "cas", ...records.flatMap((record) => [`cas/${record.hash.slice(0, 2)}`, `cas/${record.hash.slice(0, 2)}/${record.hash}`])])
    const after = inventory()
    for (const original of before) if (original.path !== "projection.json")
      assert.deepEqual(after.find((entry) => entry.path === original.path), original)
    for (const entry of after) if (!before.some((original) => original.path === entry.path)) assert.ok(allowed.has(entry.path))
    for (const record of records) assert.deepEqual(disk.get(record.hash), record.fact)
    published = after
    const projectionDigest = String(kernel.id({ bytes: projectionBytes.toString("hex") }))
    receipt.publication = { operation: "native draft → knowledge.upsert → createDiskStore.commitProjection", result,
      generation: 2, projectionDigest, projectionSha256: digest(projectionBytes), storeInventory: published,
      records: records.map((record) => ({ key: record.fact.id, hash: record.hash, claim: record.input.claim,
        file: record.input.anchor, slot: record.input.slot, derivedAt: record.draft.rev, tier: record.fact.tier,
        authoring: record.fact.authoring, storedFreshness: record.fact.freshness, seal: null, provenance })) }
    receipt.documents = sources.map((source) => ({ path: source.path, referenceSha256: source.referenceSha256,
      currentSha256: source.currentSha256, changed: !source.current.equals(source.reference) }))
    const verifyNative = async (native: { ready: AtlasNativeReady }, testInfo: TestInfo) => {
      assert.ok(!verified && !closed, "Corpus verification and source delta run exactly once")
      assert.equal(native.ready.directory, root)
      const origin = new URL(native.ready.origin)
      assert.ok(origin.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname))
      const url = new URL("/api/atlas/snapshot", origin)
      url.searchParams.set("location[directory]", root)
      const response = await fetch(url, { signal: AbortSignal.timeout(60000), redirect: "error" })
      assert.equal(response.status, 200)
      const bytes = Buffer.from(await response.arrayBuffer())
      const snapshot = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasSnapshotResult }))(JSON.parse(bytes.toString("utf8"))).data
      assert.equal(snapshot.state, "ok")
      if (snapshot.state !== "ok" || !snapshot.catalog || !snapshot.readManifest) throw new Error("Native knowledge snapshot unavailable")
      const { readManifest, catalog } = snapshot
      assert.equal(readManifest.manifestId, native.ready.manifestId)
      assert.equal(catalog.manifestId, readManifest.manifestId)
      assert.equal(readManifest.projectId, native.ready.projectId)
      assert.equal(readManifest.code?.revision, process.env.GITHUB_SHA)
      assert.equal(readManifest.code?.workingTreeConsumed, false)
      assert.equal(readManifest.knowledge?.projection.state, "available")
      assert.equal(readManifest.knowledge?.projection.generation, 2)
      assert.equal(readManifest.knowledge?.projection.digest, projectionDigest)
      assert.equal(readManifest.knowledge?.projection.sourceRevision, process.env.GITHUB_SHA)
      assert.ok(readManifest.knowledge?.casArtifacts.every((artifact) => artifact.state === "available"))
      assert.equal(catalog.coverage.universe.enumerated, true)
      assert.equal(snapshot.facts.length, records.length)
      assert.deepEqual(snapshot.candidates, [])
      assert.deepEqual(snapshot.casAudit, { objects: records.length, referenced: records.length, missing: 0, orphan: 0 })
      const facts = records.map((record) => {
        const fact = snapshot.facts.find((entry) => entry.key === record.fact.id)
        assert.ok(fact)
        for (const [key, expected] of Object.entries({ hash: record.hash, claim: record.input.claim, file: record.input.anchor,
          family: "advisory", tier: "T2", authoring: "ADVISORY", storedFreshness: "FRESH", seal: null, promoted: true,
          kind: "advisory", slot: record.input.slot, scope: record.fact.scope, derivedAt: process.env.GITHUB_SHA!.slice(0, 8),
          subtree: record.fact.grounding.entries[0]!.anchor.subtreeHash.slice(0, 16), why: null }))
          assert.deepEqual(fact[key as keyof typeof fact], expected, `Native fact field ${key}`)
        assert.equal(fact.drift, undefined)
        assert.deepEqual(fact.provenance, { [record.input.claim]: provenance })
        assert.deepEqual(fact.anchor, { kind: "file", qualifiedPath: record.input.anchor })
        const node = catalog.nodes.find((node) => node.id === fact.file)
        assert.equal(node?.kind, "file"); assert.equal(node?.path, fact.file)
        const source = sources.find((entry) => entry.path === fact.file)!
        return { ...fact, manifestId: readManifest.manifestId, referenceSha256: source.referenceSha256,
          currentSha256: source.currentSha256, currentText: source.current.toString("utf8") }
      })
      const indexedStore = inventory()
      const indexSha256 = indexedStore.find((entry) => entry.path === "index.scip")?.sha256
      assert.ok(indexSha256)
      assert.deepEqual(indexedStore.filter((entry) => entry.path !== "index.scip"), published)
      for (const source of sources) {
        const path = safeMaterial(source.path)
        assert.ok(readFileSync(path).equals(source.reference))
        if (source.current.equals(source.reference)) continue
        source.applied = true
        writeFileSync(path, source.current)
        assert.ok(readFileSync(path).equals(source.current))
      }
      const reads = []
      for (const source of sources) {
        const read = new URL("/api/fs/read", origin)
        read.searchParams.set("location[directory]", root); read.searchParams.set("path", source.path)
        const response = await fetch(read, { signal: AbortSignal.timeout(60000), redirect: "error" })
        assert.equal(response.status, 200)
        const current = Buffer.from(await response.arrayBuffer())
        assert.ok(current.equals(source.current), "Native current-file response must equal the declared bytes")
        reads.push({ path: source.path, sha256: digest(current), bytes: current.length, httpStatus: response.status })
      }
      assert.deepEqual(inventory(), indexedStore, "Current-file reads must not change the seeded store or index")
      receipt.native = { manifestId: readManifest.manifestId, readManifest, catalogObjects: catalog.nodes.length,
        snapshotSha256: digest(bytes), facts, currentReads: reads, indexSha256,
        indexBuiltBeforeSourceDelta: true, reindexAfterDelta: false }
      receipt.qualification = "NATIVE_CORPUS_PREPARED_UI_PREFLIGHT_REQUIRED"
      const snapshotPath = testInfo.outputPath("atlas-knowledge-native-snapshot.json")
      const preparationPath = testInfo.outputPath("atlas-knowledge-corpus-preparation.json")
      writeFileSync(snapshotPath, bytes)
      writeFileSync(preparationPath, JSON.stringify(receipt, null, 2) + "\n")
      await testInfo.attach("atlas-knowledge-native-snapshot", { path: snapshotPath, contentType: "application/json" })
      await testInfo.attach("atlas-knowledge-corpus-preparation", { path: preparationPath, contentType: "application/json" })
      verified = true
      return { facts, manifestId: readManifest.manifestId }
    }
    return { receipt, projectionDigest, verifyNative, restoreSources, close }
  } catch (error) {
    try { restoreSources(); close() } catch (cleanup) { throw new AggregateError([error, cleanup], "Knowledge corpus preparation failed") }
    throw error
  }
}
