import { expect, test } from "bun:test"
import { Effect } from "effect"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import type { ActivityActionLedger } from "../src/activity-action-ledger"
import type { ActivityAttestationLedger } from "../src/activity-attestation-ledger"
import { ActivityAttestationPreview } from "../src/activity-attestation-preview"

const request = (targetID = "session:one", generation = "4"): ActivityAttestation.LandedCommits => ({
  kind: "landed-commits",
  target: { targetID, generation },
  objectIdentity: "git-object:abc",
  directory: "packages/demo",
  commitSHAs: [ActivityAttestation.CommitSHA.make("a".repeat(40))],
  phrase: ActivityAttestation.landedPhrase([ActivityAttestation.CommitSHA.make("a".repeat(40))], "packages/demo"),
})

const evidence = (): { target: ActivityActionLedger.Target; proof: ActivityAttestationLedger.LiveProof } => ({
  target: {
    targetID: "session:one", kind: "object", label: "packages/demo", owner: "session:owner",
    identity: "git-object:abc", generation: "4", members: ["session:one"], dirty: false, eligible: ["attest"],
  },
  proof: {
    objectIdentity: "git-object:abc", active: false, foreign: false, trackedDirty: false, cache: false,
    uniqueCopy: false, snapshotState: "has-commits", directory: { path: "packages/demo", kind: "directory" },
    copyProof: { identity: "copy:demo", objectIdentity: "git-object:abc", directory: "packages/demo", multiplicity: "multiple" },
  },
})

const approvalFor = (preview: ActivityAttestationPreview.Preview) => ({
  previewID: preview.previewID,
  kind: preview.kind,
  targetID: preview.target.targetID,
  generation: preview.target.generation,
  identity: preview.objectIdentity,
  statement: preview.statement,
})

function harness() {
  let now = 100
  let current = evidence()
  const saved: ActivityAttestation.Receipt[] = []
  const ledger: ActivityAttestationLedger.Interface = {
    record: (input, authorization) => {
      if (!authorization || typeof authorization !== "object") return Effect.succeed(undefined)
      const receipt = {
        ...input, receiptID: "receipt-one", actorID: "human:owner", actorKind: "human", approvalID: "approval-one",
        approvedAt: now, authorizationDigest: "f".repeat(64),
      } as ActivityAttestation.Receipt
      saved.push(receipt)
      return Effect.succeed(receipt)
    },
    list: () => Effect.succeed(saved),
  }
  const service = ActivityAttestationPreview.make(ledger, {
    now: () => now,
    readCurrent: () => Effect.succeed(structuredClone(current)),
    verifyApproval: ({ preview, authorization }) => Effect.succeed(
      JSON.stringify(authorization) === JSON.stringify(approvalFor(preview)),
    ),
  })
  return {
    service,
    saved,
    setNow: (value: number) => { now = value },
    setEvidence: (value: typeof current) => { current = value },
  }
}

test("R17 preview expires and cannot be approved after its deadline", async () => {
  const f = harness()
  const preview = await Effect.runPromise(f.service.preview(request()))
  expect(preview).toBeDefined()
  f.setNow(preview!.expiresAt)
  expect(await Effect.runPromise(f.service.approve(preview!.previewID, approvalFor(preview!)))).toBeUndefined()
})

test("R17 preview echoes the live generation while keeping the selected object and claim exact", async () => {
  const f = harness()
  const submitted = request("session:one", "3")
  f.setEvidence({
    ...evidence(),
    target: { ...evidence().target, generation: "5" },
  })
  const preview = await Effect.runPromise(f.service.preview(submitted))
  expect(preview).toMatchObject({
    target: { targetID: submitted.target.targetID, generation: "5" },
    request: { ...submitted, target: { targetID: submitted.target.targetID, generation: "5" } },
    objectIdentity: submitted.objectIdentity,
    statement: submitted.phrase,
  })
})

