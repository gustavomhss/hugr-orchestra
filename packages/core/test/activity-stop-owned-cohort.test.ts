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
  let observing: number | undefined
  const control = async (pid: number, current: readonly string[]) => {
    if (observing !== undefined && observing !== pid) throw new Error("Overlapping native observations")
    if (observing === pid) observing = undefined
    else observing = pid
    await Promise.resolve()
    return [...current]
  }
  const child = {
    pid: 101,
    treeId: "isolated:fixture-leaf",
    async controlMembers() {
      if (!members.length) throw new Error("The supervisor has removed the exited tree")
      return control(101, members)
    },
    async processes() { return members.length ? [{ pid: 101, parentPid: null, name: "fixture-worker" }] : [] },
    async observeProcesses() {
      if (observing !== 101) throw new Error("Observation lacks control membership")
      return members.length ? [{ pid: 101, parentPid: null, name: "fixture-worker" }] : []
    },
    async stopSelectedBatch(targets: readonly { readonly child: Child; readonly member: string }[]) {
      dispatched.push([...targets])
      members = []
      return targets.map(() => "exited" as const)
    },
  } as unknown as Child
  const keptChild = {
    pid: 202,
    treeId: "isolated:fixture-kept-leaf",
    async controlMembers() { return control(202, keptMembers) },
    async processes() { return [{ pid: 202, parentPid: null, name: "unmatched-worker" }] },
    async observeProcesses() {
      if (observing !== 202) throw new Error("Observation lacks control membership")
      return [{ pid: 202, parentPid: null, name: "unmatched-worker" }]
    },
    async stopSelectedBatch() { return ["unknown" as const] },
  } as unknown as Child

  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const cohort = ActivityStopOwnedCohort.make(database, scope)
    const inFlight = cohort.beginSpawn()
    inFlight.spawned(child)
    expect(yield* Effect.promise(() => cohort.acquire(scope))).toBeUndefined()
    const keptFlight = cohort.beginSpawn()
    keptFlight.spawned(keptChild)
    yield* Effect.promise(() => Promise.all([
      inFlight.enroll(child, { recordID: "monitor-leaf", executable: "/fixture/worker", owner: "backend", pid: 101 }),
      keptFlight.enroll(keptChild, { recordID: "monitor-kept", executable: "/fixture/other", owner: "backend", pid: 202 }),
    ]))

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
    expect(yield* Effect.promise(() => cohort.unregister(child))).toBe(true)
    const next = yield* Effect.promise(() => service.preview({ ...scope, query: "unmatched-worker" }))
    expect(next?.selected.map((item) => item.recordID)).toEqual(["monitor-kept"])
    expect(next?.kept).toEqual([])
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
    async processes() { return members.length ? [{ pid: 102, parentPid: null, name: "worker" }] : [] },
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

test("aborting asynchronous enrollment releases its intake exactly once", async () => {
  await using directory = await tmpdir()
  const observed = Promise.withResolvers<readonly []>()
  const child = {
    pid: 103,
    treeId: "isolated:aborted-leaf",
    controlMembers: () => observed.promise,
    async observeProcesses() { return [] },
    async processes() { return [] },
  } as unknown as Child

  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const cohort = ActivityStopOwnedCohort.make(database, scope)
    const flight = cohort.beginSpawn()
    flight.spawned(child)
    const enrollment = flight.enroll(child, { recordID: "aborted-leaf", executable: "worker", owner: "backend", pid: 103 })
    const refused = enrollment.then(() => false, () => true)
    flight.abort()
    observed.resolve([])
    expect(yield* Effect.promise(() => refused)).toBe(true)
    expect(yield* Effect.promise(() => cohort.resolve(child))).toBe(true)
    yield* Effect.promise(() => cohort.close())
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "aborted-stop.sqlite"))), Effect.scoped))
})
