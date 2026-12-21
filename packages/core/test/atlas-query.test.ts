import { expect, test } from "bun:test"
import { Deferred, Effect, Exit, Fiber, Schema } from "effect"
import { identifyReadManifest, identifyReadOperation, readDigest } from "@orchestra/atlas-boundary/surface"
import type { AtlasCatalogNode, AtlasFact, AtlasSnapshot, AtlasVerifyReadResult } from "@orchestra/atlas-boundary/surface"
import type { AtlasQueryInput, AtlasQueryOperation, AtlasQueryPlanInput } from "@orchestra/schema/atlas-query"
import { AtlasQuery } from "../src/atlas-query"

// These are explicitly synthetic service-port records for Core composition and cancellation tests.
// They establish no filesystem, SCIP extraction, native verdict, or production coverage claim.
// adapter-io/test/surface-verify-read.test.ts covers actual captured SCIP bytes at the native boundary.
function fixture(): AtlasSnapshot {
  const manifest = identifyReadManifest({
    schemaVersion: 1, canonicalization: "atlas-read-tuples-v1", projectId: "synthetic-query-fixture",
    knowledge: {
      projection: { path: ".atlas/projection.json", state: "available", digest: readDigest("synthetic projection"),
        bytes: 0, generation: 1, sourceRevision: null },
      staging: { path: ".atlas/staging.json", state: "available", digest: readDigest("synthetic staging"),
        bytes: 0, generation: 1, sourceRevision: null },
      casDigest: readDigest("synthetic cas"), casArtifacts: [], readMode: "inspection",
    },
    observationDigest: readDigest("synthetic query observation"),
    consistency: { state: "mixed", sources: ["synthetic-port-fixture"], limitations: ["fixture-has-no-source-revision"] },
  })
  const node = (id: string, kind: AtlasCatalogNode["kind"] = "file"): AtlasCatalogNode => ({
    id, kind, path: id, label: id, parentId: id === "." ? null : id.includes("/") ? "src" : ".",
    tracked: true, indexed: kind === "file", dependencyId: null, territoryIndex: null,
  })
  return {
    state: "ok", project: "synthetic-query-fixture", head: "", builtAt: "", gen: 1, stagingGen: 1,
    identity: null, casObjects: 0, policy: {}, t0Keywords: [], scip: true,
    tracked: { projection: false, cas: 0, staging: false, policy: false, memory: false },
    sealed: 0, casAudit: { objects: 0, referenced: 0, missing: 0, orphan: 0 }, generations: [], abstained: 0,
    langs: {}, facts: [], candidates: [], dependents: {}, dependentCount: {}, children: {},
    own: null, memory: {}, orientation: [], territories: [], readManifest: manifest,
    readOperation: identifyReadOperation(manifest, { kind: "snapshot", scope: ".", granularity: "file", relations: [],
      direction: "none", maxDepth: null, quantifier: null, predicates: null, policy: { fixture: true } }),
    catalog: {
      schemaVersion: 1, manifestId: manifest.manifestId, rootId: ".",
      nodes: [node(".", "repo"), node("src", "directory"), ...["src/core.ts", "src/a.ts", "src/b.ts", "src/c.ts", "other.ts"].map((id) => node(id))],
      edges: [
        { from: "src/a.ts", to: "src/core.ts", relation: "depends-on", source: "code-index" },
        { from: "src/b.ts", to: "src/a.ts", relation: "depends-on", source: "code-index" },
        { from: "src/a.ts", to: "src/b.ts", relation: "depends-on", source: "code-index" },
        { from: "src/c.ts", to: "src/b.ts", relation: "depends-on", source: "code-index" },
        { from: "src/core.ts", to: "src/c.ts", relation: "depends-on", source: "code-index" },
        { from: "other.ts", to: "other.ts", relation: "depends-on", source: "code-index" },
      ],
      coverage: {
        classification: "partial", universe: { scope: ".", revisions: [], granularity: "file", relations: ["depends-on"],
          enumerated: true, accessContextId: "synthetic-port-fixture" },
        extraction: { trackedFiles: 5, indexedFiles: 5, unindexedFiles: 0, unsupportedFiles: null, failedArtifacts: 0,
          unresolvedReferences: 0, dynamicReferences: 0, unmappedReferences: 0, sourceRevisionKnown: false },
        traversal: { direction: "none", maxDepth: null, reached: 0, completed: true, reason: null },
        presentation: { returned: 7, aggregated: 0, omitted: 0, paginated: false }, reasons: ["synthetic-port-fixture"],
      },
    },
  }
}

