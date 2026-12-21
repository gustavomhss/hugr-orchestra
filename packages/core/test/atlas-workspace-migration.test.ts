import { expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { openSurface, readDigest } from "@orchestra/atlas-boundary/surface"
import { AtlasQuery } from "../src/atlas-query"
import { AtlasWorkspace } from "../src/atlas-workspace"
import { LayerNode } from "../src/effect/layer-node"
import { AppProcess } from "../src/process"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"

// AT2-MIG-WRITE: this is a real temporary checkout and the production native read/write ports. The native
// snapshot is also the existing interface's source. This test covers that shared port, not browser navigation.
test("new workspace artifacts survive returning to the native reader and reopening storage without duplicate writes", async () => {
  expectSpawn(import.meta.path)
  await using checkout = await tmpdir()
  await using data = await tmpdir()
  await mkdir(path.join(checkout.path, "src"))
  await writeFile(path.join(checkout.path, "src/value.ts"), "export const value = 42\n")
  await Effect.runPromise(Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    const git = (...args: string[]) => processes.run(ChildProcess.make("git", args, { cwd: checkout.path })).pipe(
      Effect.flatMap(AppProcess.requireSuccess), Effect.map((result) => result.stdout.toString("utf8").trim()),
    )
    yield* git("init", "-q")
    yield* git("config", "user.name", "Atlas migration fixture")
    yield* git("config", "user.email", "atlas-migration@example.invalid")
    yield* git("config", "commit.gpgsign", "false")
    yield* git("config", "core.autocrlf", "false")
    yield* git("add", "src/value.ts")
    yield* git("commit", "-q", "-m", "migration source fixture")
    const binding = { data: data.path, projectId: "migration-project", accessContextId: "project:migration-project:local-project-read" }
    const surface = openSurface(checkout.path, binding)
    expect(surface.install()).toMatchObject({ installed: true, refusal: null })
    const before = surface.snapshot()
    if (before.state !== "ok") throw new Error("native installed store unavailable")
    expect(before.catalog.nodes.find((node) => node.id === "src/value.ts")?.parentId).toBe("src")
    const sourceBytes = yield* Effect.promise(() => readFile(path.join(checkout.path, "src/value.ts")))
    const policyBytes = yield* Effect.promise(() => readFile(path.join(checkout.path, ".atlas/policy.json")))
    const nativeFiles = yield* Effect.promise(() => readdir(path.join(checkout.path, ".atlas"), { recursive: true }))
    const gitStatus = yield* git("status", "--porcelain")

    const result = yield* AtlasQuery.run({ snapshot: () => Effect.sync(() => surface.snapshot()),
      verifyRead: (input) => Effect.sync(() => surface.verifyRead(input)) }, {
      executionId: "migration-reading", expectedManifestId: before.readManifest.manifestId,
      operation: { mode: "dependents", scope: "src/value.ts", text: "", maxDepth: null, verification: null },
    })
    if (result.state !== "ok") throw new Error("native dependency read unavailable")
    expect(result.coverage.classification).toBe("partial")
    const request = {
      kind: "investigation" as const, title: "Preserved migration reading", expectedRevision: 0,
      payload: Schema.decodeUnknownSync(Schema.Json)({ schemaVersion: 1, question: "Which files depend on this value?", result }),
      sourceRefs: [{ id: result.scope.id, path: result.scope.path, kind: "code", manifestId: result.manifest.manifestId,
        revision: yield* git("rev-parse", "HEAD") }],
      manifestRefs: [result.manifest.manifestId],
      normalizedOperation: Schema.decodeUnknownSync(Schema.Json)(result.identity.operation),
      provenance: { producer: "atlas-migration-test", executionId: result.executionId },
    }
    const saved = yield* AtlasWorkspace.open(binding).save(request)
    if (saved.state !== "ok") throw new Error("workspace write failed")
    const root = path.join(data.path, "projects", readDigest(binding.projectId), "atlas-ui", "v1")
    const filename = path.join(root, "objects", `${saved.artifactId}.json`)
    const objectBytes = yield* Effect.promise(() => readFile(filename))
    const indexBytes = yield* Effect.promise(() => readFile(path.join(root, "index.json")))

    // Return to the native API without invoking a workspace reader. The new local format is outside its
    // checkout and cannot become a fact, memory event, catalog node, or tracked repository artifact.
    expect(openSurface(checkout.path, binding).snapshot()).toEqual(before)
    expect(yield* git("status", "--porcelain")).toBe(gitStatus)
    expect(yield* Effect.promise(() => readFile(path.join(checkout.path, "src/value.ts")))).toEqual(sourceBytes)
    expect(yield* Effect.promise(() => readFile(path.join(checkout.path, ".atlas/policy.json")))).toEqual(policyBytes)
    expect(yield* Effect.promise(() => readdir(path.join(checkout.path, ".atlas"), { recursive: true }))).toEqual(nativeFiles)
    expect(yield* Effect.promise(() => readFile(filename))).toEqual(objectBytes)

    const reopened = AtlasWorkspace.open(binding)
    const restored = yield* reopened.read(saved.artifactId)
    if (restored.state !== "ok") throw new Error("historical object unavailable after native read")
    expect(restored.artifact.payload).toEqual(request.payload)
    expect(restored.artifact.sourceRefs).toEqual(request.sourceRefs)
    expect(restored.artifact.manifestRefs).toEqual(request.manifestRefs)
    expect(yield* reopened.save(request)).toEqual({ state: "ok", artifactId: saved.artifactId, revision: 1, reconciled: true })
    expect(yield* reopened.list()).toMatchObject({ state: "ok", revision: 1, entries: [{ artifactId: saved.artifactId }] })
    expect(yield* Effect.promise(() => readdir(path.join(root, "objects")))).toEqual([`${saved.artifactId}.json`])
    expect(yield* Effect.promise(() => readFile(filename))).toEqual(objectBytes)
    expect(yield* Effect.promise(() => readFile(path.join(root, "index.json")))).toEqual(indexBytes)
  }).pipe(Effect.provide(LayerNode.compile(AppProcess.node)), Effect.scoped))
})
