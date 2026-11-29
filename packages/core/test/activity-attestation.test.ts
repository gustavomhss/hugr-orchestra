import { expect, test } from "bun:test"
import nodePath from "node:path"
import { Effect, Option } from "effect"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { Database } from "@orchestra/core/database/database"
import { ActivityActionLedger } from "../src/activity-action-ledger"
import { ActivityAttestationLedger } from "../src/activity-attestation-ledger"
import { tmpdir } from "./fixture/tmpdir"

const observation = (targetID: string, overrides: Partial<ActivityActionLedger.Observation> = {}) => ({
  targetID,
  kind: "object" as const,
  label: targetID,
  owner: "project:demo",
  identity: `object:${targetID}`,
  members: [targetID],
  dirty: false,
  eligible: ["attest", "accept-cost"] as const,
  ...overrides,
})

const landed = (targetID: string, generation: string) => ({
  kind: "landed-commits" as const,
  target: { targetID, generation },
  objectIdentity: `object:${targetID}`,
  directory: targetID,
  commitSHAs: [ActivityAttestation.CommitSHA.make("a".repeat(40))],
  phrase: ActivityAttestation.landedPhrase([ActivityAttestation.CommitSHA.make("a".repeat(40))], targetID),
})

const regenerable = (targetID: string, generation: string) => ({
  kind: "regenerates-directory" as const,
  target: { targetID, generation },
  objectIdentity: `object:${targetID}`,
  directory: "packages/cache/generated",
  phrase: "I confirm this named directory can be regenerated." as const,
})

const cost = (targetID: string, generation: string) => ({
  kind: "accept-cost" as const,
  target: { targetID, generation },
  objectIdentity: `object:${targetID}`,
  cost: "The local snapshot has no landed commit and will be lost.",
  phrase: ActivityAttestation.costPhrase("The local snapshot has no landed commit and will be lost."),
})

const authorization = { signed: "native-signature" }
const authorizationEnvelope = authorization
const claims = (kind: string) => ({
  actorID: "human:owner",
  actorKind: "human" as const,
  approvalID: `approval-${kind}`,
  approvedAt: 1_795_900_000_000,
  authorizationDigest: "f".repeat(64),
})

const withLedger = <A, E>(
  filename: string,
  run: (ledger: {
    readonly actions: Effect.Success<typeof ActivityActionLedger.make>
    readonly attestations: ActivityAttestationLedger.Interface
  }) => Effect.Effect<A, E>,
  allowed = true,
  approved = true,
  liveOverrides: Partial<ActivityAttestationLedger.LiveProof> = {},
) =>
  Effect.gen(function* () {
    const ledger = yield* ActivityActionLedger.make
    const database = yield* Database.Service
    const attestations = ActivityAttestationLedger.make(database, {
      verifyApproval: ({ request, authorization, target }) => Effect.succeed(
        approved && authorization === authorizationEnvelope && request.target.targetID === target.targetID
          ? claims(request.kind)
          : undefined,
      ),
      verifyCurrent: ({ request, target }) => Effect.succeed(allowed ? {
        objectIdentity: target.identity ?? "",
        active: false,
        foreign: false,
        trackedDirty: false,
        cache: false,
        uniqueCopy: false,
        snapshotState: request.kind === "accept-cost" ? "no-commit"
          : request.kind === "landed-commits" ? "has-commits" : "unknown",
        ...(request.kind === "landed-commits" ? {
          directory: { path: request.directory, kind: "directory" as const },
          copyProof: { identity: "copy:one", objectIdentity: target.identity ?? "", directory: request.directory, multiplicity: "multiple" as const },
        } : {}),
        ...(request.kind === "regenerates-directory" ? {
          directory: { path: request.directory, kind: request.directory.endsWith(".txt") ? "file" as const : "directory" as const },
        } : {}),
        ...liveOverrides,
      } : undefined),
    })
    return yield* run({ actions: ledger, attestations })
  }).pipe(Effect.provide(Database.layerFromPath(filename)), Effect.scoped)

test("persists three non-substitutable receipt kinds scoped to one exact object and generation", async () => {
  await using directory = await tmpdir()
  const filename = nodePath.join(directory.path, "activity.sqlite")
  await Effect.runPromise(withLedger(filename, ({ actions, attestations }) => Effect.gen(function* () {
    const target = yield* actions.record(observation("object-a"))
    const receipts = yield* Effect.all([
      attestations.record(landed(target.targetID, target.generation), authorization),
      attestations.record(regenerable(target.targetID, target.generation), authorization),
      attestations.record(cost(target.targetID, target.generation), authorization),
    ])
    expect(receipts.map((receipt) => receipt?.kind)).toEqual([
      "landed-commits", "regenerates-directory", "accept-cost",
    ])
    expect(receipts.map((receipt) => receipt?.target)).toEqual([
      { targetID: "object-a", generation: target.generation },
      { targetID: "object-a", generation: target.generation },
      { targetID: "object-a", generation: target.generation },
    ])
    expect(receipts[0]).toMatchObject({ commitSHAs: ["a".repeat(40)], actorID: "human:owner" })
    expect(receipts[1]).toMatchObject({ directory: "packages/cache/generated" })
    expect(receipts[2]).toMatchObject({ cost: cost("object-a", target.generation).cost })
    expect(yield* attestations.list("object-a")).toHaveLength(3)
  })))
  expect(await Effect.runPromise(withLedger(filename, ({ attestations }) => attestations.list("object-a")))).toHaveLength(3)
})

