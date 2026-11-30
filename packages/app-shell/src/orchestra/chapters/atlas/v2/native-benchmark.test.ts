import { expect, test } from "bun:test"
import { mkdirSync } from "node:fs"
import { arch, cpus, platform, release, totalmem } from "node:os"
import { join, resolve } from "node:path"
import { resolveTemplate, translator } from "@solid-primitives/i18n"
import { openSurface } from "../../../../../../../modules/atlas/boundary/src/generated/surface.js"
import { ATLAS_WORKSPACE_COPY } from "@/i18n/orchestra-chapters/atlas-workspace"
import { createAtlasModel } from "../atlas-model"
import type { AtlasSnapshot } from "../atlas-types"
import { createWorkspaceModel } from "./model"

const scopes = [".", "packages/app-shell/src/orchestra/chapters/atlas"] as const
const translate = translator(() => ATLAS_WORKSPACE_COPY, resolveTemplate)

// CI calibration over the actual checkout. The only filesystem write is the evidence JSON; neither the Git index nor the
// Atlas store is installed, seeded, repaired or indexed. An absent store is recorded and fails the evidence gate.
test("Atlas BASE records native checkout and workspace performance calibration", async () => {
  const checkout = resolve(import.meta.dir, "../../../../../../..")
  const surface = openSurface(checkout, { accessContextId: "atlas-ci-read-only-benchmark" })
  const samples = Array.from({ length: 5 }, (_, index) => observe(surface, index + 1))
  const observed = samples.filter((sample) => sample.state === "observed")
  const revisions = [...new Set(observed.map((sample) => sample.readManifest.code?.revision).filter((value) => value !== null && value !== undefined))]
  const limits = [
    "Five sequential samples calibrate this checkout and runner only; no p95, production latency or scale certification is inferred.",
    "No warmup is excluded; the first sample and subsequent filesystem/runtime cache effects are retained.",
    "These timings cover native reads and pure models, not HTTP/auth, browser rendering, layout, paint or interactions.",
    "RAM deltas are observations of this shared test process; no forced garbage collection or allocation attribution is claimed.",
    "A returned fact count is not a completeness claim; the projection state and coverage accompany every sample.",
    ...(observed.length !== samples.length ? ["The actual checkout did not provide five readable Atlas snapshots; no replacement snapshot or synthetic corpus was created."] : []),
    ...(observed.some((sample) => sample.sizes.dependencyEdges === 0) ? ["At least one sample has no resolved dependency edges. Its traversal time does not establish performance for an indexed graph."] : []),
    ...(observed.some((sample) => sample.readManifest.index?.sourceRevision === null) ? ["Index source revision is unattested; the observed code revision does not certify the index contents."] : []),
  ]
  const receipt = {
    schemaVersion: 1,
    gate: "AT2-BASE-B06",
    status: observed.length === 5 ? "baseline-recorded" : "insufficient-native-store",
    corpus: { kind: "actual-repository-checkout", sourceRepository: "gustavomhss/hugr-orchestra", readOnly: true, derived: false, sourceSHA: revisions.length === 1 ? revisions[0] : null, observedRevisions: revisions, ciTargetSHA: process.env.GITHUB_SHA ?? null, sourceRevisionBasis: "native ReadManifest.code.revision" },
    runtime: { platform: platform(), release: release(), arch: arch(), logicalCPUs: cpus().length, cpuModels: [...new Set(cpus().map((cpu) => cpu.model))], totalRAMBytes: totalmem(), node: process.versions.node, bun: process.versions.bun ?? null, runnerOS: process.env.RUNNER_OS ?? null },
    protocol: { samples: 5, warmupSamples: 0, clock: "performance.now", order: "sequential", scopes, translator: "production translator with Atlas English dictionary", timingUnit: "milliseconds", memoryUnit: "bytes" },
    budget: { stage: "BASE calibration", thresholdsMs: null, p95: null, performanceCertified: false },
    baseline: {
      nativeSnapshot: summarize(samples.map((sample) => sample.nativeSnapshotMs)),
      wireEncode: summarize(observed.map((sample) => sample.timing.wireEncodeMs)),
      wireDecode: summarize(observed.map((sample) => sample.timing.wireDecodeMs)),
      atlasModel: summarize(observed.map((sample) => sample.timing.atlasModelMs)),
      workspaceModel: summarize(observed.map((sample) => sample.timing.workspaceModelMs)),
      scopes: scopes.map((scope) => ({ scope, spatial: summarize(observed.flatMap((sample) => sample.scopes.filter((entry) => entry.scope === scope).map((entry) => entry.spatialMs))), consumers: summarize(observed.flatMap((sample) => sample.scopes.filter((entry) => entry.scope === scope).map((entry) => entry.consumersMs))) })),
    },
    samples,
    limits,
  }
  // The Bun runner does not upload the generic evidence directory. Keep one machine-readable receipt in its log.
  console.info(`ATLAS_BASE_BENCHMARK_RECEIPT ${JSON.stringify(receipt)}`)
  const evidence = join(checkout, "test-ci-evidence")
  mkdirSync(evidence, { recursive: true })
  await Bun.write(join(evidence, "atlas-base-benchmark.json"), JSON.stringify(receipt, null, 2) + "\n")

  expect(observed.length).toBe(5)
  for (const sample of observed) {
    expect(sample.sizes.catalogNodes).toBeGreaterThan(0)
    expect(sample.sizes.trackedFiles).toBeGreaterThan(0)
    expect(sample.modelManifestId).toBe(sample.readManifest.manifestId)
    for (const scope of sample.scopes) expect(scope.present).toBe(true)
  }
}, 120_000)

