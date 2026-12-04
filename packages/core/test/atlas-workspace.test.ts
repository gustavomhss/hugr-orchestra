import { expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { mkdtemp, readFile, rm, writeFile, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createHash } from "node:crypto"
import { identifyReadManifest, readDigest } from "@orchestra/atlas-boundary/surface"
import { AtlasWorkspace } from "../src/atlas-workspace"
import { AtlasWorkspaceArtifact, AtlasWorkspaceContent } from "@orchestra/schema/atlas-workspace"
import type { AtlasWorkspaceSave } from "@orchestra/schema/atlas-workspace"

const input = (executionId = "execution-1", expectedRevision = 0): AtlasWorkspaceSave => ({
  kind: "investigation", title: "Ownership investigation", expectedRevision,
  payload: { result: { state: "ready", fact: "Fact with an anchored source", coverage: "partial" } },
  sourceRefs: [{ id: "fact:a", kind: "knowledge", path: "src/a.ts", revision: "revision-a" }],
  manifestRefs: ["a".repeat(64)],
  normalizedOperation: { kind: "facts", scope: "src", query: "ownership" },
  provenance: { producer: "atlas-ui", executionId },
})

async function fixture(run: (data: string) => Promise<void>) {
  const data = await mkdtemp(path.join(tmpdir(), "atlas-workspace-"))
  try {
    await run(data)
  } finally {
    await rm(data, { recursive: true, force: true })
  }
}
const binding = (data: string, projectId = "project-a") => ({ data, projectId, accessContextId: `project:${projectId}:local-project-read` })
const root = (data: string) => path.join(data, "projects", readDigest("project-a"), "atlas-ui", "v1")

// These records are deliberately synthetic. The tests exercise persisted content validation, not code proof.
const manifest = identifyReadManifest({
  schemaVersion: 1, canonicalization: "atlas-read-tuples-v1", projectId: "project-a",
  code: { revision: "synthetic-revision", tree: null, trackedDigest: null, mode: "git-tree",
    enumeration: "unavailable", workingTreeConsumed: false },
  observationDigest: readDigest("synthetic narrative fixture"),
  consistency: { state: "mixed", sources: ["synthetic-fixture"], limitations: ["no-native-evidence"] },
})
const source = { id: "code:src/a.ts", path: "src/a.ts", kind: "code", revision: "synthetic-revision",
  manifestId: manifest.manifestId }

// Install schema-valid, correctly addressed bytes directly, modeling preexisting storage that did not pass
// today's writer. A valid envelope hash and host binding must not bypass the reader's domain checks.
async function storedArtifact(data: string, value: AtlasWorkspaceSave) {
  await AtlasWorkspace.directory(binding(data), true)
  const body = { ...Schema.decodeUnknownSync(AtlasWorkspaceContent)(value), schemaVersion: 1 as const,
    projectId: binding(data).projectId, accessContextId: binding(data).accessContextId }
  const artifact = Schema.decodeUnknownSync(AtlasWorkspaceArtifact)({ ...body, artifactId: readDigest(body) })
  const filename = path.join(root(data), "objects", `${artifact.artifactId}.json`)
  const bytes = AtlasWorkspace.canonical(artifact)
  await writeFile(filename, bytes)
  return { artifactId: artifact.artifactId, filename, bytes }
}

test("saved results survive reexecution and label updates without changing original content", () => fixture(async (data) => {
  const store = AtlasWorkspace.open(binding(data))
  expect(await Effect.runPromise(store.list())).toEqual({ state: "ok", revision: 0, entries: [] })
  const first = await Effect.runPromise(store.save(input()))
  expect(first.state).toBe("ok")
  if (first.state !== "ok") throw new Error("save failed")
  const bytes = await readFile(path.join(root(data), "objects", `${first.artifactId}.json`), "utf8")
  const rerun = await Effect.runPromise(store.save({ ...input("execution-2", first.revision), payload: { result: "new result" } }))
  expect(rerun.state).toBe("ok")
  if (rerun.state !== "ok") throw new Error("reexecution failed")
  expect(rerun.artifactId).not.toBe(first.artifactId)
  const renamed = await Effect.runPromise(store.label(first.artifactId, { title: "Preserved original", expectedRevision: rerun.revision }))
  expect(renamed.state).toBe("ok")
  expect(await readFile(path.join(root(data), "objects", `${first.artifactId}.json`), "utf8")).toBe(bytes)
  const loaded = await Effect.runPromise(store.read(first.artifactId))
  expect(loaded.state).toBe("ok")
  if (loaded.state !== "ok") throw new Error("read failed")
  expect(loaded.artifact.payload).toEqual(input().payload)
  expect(loaded.artifact.normalizedOperation).toEqual(input().normalizedOperation)
  expect(loaded.artifact.sourceRefs).toEqual(input().sourceRefs)
}))

test("concurrent collection updates use expectedRevision and exact retries reconcile", () => fixture(async (data) => {
  const store = AtlasWorkspace.open(binding(data))
  const results = await Promise.all([Effect.runPromise(store.save(input("one"))), Effect.runPromise(store.save(input("two")))])
  expect(results.filter((result) => result.state === "ok")).toHaveLength(1)
  expect(results.filter((result) => result.state === "conflict")).toHaveLength(1)
  const accepted = results.findIndex((result) => result.state === "ok") === 0 ? "one" : "two"
  const retry = await Effect.runPromise(store.save(input(accepted)))
  expect(retry.state === "ok" && retry.reconciled).toBe(true)
  const changed = await Effect.runPromise(store.save({ ...input(accepted, 1), payload: { changed: true } }))
  expect(changed).toEqual({ state: "conflict", currentRevision: 1, reason: "execution-id-reused-with-different-content" })
  const list = await Effect.runPromise(store.list())
  expect(list.state === "ok" && list.entries.length).toBe(1)
}))

test("project scope and current access context isolate persisted objects", () => fixture(async (data) => {
  const store = AtlasWorkspace.open(binding(data))
  const saved = await Effect.runPromise(store.save(input()))
  if (saved.state !== "ok") throw new Error("save failed")
  expect(await Effect.runPromise(AtlasWorkspace.open(binding(data, "project-b")).read(saved.artifactId)))
    .toEqual({ state: "missing", artifactId: saved.artifactId })
  expect(await Effect.runPromise(store.read("../../project-b/index"))).toEqual({ state: "missing", artifactId: "../../project-b/index" })
  await expect(Effect.runPromise(AtlasWorkspace.open({ ...binding(data), accessContextId: "changed-policy-context" }).read(saved.artifactId)))
    .rejects.toThrow("access context")
}))

test("unknown versions are preserved and integrity failures are never empty success", () => fixture(async (data) => {
  const store = AtlasWorkspace.open(binding(data))
  const saved = await Effect.runPromise(store.save(input()))
  if (saved.state !== "ok") throw new Error("save failed")
  const objectPath = path.join(root(data), "objects", `${saved.artifactId}.json`)
  await writeFile(objectPath, JSON.stringify({ schemaVersion: 9, opaque: "future payload" }))
  expect(await Effect.runPromise(store.read(saved.artifactId))).toEqual({ state: "unsupported", schemaVersion: 9 })
  expect(await readFile(objectPath, "utf8")).toContain("future payload")
  await writeFile(path.join(root(data), "index.json"), JSON.stringify({ schemaVersion: 7, opaque: "future index" }))
  expect(await Effect.runPromise(store.save(input("later", 1)))).toEqual({ state: "unsupported", schemaVersion: 7 })
  expect(await readFile(path.join(root(data), "index.json"), "utf8")).toContain("future index")
}))

test("symlink payloads and modified immutable content are rejected", () => fixture(async (data) => {
  const store = AtlasWorkspace.open(binding(data))
  const saved = await Effect.runPromise(store.save(input()))
  if (saved.state !== "ok") throw new Error("save failed")
  const objectPath = path.join(root(data), "objects", `${saved.artifactId}.json`)
  const original = JSON.parse(await readFile(objectPath, "utf8"))
  await writeFile(objectPath, JSON.stringify({ ...original, payload: { tampered: true } }))
  await expect(Effect.runPromise(store.read(saved.artifactId))).rejects.toThrow("digest mismatch")
  await rm(objectPath)
  const target = path.join(data, "outside.json")
  await writeFile(target, JSON.stringify(original))
  await symlink(target, objectPath)
  await expect(Effect.runPromise(store.read(saved.artifactId))).rejects.toThrow("Unsafe")
}))

test("reopening a flow validates its recorded-execution evidence and envelope sources", () => fixture(async (data) => {
  const store = AtlasWorkspace.open(binding(data))
  const document = {
    schemaVersion: 1, title: "Synthetic explanatory flow", classification: "explanatory",
    origin: { producer: "synthetic-fixture", version: "1" }, manifest, sources: [source],
    steps: [{ id: "step-a", objectId: source.path, title: "Read source", explanation: "Synthetic explanation",
      sourceRefs: [source.id], next: [] }], evidenceRefs: [],
  }
  const value: AtlasWorkspaceSave = { ...input(), kind: "flow", payload: Schema.decodeUnknownSync(Schema.Json)(document),
    sourceRefs: [source], manifestRefs: [manifest.manifestId] }
  const saved = await Effect.runPromise(store.save(value))
  if (saved.state !== "ok") throw new Error("valid flow save failed")
  expect((await Effect.runPromise(store.read(saved.artifactId))).state).toBe("ok")

  const unsupportedExecution = await storedArtifact(data, { ...value,
    payload: Schema.decodeUnknownSync(Schema.Json)({ ...document, classification: "recorded-execution", evidenceRefs: [source.id] }) })
  await expect(Effect.runPromise(store.read(unsupportedExecution.artifactId))).rejects.toThrow("flow-execution-source-required")
  expect(await readFile(unsupportedExecution.filename, "utf8")).toBe(unsupportedExecution.bytes)

  const wrongEnvelope = await storedArtifact(data, { ...value, sourceRefs: [{ ...source, path: "src/other.ts" }] })
  await expect(Effect.runPromise(store.read(wrongEnvelope.artifactId))).rejects.toThrow("Narrative source missing")
  expect(await readFile(wrongEnvelope.filename, "utf8")).toBe(wrongEnvelope.bytes)
  expect(await Effect.runPromise(store.list())).toMatchObject({ revision: 1, entries: [{ artifactId: saved.artifactId }] })
}))

test("reopening a proposal refuses accepted mappings without acceptance or with another object", () => fixture(async (data) => {
  const store = AtlasWorkspace.open(binding(data))
  const mapping = { elementId: "element-a", objectId: source.path, sourceRef: source.id, manifestId: manifest.manifestId,
    state: "accepted", actor: "fixture-reviewer", acceptedAt: "2026-01-01T00:00:00.000Z", criteria: ["criterion-a"],
    evidence: "Synthetic recorded review, not a native verification verdict" }
  const document = {
    schemaVersion: 1, title: "Synthetic proposal", version: "1", owner: "fixture-owner", origin: source,
    assumptions: [], elements: [{ id: "element-a", title: "Explain source", intent: "Review the mapped source",
      criteria: [{ id: "criterion-a", text: "Source mapping reviewed" }] }], relations: [], mappings: [mapping],
    sources: [source], manifests: [manifest],
  }
  const value: AtlasWorkspaceSave = { ...input(), kind: "proposal", payload: Schema.decodeUnknownSync(Schema.Json)(document),
    sourceRefs: [source], manifestRefs: [manifest.manifestId] }
  const saved = await Effect.runPromise(store.save(value))
  if (saved.state !== "ok") throw new Error("valid proposal save failed")
  expect((await Effect.runPromise(store.read(saved.artifactId))).state).toBe("ok")

  const noAcceptance = await storedArtifact(data, { ...value,
    payload: Schema.decodeUnknownSync(Schema.Json)({ ...document, mappings: [{ ...mapping, actor: " ", evidence: "" }] }) })
  await expect(Effect.runPromise(store.read(noAcceptance.artifactId))).rejects.toThrow("proposal-acceptance-incomplete")
  expect(await readFile(noAcceptance.filename, "utf8")).toBe(noAcceptance.bytes)

  const wrongObject = await storedArtifact(data, { ...value,
    payload: Schema.decodeUnknownSync(Schema.Json)({ ...document, mappings: [{ ...mapping, objectId: "src/other.ts" }] }) })
  await expect(Effect.runPromise(store.read(wrongObject.artifactId))).rejects.toThrow("proposal-mapping-reference-invalid")
  expect(await readFile(wrongObject.filename, "utf8")).toBe(wrongObject.bytes)
}))

test("reopening a screen map binds captured text and does not relabel working-tree content as indexed", () => fixture(async (data) => {
  const store = AtlasWorkspace.open(binding(data))
  const content = "// Synthetic chapter registry fixture; no routes extracted.\n"
  const digest = createHash("sha256").update(content, "utf8").digest("hex")
  const captured = { id: `sha256:${digest}`, kind: "working-tree", path: "src/chapter-pages.tsx" }
  const document = {
    schemaVersion: 1, extractor: "orchestra-chapter-pages-v1",
    source: { kind: "working-tree", path: captured.path, textDigest: digest, content },
    catalogManifestId: manifest.manifestId, screens: [], components: [],
    coverage: { entries: 0, recognized: 0, resolved: 0, classification: "unknown" },
    gaps: [{ reason: "registry-missing", line: 0, key: null }],
  }
  const value: AtlasWorkspaceSave = { ...input(), kind: "screen-map", payload: Schema.decodeUnknownSync(Schema.Json)(document),
    sourceRefs: [captured], manifestRefs: [manifest.manifestId] }
  const saved = await Effect.runPromise(store.save(value))
  if (saved.state !== "ok") throw new Error("valid screen map save failed")
  expect((await Effect.runPromise(store.read(saved.artifactId))).state).toBe("ok")

  const changedText = await storedArtifact(data, { ...value,
    payload: Schema.decodeUnknownSync(Schema.Json)({ ...document, source: { ...document.source, content: `${content}// changed\n` } }) })
  await expect(Effect.runPromise(store.read(changedText.artifactId))).rejects.toThrow("Screen mapping origin")
  expect(await readFile(changedText.filename, "utf8")).toBe(changedText.bytes)

  const relabeled = await storedArtifact(data, { ...value,
    sourceRefs: [{ ...captured, revision: "synthetic-revision", manifestId: manifest.manifestId }] })
  await expect(Effect.runPromise(store.read(relabeled.artifactId))).rejects.toThrow("Screen mapping origin")
  expect(await readFile(relabeled.filename, "utf8")).toBe(relabeled.bytes)
}))
