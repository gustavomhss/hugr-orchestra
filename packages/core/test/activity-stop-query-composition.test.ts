import { expect, test } from "bun:test"
import path from "node:path"
import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { ActivityActionLedger } from "../src/activity-action-ledger"
import { ActivityStopQueryComposition } from "../src/activity-stop-query-composition"
import { ActivityStopReservation } from "../src/activity-stop-reservation"
import { tmpdir } from "./fixture/tmpdir"

const scope = { ownerID: "owner", instanceID: "instance" }

test("human challenge reserves the complete batch before dispatch and survives service restart", async () => {
  await using directory = await tmpdir()
  const file = path.join(directory.path, "stop.sqlite")
  let dispatched = 0
  let generation = ""
  const makeSource = () => ({
    acquire: async () => ({ scope, complete: true as const, records: [{ recordID: "record", treeID: "tree", generation,
      state: "alive" as const, inspectionFailed: false, executable: "worker", owner: "backend", pid: 1, stoppedMembers: [] }],
      valid: async () => true, release: async () => {} }),
    inventory: async () => ({ recordID: "record", treeID: "tree", observedAt: 1, platform: "linux" as const,
      complete: true, proof: "stable-control-membership" as const,
      observations: [{ id: "1:2", pid: 1, parentPid: null, name: "worker" }] }),
  })
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const target = yield* actions.record({ targetID: "record", kind: "tree", label: "worker", owner: "backend", identity: "tree",
      members: ["1:2"], dirty: null, eligible: ["stop-query"] })
    generation = target.generation
    const service = ActivityStopQueryComposition.make(database, {
      source: makeSource(),
      authorizeHuman: async ({ humanID, proof, preview }) => humanID === "human" && proof === `affirmed:${preview.token}`,
      stopBatch: async ({ scope: current, humanID, selected }) => {
        expect(await ActivityStopReservation.make(database).reserve({ scope: current, humanID, targets: selected })).toBeUndefined()
        dispatched++
      },
    })
    const preview = yield* Effect.promise(() => service.preview({ ...scope, query: "worker" }))
    expect(preview).toBeDefined()
    const confirmation = { token: preview!.token, humanID: "human", proof: `affirmed:${preview!.token}`,
      selected: preview!.selected, kept: preview!.kept }
    expect(yield* Effect.promise(() => service.confirm({ ...confirmation, proof: "wrong" }))).toBe("refused")
    const approved = yield* Effect.promise(() => service.preview({ ...scope, query: "worker" }))
    expect(yield* Effect.promise(() => service.confirm({ token: approved!.token, humanID: "human", proof: `affirmed:${approved!.token}`,
      selected: approved!.selected, kept: approved!.kept }))).toBe("submitted")
    expect(dispatched).toBe(1)
  }).pipe(Effect.provide(Database.layerFromPath(file)), Effect.scoped))
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const service = ActivityStopQueryComposition.make(database, { source: makeSource(),
      authorizeHuman: async ({ proof, preview }) => proof === `affirmed:${preview.token}`,
      stopBatch: async () => { dispatched++ } })
    const preview = yield* Effect.promise(() => service.preview({ ...scope, query: "worker" }))
    expect(preview).toBeDefined()
    expect(yield* Effect.promise(() => service.confirm({ token: preview!.token, humanID: "human", proof: `affirmed:${preview!.token}`,
      selected: preview!.selected, kept: preview!.kept }))).toBe("refused")
    expect(dispatched).toBe(1)
  }).pipe(Effect.provide(Database.layerFromPath(file)), Effect.scoped))
})