test("R17 approval is one-shot and rejects a wrong target or statement", async () => {
  const f = harness()
  const preview = await Effect.runPromise(f.service.preview(request()))
  expect(preview).toBeDefined()
  expect(await Effect.runPromise(f.service.approve(preview!.previewID, {
    ...approvalFor(preview!), targetID: "session:neighbor",
  }))).toBeUndefined()
  const secondPreview = await Effect.runPromise(f.service.preview(request()))
  expect(secondPreview).toBeDefined()
  expect(await Effect.runPromise(f.service.approve(secondPreview!.previewID, {
    ...approvalFor(secondPreview!), statement: "I approve something else.",
  }))).toBeUndefined()
  const thirdPreview = await Effect.runPromise(f.service.preview(request()))
  expect(thirdPreview).toBeDefined()
  const capability = await Effect.runPromise(f.service.approve(thirdPreview!.previewID, approvalFor(thirdPreview!)))
  expect(capability).toBeDefined()
  expect(await Effect.runPromise(f.service.confirm(capability!))).toBeDefined()
  expect(await Effect.runPromise(f.service.confirm(capability!))).toBeUndefined()
})

test("R17 consumes the preview before concurrent approval evidence reads", async () => {
  let block = false
  let release: (() => void) | undefined
  let signalStarted: (() => void) | undefined
  const started = new Promise<void>((resolve) => { signalStarted = resolve })
  const ledger: ActivityAttestationLedger.Interface = {
    record: () => Effect.succeed(undefined),
    list: () => Effect.succeed([]),
  }
  const service = ActivityAttestationPreview.make(ledger, {
    readCurrent: () => block
      ? Effect.promise(() => new Promise<ReturnType<typeof evidence>>((resolve) => {
        signalStarted?.()
        release = () => resolve(evidence())
      }))
      : Effect.succeed(evidence()),
    verifyApproval: ({ preview, authorization }) => Effect.succeed(
      JSON.stringify(authorization) === JSON.stringify(approvalFor(preview)),
    ),
  })
  const preview = await Effect.runPromise(service.preview(request()))
  block = true
  const first = Effect.runPromise(service.approve(preview!.previewID, approvalFor(preview!)))
  await started
  const second = Effect.runPromise(service.approve(preview!.previewID, approvalFor(preview!)))
  release?.()
  const approvals = await Promise.all([first, second])
  expect(approvals.filter(Boolean)).toHaveLength(1)
})

test("R17 approval refuses when eligibility changes before confirmation", async () => {
  const f = harness()
  const preview = await Effect.runPromise(f.service.preview(request()))
  const capability = await Effect.runPromise(f.service.approve(preview!.previewID, approvalFor(preview!)))
  f.setEvidence({ ...evidence(), target: { ...evidence().target, eligible: [] } })
  expect(await Effect.runPromise(f.service.confirm(capability!))).toBeUndefined()
  expect(f.saved).toHaveLength(0)
})

test("R17 confirmation records the exact previewed request and receipt kind", async () => {
  const f = harness()
  const submitted = request()
  const preview = await Effect.runPromise(f.service.preview(submitted))
  const authorization = approvalFor(preview!)
  const capability = await Effect.runPromise(f.service.approve(preview!.previewID, authorization))
  authorization.statement = "Changed after approval."
  const receipt = await Effect.runPromise(f.service.confirm(capability!))
  expect(receipt).toMatchObject({
    kind: "landed-commits", target: submitted.target, objectIdentity: submitted.objectIdentity,
    directory: submitted.directory, commitSHAs: submitted.commitSHAs, phrase: submitted.phrase,
  })
  expect(f.saved).toHaveLength(1)
})

test("R17 preview stays unavailable without the evidence and approval producers", async () => {
  const disabled = ActivityAttestationPreview.make({
    record: () => Effect.succeed(undefined), list: () => Effect.succeed([]),
  })
  expect(await Effect.runPromise(disabled.preview(request()))).toBeUndefined()
})
