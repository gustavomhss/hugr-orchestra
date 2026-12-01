import { expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { readDigest } from "@orchestra/atlas-boundary/surface"
import { AtlasHost } from "../src/atlas-host"
import { hostStore } from "../src/atlas-host-store"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { LayerNode } from "../src/effect/layer-node"
import { Database } from "../src/database/database"
import { EventV2 } from "../src/event"
import { Global } from "../src/global"
import { ProjectV2 } from "../src/project"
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
