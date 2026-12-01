import { expect, test } from "bun:test"
import { Effect } from "effect"
import { mkdtemp, readFile, rm, writeFile, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { readDigest } from "@orchestra/atlas-boundary/surface"
import { AtlasWorkspace } from "../src/atlas-workspace"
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