function fact(key: string, input: Partial<AtlasFact> = {}): AtlasFact {
  return { key, hash: readDigest(key), claim: key, file: "src/core.ts", family: "advisory", tier: "T0", scope: "src",
    derivedAt: "", subtree: "", obvious: null, promoted: true, why: null, kind: null, authoring: "ASSERTED",
    storedFreshness: null, obviousBy: null, anchor: null, slot: null, seal: null, supersededBy: null,
    sameAs: null, provenance: null, ...input }
}

function port(snapshot: AtlasSnapshot) {
  return { snapshot: () => Effect.succeed(snapshot), verifyRead: () => Effect.die(new Error("unexpected native verification")) }
}
function query(snapshot: AtlasSnapshot, operation: Partial<AtlasQueryOperation> = {}): AtlasQueryInput {
  return { executionId: "synthetic-execution", expectedManifestId: snapshot.readManifest.manifestId,
    operation: { mode: "facts", scope: "src/core.ts", text: "", maxDepth: null, verification: null, ...operation } }
}
function request(snapshot: AtlasSnapshot, overrides: Partial<AtlasQueryPlanInput> = {}): AtlasQueryPlanInput {
  return { question: "Read governing facts", scope: "src/core.ts", expectedManifestId: snapshot.readManifest.manifestId,
    providerID: "synthetic-provider", modelID: "synthetic-model", ...overrides }
}
function reply(operation: AtlasQueryOperation, sourceRefs = ["src/core.ts"]) {
  return JSON.stringify({ operation, interpretation: "Synthetic proposal to be reviewed", sourceRefs })
}

test("a changed expected manifest refuses execution and planning before model resolution", async () => {
  const snapshot = fixture()
  const expected = { state: "changed" as const, reason: "read-changed", currentManifestId: snapshot.readManifest.manifestId }
  expect(await Effect.runPromise(AtlasQuery.run(port(snapshot), { ...query(snapshot), expectedManifestId: "another-reading" }))).toEqual(expected)
  expect(await Effect.runPromise(AtlasQuery.plan({ atlas: port(snapshot),
    model: Effect.die(new Error("provider must not resolve after a changed reading")) },
  request(snapshot, { expectedManifestId: "another-reading" })))).toEqual(expected)
})

test("root verification is explicitly unsupported before reading or invoking the native oracle", async () => {
  const snapshot = fixture()
  const forbidden = () => Effect.die(new Error("root verification must not invoke a native read"))
  const result = await Effect.runPromise(AtlasQuery.run({ snapshot: forbidden, verifyRead: forbidden },
    query(snapshot, { mode: "verify", scope: ".", verification: { kind: "dependency", target: "synthetic-symbol" } })))
  expect(result).toEqual({ state: "invalid", reason: "verification-root-scope-unsupported" })
})

