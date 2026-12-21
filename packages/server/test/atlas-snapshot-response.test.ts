import { describe, expect, test } from "bun:test"
import { AtlasGroup } from "@orchestra/protocol/groups/atlas"
import { ServiceUnavailableError } from "@orchestra/protocol/errors"
import { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"
import { Location } from "@orchestra/schema/location"
import { ProjectID } from "@orchestra/schema/project-id"
import { AbsolutePath } from "@orchestra/schema/schema"
import { WorkspaceID } from "@orchestra/schema/workspace-id"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder, HttpApiGroup } from "effect/unstable/httpapi"
import {
  encodeAtlasSnapshotResponse,
  makeAtlasSnapshotResponse,
  type AtlasSnapshotResponseInput,
} from "../src/atlas-snapshot-response"
import { schemaErrorLayer } from "../src/middleware/schema-error"

const endpoint = AtlasGroup.endpoints["atlas.snapshot"]
if (endpoint.name !== "atlas.snapshot") throw new Error("Atlas snapshot endpoint is missing")
const api = HttpApi.make("atlas-snapshot-response-test")
  .add(HttpApiGroup.make("server.atlas").add(endpoint))
  .middleware(SchemaErrorMiddleware)

function snapshot() {
  const sources = ["code", "index", "knowledge", "ownership", "memory", "policy"]
  const accessContextId = "project:project-a:local-project-read"
  return {
    location: new Location.Info({
      directory: AbsolutePath.make("/repo"),
      project: { id: ProjectID.make("project-a"), directory: AbsolutePath.make("/repo") },
    }),
    data: {
      state: "ok",
      readManifest: {
        schemaVersion: 1,
        canonicalization: "atlas-read-tuples-v1",
        manifestId: "manifest-a",
        projectId: "project-a",
        observationDigest: "observation-a",
        policy: {
          digest: "policy-a",
          artifact: { path: ".atlas/policy.json", state: "available", digest: "policy-bytes", bytes: 1 },
          accessContextId,
        },
        consistency: {
          state: "mixed",
          sources,
          limitations: ["independent-domain-reads-not-a-single-revision-proof"],
        },
      },
      readOperation: {
        operation: {
          kind: "snapshot", scope: ".", granularity: "file", relations: ["contains", "depends-on"],
          direction: "none", maxDepth: null, quantifier: null, predicates: null,
          policy: { readMode: "inspection", accessContextId, sources: [...sources] },
        },
        operationDigest: "operation-a", manifestId: "manifest-a", cacheKey: "cache-a",
      },
      catalog: {
        schemaVersion: 1,
        manifestId: "manifest-a",
        rootId: ".",
        nodes: [{
          id: ".", kind: "repo", path: ".", parentId: null, label: "repo",
          tracked: true, indexed: false, dependencyId: null, territoryIndex: null,
        }],
        edges: [],
        coverage: {
          classification: "partial",
          universe: {
            scope: ".", revisions: [], granularity: "file", relations: ["contains", "depends-on"],
            enumerated: true, accessContextId,
          },
          extraction: {
            trackedFiles: 0, indexedFiles: 0, unindexedFiles: 0, unsupportedFiles: null,
            failedArtifacts: 0, unresolvedReferences: 0, dynamicReferences: 0, unmappedReferences: 0,
            sourceRevisionKnown: false,
          },
          traversal: { direction: "none", maxDepth: null, reached: 1, completed: true, reason: null },
          presentation: { returned: 1, aggregated: 0, omitted: 0, paginated: false },
          reasons: ["code-index-missing"],
        },
      },
      project: "repo", head: "", builtAt: "", gen: 0, stagingGen: 0, identity: null, casObjects: 0,
      policy: {}, t0Keywords: [], scip: false,
      tracked: { projection: false, cas: 0, staging: false, policy: false, memory: false },
      sealed: 0, casAudit: { objects: 0, referenced: 0, missing: 0, orphan: 0 },
      generations: [], abstained: 0, langs: {}, facts: [], candidates: [], dependents: {},
      dependentCount: {}, children: {}, own: null, memory: {}, orientation: [], territories: [],
    },
  } satisfies AtlasSnapshotResponseInput
}

