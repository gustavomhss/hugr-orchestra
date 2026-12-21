import { expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { publishTerritoryCatalog } from "@orchestra/atlas-boundary"
import { materializeStaticOwnSnapshot, parseOwnSnapshot } from "@orchestra/atlas-boundary/materialize"
import { compareWorkspaceImpact, openSurface, readDigest } from "@orchestra/atlas-boundary/surface"
import { AtlasHost } from "../src/atlas-host"
import { hostStore } from "../src/atlas-host-store"
import { attachImpactHistory } from "../src/atlas-impact-history"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { LayerNode } from "../src/effect/layer-node"
import { Database } from "../src/database/database"
import { EventV2 } from "../src/event"
import { Global } from "../src/global"
import { ProjectV2 } from "../src/project"
import { AppProcess } from "../src/process"
import { SessionV2 } from "../src/session"
import { SessionExecution } from "../src/session/execution"
import { SessionProjector } from "../src/session/projector"
import { SessionStore } from "../src/session/store"
import { SessionInputTable, SessionTable } from "../src/session/sql"
import { AgentV2 } from "../src/agent"
import { AbsolutePath } from "@orchestra/schema/schema"
import { SessionMessage } from "@orchestra/schema/session-message"
import type { AtlasHostExecuteInput, AtlasHostPreview, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { tmpdir } from "./fixture/tmpdir"
import { expectSpawn } from "./fixture/omni-expect"

const projects = Layer.succeed(ProjectV2.Service, ProjectV2.Service.of({
  resolve: (directory) => Effect.succeed({ id: ProjectV2.ID.global, directory }),
  list: () => Effect.succeed([]), directories: () => Effect.succeed([]), commit: () => Effect.void,
}))

function openDatabase<A, E>(root: string, body: Effect.Effect<A, E, SessionV2.Service | Database.Service>) {
  return body.pipe(Effect.provide(Layer.fresh(AppNodeBuilder.build(
    LayerNode.group([Database.node, EventV2.node, SessionProjector.node, SessionStore.node, SessionV2.node]), [
      [Database.node, Database.layerFromPath(`${root}/session.sqlite`)],
      [ProjectV2.node, projects], [SessionExecution.node, SessionExecution.noopLayer],
      [Global.node, Global.layerWith({ home: root, data: root, config: root, cache: root, state: root })],
    ],
  ))), Effect.scoped)
}
const preview: Omit<AtlasHostPreview, "preparedDigest"> = {
  kind: "context", mode: null, target: "src", member: "backend", manifestId: "captured-before-crash",
  memoryManifestId: null, governanceManifestId: "rules-before-crash", files: [], limitations: [],
  origin: { taskId: null, member: "backend", attempt: null, previousSessionId: null, eventId: null, contentHash: null, contextRefs: [] },
  prompt: "Exact context that the host admitted before losing the local completion receipt.",
}

async function crashFixture(admitted: boolean) {
  await using directory = await tmpdir()
  const binding = { data: directory.path, root: directory.path, projectId: ProjectV2.ID.global,
    accessContextId: `project:${ProjectV2.ID.global}:local-project-read`, location: { directory: AbsolutePath.make(directory.path) } }
  const written = await Effect.runPromise(openDatabase(directory.path, Effect.gen(function* () {
    const sessions = yield* SessionV2.Service
    const db = (yield* Database.Service).db
    const store = hostStore(binding)
    const prepared = yield* store.prepare({ kind: "context", member: "backend", scope: "src", expectedManifestId: preview.manifestId }, preview)
    const request: AtlasHostExecuteInput = { operationId: "crash-operation", preparedDigest: prepared.preparedDigest, destination: "session", start: false }
    const identity = readDigest({ projectId: binding.projectId, operationId: request.operationId, preparedDigest: request.preparedDigest })
    const sessionID = SessionV2.ID.make(`ses_atlas_${identity}`)
    const messageID = SessionMessage.ID.make(`msg_atlas_${identity}`)
    yield* sessions.create({ id: sessionID, agent: AgentV2.ID.make("backend"), location: binding.location })
    if (admitted) yield* sessions.prompt({ sessionID, id: messageID, prompt: { text: prepared.prompt }, resume: false })
    const receipt: AtlasHostReceipt = { operationId: request.operationId, preparedDigest: request.preparedDigest, kind: "context",
      state: "unknown", sessionId: sessionID, messageId: messageID, started: false, paths: [], reason: "process-interrupted",
      recordedAt: "2026-11-01T00:00:00.000Z" }
    yield* store.operate(request, ({ write }) => write(receipt))
    // The source is now unavailable. A committed native admission can still be reconciled; an unadmitted prompt
    // must pass current preparation validation and therefore cannot be silently delivered.
    const host = AtlasHost.open({ sessions, agents: { get: () => Effect.succeed(undefined) },
      atlas: { snapshot: () => Effect.succeed({ state: "empty" as const }) } }, binding)
    const restored = yield* host.operation(request.operationId)
    const result = yield* host.execute(request)
    const again = yield* host.execute(request)
    const conflict = yield* host.execute({ ...request, start: true })
    const rows = yield* db.select().from(SessionTable).all()
    const inputs = yield* db.select().from(SessionInputTable).all()
    return { result, again, conflict, rows, inputs, request, prepared, restored,
      completed: yield* host.operation(request.operationId), missing: yield* host.operation("never-executed"),
      activity: yield* host.activity() }
  })))
  // Close the original service scope and reopen the actual SQLite file and host store. This is the shared
  // Session read surface after a UI rollback/reload, not an in-memory receipt cache or another admission.
  const reloaded = await Effect.runPromise(openDatabase(directory.path, Effect.gen(function* () {
    const sessions = yield* SessionV2.Service
    const db = (yield* Database.Service).db
    const host = AtlasHost.open({ sessions, agents: { get: () => Effect.succeed(undefined) },
      atlas: { snapshot: () => Effect.succeed({ state: "empty" as const }) } }, binding)
    const restored = yield* host.operation(written.request.operationId)
    const session = yield* sessions.get(SessionV2.ID.make(written.rows[0]!.id))
    const listed = yield* sessions.list()
    const result = yield* host.execute(written.request)
    return { restored, session, listed, result, rows: yield* db.select().from(SessionTable).all(),
      inputs: yield* db.select().from(SessionInputTable).all(), activity: yield* host.activity() }
  })))
  return { ...written, reloaded }
}

test("unknown outcome reconciles one durable Session admission after a lost local receipt", async () => {
  const found = await crashFixture(true)
  expect(found.result).toMatchObject({ state: "ok", reconciled: true, receipt: { state: "delivered", started: false } })
  expect(found.again).toEqual(found.result)
  expect(found.rows).toHaveLength(1)
  expect(found.inputs).toHaveLength(1)
  expect(found.activity.receipts).toHaveLength(1)
  expect(found.conflict).toEqual({ state: "conflict", reason: "operation-id-reused-with-different-intent" })
  expect(found.restored).toEqual({ state: "ok", request: found.request, preview: found.prepared,
    receipt: expect.objectContaining({ state: "unknown", reason: "process-interrupted" }) })
  expect(found.completed).toEqual({ state: "ok", request: found.request, preview: found.prepared,
    receipt: found.activity.receipts[0] })
  expect(found.missing).toEqual({ state: "missing", operationId: "never-executed" })
  expect(found.reloaded.restored).toEqual(found.completed)
  expect(found.reloaded.session.id).toBe(found.rows[0]!.id)
  expect(found.reloaded.listed.map((session) => session.id)).toEqual([found.rows[0]!.id])
  expect(found.reloaded.result).toEqual(found.result)
  expect(found.reloaded.rows).toEqual(found.rows)
  expect(found.reloaded.inputs).toEqual(found.inputs)
  expect(found.reloaded.activity).toEqual(found.activity)
})

test("unknown outcome with no admission rechecks current sources and creates no second Session", async () => {
  const found = await crashFixture(false)
  expect(found.result).toMatchObject({ state: "ok", reconciled: true, receipt: { state: "unknown", started: false } })
  expect(found.rows).toHaveLength(1)
  expect(found.inputs).toHaveLength(0)
  expect(found.activity.receipts[0]?.state).toBe("unknown")
  expect(found.restored.state).toBe("ok")
  expect(found.completed).toEqual({ state: "ok", request: found.request, preview: found.prepared,
    receipt: found.activity.receipts[0] })
  expect(found.reloaded.restored).toEqual(found.completed)
  expect(found.reloaded.result).toMatchObject({ state: "ok", receipt: { state: "unknown", started: false } })
  expect(found.reloaded.session.id).toBe(found.rows[0]!.id)
  expect(found.reloaded.rows).toEqual(found.rows)
  expect(found.reloaded.inputs).toEqual([])
})

test("verified native context prepares and admits its exact prompt once to a real Session without requesting execution", async () => {
  expectSpawn(import.meta.path)
  await using checkout = await tmpdir()
  await using data = await tmpdir()
  await mkdir(path.join(checkout.path, "src"))
  await writeFile(path.join(checkout.path, "src/a.ts"), "export const answer = 42\n")
  await Effect.runPromise(Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    const git = (...args: string[]) => processes.run(ChildProcess.make("git", args, { cwd: checkout.path })).pipe(
      Effect.flatMap(AppProcess.requireSuccess), Effect.map((result) => result.stdout.toString("utf8").trim()),
    )
    yield* git("init", "-q")
    yield* git("config", "user.name", "Atlas context fixture")
    yield* git("config", "user.email", "atlas-context@example.invalid")
    yield* git("config", "commit.gpgsign", "false")
    yield* git("config", "core.autocrlf", "false")
    yield* git("add", "src/a.ts")
    yield* git("commit", "-q", "-m", "context source fixture")
    const revision = yield* git("rev-parse", "HEAD")
    // Controlled Own content uses the production parser/materializer and actual Git tree/blob anchors.
    // The Session service, SQLite admission and host prepare/execute path below are not substituted.
    const content = JSON.stringify({ schemaVersion: 1, snapshot: "reviewed-context-fixture", sourceRevision: revision,
      units: [{ unit: { level: "module", id: "src", grounding: yield* git("rev-parse", "HEAD:src") },
        sourceBlobs: { "src/a.ts": yield* git("hash-object", "--no-filters", "src/a.ts") },
        pack: { unit: "src", invariants: [{ nodeId: "fixture-invariant", tier: "T1", claim: "The fixture value is anchored.", freshness: "FRESH" }],
          shape: { contents: ["src/a.ts"], owner: "backend", tier: "T1" }, edges: { dependencies: [], dependents: [] },
          gotchas: [], memory: null, drill: { finer: [], refresh: { pull: "poke:src" }, complement: { pull: "relate:src" } },
          grounding: { source: "tree" }, tokenEstimate: 32, manifest: { pointers: [], truncated: false },
          pullReachable: [], advisory: [], advisoryDropped: 0 } }],
    })
    const own = parseOwnSnapshot(content)
    if (!own) throw new Error("native Own fixture rejected")
    const projected = materializeStaticOwnSnapshot(own)
    for (const file of [...projected.skills, projected.coverage]) {
      yield* Effect.promise(() => mkdir(path.dirname(path.join(checkout.path, file.path)), { recursive: true }))
      yield* Effect.promise(() => writeFile(path.join(checkout.path, file.path), file.content))
    }
    yield* Effect.promise(() => writeFile(path.join(checkout.path, "OWN-SNAPSHOT.json"), content))
    yield* Effect.promise(() => writeFile(path.join(checkout.path, "TERRITORY-CATALOG.json"), JSON.stringify(
      publishTerritoryCatalog(ProjectV2.ID.global, [{ name: "source", owner: "backend", tier: "T1", globs: ["src/**"] }]),
    )))
    const binding = { data: data.path, root: checkout.path, projectId: ProjectV2.ID.global,
      accessContextId: `project:${ProjectV2.ID.global}:local-project-read`, location: { directory: AbsolutePath.make(checkout.path) } }
    const surface = openSurface(checkout.path, binding)
    expect(surface.install()).toMatchObject({ installed: true, refusal: null })
    yield* git("add", "-f", "OWN-SNAPSHOT.json", "TERRITORY-CATALOG.json", ...projected.skills.map((file) => file.path), projected.coverage.path)
    yield* git("commit", "-q", "-m", "publish exact native Own context")
    const publishedRevision = yield* git("rev-parse", "HEAD")
    const snapshot = surface.snapshot()
    if (snapshot.state !== "ok") throw new Error("native installed store unavailable")
    yield* openDatabase(data.path, Effect.gen(function* () {
      const sessions = yield* SessionV2.Service
      const db = (yield* Database.Service).db
      const host = AtlasHost.open({ sessions, atlas: { snapshot: () => Effect.sync(() => surface.snapshot()) },
        agents: { get: (id) => Effect.succeed(AgentV2.Info.empty(id)) } }, binding)
      const prepared = yield* host.prepare({ kind: "context", member: "backend", scope: "src",
        expectedManifestId: snapshot.readManifest.manifestId })
      if (prepared.state !== "prepared") throw new Error(`native context preparation refused: ${prepared.reason}`)
      expect(prepared.preview.prompt).toContain(projected.skills[0]!.content)
      expect(prepared.preview.prompt).toContain(`Source revision: ${revision}`)
      expect(prepared.preview.manifestId).toBe(snapshot.readManifest.manifestId)
      const request: AtlasHostExecuteInput = { operationId: "verified-context-admission",
        preparedDigest: prepared.preview.preparedDigest, destination: "session", start: false }
      const delivered = yield* host.execute(request)
      if (delivered.state !== "ok" || !delivered.receipt.sessionId)
        throw new Error("verified context did not produce a durable receipt")
      expect(delivered).toMatchObject({ state: "ok", reconciled: false, receipt: {
        operationId: request.operationId, preparedDigest: request.preparedDigest, kind: "context",
        state: "delivered", started: false, reason: null,
      } })
      const session = yield* sessions.get(SessionV2.ID.make(delivered.receipt.sessionId))
      expect(session).toMatchObject({ projectID: binding.projectId, agent: "backend", location: binding.location })
      const rows = yield* db.select().from(SessionInputTable).all()
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ id: delivered.receipt.messageId, session_id: session.id,
        prompt: { text: prepared.preview.prompt }, wake_requested: false, promoted_seq: null })
      // start:false proves durable admission with no persisted wake request or promoted message.
      // The fixture uses SessionExecution.noopLayer; it does not exercise a runner or provider completion.
      expect(yield* sessions.messages({ sessionID: session.id, order: "asc" })).toEqual([])
      expect(yield* host.execute(request)).toEqual({ ...delivered, reconciled: true })
      expect(yield* host.operation(request.operationId)).toEqual({ state: "ok", request,
        preview: prepared.preview, receipt: delivered.receipt })
      expect(yield* db.select().from(SessionInputTable).all()).toEqual(rows)
      expect(yield* db.select().from(SessionTable).all()).toHaveLength(1)
      expect((yield* host.activity()).receipts).toEqual([delivered.receipt])
      // Produce both sides through the historical native reader. The host delivered an envelope around the
      // original complete SKILL.md; no fixture-selected digest stands in for either producer's bytes.
      yield* Effect.promise(() => writeFile(path.join(checkout.path, "src/a.ts"), "export const answer = 43\n"))
      yield* git("add", "src/a.ts")
      yield* git("commit", "-q", "-m", "change the delivered context source")
      const changedRevision = yield* git("rev-parse", "HEAD")
      const native = yield* Effect.promise(() => compareWorkspaceImpact(checkout.path, {
        executionId: "historical-delivery", base: publishedRevision, head: changedRevision, scope: "src",
      }, binding))
      if (native.state !== "ok") throw new Error(`historical native comparison refused: ${native.reason}`)
      const history = yield* hostStore(binding).history()
      const impact = attachImpactHistory(native, binding, history)
      const original = impact.deliveries?.find((value) => value.operationId === request.operationId)
      const pack = impact.orientations?.find((value) => value.kind === "own-pack" && value.nativeId === "src" && value.revisionSide === "base")
      expect(pack).toMatchObject({ status: "verified",
        version: readDigest({ bytes: Buffer.from(projected.skills[0]!.content, "utf8").toString("hex") }) })
      expect(original).toMatchObject({ originalManifestId: snapshot.readManifest.manifestId,
        preparedDigest: prepared.preview.preparedDigest, receipt: delivered.receipt,
        sourceRefs: [{ kind: "pack", id: "src", version: pack?.version }] })
      expect(impact.inclusions.some((value) => value.layer === "context" && value.subjectRef === session.id &&
        value.revisionSide === "base" && value.originRef === "src/a.ts" && value.witness.kind === "delivery" &&
        value.witness.deliveryRef === original?.id && value.witness.sourceVersion === pack?.version &&
        value.coverageRef === impact.layerReads?.context.id)).toBe(true)
      expect(impact.hostManifest?.host?.operationArtifacts).toHaveLength(1)
      expect(impact.hostManifest?.host?.preparationArtifacts).toHaveLength(1)
      expect(history.enumeration).toBe("complete")
      expect(attachImpactHistory({ ...native, executionId: "historical-delivery-rerun" }, binding, history).resultId).toBe(impact.resultId)
      expect(yield* db.select().from(SessionInputTable).all()).toEqual(rows)
      expect(yield* db.select().from(SessionTable).all()).toHaveLength(1)
    }))
  }).pipe(Effect.provide(LayerNode.compile(AppProcess.node)), Effect.scoped))
})
