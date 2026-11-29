import { expect, test } from "bun:test"
import path from "node:path"
import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { ActivityStopOwnedCohort } from "../src/activity-stop-owned-cohort"
import type { Child } from "../src/omni"
import { ActivityStopQueryComposition } from "../src/activity-stop-query-composition"
import { tmpdir } from "./fixture/tmpdir"

const scope = { ownerID: "trusted-owner", instanceID: "private-sidecar" }

test("host-enrolled leaves reach one reserved native batch through the complete query plan", async () => {
  await using directory = await tmpdir()
  const databasePath = path.join(directory.path, "owned-stop.sqlite")
  let members = ["101:9001"]
  const keptMembers = ["202:9002"]
  const dispatched: { child: Child; member: string }[][] = []
  const child = {
    pid: 101,
    treeId: "isolated:fixture-leaf",
    async controlMembers() { return [...members] },
    async observeProcesses() { return members.length ? [{ pid: 101, parentPid: null, name: "fixture-worker" }] : [] },
    async stopSelectedBatch(targets: readonly { readonly child: Child; readonly member: string }[]) {
      dispatched.push([...targets])
      members = []
      return targets.map(() => "exited" as const)
    },
  } as unknown as Child
  const keptChild = {
    pid: 202,
    treeId: "isolated:fixture-kept-leaf",
    async controlMembers() { return [...keptMembers] },
    async observeProcesses() { return [{ pid: 202, parentPid: null, name: "unmatched-worker" }] },
    async stopSelectedBatch() { return ["unknown" as const] },
  } as unknown as Child

  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const cohort = ActivityStopOwnedCohort.make(database, scope)
    const inFlight = cohort.beginSpawn()
    inFlight.spawned(child)
    expect(yield* Effect.promise(() => cohort.acquire(scope))).toBeUndefined()
    yield* Effect.promise(() => inFlight.enroll(child, { recordID: "monitor-leaf", executable: "/fixture/worker",
      owner: "backend", pid: 101 }))
    const keptFlight = cohort.beginSpawn()
    keptFlight.spawned(keptChild)
    yield* Effect.promise(() => keptFlight.enroll(keptChild, { recordID: "monitor-kept", executable: "/fixture/other",
      owner: "backend", pid: 202 }))

    const service = ActivityStopQueryComposition.make(database, {
      source: { acquire: cohort.acquire, inventory: cohort.inventory },
      authorizeHuman: async ({ humanID, proof, preview }) => humanID === "operator" && proof === `approved:${preview.token}`,
      stopBatch: cohort.stopSelectedBatch,
    })
    const preview = yield* Effect.promise(() => service.preview({ ...scope, query: "fixture-worker" }))
    expect(preview?.selected.map((item) => item.members)).toEqual([["101:9001"]])
    expect(preview?.kept.map((item) => [item.recordID, item.members, item.reason])).toEqual([
      ["monitor-kept", ["202:9002"], "filter-miss"],
    ])
    expect(yield* Effect.promise(() => service.confirm({ token: preview!.token, humanID: "operator",
      proof: `approved:${preview!.token}`, selected: preview!.selected, kept: preview!.kept }))).toBe("submitted")
    expect(dispatched).toHaveLength(1)
    expect(dispatched[0]?.map((target) => target.member)).toEqual(["101:9001"])
    expect(dispatched[0]?.[0]?.child).toBe(child)
    expect(dispatched[0]?.some((target) => target.child === keptChild)).toBe(false)
  }).pipe(Effect.provide(Database.layerFromPath(databasePath)), Effect.scoped))
})

test("failed enrollment poisons leases until the actual child is observed empty", async () => {
  await using directory = await tmpdir()
  const databasePath = path.join(directory.path, "poisoned-stop.sqlite")
  let members = ["102:9002"]
  const child = {
    pid: 102,
    treeId: "isolated:failed-leaf",
    async controlMembers() { return [...members] },
    async observeProcesses() { return [{ pid: 999, parentPid: null, name: "different-process" }] },
    async stopSelectedBatch() { return ["unknown" as const] },
  } as unknown as Child

  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const cohort = ActivityStopOwnedCohort.make(database, scope)
    const inFlight = cohort.beginSpawn()
    inFlight.spawned(child)
    expect(yield* Effect.promise(() => inFlight.enroll(child, { recordID: "bad-leaf", executable: "worker", owner: "backend", pid: 102 })
      .then(() => false, () => true))).toBe(true)
    expect(yield* Effect.promise(() => cohort.acquire(scope))).toBeUndefined()
    members = []
    expect(yield* Effect.promise(() => cohort.resolve(child))).toBe(true)
    expect(yield* Effect.promise(() => cohort.acquire(scope))).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(databasePath)), Effect.scoped))
})
