import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { Effect } from "effect"

export const ATLAS_CORPUS_CONSUMER = "packages/app-shell/src/orchestra/chapters/agents.tsx"
const anchor = "packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts"
const profileFiles = ["package.json", "tsconfig.json"] as const

/**
 * Explicit integration-only compiler profile over unchanged repository files. Commit these two support files with
 * the copied inputs; they are corpus configuration, not source-project files or a simulation of dependency edges.
 */
export function prepareAtlasCorpusIndex(directory: string, sourceFiles: readonly string[]) {
  assert.equal(sourceFiles.includes(anchor), true, "The corpus must contain the real Atlas route source")
  assert.equal(sourceFiles.includes(ATLAS_CORPUS_CONSUMER), true, "The corpus must contain the real external consumer")
  const profile = {
    compilerOptions: {
      target: "ES2022",
      module: "ESNext",
      moduleResolution: "Bundler",
      jsx: "preserve",
      skipLibCheck: true,
      noEmit: true,
      strict: false,
      types: [],
      baseUrl: ".",
      paths: { "@/*": ["packages/app-shell/src/*"] },
    },
    files: [...sourceFiles].sort(),
  }
  for (const file of profileFiles) assert.equal(existsSync(join(directory, file)), false, `Refusing to replace ${file}`)
  writeFileSync(join(directory, "package.json"), JSON.stringify({ name: "atlas-integration-corpus", version: "0.0.0", private: true, type: "module" }, null, 2) + "\n")
  writeFileSync(join(directory, "tsconfig.json"), JSON.stringify(profile, null, 2) + "\n")
  return {
    files: profileFiles,
    profile: { kind: "declared-integration-compiler-profile", productionConfiguration: false, configuration: profile, artifacts: fingerprints(directory, profileFiles) },
  }
}

/**
 * Run Orchestra's actual index port: its health plan selects the pinned package, Npm installs it, AppProcess owns
 * the process, and the surface decodes its real SCIP output. No fabricated edges, alternate index writer or spawn
 * allow-list exception. Must run after native install and before draft/emit so the admitted facts see this index.
 */
export async function indexAtlasCorpus(directory: string, projectId: string) {
  const { Atlas } = await import("@orchestra/core/atlas")
  const { Npm } = await import("@orchestra/core/npm")
  const { AppProcess } = await import("@orchestra/core/process")
  const { Global } = await import("@orchestra/core/global")
  const { LayerNode } = await import("@orchestra/core/effect/layer-node")
  const profile = JSON.parse(readFileSync(join(directory, "tsconfig.json"), "utf8")) as { files: string[] }
  const before = fingerprints(directory, [...profileFiles, ...profile.files])
  const toolRoot = join(dirname(directory), "atlas-indexer")
  const receipt = await Effect.gen(function* () {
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
    const edge = snapshot.catalog.edges.find((entry) => entry.relation === "depends-on" && entry.from === ATLAS_CORPUS_CONSUMER && entry.to === anchor)
    assert.ok(edge, "The real index must resolve agents.tsx → Atlas atlas-route.ts; absence is a failed corpus, not an invented fallback")
    assert.deepEqual(fingerprints(directory, [...profileFiles, ...profile.files]), before, "Indexing must not rewrite any copied source or compiler profile")
    return {
      kind: "native-scip-indexing-on-derived-corpus",
      port: "Atlas.open.index",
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
  return receipt
}

function fingerprints(directory: string, files: readonly string[]) {
  return files.map((path) => {
    const bytes = readFileSync(join(directory, path))
    return { path, bytes: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") }
  })
}