function source(value: AtlasSnapshotResponseInput = snapshot()) {
  return { value, error: undefined as ServiceUnavailableError | undefined }
}

function serve(input: ReturnType<typeof source>, options: {
  readonly cached?: boolean
  readonly context?: (location: Location.Info) => { readonly root: string; readonly accessContextId: string }
  readonly encode?: typeof encodeAtlasSnapshotResponse
} = {}) {
  const calls = { reads: 0, encodes: 0 }
  const read = () => Effect.suspend(() => {
    calls.reads += 1
    return input.error === undefined ? Effect.succeed(input.value) : Effect.fail(input.error)
  })
  const handler = options.cached === false ? read : makeAtlasSnapshotResponse(
    read,
    options.context ?? ((location) => ({
      root: location.project.directory,
      accessContextId: `project:${location.project.id}:local-project-read`,
    })),
    (value) => {
      calls.encodes += 1
      return (options.encode ?? encodeAtlasSnapshotResponse)(value)
    },
  )
  const routes = HttpApiBuilder.layer(api).pipe(
    Layer.provide(HttpApiBuilder.group(api, "server.atlas", (handlers) =>
      handlers.handle("atlas.snapshot", () => handler()))),
    Layer.provide(schemaErrorLayer),
    Layer.provide(HttpServer.layerServices),
  )
  const web = HttpRouter.toWebHandler(routes, { disableLogger: true })
  return {
    calls,
    request: () => web.handler(new Request("http://orchestra.test/api/atlas/snapshot")),
    dispose: () => web.dispose(),
  }
}

// The control returns the input to the unchanged HttpApi encoder. Expected wire behavior is not recreated here.
async function equivalent(server: ReturnType<typeof serve>, control: ReturnType<typeof serve>) {
  const [actual, expected] = await Promise.all([server.request(), control.request()])
  const [actualBody, expectedBody] = await Promise.all([actual.text(), expected.text()])
  expect(actual.status).toBe(expected.status)
  expect(actual.headers.get("content-type")).toBe(expected.headers.get("content-type"))
  expect(actualBody).toBe(expectedBody)
  return { status: actual.status, body: actualBody }
}

