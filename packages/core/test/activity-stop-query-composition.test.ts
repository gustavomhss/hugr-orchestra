import { expect, test } from "bun:test"
import path from "node:path"
import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { ActivityActionLedger } from "../src/activity-action-ledger"
import type { ActivityStopQueryAuthority } from "../src/activity-stop-query-authority"
import { ActivityStopQueryComposition } from "../src/activity-stop-query-composition"
import { ActivityStopQueryHuman } from "../src/activity-stop-query-human"
import { ActivityStopReservation } from "../src/activity-stop-reservation"
import { tmpdir } from "./fixture/tmpdir"

test("signed human challenge reserves the complete batch before dispatch and survives service restart", async () => {
  await using directory = await tmpdir()
  const file = path.join(directory.path, "stop.sqlite")
  const sidecarSessionID = crypto.randomUUID()
  const scope = { ownerID: "owner", instanceID: sidecarSessionID }
  const secret = crypto.getRandomValues(new Uint8Array(32))
  const humanID = "human"
  const signer = await ActivityPrivateChannel.signer(secret)
  const authorizeHuman = ActivityStopQueryHuman.make({ secret, humanID, sidecarSessionID })
  const signed = async (preview: ActivityStopQueryAuthority.Preview) => {
    const version = "orchestra.activity.stop-query-human.v1"
    const nonce = ActivityPrivateChannel.nonce()
    const body = JSON.stringify({ version, sidecarSessionID, decision: "affirmative", humanID, preview })
    return { token: preview.token, humanID, selected: preview.selected, kept: preview.kept,
      proof: { version, sidecarSessionID, nonce, body,
        mac: await signer.signArm("arm-request", ActivityPrivateChannel.stopQueryHumanPath, nonce, body) } }
  }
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
      authorizeHuman,
      stopBatch: async ({ scope: current, humanID, targets }) => {
        expect(await ActivityStopReservation.make(database).reserve({ scope: current, humanID, targets })).toBeUndefined()
        dispatched++
      },
    })
    const preview = yield* Effect.promise(() => service.preview({ ...scope, query: "worker" }))
    expect(preview).toBeDefined()
    const confirmation = yield* Effect.promise(() => signed(preview!))
    expect(yield* Effect.promise(() => service.confirm({ ...confirmation, proof: { ...confirmation.proof,
      body: confirmation.proof.body + " " } }))).toBe("refused")
    expect(dispatched).toBe(0)
    const approved = yield* Effect.promise(() => service.preview({ ...scope, query: "worker" }))
    const valid = yield* Effect.promise(() => signed(approved!))
    expect(yield* Effect.promise(() => service.confirm(valid))).toBe("submitted")
    expect(yield* Effect.promise(() => service.confirm(valid))).toBe("refused")
    expect(dispatched).toBe(1)
  }).pipe(Effect.provide(Database.layerFromPath(file)), Effect.scoped))
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const service = ActivityStopQueryComposition.make(database, { source: makeSource(),
      authorizeHuman,
      stopBatch: async () => { dispatched++ } })
    const preview = yield* Effect.promise(() => service.preview({ ...scope, query: "worker" }))
    expect(preview).toBeDefined()
    const valid = yield* Effect.promise(() => signed(preview!))
    expect(yield* Effect.promise(() => service.confirm(valid))).toBe("refused")
    expect(dispatched).toBe(1)
  }).pipe(Effect.provide(Database.layerFromPath(file)), Effect.scoped))
})