test("refuses stale bindings, wrong phrases, empty or duplicate commits, files, and cost substitutions", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(withLedger(nodePath.join(directory.path, "activity.sqlite"), ({ actions, attestations }) => Effect.gen(function* () {
    const target = yield* actions.record(observation("object-a"))
    expect(yield* attestations.record(landed("object-a", "99"), authorization)).toBeUndefined()
    expect(yield* attestations.record({ ...landed("object-a", target.generation), phrase: "anything" } as unknown as ActivityAttestation.Request, authorization)).toBeUndefined()
    expect(yield* attestations.record({ ...landed("object-a", target.generation), directory: "packages/other" }, authorization)).toBeUndefined()
    expect(yield* attestations.record({ ...landed("object-a", target.generation), commitSHAs: [] } as unknown as ActivityAttestation.Request, authorization)).toBeUndefined()
    expect(yield* attestations.record({ ...landed("object-a", target.generation), commitSHAs: ["a".repeat(40), "a".repeat(40)] } as unknown as ActivityAttestation.Request, authorization)).toBeUndefined()
    expect(yield* attestations.record({ ...regenerable("object-a", target.generation), directory: "packages/cache/file.txt" }, authorization)).toBeUndefined()
    expect(yield* attestations.record({ ...cost("object-a", target.generation), phrase: regenerable("object-a", target.generation).phrase } as ActivityAttestation.Request, authorization)).toBeUndefined()
    expect(yield* attestations.record(cost("object-a", target.generation), { signed: "bad-signature" })).toBeUndefined()
    expect(yield* attestations.list("object-a")).toHaveLength(0)
  })))
})

test("does not transfer receipts to a neighbor or permit stale generations", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(withLedger(nodePath.join(directory.path, "activity.sqlite"), ({ actions, attestations }) => Effect.gen(function* () {
    const first = yield* actions.record(observation("object-a"))
    const neighbor = yield* actions.record(observation("object-b"))
    expect(yield* attestations.record({
      ...landed(first.targetID, first.generation),
      target: { targetID: neighbor.targetID, generation: neighbor.generation },
    }, authorization)).toBeUndefined()
    expect(yield* attestations.record(cost(first.targetID, first.generation), authorization)).toBeDefined()
    const changed = yield* actions.record(observation(first.targetID, { dirty: true }))
    expect(changed.generation).not.toBe(first.generation)
    expect(yield* attestations.record(regenerable(first.targetID, first.generation), authorization)).toBeUndefined()
    expect(yield* attestations.list(first.targetID)).toHaveLength(0)
    expect(yield* attestations.list(neighbor.targetID)).toHaveLength(0)
  })))
})

test("requires server-side signed-human and live-scope verifiers; absent or refused checks never create a receipt", async () => {
  await using directory = await tmpdir()
  const filename = nodePath.join(directory.path, "activity.sqlite")
  await Effect.runPromise(withLedger(filename, ({ actions, attestations }) => Effect.gen(function* () {
    const target = yield* actions.record(observation("object-a"))
    expect(yield* attestations.record(cost(target.targetID, target.generation), authorization)).toBeUndefined()
  }), false))
  await Effect.runPromise(withLedger(filename, ({ actions, attestations }) => Effect.gen(function* () {
    const target = yield* actions.record(observation("object-b"))
    expect(yield* attestations.record(cost(target.targetID, target.generation), authorization)).toBeUndefined()
  }), true, false))
  expect(Option.isNone(ActivityAttestation.decodeReceipt({
    ...landed("object-c", "1"),
    ...claims("landed-commits"),
    actorKind: "agent",
    receiptID: "receipt-agent",
  }))).toBe(true)
})

test("rejects active, foreign, tracked-dirty, cache, unique-copy and unknown-cost scopes", async () => {
  await using directory = await tmpdir()
  for (const [targetID, live] of [
    ["active", { active: true }],
    ["foreign", { foreign: true }],
    ["tracked-dirty", { trackedDirty: true }],
  ] as const) {
    const receipt = await Effect.runPromise(withLedger(nodePath.join(directory.path, `${targetID}.sqlite`), ({ actions, attestations }) => Effect.gen(function* () {
      const target = yield* actions.record(observation(targetID))
      return yield* attestations.record(landed(targetID, target.generation), authorization)
    }), true, true, live))
    expect(receipt).toBeUndefined()
  }
  for (const [targetID, live] of [
    ["cache", { cache: true }],
    ["unique-copy", { uniqueCopy: true }],
    ["landed-cost", { snapshotState: "has-commits" as const }],
    ["unknown-cost", { snapshotState: "unknown" as const }],
  ] as const) {
    const receipt = await Effect.runPromise(withLedger(nodePath.join(directory.path, `${targetID}.sqlite`), ({ actions, attestations }) => Effect.gen(function* () {
      const target = yield* actions.record(observation(targetID))
      return yield* attestations.record(cost(targetID, target.generation), authorization)
    }), true, true, live))
    expect(receipt).toBeUndefined()
  }
})

test("landed commit attestation accepts a witnessed unique copy only with its exact human approval", async () => {
  await using directory = await tmpdir()
  const receipt = await Effect.runPromise(withLedger(nodePath.join(directory.path, "unique-copy.sqlite"), ({ actions, attestations }) => Effect.gen(function* () {
    const target = yield* actions.record(observation("object-unique"))
    return yield* attestations.record(landed("object-unique", target.generation), authorization)
  }), true, true, {
    uniqueCopy: true,
    copyProof: { identity: "copy:unique", objectIdentity: "object:object-unique", directory: "object-unique", multiplicity: "unique" },
  }))
  expect(receipt?.kind).toBe("landed-commits")
  expect(receipt?.phrase).toBe(ActivityAttestation.landedPhrase([ActivityAttestation.CommitSHA.make("a".repeat(40))], "object-unique"))
})