describe("Atlas snapshot validated HTTP response", () => {
  test("reuses frozen native leaves while observing mutable fields after context resolution", async () => {
    const value = snapshot()
    value.data.langs = Object.freeze({ ts: 2, py: 1 })
    value.data.dependents = Object.freeze({ "a.ts": Object.freeze(["b.ts"]) })
    const input = source(value)
    const mutation = { enabled: false }
    const server = serve(input, { context: (location) => {
      if (mutation.enabled) value.data.catalog.nodes[0]!.label = "changed by context"
      return { root: location.project.directory, accessContextId: `project:${location.project.id}:local-project-read` }
    } })
    const control = serve(input, { cached: false })
    try {
      const original = await equivalent(server, control)
      expect(await equivalent(server, control)).toEqual(original)
      expect(await equivalent(server, control)).toEqual(original)
      mutation.enabled = true
      // Finish the mutating handler before the independent canonical control observes the new value.
      const changed = await server.request()
      const body = await changed.text()
      expect(changed.status).toBe(200)
      expect(body).toBe(await (await control.request()).text())
      expect(JSON.parse(body).data.catalog.nodes[0].label).toBe("changed by context")
      expect(body).not.toBe(original.body)
      expect((await equivalent(server, control)).body).toBe(body)
      expect(server.calls).toEqual({ reads: 5, encodes: 2 })
      expect(Object.isFrozen(value.data.catalog.nodes[0])).toBe(false)
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("never treats a shallow-frozen container as an immutable leaf", async () => {
    const value = snapshot()
    Object.freeze(value.data.catalog.nodes)
    const mutable = { value: "first" }
    const data = Object.assign(value.data, { extra: Object.freeze({ mutable }) })
    const input = source(value)
    const server = serve(input)
    const control = serve(input, { cached: false })
    try {
      const first = await equivalent(server, control)
      await equivalent(server, control)
      await equivalent(server, control)
      value.data.catalog.nodes[0]!.label = "mutable child of a frozen array"
      const changed = await equivalent(server, control)
      expect(changed.body).not.toBe(first.body)
      expect(JSON.parse(changed.body).data.catalog.nodes[0].label).toBe("mutable child of a frozen array")
      await equivalent(server, control)
      data.extra.mutable.value = "changed omitted child"
      expect((await equivalent(server, control)).body).toBe(changed.body)
      // Omitted fields still participate in the input-equivalence proof even when wire bytes are equal.
      expect(server.calls).toEqual({ reads: 6, encodes: 3 })
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("preserves property order and Object.is semantics when replacing frozen leaves", async () => {
    const value = snapshot()
    value.data.langs = Object.freeze({ ts: 0, py: 1 })
    const input = source(value)
    const server = serve(input)
    const control = serve(input, { cached: false })
    try {
      const first = await equivalent(server, control)
      await equivalent(server, control)
      await equivalent(server, control)
      value.data.langs = Object.freeze({ py: 1, ts: 0 })
      const reordered = await equivalent(server, control)
      expect(JSON.parse(reordered.body)).toEqual(JSON.parse(first.body))
      expect(reordered.body).not.toBe(first.body)
      await equivalent(server, control)
      value.data.langs = Object.freeze({ py: 1, ts: -0 })
      expect((await equivalent(server, control)).body).toBe(reordered.body)
      expect(server.calls).toEqual({ reads: 6, encodes: 3 })
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("charges a cached immutable subtree at its full depth before invoking context", async () => {
    const value = snapshot()
    const subtree = Object.freeze({ nested: Object.freeze({ value: "leaf" }) })
    const data = Object.assign(value.data, { extra: subtree as unknown })
    const input = source(value)
    const contexts = { calls: 0 }
    const server = serve(input, { context: (location) => {
      contexts.calls++
      return { root: location.project.directory, accessContextId: `project:${location.project.id}:local-project-read` }
    } })
    const control = serve(input, { cached: false })
    try {
      const first = await equivalent(server, control)
      await equivalent(server, control)
      await equivalent(server, control)
      // data is depth 0: the subtree's primitive is at 128, then at 129 after one more wrapper.
      for (let index = 0; index < 125; index++) data.extra = { child: data.extra }
      expect((await equivalent(server, control)).body).toBe(first.body)
      await equivalent(server, control)
      expect(server.calls.encodes).toBe(2)
      expect(contexts.calls).toBe(5)
      data.extra = { child: data.extra }
      expect((await equivalent(server, control)).body).toBe(first.body)
      expect(server.calls.encodes).toBe(2)
      expect(contexts.calls).toBe(5)
      data.extra = subtree
      expect((await equivalent(server, control)).body).toBe(first.body)
      expect(server.calls).toEqual({ reads: 7, encodes: 3 })
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("charges every occurrence of a cached immutable subtree against member and weight budgets", async () => {
    for (const limit of ["members", "weight"] as const) {
      const value = snapshot()
      const leaf = limit === "members"
        ? Object.freeze(new Array<null>(100_000).fill(null))
        : Object.freeze(["x".repeat(1024 * 1024)])
      const subtree = Object.freeze({ first: leaf, second: leaf })
      const data = Object.assign(value.data, { extra: subtree as unknown })
      const input = source(value)
      const contexts = { calls: 0 }
      const server = serve(input, { context: (location) => {
        contexts.calls++
        return { root: location.project.directory, accessContextId: `project:${location.project.id}:local-project-read` }
      } })
      const control = serve(input, { cached: false })
      try {
        const first = await equivalent(server, control)
        await equivalent(server, control)
        await equivalent(server, control)
        // Each wrapper refers to the same leaf twice. Every occurrence contributes to the input budget.
        data.extra = Array.from({ length: limit === "members" ? 11 : 33 }, () => subtree)
        expect((await equivalent(server, control)).body, limit).toBe(first.body)
        expect(server.calls.encodes, limit).toBe(1)
        expect(contexts.calls, limit).toBe(3)
        data.extra = subtree
        expect((await equivalent(server, control)).body, limit).toBe(first.body)
        expect(server.calls, limit).toEqual({ reads: 5, encodes: 2 })
      } finally {
        await Promise.all([server.dispose(), control.dispose()])
      }
    }
  })

  test("preserves canonical record property order before reusing response bytes", async () => {
    const original = snapshot()
    original.data.langs = { ts: 2, py: 1 }
    const input = source(original)
    const server = serve(input)
    const control = serve(input, { cached: false })
    try {
      const first = await equivalent(server, control)
      const reordered = snapshot()
      reordered.data.langs = { py: 1, ts: 2 }
      input.value = reordered
      const second = await equivalent(server, control)
      expect(second.status).toBe(200)
      expect(JSON.parse(second.body)).toEqual(JSON.parse(first.body))
      expect(second.body).not.toBe(first.body)
      expect(await equivalent(server, control)).toEqual(second)
      expect(server.calls).toEqual({ reads: 3, encodes: 2 })
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("reads for every request, reuses the validated encoding, and exposes independent response bytes", async () => {
    const input = source()
    const server = serve(input)
    const control = serve(input, { cached: false })
    try {
      const first = await equivalent(server, control)
      expect(first.status).toBe(200)
      input.value = snapshot()
      const second = await server.request()
      expect(second.status).toBe(200)
      const received = new Uint8Array(await second.arrayBuffer())
      expect(new TextDecoder().decode(received)).toBe(first.body)
      received.fill(0)
      input.value = snapshot()
      expect((await equivalent(server, control)).body).toBe(first.body)
      expect(server.calls).toEqual({ reads: 3, encodes: 1 })
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("copies admitted input before its caller mutates the same reference, including catalog fields outside the manifest", async () => {
    const value = snapshot()
    const input = source(value)
    const server = serve(input)
    const control = serve(input, { cached: false })
    try {
      const first = await equivalent(server, control)
      value.data.catalog.nodes[0]!.label = "changed on the same object"
      value.data.project = "renamed display"
      const changed = await equivalent(server, control)
      expect(changed.status).toBe(200)
      expect(changed.body).not.toBe(first.body)
      expect(JSON.parse(changed.body).data.catalog.nodes[0].label).toBe("changed on the same object")
      expect(await equivalent(server, control)).toEqual(changed)
      expect(server.calls).toEqual({ reads: 3, encodes: 2 })
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("isolates Location, source identities and access binding, retaining at most one entry", async () => {
    const changes: ReadonlyArray<{
      name: string
      apply: (value: ReturnType<typeof snapshot>, binding: { root: string; accessContextId: string }) => void
    }> = [
      { name: "directory", apply: (value) => {
        value.location = new Location.Info({ ...value.location, directory: AbsolutePath.make("/repo/subdirectory") })
      } },
      { name: "workspace", apply: (value) => {
        value.location = new Location.Info({ ...value.location, workspaceID: WorkspaceID.make("wrk_alternate") })
      } },
      { name: "project directory", apply: (value) => {
        value.location = new Location.Info({ ...value.location, project: {
          ...value.location.project, directory: AbsolutePath.make("/another-worktree"),
        } })
      } },
      { name: "project identity", apply: (value, binding) => {
        value.location = new Location.Info({ ...value.location, project: {
          ...value.location.project, id: ProjectID.make("project-b"),
        } })
        value.data.readManifest.projectId = "project-b"
        binding.accessContextId = "project:project-b:local-project-read"
        value.data.readManifest.policy.accessContextId = binding.accessContextId
        value.data.readOperation.operation.policy.accessContextId = binding.accessContextId
        value.data.catalog.coverage.universe.accessContextId = binding.accessContextId
      } },
      { name: "effective store root", apply: (_value, binding) => { binding.root = "/another-root" } },
      { name: "access context", apply: (value, binding) => {
        binding.accessContextId = "project:project-a:another-read-context"
        value.data.readManifest.policy.accessContextId = binding.accessContextId
        value.data.readOperation.operation.policy.accessContextId = binding.accessContextId
        value.data.catalog.coverage.universe.accessContextId = binding.accessContextId
      } },
      { name: "manifest", apply: (value) => {
        value.data.readManifest.manifestId = "manifest-b"
        value.data.readOperation.manifestId = "manifest-b"
        value.data.catalog.manifestId = "manifest-b"
      } },
      { name: "operation digest", apply: (value) => { value.data.readOperation.operationDigest = "operation-b" } },
      { name: "operation cache key", apply: (value) => { value.data.readOperation.cacheKey = "cache-b" } },
      { name: "mismatched operation manifest", apply: (value) => { value.data.readOperation.manifestId = "other-manifest" } },
      { name: "mismatched catalog manifest", apply: (value) => { value.data.catalog.manifestId = "other-manifest" } },
    ]
    for (const change of changes) {
      const input = source()
      const binding = { root: "/repo", accessContextId: "project:project-a:local-project-read" }
      const server = serve(input, { context: () => binding })
      const control = serve(input, { cached: false })
      try {
        await equivalent(server, control)
        const changed = snapshot()
        change.apply(changed, binding)
        input.value = changed
        await equivalent(server, control)
        const beforeReturn = server.calls.encodes
        input.value = snapshot()
        binding.root = "/repo"
        binding.accessContextId = "project:project-a:local-project-read"
        expect((await equivalent(server, control)).status, change.name).toBe(200)
        expect(server.calls.encodes, change.name).toBe(beforeReturn + 1)
        expect(server.calls.reads, change.name).toBe(3)
      } finally {
        await Promise.all([server.dispose(), control.dispose()])
      }
    }
  })

  test("does not equate NaN with null or an absent property with explicit undefined through JSON", async () => {
    const value = snapshot()
    const input = source(value)
    const server = serve(input)
    const control = serve(input, { cached: false })
    try {
      const first = await equivalent(server, control)
      const invalid = snapshot()
      input.value = {
        ...invalid,
        data: { ...invalid.data, catalog: { ...invalid.data.catalog, nodes: [
          { ...invalid.data.catalog.nodes[0]!, territoryIndex: Number.NaN },
        ] } },
      }
      expect(JSON.stringify(input.value)).toBe(JSON.stringify(value))
      const beforeNonFinite = server.calls.encodes
      const refused = await equivalent(server, control)
      expect(refused.status).toBe(400)
      expect(JSON.parse(refused.body)).toMatchObject({ _tag: "InvalidRequestError", kind: "Body" })
      expect(server.calls.encodes).toBe(beforeNonFinite)
      const afterRefusal = server.calls.encodes
      input.value = snapshot()
      expect((await equivalent(server, control)).body).toBe(first.body)
      expect(server.calls.encodes).toBe(afterRefusal + 1)

      const absent = snapshot()
      input.value = {
        ...absent,
        data: { ...absent.data, readManifest: { ...absent.data.readManifest, index: undefined } },
      }
      expect(JSON.stringify(input.value)).toBe(JSON.stringify(absent))
      await equivalent(server, control)
      const afterUndefined = server.calls.encodes
      input.value = snapshot()
      expect((await equivalent(server, control)).body).toBe(first.body)
      expect(server.calls.encodes).toBe(afterUndefined + 1)
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("keeps custom prototypes, proxies and getters on the canonical fallback without admitting them", async () => {
    const variants: ReadonlyArray<(value: ReturnType<typeof snapshot>) => void> = [
      (value) => { Object.setPrototypeOf(value.data.catalog.nodes[0]!, { custom: true }) },
      (value) => { Object.setPrototypeOf(value.location, Object.create(Location.Info.prototype)) },
      (value) => { value.data.catalog.nodes[0] = new Proxy(value.data.catalog.nodes[0]!, {}) },
      (value) => {
        Object.defineProperty(value.data.catalog.nodes[0]!, "label", {
          enumerable: true, configurable: true, get: () => "getter label",
        })
      },
      (value) => {
        Object.defineProperty(value.data.catalog.nodes[0]!, "label", { enumerable: true, get: () => "frozen getter" })
        Object.freeze(value.data.catalog.nodes[0]!)
      },
      (value) => { value.data.catalog.nodes[0] = Object.freeze(new Proxy(value.data.catalog.nodes[0]!, {})) },
    ]
    for (const variant of variants) {
      const input = source()
      const server = serve(input)
      const control = serve(input, { cached: false })
      try {
        await equivalent(server, control)
        const changed = snapshot()
        variant(changed)
        input.value = changed
        await equivalent(server, control)
        await equivalent(server, control)
        expect(server.calls.encodes).toBe(1)
        input.value = snapshot()
        expect((await equivalent(server, control)).status).toBe(200)
        expect(server.calls).toEqual({ reads: 4, encodes: 2 })
      } finally {
        await Promise.all([server.dispose(), control.dispose()])
      }
    }
  })

  test("only admits dense arrays of enumerable data properties, even for omitted input", async () => {
    const value = snapshot()
    const dense = [null]
    const data = Object.assign(value.data, { extra: dense })
    const input = source(value)
    const server = serve(input)
    const control = serve(input, { cached: false })
    const variants = {
      hole: new Array<null>(1),
      namedProperty: Object.assign(new Array<null>(1), { "01": null }),
      symbol: Object.assign(new Array<null>(1), { [Symbol("extra")]: null }),
      accessor: Object.defineProperty([null], "0", { get: () => null }),
      hiddenIndex: Object.defineProperty([null], "0", { enumerable: false }),
    }
    try {
      const first = await equivalent(server, control)
      expect(first.status).toBe(200)
      expect(await equivalent(server, control)).toEqual(first)
      expect(server.calls.encodes).toBe(1)
      for (const [name, variant] of Object.entries(variants)) {
        const before = server.calls.encodes
        data.extra = variant
        expect(await equivalent(server, control), name).toEqual(first)
        expect(server.calls.encodes, name).toBe(before)
        data.extra = dense
        expect(await equivalent(server, control), name).toEqual(first)
        expect(server.calls.encodes, name).toBe(before + 1)
      }
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("never serves the old entry after read or encoding failure, and preserves empty and legacy fallbacks", async () => {
    const input = source()
    const server = serve(input)
    const control = serve(input, { cached: false })
    try {
      await equivalent(server, control)
      const invalid = snapshot()
      input.value = {
        ...invalid,
        data: { ...invalid.data, catalog: { ...invalid.data.catalog, nodes: [
          { ...invalid.data.catalog.nodes[0]!, kind: "invalid-kind" },
        ] } },
      } as unknown as AtlasSnapshotResponseInput
      const invalidBody = await equivalent(server, control)
      expect(invalidBody.status).toBe(400)
      expect(JSON.parse(invalidBody.body)).toMatchObject({ _tag: "InvalidRequestError", kind: "Body" })
      const afterEncodingFailure = server.calls.encodes
      input.value = snapshot()
      expect((await equivalent(server, control)).status).toBe(200)
      expect(server.calls.encodes).toBe(afterEncodingFailure + 1)

      input.error = new ServiceUnavailableError({ service: "atlas", message: "controlled native read failure" })
      const nativeFailure = await equivalent(server, control)
      expect(nativeFailure.status).toBe(503)
      expect(JSON.parse(nativeFailure.body)).toMatchObject({ _tag: "ServiceUnavailableError", service: "atlas" })
      const afterReadFailure = server.calls.encodes
      input.error = undefined
      expect((await equivalent(server, control)).status).toBe(200)
      expect(server.calls.encodes).toBe(afterReadFailure + 1)

      const legacy = snapshot()
      Reflect.deleteProperty(legacy.data, "readManifest")
      Reflect.deleteProperty(legacy.data, "readOperation")
      Reflect.deleteProperty(legacy.data, "catalog")
      const fallbacks: AtlasSnapshotResponseInput[] = [
        { location: snapshot().location, data: { state: "empty" } },
        legacy,
      ]
      for (const fallback of fallbacks) {
        const beforeFallback = server.calls.encodes
        input.value = fallback
        const first = await equivalent(server, control)
        expect(first.status).toBe(200)
        expect(await equivalent(server, control)).toEqual(first)
        expect(server.calls.encodes).toBe(beforeFallback)
        input.value = snapshot()
        expect((await equivalent(server, control)).status).toBe(200)
        expect(server.calls.encodes).toBe(beforeFallback + 1)
      }
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("does not share an admitted response between handler instances", async () => {
    const input = source()
    const first = serve(input)
    const second = serve(input)
    try {
      expect(await (await first.request()).text()).toBe(await (await second.request()).text())
      expect(first.calls).toEqual({ reads: 1, encodes: 1 })
      expect(second.calls).toEqual({ reads: 1, encodes: 1 })
      await Promise.all([first.request(), second.request()])
      expect(first.calls).toEqual({ reads: 2, encodes: 1 })
      expect(second.calls).toEqual({ reads: 2, encodes: 1 })
    } finally {
      await Promise.all([first.dispose(), second.dispose()])
    }
  })

  test("does not retain oversized input properties that the wire schema omits", async () => {
    const input = source()
    const server = serve(input)
    const control = serve(input, { cached: false })
    try {
      const first = await equivalent(server, control)
      const value = snapshot()
      input.value = { ...value, data: Object.assign(value.data, { extra: new Array<null>(2_000_001).fill(null) }) }
      expect((await equivalent(server, control)).body).toBe(first.body)
      expect((await equivalent(server, control)).body).toBe(first.body)
      expect(server.calls).toEqual({ reads: 3, encodes: 1 })
      input.value = snapshot()
      expect((await equivalent(server, control)).body).toBe(first.body)
      expect(server.calls).toEqual({ reads: 4, encodes: 2 })
    } finally {
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("captures an independent input before a yielding encoder and never freezes the reader's objects", async () => {
    const value = snapshot()
    const input = source(value)
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const gate = { held: false }
    const server = serve(input, { encode: (captured) => {
      if (gate.held) return encodeAtlasSnapshotResponse(captured)
      gate.held = true
      started.resolve()
      return Effect.promise(() => release.promise).pipe(
        Effect.andThen(Effect.suspend(() => encodeAtlasSnapshotResponse(captured))),
      )
    } })
    const control = serve(input, { cached: false })
    const expectedFirst = await (await control.request()).text()
    const pending = server.request()
    try {
      await Promise.race([
        started.promise,
        pending.then(() => { throw new Error("eligible first response did not reach the real encoder") }),
      ])
      expect(Object.isFrozen(value)).toBe(false)
      expect(Object.isFrozen(value.location)).toBe(false)
      expect(Object.isFrozen(value.location.project)).toBe(false)
      expect(Object.isFrozen(value.data.catalog.nodes[0])).toBe(false)
      value.data.catalog.nodes[0]!.label = "mutated while the encoder yielded"
      release.resolve()
      const first = await pending
      expect(first.status).toBe(200)
      expect(await first.text()).toBe(expectedFirst)
      const changed = await equivalent(server, control)
      expect(changed.status).toBe(200)
      expect(changed.body).not.toBe(expectedFirst)
      expect(JSON.parse(changed.body).data.catalog.nodes[0].label).toBe("mutated while the encoder yielded")
      expect(await equivalent(server, control)).toEqual(changed)
      expect(server.calls).toEqual({ reads: 3, encodes: 2 })
    } finally {
      release.resolve()
      await pending.catch(() => undefined)
      await Promise.all([server.dispose(), control.dispose()])
    }
  })

  test("keeps concurrent responses attached to their own fresh read when encodes finish out of order", async () => {
    const input = source()
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const gate = { held: false }
    const server = serve(input, { encode: (value) => {
      if (gate.held) return encodeAtlasSnapshotResponse(value)
      gate.held = true
      started.resolve()
      return Effect.promise(() => release.promise).pipe(
        Effect.andThen(Effect.suspend(() => encodeAtlasSnapshotResponse(value))),
      )
    } })
    const control = serve(input, { cached: false })
    const expectedFirst = await (await control.request()).text()
    const pending = server.request()
    try {
      await Promise.race([
        started.promise,
        pending.then(() => { throw new Error("eligible first response did not reach the real encoder") }),
      ])
      const changed = snapshot()
      changed.data.catalog.nodes[0]!.label = "second request"
      input.value = changed
      const second = await equivalent(server, control)
      expect(second.status).toBe(200)
      expect(second.body).not.toBe(expectedFirst)
      release.resolve()
      const first = await pending
      expect(first.status).toBe(200)
      expect(await first.text()).toBe(expectedFirst)
      expect(await equivalent(server, control)).toEqual(second)
      expect(server.calls).toEqual({ reads: 3, encodes: 2 })
    } finally {
      release.resolve()
      await pending.catch(() => undefined)
      await Promise.all([server.dispose(), control.dispose()])
    }
  })
})
