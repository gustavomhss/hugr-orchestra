import assert from "node:assert/strict"
import { Buffer } from "node:buffer"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual, types } from "node:util"
import { gzipSync } from "node:zlib"
import { Atlas } from "@orchestra/core/atlas"
import { Location } from "@orchestra/core/location"
import { Npm } from "@orchestra/core/npm"
import { AppProcess } from "@orchestra/core/process"
import { AbsolutePath } from "@orchestra/core/schema"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { ServiceUnavailableError } from "@orchestra/protocol/errors"
import { AtlasGroup } from "@orchestra/protocol/groups/atlas"
import { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"
import { response } from "@orchestra/server/location"
import { schemaErrorLayer } from "@orchestra/server/middleware/schema-error"
import { Cause, Effect, Exit, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder, HttpApiGroup } from "effect/unstable/httpapi"
import {
  encodeAtlasSnapshotResponse,
  makeAtlasSnapshotResponse,
  type AtlasSnapshotResponseInput,
} from "../../../../server/src/atlas-snapshot-response"
import type { AtlasNativeReady } from "./atlas-native.runtime"

const CACHE_SHA256 = "7f545a7d18ca25180a0984f173bca1d3ccf03cb0f923ef51480a08f3b04f9d30"
const limits = { responseUtf8Bytes: 64 * 1024 * 1024, inputWeight: 128 * 1024 * 1024, members: 2_000_000, depth: 128 }
const endpoint = AtlasGroup.endpoints["atlas.snapshot"]
if (endpoint.name !== "atlas.snapshot") throw new Error("Atlas snapshot endpoint is missing")
const api = HttpApi.make("atlas-cache-native-diagnostic")
  .add(HttpApiGroup.make("server.atlas").add(endpoint))
  .middleware(SchemaErrorMiddleware)

/** Bun-only and opt-in after the official native fixture has indexed the real Actions checkout. */
export async function runAtlasCacheNativeProbe(
  directory: string,
  output: string,
  expected: AtlasNativeReady,
  signal: AbortSignal,
) {
  const counters = { factoryReadCalls: 0, completedNativeReads: 0, cacheSerializeCalls: 0, cacheSerializeSuccesses: 0, canonicalReferenceRequests: 0 }
  const serializations: { call: number; utf8Bytes?: number; sha256?: string; error?: string }[] = []
  const samples: Record<string, unknown>[] = []
  const receipt: Record<string, unknown> = {
    schemaVersion: 1,
    kind: "atlas-cache-native-factory-diagnostic",
    state: "preparing",
    qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
    revision: process.env.GITHUB_SHA ?? null,
    productSource: "985cbc25c338fe754b4cf0c8fe891b91c5132237",
    productCacheSha256: CACHE_SHA256,
    expectedNativeIdentity: expected,
    limits,
    counters,
    serializations,
    samples,
    benchmarkSamples: 0,
    performanceMetrics: null,
    definitions: {
      factoryReadCalls: "Started executions of the real native fresh-read callback of one private makeAtlasSnapshotResponse instance.",
      completedNativeReads: "Actual Atlas.open(...).snapshot() results wrapped by the production response(...) helper; no synthetic payload or decoded-wire substitute.",
      cacheSerializeCalls: "Invocations of the existing serialize DI, each delegating to the unchanged official encoder. Excludes canonical fallback encoding and reference-route encoding.",
      canonicalReferenceRequests: "Uncached HttpApiBuilder reference requests over the exact in-memory input captured by the corresponding actual read. They do not trigger additional native reads.",
      admission: "Returned HTTP response plus a successful serialize call on this sequential invocation; the unchanged factory retains it under the fixed limits.",
      hit: "Returned HTTP response with zero serialize calls after a fresh read on the same private factory.",
      guardExplanation: "Read-only diagnostic traversal aligned with the pinned private guards; actual factory result and serialize counts remain the behavioral evidence.",
      ordering: "Original Location/data/record order and undefined values retained. No key sorting or payload normalization is performed.",
    },
    limitsOfInterpretation: [
      "Native factory composition diagnostic, not instrumentation of the product AtlasHandler's existing instance.",
      "Cannot reconstruct unrecorded hit counts or attribute latency in completed normal run46907535052.",
      "One indexed setup and three sequential reads; no performance percentile, C05 proof, human session or global acceptance.",
      "The fixture's preparatory HTTP snapshot is outside these three private-factory calls. Canonical references reuse the corresponding real capture and add no native read.",
      "Fixture preparation, index artifact, manifest, original-store preservation and cleanup remain in atlas-native-receipt.json.",
    ],
  }
  const receiptPath = join(output, "atlas-cache-native-receipt.json")
  const save = () => writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n")
  save()
  try {
    assert.equal(process.env.CI, "true")
    assert.equal(digest(readFileSync(fileURLToPath(new URL("../../../../server/src/atlas-snapshot-response.ts", import.meta.url)))), CACHE_SHA256)
    await Effect.runPromise(Effect.gen(function* () {
      const npm = yield* Npm.Service
      const processes = yield* AppProcess.Service
      const location = yield* Location.Service
      assert.equal(location.project.id, expected.projectId)
      assert.equal(location.directory, directory)
      const context = (value: Location.Info) => ({
        root: Atlas.storeRoot(value.project.directory, value.directory),
        accessContextId: "project:" + value.project.id + ":local-project-read",
      })
      let captured: AtlasSnapshotResponseInput | undefined
      let previous: AtlasSnapshotResponseInput | undefined
      let previousCaptureError: string | null = null
      let factoryReturnedInput: boolean | undefined
      let guard: ReturnType<typeof explainInput> | undefined
      let identity: ReturnType<typeof explainIdentity> | undefined
      let difference: ReturnType<typeof firstDifference> | undefined
      const currentCapture = () => {
        assert.ok(captured, "The private factory must capture one real native input")
        return captured
      }
      const currentOutcome = () => {
        assert.ok(typeof factoryReturnedInput === "boolean", "The private factory must complete before its response is classified")
        return factoryReturnedInput
      }
      const read = () => Effect.suspend(() => {
        counters.factoryReadCalls++
        return response(Effect.gen(function* () {
          const current = yield* Location.Service
          return yield* Atlas.open(
            { npm, processes },
            Atlas.storeRoot(current.project.directory, current.directory),
            current.project.id,
          ).snapshot()
        }).pipe(Effect.mapError((error) => new ServiceUnavailableError({ service: "atlas", message: error.message })))).pipe(
          Effect.provideService(Location.Service, location),
          Effect.tap((value) => Effect.sync(() => {
            counters.completedNativeReads++
            captured = value
            guard = explainInput(value)
            identity = guard.eligible ? explainIdentity(value, context(value.location)) : undefined
            difference = previous === undefined ? undefined : firstDifference(previous, value)
          })),
        )
      })
      const factory = makeAtlasSnapshotResponse(read, context, (value) => {
        const entry: (typeof serializations)[number] = { call: ++counters.cacheSerializeCalls }
        serializations.push(entry)
        return encodeAtlasSnapshotResponse(value).pipe(
          Effect.tap((text) => Effect.sync(() => {
            counters.cacheSerializeSuccesses++
            entry.utf8Bytes = Buffer.byteLength(text, "utf8")
            entry.sha256 = digest(text)
          })),
          Effect.onExit((exit) => Exit.isFailure(exit)
            ? Effect.sync(() => { entry.error = Cause.pretty(exit.cause) })
            : Effect.void),
        )
      })
      yield* Effect.promise(async () => {
        const actual = serve(() => factory().pipe(Effect.tap((value) => Effect.sync(() => {
          factoryReturnedInput = value === captured
        }))))
        const canonical = serve(() => Effect.sync(() => {
          counters.canonicalReferenceRequests++
          return currentCapture()
        }))
        try {
          const url = new URL("http://atlas-cache-probe.invalid/api/atlas/snapshot")
          url.searchParams.set("location[directory]", directory)
          for (const sequence of [0, 1, 2]) {
            signal.throwIfAborted()
            captured = undefined
            factoryReturnedInput = undefined
            const before = { ...counters }
            const actualResponse = await actual.handler(new Request(url, { signal }))
            signal.throwIfAborted()
            const actualBody = await actualResponse.text()
            signal.throwIfAborted()
            const input = currentCapture()
            const returnedInput = currentOutcome()
            assert.equal(counters.factoryReadCalls - before.factoryReadCalls, 1)
            assert.equal(counters.completedNativeReads - before.completedNativeReads, 1)
            assert.ok(input.data.state === "ok" && input.data.readManifest && input.data.catalog)
            assert.equal(input.data.readManifest.projectId, expected.projectId)
            assert.equal(input.data.readManifest.code?.revision, process.env.GITHUB_SHA)
            assert.equal(input.data.readManifest.index?.state, "available")
            signal.throwIfAborted()
            const referenceResponse = await canonical.handler(new Request(url, { signal }))
            signal.throwIfAborted()
            const referenceBody = await referenceResponse.text()
            signal.throwIfAborted()
            const equality = {
              status: actualResponse.status === referenceResponse.status,
              contentType: actualResponse.headers.get("content-type") === referenceResponse.headers.get("content-type"),
              bytes: actualBody === referenceBody,
            }
            const count = counters.cacheSerializeCalls - before.cacheSerializeCalls
            const serialized = serializations.slice(before.cacheSerializeCalls)
            const wire = Buffer.from(referenceBody, "utf8")
            const compressed = gzipSync(wire)
            const bodyFile = "atlas-cache-native-response-" + sequence + ".json.gz"
            writeFileSync(join(output, bodyFile), compressed)
            const fallback = !guard?.eligible ? guard?.failure
              : !identity?.eligible ? identity?.failure
              : serialized.find((entry) => entry.error)?.error ? { code: "SERIALIZE_FAILED", details: serialized }
              : serialized.some((entry) => (entry.utf8Bytes ?? 0) > limits.responseUtf8Bytes)
                ? { code: "ENCODED_UTF8_LIMIT", maximum: limits.responseUtf8Bytes }
                : { code: "CAPTURE_CLONE_OR_FREEZE_FAILED", sourceBranchInference: true, lowLevelCauseObserved: false }
            const sample = {
              sequence,
              countsBefore: before,
              countsAfter: { ...counters },
              factoryReturnedInput: returnedInput,
              cacheSerializeCalls: count,
              outcome: returnedInput ? "CANONICAL_FALLBACK" : count === 0 ? "CACHE_HIT_OBSERVED" : "ENCODED_AND_ADMITTED",
              fallback: returnedInput ? fallback : null,
              structuralAdmission: guard,
              identityAdmission: identity ?? null,
              context: context(input.location),
              firstOrderedInputDifference: sequence === 0 ? { state: "NO_PREVIOUS_CAPTURE" }
                : previousCaptureError !== null ? { state: "PREVIOUS_CAPTURE_UNAVAILABLE", error: previousCaptureError }
                : difference ?? { state: "EXACT_ORDERED_DATA_EQUAL" },
              readManifest: input.data.readManifest,
              readOperation: input.data.readOperation,
              nativeCounts: { catalogObjects: input.data.catalog.nodes.length, catalogEdges: input.data.catalog.edges.length },
              canonicalEquality: equality,
              response: { status: actualResponse.status, contentType: actualResponse.headers.get("content-type"), utf8Bytes: Buffer.byteLength(actualBody, "utf8"), sha256: digest(actualBody) },
              canonical: { status: referenceResponse.status, contentType: referenceResponse.headers.get("content-type"), utf8Bytes: wire.byteLength, sha256: digest(wire), file: bodyFile, gzipBytes: compressed.byteLength, gzipSha256: digest(compressed) },
            }
            samples.push(sample)
            save()
            assert.equal(actualResponse.status, 200)
            assert.deepEqual(equality, { status: true, contentType: true, bytes: true })
            assert.ok(count === 0 || count === 1, "Sequential factory invocation cannot serialize more than once")
            if (!returnedInput) assert.ok(guard?.eligible && identity?.eligible, "Diagnostic guard explanation disagrees with the observed factory")
            try {
              // Same independent capture shape as the pinned cache, preserving record order and undefined fields.
              previous = guard?.eligible
                ? { location: new Location.Info(structuredClone({ ...input.location })), data: structuredClone(input.data) }
                : undefined
              previousCaptureError = guard?.eligible ? null : "Previous input ineligible; independent data capture skipped"
            } catch (error) {
              previous = undefined
              previousCaptureError = error instanceof Error ? error.message : String(error)
            }
          }
          assert.equal(counters.factoryReadCalls, 3)
          assert.equal(counters.completedNativeReads, 3)
          assert.equal(counters.canonicalReferenceRequests, 3)
        } finally {
          const cleanup = await Promise.allSettled([actual, canonical].map(async (web) => web.dispose()))
          receipt.handlerCleanup = cleanup.map((result, index) => ({
            handler: index === 0 ? "actual-private-factory" : "canonical-reference",
            state: result.status,
            ...(result.status === "rejected" ? { error: String(result.reason) } : {}),
          }))
          save()
          const failures = cleanup.filter((result) => result.status === "rejected")
          if (failures.length) throw new AggregateError(failures.map((result) => result.reason), "Cache diagnostic handler cleanup failed")
        }
      // The external runtime signal still aborts each Request. This mask joins the Promise and both disposals
      // before the enclosing scoped services/native fixture can clean up; interruptible Promise alone does not.
      }).pipe(Effect.uninterruptible)
    }).pipe(
      Effect.scoped,
      Effect.provide(AppNodeBuilder.build(LayerNode.group([
        Npm.node,
        AppProcess.node,
        Location.boundNode(Location.Ref.make({ directory: AbsolutePath.make(directory) })),
      ]))),
    ), { signal })
    receipt.state = "completed"
    receipt.summary = {
      observations: samples.length,
      hits: samples.filter((sample) => sample.outcome === "CACHE_HIT_OBSERVED").length,
      admissions: samples.filter((sample) => sample.outcome === "ENCODED_AND_ADMITTED").length,
      fallbacks: samples.filter((sample) => sample.outcome === "CANONICAL_FALLBACK").length,
      everyCanonicalResponseEqual: true,
      qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
    }
    save()
    return { file: "atlas-cache-native-receipt.json", sha256: digest(readFileSync(receiptPath)), counters, summary: receipt.summary }
  } catch (error) {
    receipt.state = "blocked"
    receipt.error = error instanceof Error ? error.stack ?? error.message : String(error)
    save()
    throw error
  }
}

function serve(handler: ReturnType<typeof makeAtlasSnapshotResponse<ServiceUnavailableError, never>>) {
  return HttpRouter.toWebHandler(HttpApiBuilder.layer(api).pipe(
    Layer.provide(HttpApiBuilder.group(api, "server.atlas", (handlers) => handlers.handle("atlas.snapshot", handler))),
    Layer.provide(schemaErrorLayer),
    Layer.provide(HttpServer.layerServices),
  ), { disableLogger: true })
}

function digest(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex")
}

type ExplanationFailure = { code: string; path: string; detail?: unknown }

/** Observes the pinned guards without accepting, changing, sorting or replacing the input. */
function explainInput(input: AtlasSnapshotResponseInput) {
  const measured = { weight: 128, members: 2, maximumDepth: 0, visitedValues: 0 }
  let failure: ExplanationFailure | null = null
  const reject = (code: string, path: string, detail?: unknown) => {
    failure ??= { code, path, ...(detail === undefined ? {} : { detail }) }
    return false
  }
  const consume = (weight: number, path: string) => {
    measured.weight += weight
    return measured.weight <= limits.inputWeight || reject("INPUT_WEIGHT_LIMIT", path, { observed: measured.weight, maximum: limits.inputWeight })
  }
  const parents = new WeakSet<object>()
  const plain = (value: unknown, path: string, prototype: object = Object.prototype, depth = 0): boolean => {
    measured.maximumDepth = Math.max(measured.maximumDepth, depth)
    measured.visitedValues++
    if (depth > limits.depth) return reject("INPUT_DEPTH_LIMIT", path, depth)
    if (value === null || value === undefined || typeof value === "boolean") return consume(8, path)
    if (typeof value === "string") return consume(16 + value.length * 2, path)
    if (typeof value === "number") return Number.isFinite(value) ? consume(8, path) : reject("NON_FINITE_NUMBER", path)
    if (typeof value !== "object") return reject("NON_DATA_VALUE", path, typeof value)
    if (types.isProxy(value)) return reject("PROXY", path)
    if (parents.has(value)) return reject("CYCLE", path)
    const array = Array.isArray(value)
    if (Object.getPrototypeOf(value) !== (array ? Array.prototype : prototype)) return reject("NON_ORDINARY_PROTOTYPE", path)
    if (!consume(64, path)) return false
    if (array && value.length > limits.members - measured.members) return reject("ARRAY_LENGTH_EXCEEDS_REMAINING_MEMBERS", path, value.length)
    const keys = Reflect.ownKeys(value)
    measured.members += keys.length
    if (measured.members > limits.members) return reject("INPUT_MEMBER_LIMIT", path, measured.members)
    if (array && keys.length !== value.length + 1) return reject("SPARSE_OR_EXTRA_ARRAY_PROPERTIES", path)
    parents.add(value)
    const valid = keys.every((key) => {
      if (array && key === "length") return true
      if (typeof key !== "string") return reject("SYMBOL_KEY", path)
      const child = path + "/" + key.replaceAll("~", "~0").replaceAll("/", "~1")
      if (!consume(16 + key.length * 2, child)) return false
      if (array && !(/^(0|[1-9][0-9]*)$/.test(key) && Number(key) < value.length)) return reject("NON_INDEX_ARRAY_KEY", child)
      const property = Object.getOwnPropertyDescriptor(value, key)
      if (property?.enumerable !== true || !("value" in property)) return reject("NON_ENUMERABLE_OR_ACCESSOR", child)
      return plain(property.value, child, Object.prototype, depth + 1)
    })
    parents.delete(value)
    return valid
  }
  const root = typeof input === "object" && input !== null && !types.isProxy(input) && Object.getPrototypeOf(input) === Object.prototype
  if (!root) reject("ROOT_NOT_ORDINARY_DATA_OBJECT", "")
  const keys = root ? Reflect.ownKeys(input) : []
  const shape = root && keys.length === 2 && keys.every((key) => {
    const property = Object.getOwnPropertyDescriptor(input, key)
    return (key === "location" || key === "data") && property?.enumerable === true && "value" in property
  })
  if (root && !shape) reject("ROOT_NOT_EXACT_LOCATION_DATA", "", keys.map(String))
  const traversed = shape && plain(input.location, "/location", Location.Info.prototype) && plain(input.data, "/data")
  const fields = traversed && input.data?.state === "ok" && typeof input.location?.directory === "string"
    && typeof input.location?.project?.id === "string" && typeof input.location?.project?.directory === "string"
  if (traversed && !fields) reject("REQUIRED_NATIVE_STATE_OR_LOCATION_FIELD", "")
  return { eligible: !!fields, failure, measured, traversalComplete: !!traversed, logicalWeightMeaning: "UTF-16 string/key units plus fixed weights; not heap bytes. Prefix totals when traversal rejects." }
}

function explainIdentity(input: AtlasSnapshotResponseInput, context: { root: string; accessContextId: string }) {
  const rejected = (code: string) => ({ eligible: false, failure: { code, path: "/data" } as ExplanationFailure })
  if (input.data.state !== "ok") return rejected("STATE_NOT_OK")
  if (!context.root || !context.accessContextId) return rejected("EMPTY_CONTEXT")
  const manifest = input.data.readManifest
  const operation = input.data.readOperation
  const catalog = input.data.catalog
  if (!manifest || !operation || !catalog || !manifest.manifestId || !operation.operationDigest || !operation.cacheKey) return rejected("MISSING_IDENTITY")
  if (!operation.operation) return rejected("MISSING_OPERATION")
  const policy = operation.operation.policy
  if (typeof policy !== "object" || policy === null || Array.isArray(policy)
    || !("readMode" in policy) || !("accessContextId" in policy) || !("sources" in policy)) return rejected("INVALID_OPERATION_POLICY")
  const checks: [string, boolean][] = [
    ["PROJECT_ID", manifest.projectId === input.location.project.id],
    ["MANIFEST_ACCESS_CONTEXT", manifest.policy?.accessContextId === context.accessContextId],
    ["OPERATION_MANIFEST_ID", operation.manifestId === manifest.manifestId],
    ["CATALOG_MANIFEST_ID", catalog.manifestId === manifest.manifestId],
    ["CATALOG_ACCESS_CONTEXT", catalog.coverage?.universe?.accessContextId === context.accessContextId],
    ["OPERATION_KIND", operation.operation.kind === "snapshot"],
    ["OPERATION_SCOPE", operation.operation.scope === "."],
    ["GRANULARITY", operation.operation.granularity === "file"],
    ["DIRECTION", operation.operation.direction === "none"],
    ["MAX_DEPTH", operation.operation.maxDepth === null],
    ["QUANTIFIER", operation.operation.quantifier === null],
    ["PREDICATES", operation.operation.predicates === null],
    ["RELATIONS_ORDER", isDeepStrictEqual(operation.operation.relations, ["contains", "depends-on"])],
    ["READ_MODE", policy.readMode === "inspection"],
    ["POLICY_ACCESS_CONTEXT", policy.accessContextId === context.accessContextId],
    ["POLICY_SOURCES", isDeepStrictEqual(policy.sources, manifest.consistency?.sources)],
  ]
  const failed = checks.find((entry) => !entry[1])
  return failed ? rejected(failed[0]) : { eligible: true, failure: null }
}

function firstDifference(left: unknown, right: unknown, path = "", parents = new WeakSet<object>()): ExplanationFailure | undefined {
  if (Object.is(left, right)) return undefined
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null)
    return { code: "VALUE", path, detail: { previous: describe(left), current: describe(right) } }
  if (types.isProxy(left) || types.isProxy(right)) return { code: "PROXY_COMPARISON_UNAVAILABLE", path }
  if (Object.getPrototypeOf(left) !== Object.getPrototypeOf(right)) return { code: "PROTOTYPE", path }
  if (parents.has(left)) return { code: "CYCLE_COMPARISON_UNAVAILABLE", path }
  const previous = Object.keys(left)
  const current = Object.keys(right)
  if (previous.length !== current.length) return { code: "OWN_KEY_COUNT", path, detail: { previous: previous.length, current: current.length } }
  parents.add(left)
  for (const [index, key] of previous.entries()) {
    if (key !== current[index]) return { code: "OWN_KEY_ORDER", path, detail: { index, previous: key, current: current[index] } }
    const a = Object.getOwnPropertyDescriptor(left, key)
    const b = Object.getOwnPropertyDescriptor(right, key)
    if (!a || !b || !("value" in a) || !("value" in b)) return { code: "ACCESSOR_COMPARISON_UNAVAILABLE", path }
    const found = firstDifference(a.value, b.value, path + "/" + key.replaceAll("~", "~0").replaceAll("/", "~1"), parents)
    if (found) return found
  }
  parents.delete(left)
  return undefined
}

function describe(value: unknown) {
  if (typeof value === "string") return { type: "string", utf16Length: value.length, sha256: digest(value), ...(value.length <= 256 ? { value } : {}) }
  if (value === undefined) return { type: "undefined" }
  if (typeof value === "number") return { type: "number", value: Number.isFinite(value) ? value : String(value), negativeZero: Object.is(value, -0) }
  if (value === null || typeof value === "boolean") return { type: value === null ? "null" : "boolean", value }
  return { type: typeof value }
}
