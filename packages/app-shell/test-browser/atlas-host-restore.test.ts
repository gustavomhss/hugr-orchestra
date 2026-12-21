import { expect, test } from "bun:test"
import type { AtlasHostOperationResult } from "@orchestra/schema/atlas-host"
import { restoredPreparation } from "../src/orchestra/chapters/atlas/v2/host-restore"

type Stored = Extract<AtlasHostOperationResult, { state: "ok" }>

// Synthetic wire records only: recovery selects a stored operation, it does not prove host execution or source truth.
function context(): Stored {
  return {
    state: "ok",
    request: { operationId: "operation-a", preparedDigest: "preparation-a", destination: "session", start: true,
      model: { providerID: "provider-a", id: "model-a" } },
    preview: { preparedDigest: "preparation-a", kind: "context", mode: null, target: "src/selected", member: "backend",
      manifestId: "historical-reading", memoryManifestId: null, governanceManifestId: "historical-preview-rules",
      origin: { taskId: null, member: "backend", attempt: null, previousSessionId: null, eventId: null,
        contentHash: null, contextRefs: [] },
      prompt: "The exact context prepared before navigation.", files: [], limitations: ["synthetic fixture"] },
    receipt: { operationId: "operation-a", preparedDigest: "preparation-a", kind: "context", state: "unknown",
      sessionId: "planned-session", messageId: "planned-message", started: false, paths: [], reason: "outcome-unknown",
      recordedAt: "2026-12-01T00:00:00.000Z" },
  }
}

function resume(mode: "origin-bound" | "current-memory" = "origin-bound", attempt = 1): Stored {
  const value = context()
  return { ...value, preview: { ...value.preview, kind: "resume", mode, target: "same-task", memoryManifestId: `memory-${attempt}`,
    origin: { taskId: "same-task", member: "backend", attempt: mode === "origin-bound" ? attempt : null,
      previousSessionId: mode === "origin-bound" ? `prior-session-${attempt}` : null,
      eventId: mode === "origin-bound" ? `checkpoint-${attempt}` : null,
      contentHash: mode === "origin-bound" ? `fold-${attempt}` : null,
      contextRefs: mode === "origin-bound" ? [`archive-${attempt}`] : [] } },
    receipt: { ...value.receipt, kind: "resume" } }
}

function ownership(): Stored {
  const value = context()
  return { ...value, request: { operationId: value.request.operationId, preparedDigest: value.request.preparedDigest,
    destination: "worktree", start: false },
    preview: { ...value.preview, kind: "ownership", member: null,
      origin: { ...value.preview.origin, member: null },
      files: [
        { path: "skills/own/SKILL.md", beforeDigest: null, afterDigest: "skill-after", content: "Prepared skill" },
        { path: "OWN-SNAPSHOT.json", beforeDigest: "snapshot-before", afterDigest: "snapshot-after", content: "Prepared snapshot" },
      ] },
    receipt: { ...value.receipt, kind: "ownership", state: "materialized", sessionId: null, messageId: null,
      reason: null, paths: ["skills/own/SKILL.md", "OWN-SNAPSHOT.json"] } }
}

test("context recovery preserves its original target, member, reading and pinned execution intent", () => {
  const stored = context()
  const bytes = JSON.stringify(stored)
  expect(restoredPreparation("operation-a", stored)).toEqual({ kind: "context", scope: "src/selected", member: "backend",
    expectedManifestId: "historical-reading" })
  expect(stored.request.model).toEqual({ providerID: "provider-a", id: "model-a" })
  expect(stored.request.start).toBe(true)
  expect(stored.receipt.state).toBe("unknown")
  expect(JSON.stringify(stored)).toBe(bytes)
})