test.each(["proven", "refuted", "abstain"] as const)("query preserves the captured %s verdict without replacing its reading", async (verdict) => {
  const snapshot = fixture()
  const input = query(snapshot, { mode: "verify", verification: { kind: "dependency", target: "synthetic-symbol" } })
  const captured: AtlasVerifyReadResult = { state: "ok", snapshot, verification: {
    state: "ok", ok: true, data: { kind: "dependency", target: "synthetic-symbol", scope: "src/core.ts",
      verdict, reason: `synthetic-${verdict}-reason`, oracle: "synthetic-port-oracle" },
    guidance: { next: "Synthetic next step; not a replacement verdict.", invariant: "Captured reading identity" },
  } }
  const result = await Effect.runPromise(AtlasQuery.run({
    snapshot: () => Effect.die(new Error("verification must not replace its captured snapshot with a second read")),
    verifyRead: (operation) => Effect.sync(() => {
      expect(operation).toEqual({ kind: "dependency", target: "synthetic-symbol", scope: "src/core.ts" })
      return captured
    }),
  }, input))
  if (result.state !== "ok") throw new Error("captured synthetic verdict refused")
  expect(result.verdict).toEqual({ state: verdict, reason: `synthetic-${verdict}-reason`,
    oracle: "synthetic-port-oracle", target: "synthetic-symbol" })
  expect(result.manifest).toEqual(snapshot.readManifest)
  const expectedScope = snapshot.catalog.nodes.find((node) => node.id === "src/core.ts")
  if (!expectedScope) throw new Error("Synthetic verification scope is missing from the captured catalogue")
  expect(result.scope).toEqual(expectedScope)
  expect(result.sourceRefs).toContain(snapshot.readManifest.manifestId)
  expect(result.operation).toEqual(input.operation)
  expect(result.manifest.consistency.state).toBe("mixed")
  expect(result.coverage.extraction.sourceRevisionKnown).toBe(false)
  expect(result.facts).toEqual([])
  expect(result.objects).toEqual([])
})

test("dependency traversal terminates on a cycle and every returned object has a directed witness", async () => {
  const snapshot = fixture()
  const result = await Effect.runPromise(AtlasQuery.run(port(snapshot), query(snapshot, { mode: "dependents" })))
  if (result.state !== "ok") throw new Error("synthetic dependency query refused")
  expect(result.objects.map((node) => node.id)).toEqual(["src/a.ts", "src/b.ts", "src/c.ts"])
  expect(result.inclusions.map((inclusion) => inclusion.path)).toEqual([
    ["src/a.ts", "src/core.ts"], ["src/b.ts", "src/a.ts", "src/core.ts"], ["src/c.ts", "src/b.ts", "src/a.ts", "src/core.ts"],
  ])
  for (const inclusion of result.inclusions) {
    expect(inclusion.manifestId).toBe(snapshot.catalog.manifestId)
    expect(inclusion.originId).toBe("src/core.ts")
    expect(inclusion.path[0]).toBe(inclusion.objectId)
    expect(inclusion.path.at(-1)).toBe("src/core.ts")
    expect(inclusion.depth).toBe(inclusion.path.length - 1)
    for (let index = 0; index < inclusion.path.length - 1; index++)
      expect(snapshot.catalog.edges.some((edge) => edge.relation === "depends-on" &&
        edge.from === inclusion.path[index] && edge.to === inclusion.path[index + 1])).toBe(true)
  }
  expect(result.coverage.traversal).toMatchObject({ completed: true, reached: 3, reason: null })
  expect(result.manifest.consistency.state).toBe("mixed")
  expect(result.coverage.extraction.sourceRevisionKnown).toBe(false)
  expect(result.verdict).toBeNull()
})

test("a traversal limit reports an unexplored frontier but not an already reached cycle", async () => {
  const snapshot = fixture()
  const bounded = await Effect.runPromise(AtlasQuery.run(port(snapshot), query(snapshot, { mode: "dependents", maxDepth: 1 })))
  if (bounded.state !== "ok") throw new Error("synthetic bounded query refused")
  expect(bounded.objects.map((node) => node.id)).toEqual(["src/a.ts"])
  expect(bounded.coverage.traversal).toMatchObject({ maxDepth: 1, reached: 1, completed: false, reason: "depth-limit" })
  expect(bounded.coverage.reasons).toContain("depth-limit")
  expect(bounded.coverage.classification).toBe("partial")
  const exhausted = await Effect.runPromise(AtlasQuery.run(port(snapshot), query(snapshot, { mode: "dependents", maxDepth: 3 })))
  if (exhausted.state !== "ok") throw new Error("synthetic full traversal refused")
  expect(exhausted.objects.map((node) => node.id)).toEqual(["src/a.ts", "src/b.ts", "src/c.ts"])
  expect(exhausted.coverage.traversal).toMatchObject({ completed: true, reason: null })
  expect(exhausted.coverage.reasons).not.toContain("depth-limit")
})

