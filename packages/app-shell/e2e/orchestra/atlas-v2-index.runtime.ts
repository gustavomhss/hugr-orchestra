import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, join } from "node:path"
import { Effect } from "effect"

// Bun entrypoint for the capture fixture. Playwright imports its function type only; Core TS must never enter
// the runner's Node/Babel transform. The actual indexer remains owned by the production Atlas/Npm/AppProcess port.
export async function runAtlasCorpusIndex(directory: string, projectId: string, consumer: string, anchor: string) {
  assert.equal(typeof Bun, "object", "The native indexing entrypoint requires Bun")
  const { Atlas } = await import("@orchestra/core/atlas")
  const { Npm } = await import("@orchestra/core/npm")
  const { AppProcess } = await import("@orchestra/core/process")
  const { Global } = await import("@orchestra/core/global")
  const { LayerNode } = await import("@orchestra/core/effect/layer-node")
  const profile = JSON.parse(readFileSync(join(directory, "tsconfig.json"), "utf8")) as { files: string[] }
  const inputs = ["package.json", "tsconfig.json", ...profile.files]
  const before = fingerprints(directory, inputs)
  const toolRoot = join(dirname(directory), "atlas-indexer")
  return Effect.gen(function* () {
    const npm = yield* Npm.Service
    const processes = yield* AppProcess.Service
    const native = Atlas.open({ npm, processes }, directory, projectId)
    const health = yield* native.health()
    assert.equal(health.state, "ok")
    if (health.state !== "ok") throw new Error("The native Atlas store is unavailable")
    const planned = health.index.configured.find((entry) => entry.plan.tool === "scip-typescript")
    assert.ok(planned, "The native Atlas plan must select a TypeScript indexer")
    assert.equal(planned.plan.version, "0.4.0", "A changed native indexer pin requires a reviewed corpus profile")
    const result = yield* native.index()
    assert.equal(result.state, "ok")
    if (result.state !== "ok") throw new Error("The native index port did not run")
    assert.equal(result.ran, true, JSON.stringify(result))
    assert.equal(result.exitCode, 0, JSON.stringify(result))
    assert.ok(result.documents !== null && result.documents > 0, JSON.stringify(result))
    const snapshot = yield* native.snapshot()
    assert.equal(snapshot.state, "ok")
    if (snapshot.state !== "ok") throw new Error("The indexed corpus has no snapshot")
    assert.equal(snapshot.readManifest.index?.state, "available")
    assert.equal(snapshot.readManifest.index?.sourceRevision, null)
    assert.equal(snapshot.catalog.coverage.classification, "partial")
    const edge = snapshot.catalog.edges.find((entry) => entry.relation === "depends-on" && entry.from === consumer && entry.to === anchor)
    assert.ok(edge, "The real index must resolve the declared external consumer edge; absence is a failed corpus, not an invented fallback")
    assert.deepEqual(fingerprints(directory, inputs), before, "Indexing must not rewrite any copied source or compiler profile")
    return {
      kind: "native-scip-indexing-on-derived-corpus",
      port: "Atlas.open.index",
      runtime: { engine: "bun", version: Bun.version, node: process.versions.node, executable: process.execPath, entry: import.meta.path },
      binding: { directory, projectId, consumer, anchor },
      planned: planned.plan,
      result,
      inputs: before,
      artifact: fingerprints(directory, [".atlas/index.scip"])[0]!,
      manifestId: snapshot.readManifest.manifestId,
      operationDigest: snapshot.readOperation.operationDigest,
      readManifest: snapshot.readManifest,
      readOperation: snapshot.readOperation,
      extractorMetadata: snapshot.readManifest.index?.extractors ?? [],
      observedExternalEdge: edge,
      sourceRevisionAttestation: null,
      limits: ["Only the copied corpus is indexed", "Uncopied imports and third-party declarations are unresolved", "A successful index run is not a whole-project coverage or source-revision attestation"],
    }
  }).pipe(
    Effect.scoped,
    Effect.provide(LayerNode.compile(LayerNode.group([Npm.node, AppProcess.node]), [
      [Global.node, Global.layerWith({ cache: join(toolRoot, "cache"), state: join(toolRoot, "state") })],
    ])),
    Effect.runPromise,
  )
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  assert.equal(args.length, 5, "Expected corpus directory, project ID, receipt path, consumer and anchor")
  const [directory, projectId, receiptPath, consumer, anchor] = args
  assert.ok(isAbsolute(directory) && isAbsolute(receiptPath), "The corpus and receipt paths must be absolute")
  assert.ok(projectId && consumer && anchor, "The indexing binding must be explicit")
  assert.equal(existsSync(receiptPath), false, "Refusing to replace a prior indexing receipt")
  const receipt = await runAtlasCorpusIndex(directory, projectId, consumer, anchor)
  writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n", { encoding: "utf8", flag: "wx" })
}

function fingerprints(directory: string, files: readonly string[]) {
  return files.map((path) => {
    const bytes = readFileSync(join(directory, path))
    return { path, bytes: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") }
  })
}
