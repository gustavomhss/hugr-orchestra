import { expect, test } from "bun:test"
import nodePath from "node:path"
import { Effect, Option } from "effect"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { Database } from "@orchestra/core/database/database"
import { ActivityActionLedger } from "../src/activity-action-ledger"
import { ActivityLandedEvidence } from "../src/activity-landed-evidence"
import { tmpdir } from "./fixture/tmpdir"

const commitSHAs = [ActivityAttestation.CommitSHA.make("a".repeat(40)), ActivityAttestation.CommitSHA.make("b".repeat(64))]
const directory = "packages/snapshot"
const target: ActivityActionLedger.Target = {
  targetID: "session:one", kind: "object", label: directory, owner: "project:one", identity: "object:one",
  generation: "3", members: ["session:one"], dirty: false, eligible: ["attest"],
}
const request: ActivityAttestation.LandedCommits = {
  kind: "landed-commits", target: { targetID: target.targetID, generation: target.generation },
  objectIdentity: target.identity!, directory, commitSHAs,
  phrase: ActivityAttestation.landedPhrase(commitSHAs, directory),
}

const observation = (overrides: Partial<ActivityLandedEvidence.Observation> = {}): ActivityLandedEvidence.Observation => ({
  target,
  objectIdentity: "object:one",
  directory: { path: directory, kind: "directory" },
  copyProof: { identity: "copy:one", objectIdentity: "object:one", directory, multiplicity: "multiple" },
  active: false,
  foreign: false,
  trackedDirty: false,
  cache: false,
  commitObjects: commitSHAs.map((sha) => ({ sha, type: "commit", objectIdentity: "object:one", directory })),
  isCurrent: () => Effect.succeed(true),
  ...overrides,
})

const source = (current: ActivityLandedEvidence.Observation) => ({
  observe: () => Effect.succeed(current),
})

const actions = (registered?: ActivityActionLedger.Target): Effect.Success<typeof ActivityActionLedger.make> => ({
  record: () => Effect.succeed(registered ?? target),
  capture: (_action, bindings) => Effect.succeed(
    registered && bindings.length === 1 && bindings[0]?.targetID === registered.targetID &&
      bindings[0]?.generation === registered.generation
      ? [structuredClone(registered)]
      : undefined,
  ),
})

test("landed evidence stays unavailable until a trusted source is injected", async () => {
  expect(await Effect.runPromise(ActivityLandedEvidence.make().readCurrent(request))).toBeUndefined()
  expect(await Effect.runPromise(ActivityLandedEvidence.make({ actions: actions(), source: source(observation()) }).readCurrent(request))).toBeUndefined()
})

test("landed evidence binds the current target, directory, identity, and each named commit object", async () => {
  const proof = await Effect.runPromise(ActivityLandedEvidence.make({ actions: actions(target), source: source(observation()) }).readCurrent(request))
  expect(proof).toMatchObject({
    target: { targetID: "session:one", generation: "3", identity: "object:one" },
    proof: {
      objectIdentity: "object:one", snapshotState: "has-commits", cache: false, uniqueCopy: false,
      directory: { path: "packages/snapshot", kind: "directory" },
    },
  })
})

test("landed evidence refuses a file, unique copy, or missing named commit", async () => {
  await Promise.all([
    observation({ directory: { path: directory, kind: "file" } }),
    observation({ commitObjects: [] }),
    observation({ directory: { path: "packages/other", kind: "directory" } }),
    observation({ copyProof: { identity: "copy:one", objectIdentity: "object:other", directory, multiplicity: "multiple" } }),
  ].map(async (current) => expect(await Effect.runPromise(ActivityLandedEvidence.make({ actions: actions(target), source: source(current) }).readCurrent(request))).toBeUndefined()))
})

test("a Snapshot tree object cannot stand in for the explicitly named commit object", async () => {
  const treeOnly = {
    ...observation(),
    commitObjects: commitSHAs.map((sha) => ({ sha, type: "tree", objectIdentity: "object:one", directory })),
  } as unknown as ActivityLandedEvidence.Observation
  expect(await Effect.runPromise(ActivityLandedEvidence.make({ actions: actions(target), source: source(treeOnly) }).readCurrent(request))).toBeUndefined()
})

test("an exact current copy witness may identify a unique copy for the human attestation", async () => {
  const proof = await Effect.runPromise(ActivityLandedEvidence.make({ actions: actions(target), source: source(observation({
    copyProof: { identity: "copy:unique", objectIdentity: "object:one", directory, multiplicity: "unique" },
  })) }).readCurrent(request))
  expect(proof?.proof.uniqueCopy).toBe(true)
  expect(proof?.proof.copyProof).toMatchObject({ identity: "copy:unique", objectIdentity: "object:one", directory, multiplicity: "unique" })
})

test("landed evidence refuses stale, foreign, active, or dirty object bindings", async () => {
  await Promise.all([
    observation({ isCurrent: () => Effect.succeed(false) }),
    observation({ active: true }),
    observation({ foreign: true }),
    observation({ trackedDirty: true }),
    observation({ target: { ...target, generation: "4" } }),
    observation({ target: { ...target, dirty: true } }),
    observation({ target: { ...target, label: "packages/other" } }),
  ].map(async (current) => expect(await Effect.runPromise(ActivityLandedEvidence.make({ actions: actions(target), source: source(current) }).readCurrent(request))).toBeUndefined()))
})

test("landed evidence requires its exact target and generation to be registered before reading live facts", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const ledger = yield* ActivityActionLedger.make
    const registered = yield* ledger.record({
      targetID: target.targetID,
      kind: target.kind,
      label: target.label,
      owner: target.owner,
      identity: target.identity,
      members: target.members,
      dirty: target.dirty,
      eligible: target.eligible,
    })
    const service = ActivityLandedEvidence.make({ actions: ledger, source: source(observation({ target: registered })) })
    const currentRequest = {
      ...request,
      target: { targetID: registered.targetID, generation: registered.generation },
    }
    expect(yield* service.readCurrent(currentRequest)).toBeDefined()
    expect(yield* service.readCurrent({ ...currentRequest, target: { ...currentRequest.target, generation: "2" } })).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(nodePath.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("landed request statement names every commit and its directory", () => {
  expect(Option.isSome(ActivityAttestation.decodeRequest(request))).toBe(true)
  expect(Option.isNone(ActivityAttestation.decodeRequest({ ...request, phrase: "I confirm the commits landed." }))).toBe(true)
})