function observe(surface: ReturnType<typeof openSurface>, sample: number) {
  const before = process.memoryUsage()
  const snapshot = measure(() => surface.snapshot())
  if (snapshot.value.state !== "ok") return { sample, state: "empty" as const, nativeSnapshotMs: snapshot.ms, memory: { before, after: process.memoryUsage() } }
  const native = snapshot.value
  const encoded = measure(() => JSON.stringify(native))
  // Exercise the actual JSON transport representation before passing its generated client shape to the UI.
  const decoded = measure((): AtlasSnapshot => JSON.parse(encoded.value))
  const atlas = measure(() => createAtlasModel(decoded.value))
  const workspace = measure(() => createWorkspaceModel(atlas.value, translate))
  if (!workspace.value) throw new Error("The native read did not produce a matching catalogue and manifest")
  const model = workspace.value
  const projected = scopes.map((scope) => {
    const spatial = measure(() => model.spatial(scope))
    const consumers = measure(() => model.consumers(scope))
    return {
      scope, present: spatial.value !== undefined, spatialMs: spatial.ms, consumersMs: consumers.ms,
      sizes: { inside: spatial.value?.inside.length ?? null, consumers: spatial.value?.consumers.length ?? null, dependencies: spatial.value?.dependencies.length ?? null, presentedEdges: spatial.value?.edges.length ?? null, reachedConsumers: consumers.value.inclusions.length },
      coverage: consumers.value.read.coverage.classification,
    }
  })
  return {
    sample, state: "observed" as const, nativeSnapshotMs: snapshot.ms,
    readManifest: native.readManifest, readOperation: native.readOperation, modelManifestId: model.manifest.manifestId,
    coverage: native.catalog.coverage,
    sizes: { wireBytes: Buffer.byteLength(encoded.value, "utf8"), catalogNodes: native.catalog.nodes.length, fileNodes: native.catalog.nodes.filter((node) => node.kind === "file").length, containsEdges: native.catalog.edges.filter((edge) => edge.relation === "contains").length, dependencyEdges: native.catalog.edges.filter((edge) => edge.relation === "depends-on").length, trackedFiles: native.catalog.coverage.extraction.trackedFiles, indexedFiles: native.catalog.coverage.extraction.indexedFiles, facts: native.facts.length, candidates: native.candidates.length, territories: native.territories.length, knowledgeProjectionState: native.readManifest.knowledge?.projection.state ?? "unconsumed" },
    timing: { wireEncodeMs: encoded.ms, wireDecodeMs: decoded.ms, atlasModelMs: atlas.ms, workspaceModelMs: workspace.ms },
    scopes: projected,
    memory: { before, after: process.memoryUsage() },
  }
}

function measure<T>(read: () => T) {
  const started = performance.now()
  const value = read()
  return { value, ms: performance.now() - started }
}

function summarize(samples: readonly number[]) {
  const ordered = [...samples].sort((a, b) => a - b)
  const middle = Math.floor(ordered.length / 2)
  const median = ordered.length === 0 ? null : ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2
  return { count: ordered.length, min: ordered[0] ?? null, median, max: ordered.at(-1) ?? null }
}
