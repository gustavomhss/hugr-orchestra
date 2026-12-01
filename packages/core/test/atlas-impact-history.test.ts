import { expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { readFile, rm, symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { identifyReadManifest, readDigest } from "@orchestra/atlas-boundary/surface"
import { AtlasImpactReport } from "@orchestra/schema/atlas-impact"
import type { AtlasHostExecuteInput, AtlasHostPreview, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import type { AtlasCoverage } from "@orchestra/schema/atlas-read"
import { AtlasWorkspace } from "../src/atlas-workspace"
import { hostStore } from "../src/atlas-host-store"
import { attachImpactHistory } from "../src/atlas-impact-history"
import { tmpdir } from "./fixture/tmpdir"

const binding = (data: string) => ({ data, projectId: "history-project", accessContextId: "history-project:local-read" })
const run = Effect.runPromise

// Controlled report for storage/refusal/legacy tests only. The real cross-producer positive is in
// atlas-host-execution.test.ts (native Own + actual SQLite admission + historical native comparison).
function report(): AtlasImpactReport {
  const manifest = identifyReadManifest({ schemaVersion: 1, canonicalization: "atlas-read-tuples-v1",
    projectId: "history-project", observationDigest: readDigest("history test"),
    consistency: { state: "mixed", sources: [], limitations: [] } })
  const coverage: AtlasCoverage = { classification: "unknown",
    universe: { scope: ".", revisions: [], granularity: "file", relations: [], enumerated: false, accessContextId: "history-project:local-read" },
    extraction: { trackedFiles: 0, indexedFiles: 0, unindexedFiles: 0, unsupportedFiles: null, failedArtifacts: 0,
      unresolvedReferences: 0, dynamicReferences: 0, unmappedReferences: 0, sourceRevisionKnown: false },
    traversal: { direction: "none", maxDepth: null, reached: 0, completed: true, reason: null },
    presentation: { returned: 0, aggregated: 0, omitted: 0, paginated: false }, reasons: [] }
  const orientation = { id: "controlled-orientation-read", sourceManifestIds: [manifest.manifestId], state: "absent" as const,
    enumerated: true, scanned: 0, matched: 0, limitations: [] }
  return { state: "ok", executionId: "controlled-storage-execution", resultId: "controlled-storage-result",
    operation: { kind: "impact", scope: ".", granularity: "file", relations: ["depends-on"], direction: "dependents",
      maxDepth: null, quantifier: "all", predicates: {}, policy: {} },
    revisions: { base: "base", head: "head" }, manifests: { base: manifest, head: manifest },
    coverage: { base: coverage, head: coverage, comparison: coverage }, primitiveCoverage: "UNDER_APPROX",
    delta: { changedUnits: [], removedUnits: [], knowledgeChangedUnits: [], nativeChangedBuckets: [] },
    nodes: [], facts: [], inclusions: [], diffs: [],
    diffPresentation: { totalFiles: 0, returnedFiles: 0, omittedFiles: 0, maxFiles: 0, maxBytes: 0, returnedBytes: 0 },
    evidenceRefs: [manifest.manifestId], unavailableLayers: ["context"], limitations: ["context-delivery-history-unavailable"],
    orientations: [], hostManifest: null, deliveries: [], layerReads: { orientation,
      context: { ...orientation, id: "unread-context", state: "unavailable", enumerated: false, scanned: null } } }
}

const preview = (kind: "context" | "ownership" = "context"): Omit<AtlasHostPreview, "preparedDigest"> => ({
  kind, mode: null, target: "src", member: kind === "context" ? "backend" : null,
  manifestId: "original-source-manifest", memoryManifestId: null, governanceManifestId: "original-rules",
  origin: { taskId: null, member: kind === "context" ? "backend" : null, attempt: null, previousSessionId: null,
    eventId: null, contentHash: null, contextRefs: [] }, files: [], limitations: [],
  prompt: "Controlled unknown legacy producer; never treated as native Own evidence.",
})

async function stored(data: string, operationId: string, state: AtlasHostReceipt["state"] = "delivered") {
  const scope = binding(data)
  const store = hostStore(scope)
  const kind = state === "materialized" ? "ownership" : "context"
  const original = preview(kind)
  const prepared = await run(store.prepare(kind === "ownership"
    ? { kind, scope: "src", expectedManifestId: original.manifestId }
    : { kind, scope: "src", member: "backend", expectedManifestId: original.manifestId }, original))
  const request: AtlasHostExecuteInput = { operationId, preparedDigest: prepared.preparedDigest,
    destination: kind === "ownership" ? "worktree" : "session", start: false }
  const identity = readDigest({ projectId: scope.projectId, operationId, preparedDigest: prepared.preparedDigest })
  const receipt: AtlasHostReceipt = { operationId, preparedDigest: prepared.preparedDigest, kind, state,
    sessionId: kind === "ownership" ? null : `ses_atlas_${identity}`, messageId: kind === "ownership" ? null : `msg_atlas_${identity}`,
    started: false, paths: [], reason: state === "unknown" || state === "blocked" ? "unconfirmed" : null,
    recordedAt: "2026-11-01T00:00:00.000Z" }
  await run(store.operate(request, ({ write }) => write(receipt)))
  const root = await AtlasWorkspace.directory(scope, false)
  return { scope, store, root, request, receipt, prepared,
    operationPath: path.join(root, "operations", `${readDigest(operationId)}.json`),
    preparationPath: path.join(root, "prepared", `${prepared.preparedDigest}.json`) }
}

test("captured JSON preserves the validated bytes and rejects malformed, oversized and symlink sources", async () => {
  await using directory = await tmpdir()
  const filename = path.join(directory.path, "source.json")
  const original = '{"value":"captured"}\n'
  await writeFile(filename, original)
  const captured = await AtlasWorkspace.readJsonCaptured(filename, 1024)
  await writeFile(filename, '{"value":"later"}\n')
  expect(captured.state).toBe("available")
  if (captured.state !== "available") throw new Error("capture failed")
  expect(captured.bytes.toString("utf8")).toBe(original)
  expect(captured.value).toEqual({ value: "captured" })
  await writeFile(filename, Buffer.from([0xff, 0xfe]))
  const invalid = await AtlasWorkspace.readJsonCaptured(filename, 1024)
  expect(invalid).toMatchObject({ state: "invalid", bytes: Buffer.from([0xff, 0xfe]) })
  await expect(AtlasWorkspace.readJson(filename, 1024)).rejects.toThrow("UTF-8 JSON")
  expect(await AtlasWorkspace.readJsonCaptured(filename, 1)).toMatchObject({ state: "unreadable" })
  const alias = path.join(directory.path, "alias.json")
  await symlink(filename, alias)
  expect(await AtlasWorkspace.readJsonCaptured(alias, 1024)).toMatchObject({ state: "unreadable" })
})

test("enumerated local absence differs from unavailable history and all source states affect result identity", async () => {
  await using directory = await tmpdir()
  const scope = binding(directory.path)
  const history = await run(hostStore(scope).history())
  expect(history).toMatchObject({ enumeration: "complete", scanned: 0, rejected: 0, entries: [] })
  const absent = attachImpactHistory(report(), scope, history)
  expect(absent.layerReads?.context).toMatchObject({ state: "absent", enumerated: true, scanned: 0, matched: 0 })
  const location = await AtlasWorkspace.directory(scope, true)
  await writeFile(path.join(location, "operations"), "not a directory")
  const unavailable = attachImpactHistory(report(), scope, await run(hostStore(scope).history()))
  expect(unavailable.layerReads?.context).toMatchObject({ state: "unreadable", enumerated: false, scanned: null })
  expect(unavailable.hostManifest?.host?.operationArtifacts).toContainEqual({ path: "operations", state: "unreadable", digest: null, bytes: null })
  expect(unavailable.resultId).not.toBe(absent.resultId)
  expect(attachImpactHistory({ ...report(), executionId: "another-read" }, scope, history).resultId).toBe(absent.resultId)
})

test("only delivered receipts enter context evidence; shared preparations are captured once", async () => {
  await using directory = await tmpdir()
  const first = await stored(directory.path, "delivered")
  await stored(directory.path, "unknown", "unknown")
  await stored(directory.path, "blocked", "blocked")
  await stored(directory.path, "publication", "materialized")
  const history = await run(first.store.history())
  expect(history).toMatchObject({ enumeration: "complete", rejected: 0, scanned: 4 })
  expect(history.operationArtifacts).toHaveLength(4)
  expect(history.preparationArtifacts).toHaveLength(2)
  const impact = attachImpactHistory(report(), first.scope, history)
  expect(impact.deliveries?.map((value) => value.operationId)).toEqual(["delivered"])
  expect(impact.deliveries?.[0]?.limitations).toContain("delivered-material-invalid-or-unrecognized")
  expect(impact.layerReads?.context.state).toBe("partial")
  expect(impact.inclusions).toEqual([])
  const operationBytes = await readFile(first.operationPath)
  const preparedBytes = await readFile(first.preparationPath)
  expect(history.operationArtifacts).toContainEqual({ path: `operations/${readDigest("delivered")}.json`, state: "available",
    digest: readDigest({ bytes: operationBytes.toString("hex") }), bytes: operationBytes.byteLength })
  expect(history.preparationArtifacts).toContainEqual({ path: `prepared/${first.prepared.preparedDigest}.json`, state: "available",
    digest: readDigest({ bytes: preparedBytes.toString("hex") }), bytes: preparedBytes.byteLength })
  await stored(directory.path, "new-unconfirmed", "unknown")
  expect(attachImpactHistory(report(), first.scope, await run(first.store.history())).resultId).not.toBe(impact.resultId)
  // Mutation after the read does not cause the projection to reopen either file or adopt its replacement.
  await writeFile(first.preparationPath, "corrupt after capture")
  expect(attachImpactHistory(report(), first.scope, history)).toEqual(impact)
})

test("missing or tampered preparation stays partial with exact invalid-byte evidence", async () => {
  await using directory = await tmpdir()
  const value = await stored(directory.path, "prepared")
  await rm(value.preparationPath)
  const missing = await run(value.store.history())
  expect(missing).toMatchObject({ enumeration: "partial", rejected: 1, entries: [] })
  expect(missing.preparationArtifacts[0]).toMatchObject({ state: "missing", digest: null, bytes: null })
  const corrupt = '{"preview":'
  await writeFile(value.preparationPath, corrupt)
  const invalid = await run(value.store.history())
  expect(invalid).toMatchObject({ enumeration: "partial", rejected: 1, entries: [] })
  expect(invalid.preparationArtifacts[0]).toMatchObject({ state: "invalid",
    digest: readDigest({ bytes: Buffer.from(corrupt).toString("hex") }), bytes: Buffer.byteLength(corrupt) })
  expect(attachImpactHistory(report(), value.scope, invalid).resultId)
    .not.toBe(attachImpactHistory(report(), value.scope, missing).resultId)
})

test("foreign access binding and mismatched admission identities are rejected without becoming absence", async () => {
  await using directory = await tmpdir()
  const value = await stored(directory.path, "foreign")
  const foreign = await run(hostStore({ ...value.scope, accessContextId: "other-seat-read" }).history())
  expect(foreign).toMatchObject({ enumeration: "partial", rejected: 1, entries: [] })
  expect(foreign.operationArtifacts[0]?.state).toBe("invalid")
  await run(value.store.operate(value.request, ({ write }) => write({ ...value.receipt, sessionId: "ses_foreign" })))
  const mismatch = await run(value.store.history())
  expect(mismatch).toMatchObject({ enumeration: "partial", rejected: 1, entries: [] })
  expect(attachImpactHistory(report(), value.scope, mismatch).layerReads?.context.state).toBe("partial")
})

test("malformed operation filenames and symlink preparation files are rejected", async () => {
  await using directory = await tmpdir()
  const value = await stored(directory.path, "source")
  await writeFile(path.join(value.root, "operations", "unexpected.json"), await readFile(value.operationPath))
  const moved = path.join(directory.path, "outside.json")
  await writeFile(moved, await readFile(value.preparationPath))
  await rm(value.preparationPath)
  await symlink(moved, value.preparationPath)
  const history = await run(value.store.history())
  expect(history).toMatchObject({ enumeration: "partial", rejected: 2, entries: [] })
  expect(history.preparationArtifacts[0]).toMatchObject({ state: "unreadable", digest: null, bytes: null })
  expect(history.operationArtifacts.find((value) => value.path.endsWith("unexpected.json"))?.state).toBe("invalid")
})

test("a legacy saved report without history fields stays readable without a verified-empty default", async () => {
  await using directory = await tmpdir()
  const { hostManifest: _, layerReads: __, orientations: ___, deliveries: ____, ...legacy } = report()
  const decoded = Schema.decodeUnknownSync(AtlasImpactReport)(legacy)
  expect(decoded).toEqual(legacy)
  for (const name of ["hostManifest", "layerReads", "orientations", "deliveries"]) expect(name in decoded).toBe(false)
  const store = AtlasWorkspace.open(binding(directory.path))
  const saved = await run(store.save({ kind: "investigation", title: "Legacy impact", expectedRevision: 0,
    payload: Schema.decodeUnknownSync(Schema.Json)({ result: legacy }), sourceRefs: [], manifestRefs: legacy.evidenceRefs,
    normalizedOperation: {}, provenance: { producer: "legacy-impact", executionId: legacy.executionId } }))
  if (saved.state !== "ok") throw new Error("legacy storage failed")
  const restored = await run(store.read(saved.artifactId))
  if (restored.state !== "ok") throw new Error("legacy restore failed")
  expect(restored.artifact.payload).toEqual({ result: legacy })
})