test("recovery cannot combine another operation, preparation digest or receipt kind", () => {
  const stored = context()
  expect(restoredPreparation("other-operation", stored)).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, request: { ...stored.request, operationId: "other-operation" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, receipt: { ...stored.receipt, operationId: "other-operation" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, request: { ...stored.request, preparedDigest: "other-preparation" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, receipt: { ...stored.receipt, preparedDigest: "other-preparation" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, receipt: { ...stored.receipt, kind: "resume" } })).toBeUndefined()
})

test("origin-bound recovery keeps separate checkpoints of the same task and never guesses a missing origin", () => {
  const first = restoredPreparation("operation-a", resume("origin-bound", 1))
  const second = restoredPreparation("operation-a", resume("origin-bound", 2))
  expect(first).toEqual({ kind: "resume", mode: "origin-bound", member: "backend", taskId: "same-task",
    expectedManifestId: "historical-reading", eventId: "checkpoint-1", attempt: 1, previousSessionId: "prior-session-1" })
  expect(second).toMatchObject({ eventId: "checkpoint-2", attempt: 2, previousSessionId: "prior-session-2" })
  expect(restoredPreparation("operation-a", resume("origin-bound", 0))).toMatchObject({ attempt: 0 })
  const stored = resume()
  for (const missing of [
    { eventId: null }, { previousSessionId: null }, { attempt: null }, { contentHash: null }, { contextRefs: [] },
  ]) expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview,
    origin: { ...stored.preview.origin, ...missing } } })).toBeUndefined()
})

test("resume target and member must match the explicit origin", () => {
  const stored = resume()
  expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview, target: "another-task" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview,
    origin: { ...stored.preview.origin, member: "another-member" } } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview, memoryManifestId: null } })).toBeUndefined()
})

test("current-memory recovery has no historical checkpoint and rejects silent mixing of resume modes", () => {
  const stored = resume("current-memory")
  expect(restoredPreparation("operation-a", stored)).toEqual({ kind: "resume", mode: "current-memory", member: "backend",
    taskId: "same-task", expectedManifestId: "historical-reading" })
  for (const historical of [
    { eventId: "checkpoint" }, { previousSessionId: "prior-session" }, { attempt: 1 }, { contentHash: "fold" }, { contextRefs: ["archive"] },
  ]) expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview,
    origin: { ...stored.preview.origin, ...historical } } })).toBeUndefined()
})

test("a Session receipt must agree with the prepared destination and requested execution state", () => {
  const stored = context()
  const delivered: Stored = { ...stored, receipt: { ...stored.receipt, state: "delivered", started: true, reason: null } }
  expect(restoredPreparation("operation-a", delivered)?.kind).toBe("context")
  expect(restoredPreparation("operation-a", { ...delivered, receipt: { ...delivered.receipt, started: false } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...delivered, receipt: { ...delivered.receipt, sessionId: null } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, request: { ...stored.request, destination: "worktree" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, receipt: { ...stored.receipt, state: "materialized" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, receipt: { ...stored.receipt, started: true } })).toBeUndefined()
})

test("ordinary context recovery cannot acquire resume metadata or a file-writing payload", () => {
  const stored = context()
  expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview, mode: "current-memory" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview, memoryManifestId: "unexpected-memory" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview,
    origin: { ...stored.preview.origin, taskId: "unexpected-task" } } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview, files: ownership().preview.files } })).toBeUndefined()
})

test("Own recovery requires the exact materialized file set and never admits a Session effect", () => {
  const stored = ownership()
  expect(restoredPreparation("operation-a", stored)).toEqual({ kind: "ownership", scope: "src/selected", expectedManifestId: "historical-reading" })
  expect(restoredPreparation("operation-a", { ...stored, receipt: { ...stored.receipt, paths: ["OWN-SNAPSHOT.json"] } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, receipt: { ...stored.receipt, paths: ["OWN-SNAPSHOT.json", "OWN-SNAPSHOT.json"] } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, preview: { ...stored.preview,
    files: [stored.preview.files[0], stored.preview.files[0]] } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, receipt: { ...stored.receipt, sessionId: "unexpected-session" } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, request: { ...stored.request, start: true } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, request: { ...stored.request, model: { providerID: "p", id: "m" } } })).toBeUndefined()
  expect(restoredPreparation("operation-a", { ...stored, receipt: { ...stored.receipt, state: "unknown", paths: [] } })?.kind).toBe("ownership")
})

test("missing and blocked responses never synthesize a preparation", () => {
  expect(restoredPreparation("operation-a", { state: "missing", operationId: "operation-a" })).toBeUndefined()
  expect(restoredPreparation("operation-a", { state: "blocked", reason: "operation-preparation-unavailable", details: [] })).toBeUndefined()
})
