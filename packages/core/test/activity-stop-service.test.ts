import { expect, test } from "bun:test"
import path from "node:path"
import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { ActivityStopService } from "../src/activity-stop-service"
import { ActivityActionLedger } from "../src/activity-action-ledger"
import { ActivitySuspensionLedger } from "../src/activity-suspension-ledger"
import { ActivityFreezeService } from "../src/activity-freeze-service"
import { tmpdir } from "./fixture/tmpdir"

const recordID = "11111111-1111-1111-1111-111111111111"

test("refuses changed membership and replay, and fences parallel and uncertain dispatch", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const state = { members: ["1:1", "2:2"], calls: 0, release: undefined as (() => void) | undefined }
    const service = ActivityStopService.make(database, { observe: async () => ({
      identity: "native-tree", label: "worker", owner: "server", members: [...state.members],
      stop: async (members) => {
        state.calls++
        await new Promise<void>((resolve) => { state.release = resolve })
        return members.map(() => "unknown" as const)
      },
    }) })
    const stale = yield* service.preview({ recordID })
    expect(stale).toBeDefined()
    state.members.push("3:3")
    expect(yield* service.confirm({ previewID: stale!.previewID })).toBeUndefined()
    expect(yield* service.confirm({ previewID: stale!.previewID })).toBeUndefined()
    const first = yield* service.preview({ recordID })
    const second = yield* service.preview({ recordID })
    const pending = Effect.runPromise(service.confirm({ previewID: first!.previewID }))
    yield* Effect.promise(async () => {
      while (!state.release) await new Promise((resolve) => setTimeout(resolve, 1))
    })
    expect(yield* service.confirm({ previewID: second!.previewID })).toBeUndefined()
    state.release?.()
    expect((yield* Effect.promise(() => pending))?.outcomes.every((outcome) => outcome.state === "unknown")).toBe(true)
    state.members.push("4:4")
    const retry = yield* service.preview({ recordID })
    expect(yield* service.confirm({ previewID: retry!.previewID })).toBeUndefined()
    expect(state.calls).toBe(1)
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("confirms the same full membership when native enumeration reorders it", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const members = ["1:1", "2:2"]
    const service = ActivityStopService.make(database, { observe: async () => ({
      identity: "native-tree", label: "worker", owner: "server", members: [...members],
      stop: async (selected) => selected.map(() => "exited" as const),
    }) })
    const preview = yield* service.preview({ recordID })
    expect(preview?.members).toEqual(["1:1", "2:2"])
    members.reverse()
    expect((yield* service.confirm({ previewID: preview!.previewID }))?.outcomes).toEqual([
      { member: "1:1", state: "exited" }, { member: "2:2", state: "exited" },
    ])
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("refuses when the registered owner is unavailable", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const service = ActivityStopService.make(database, { observe: async () => undefined })
    expect(yield* service.preview({ recordID })).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("keeps a durable partial suspension fenced from stop", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const marks = ActivitySuspensionLedger.make(database, "suspension-owner")
    const target = yield* actions.record({ targetID: recordID, kind: "tree", label: "worker", owner: "server",
      identity: "native-tree", members: ["1:1", "2:2"], dirty: null, eligible: ["suspend", "resume"] })
    const scope = { treeID: recordID, generation: target.generation }
    const attempt = yield* marks.beginSuspend({ scope, members: target.members })
    const mark = yield* marks.settle({ scope, markID: attempt!.markID, attemptID: attempt!.pending!.id,
      outcomes: [{ memberID: "1:1", effect: "changed" }, { memberID: "2:2", effect: "unchanged" }] })
    expect(mark).toMatchObject({ phase: "partial", suspended: ["1:1"], uncertain: [] })
    const calls: string[][] = []
    const service = ActivityStopService.make(database, { observe: async () => ({
      identity: "native-tree", label: "worker", owner: "server", members: ["1:1", "2:2"],
      stop: async (members) => { calls.push([...members]); return members.map(() => "exited" as const) },
    }) })
    expect(yield* service.preview({ recordID })).toBeUndefined()
    expect(yield* marks.read(recordID)).toEqual(mark)
    expect(calls).toEqual([])
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("serializes stop and freeze confirmations across service instances", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const state = { stopReads: 0, stopCalls: 0, release: undefined as (() => void) | undefined }
    const stop = ActivityStopService.make(database, { observe: async () => {
      state.stopReads++
      return { identity: "native-tree", label: "worker", owner: "server", members: ["1:1"],
        stop: async (members) => { state.stopCalls++; return members.map(() => "exited" as const) } }
    } })
    const freeze = ActivityFreezeService.make(database, { observe: async () => ({
      identity: "native-tree", label: "worker", owner: "server", member: "1:1",
      apply: async () => {
        await new Promise<void>((resolve) => { state.release = resolve })
        return "refused" as const
      },
    }) })
    const stopPreview = yield* stop.preview({ recordID })
    const freezePreview = yield* freeze.preview({ recordID, action: "suspend" })
    const pending = Effect.runPromise(freeze.confirm({ previewID: freezePreview!.previewID }))
    yield* Effect.promise(async () => {
      while (!state.release) await new Promise((resolve) => setTimeout(resolve, 1))
    })
    const reads = state.stopReads
    expect(yield* stop.confirm({ previewID: stopPreview!.previewID })).toBeUndefined()
    expect(state.stopReads).toBe(reads)
    expect(state.stopCalls).toBe(0)
    state.release?.()
    expect((yield* Effect.promise(() => pending))?.phase).toBe("refused")
    const next = yield* stop.preview({ recordID })
    expect((yield* stop.confirm({ previewID: next!.previewID }))?.outcomes).toEqual([{ member: "1:1", state: "exited" }])
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("selects a partial stop only with explicit complete selective capability and revalidates under the fence", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const marks = ActivitySuspensionLedger.make(database, "partial-owner")
    const target = yield* actions.record({ targetID: recordID, kind: "tree", label: "worker", owner: "server",
      identity: "native-tree", members: ["1:1", "2:2", "3:3"], dirty: null, eligible: ["suspend", "resume", "stop-tree"] })
    const scope = { treeID: recordID, generation: target.generation }
    const attempt = yield* marks.beginSuspend({ scope, members: target.members })
    yield* marks.settle({ scope, markID: attempt!.markID, attemptID: attempt!.pending!.id,
      outcomes: [{ memberID: "1:1", effect: "changed" }, { memberID: "2:2", effect: "unchanged" },
        { memberID: "3:3", effect: "unchanged" }] })
    const state = { members: ["1:1", "2:2", "3:3"], calls: [] as string[][] }
    const observe = async () => ({ identity: "native-tree", label: "worker", owner: "server", members: [...state.members],
      stop: async (members: readonly string[]) => { state.calls.push([...members]); return members.map(() => "exited" as const) } })
    const service = ActivityStopService.make(database, { observe, partial: async () => ({ ...await observe(), complete: true, selective: true }) })
    const stale = yield* service.preview({ recordID })
    expect(stale?.members).toEqual(["2:2", "3:3"])
    state.members.push("4:4")
    expect(yield* service.confirm({ previewID: stale!.previewID })).toBeUndefined()
    expect(state.calls).toEqual([])
    state.members.pop()
    const approved = yield* service.preview({ recordID })
    expect(approved?.members).toEqual(["2:2", "3:3"])
    state.members.reverse()
    expect((yield* service.confirm({ previewID: approved!.previewID }))?.outcomes).toEqual([
      { member: "2:2", state: "exited" }, { member: "3:3", state: "exited" },
    ])
    expect(state.calls).toEqual([["2:2", "3:3"]])
    const changed = yield* service.preview({ recordID })
    const resumed = yield* marks.beginResume({ scope, markID: attempt!.markID, members: ["1:1"] })
    expect(resumed).toBeDefined()
    expect(yield* service.confirm({ previewID: changed!.previewID })).toBeUndefined()
    expect(state.calls).toHaveLength(1)
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("partial stop refuses a mark whose generation never authorized stop", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const marks = ActivitySuspensionLedger.make(database, "partial-owner")
    const target = yield* actions.record({ targetID: recordID, kind: "tree", label: "worker", owner: "server",
      identity: "native-tree", members: ["1:1", "2:2"], dirty: null, eligible: ["suspend", "resume"] })
    const scope = { treeID: recordID, generation: target.generation }
    const attempt = yield* marks.beginSuspend({ scope, members: target.members })
    yield* marks.settle({ scope, markID: attempt!.markID, attemptID: attempt!.pending!.id,
      outcomes: [{ memberID: "1:1", effect: "changed" }, { memberID: "2:2", effect: "unchanged" }] })
    const observe = async () => ({ identity: "native-tree", label: "worker", owner: "server", members: ["1:1", "2:2"],
      stop: async (members: readonly string[]) => members.map(() => "exited" as const) })
    const service = ActivityStopService.make(database, { observe, partial: async () => ({ ...await observe(), complete: true, selective: true }) })
    expect(yield* service.preview({ recordID })).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("keeps an unknown member fenced after a disjoint successful stop", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const state = { member: "1:1", calls: [] as string[] }
    const service = ActivityStopService.make(database, { observe: async () => ({ identity: "native-tree", label: "worker", owner: "server",
      members: [state.member], stop: async (members) => { state.calls.push(members[0]); return [members[0] === "1:1" ? "unknown" as const : "exited" as const] } }) })
    const first = yield* service.preview({ recordID })
    expect((yield* service.confirm({ previewID: first!.previewID }))?.outcomes[0].state).toBe("unknown")
    state.member = "2:2"
    const second = yield* service.preview({ recordID })
    expect((yield* service.confirm({ previewID: second!.previewID }))?.outcomes[0].state).toBe("exited")
    state.member = "1:1"
    const retry = yield* service.preview({ recordID })
    expect(yield* service.confirm({ previewID: retry!.previewID })).toBeUndefined()
    expect(state.calls).toEqual(["1:1", "2:2"])
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})