test("briefing excludes staged candidates and retired authoring while facts retain explicit historical rows", async () => {
  const snapshot = { ...fixture(), facts: [fact("governing"), fact("retired", { tier: "T1", authoring: "SUPERSEDED" }),
    fact("replaced", { supersededBy: "governing" }), fact("advisory", { tier: "T2" }), fact("outside", { file: "other.ts" })],
    candidates: [fact("candidate", { promoted: false })] }
  const briefing = await Effect.runPromise(AtlasQuery.run(port(snapshot), query(snapshot, { mode: "briefing" })))
  if (briefing.state !== "ok") throw new Error("synthetic briefing refused")
  expect(briefing.facts.map((value) => value.key)).toEqual(["governing"])
  expect(briefing.candidateKeys).toEqual([])
  const facts = await Effect.runPromise(AtlasQuery.run(port(snapshot), query(snapshot)))
  if (facts.state !== "ok") throw new Error("synthetic fact query refused")
  expect(facts.facts.map((value) => value.key)).toEqual(["candidate", "governing", "retired", "advisory"])
  expect(facts.candidateKeys).toEqual(["candidate"])
})

test("model plans cannot cite an unseen identity or silently broaden the requested scope", async () => {
  const snapshot = fixture()
  const operation = query(snapshot).operation
  const plan = (text: string) => AtlasQuery.plan({ atlas: port(snapshot), model: Effect.succeed(() => Effect.succeed(text)) }, request(snapshot))
  expect(await Effect.runPromise(plan(reply(operation, ["src/core.ts", "foreign:claim"])) ))
    .toEqual({ state: "invalid", reason: "plan-references-invalid" })
  expect(await Effect.runPromise(plan(reply({ ...operation, scope: "." }))))
    .toEqual({ state: "invalid", reason: "plan-operation-invalid" })
  const accepted = await Effect.runPromise(plan(reply(operation, ["src/core.ts", "src/core.ts"])))
  expect(accepted).toMatchObject({ state: "planned", manifestId: snapshot.readManifest.manifestId,
    operation, sourceRefs: ["src/core.ts"] })
})

test("cancelling one model plan interrupts only that request and preserves another in flight", async () => {
  const snapshot = fixture()
  const result = await Effect.runPromise(Effect.gen(function* () {
    const firstStarted = yield* Deferred.make<void>()
    const secondStarted = yield* Deferred.make<void>()
    const firstReply = yield* Deferred.make<string>()
    const secondReply = yield* Deferred.make<string>()
    const question = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ question: Schema.String })))
    const services: AtlasQuery.PlanServices = { atlas: port(snapshot), model: Effect.succeed((prompt) => Effect.gen(function* () {
      const first = question(prompt).question === "first"
      yield* Deferred.succeed(first ? firstStarted : secondStarted, undefined)
      return yield* Deferred.await(first ? firstReply : secondReply)
    })) }
    const first = yield* AtlasQuery.plan(services, request(snapshot, { question: "first" })).pipe(Effect.forkChild)
    const second = yield* AtlasQuery.plan(services, request(snapshot, { question: "second" })).pipe(Effect.forkChild)
    yield* Deferred.await(firstStarted)
    yield* Deferred.await(secondStarted)
    yield* Fiber.interrupt(first)
    const cancelled = yield* Fiber.await(first)
    expect(Exit.isFailure(cancelled)).toBe(true)
    yield* Deferred.succeed(secondReply, reply(query(snapshot).operation))
    return yield* Fiber.join(second)
  }).pipe(Effect.scoped, Effect.timeout("3 seconds")))
  expect(result).toMatchObject({ state: "planned", manifestId: snapshot.readManifest.manifestId, sourceRefs: ["src/core.ts"] })
})
