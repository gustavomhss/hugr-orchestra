import assert from "node:assert/strict"
import { eq } from "drizzle-orm"
import { open, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect, Layer } from "effect"
import { ActivityActionLedger } from "@orchestra/core/activity-action-ledger"
import { ActivityArmProof } from "@orchestra/core/activity-arm-proof"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { ActivityCustodyProvision } from "@orchestra/core/activity-custody-provision"
import { ActivityLandedEvidence } from "@orchestra/core/activity-landed-evidence"
import { Database } from "@orchestra/core/database/database"
import { ActivityActionLedgerTable } from "@orchestra/core/activity-action-ledger.sql"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Omni } from "@orchestra/core/omni"
import { AppProcess } from "@orchestra/core/process"

export async function admit(input: {
  readonly root: string
  readonly projectID: string
  readonly copyProjectID: string
  readonly copyPairID: string
  readonly head: string
  readonly requestFile?: string
}) {
  Omni.configure(Omni.locate())
  const databaseDirectory = await mkdtemp(path.join(tmpdir(), "activity-custody-admission-"))
  try {
    const admission = await Effect.runPromise(Effect.gen(function* () {
      const database = yield* Database.Service
      const processService = yield* AppProcess.Service
      const config = yield* ActivityCustodyProvision.read(input.root, processService)
      yield* ActivityCustodyProvision.install(database, config.registrations)
      const pair = [input.projectID, input.copyProjectID].flatMap((projectID) => {
        const registration = config.registrations.find((item) => item.projectID === projectID)
        return registration ? [registration] : []
      }).toSorted((left, right) => left.registrationID.localeCompare(right.registrationID))
      const primary = pair[0]
      const second = pair[1]
      if (pair.length !== 2 || !primary || !second) throw new Error("The registered custody pair is unavailable")
      const result = yield* ActivityCustodyProvision.admitCheckoutPair({
        root: input.root,
        copyPairID: input.copyPairID,
        primaryRegistrationID: primary.registrationID,
        secondRegistrationID: second.registrationID,
        commitSHAs: [input.head],
      }, database, processService)
      if (!result) throw new Error("The explicitly linked independent checkout pair was not admitted")
      const ledger = yield* ActivityActionLedger.make
      const captured = yield* ledger.capture("attest", [{ targetID: result.target.targetID, generation: result.target.generation }])
      const commitSHAs = [ActivityAttestation.CommitSHA.make(input.head)]
      const request: ActivityAttestation.LandedCommits = {
        kind: "landed-commits",
        target: { targetID: result.target.targetID, generation: result.target.generation },
        objectIdentity: result.target.identity!,
        directory: result.directory,
        commitSHAs,
        phrase: ActivityAttestation.landedPhrase(commitSHAs, result.directory),
      }
      const sourceOptions = {
        root: input.root,
        copyPairID: input.copyPairID,
        primaryRegistrationID: primary.registrationID,
        secondRegistrationID: second.registrationID,
        database,
        processService,
        actions: ledger,
      }
      const live = ActivityLandedEvidence.makeRegisteredCheckout({
        ...sourceOptions,
        inspectUse: ActivityArmProof.inspectRegisteredCheckout,
      })
      const proof = yield* live.readCurrent(request)
      yield* Effect.acquireRelease(
        Effect.tryPromise(() => open(path.join(primary.worktree, input.requestFile ? "landed.fixture" : "tracked.fixture"), "r")),
        (handle) => Effect.promise(() => handle.close()),
      )
      const inUse = yield* live.readCurrent(request)
      const unavailable = ActivityLandedEvidence.makeRegisteredCheckout({
        ...sourceOptions,
        inspectUse: async () => undefined,
      })
      const refused = yield* unavailable.readCurrent(request)
      const currentTarget = yield* database.db.select({ generation: ActivityActionLedgerTable.generation })
        .from(ActivityActionLedgerTable).where(eq(ActivityActionLedgerTable.target_id, result.target.targetID)).get()
      const afterRefusal = currentTarget
        ? yield* ledger.capture("attest", [{ targetID: result.target.targetID, generation: currentTarget.generation }])
        : undefined
      if (input.requestFile && proof) yield* Effect.tryPromise(() => writeFile(input.requestFile!, JSON.stringify({
        ...request,
        target: { targetID: proof.target.targetID, generation: proof.target.generation },
      }), { mode: 0o644 }))
      return { primary, second, result, captured, proof, inUse, refused, afterRefusal }
    }).pipe(Effect.provide(Layer.merge(
      Database.layerFromPath(path.join(databaseDirectory, "admission.sqlite")), LayerNode.compile(AppProcess.node),
    )), Effect.scoped))
    assert.equal(admission.result.target.owner, admission.primary.projectID)
    assert.deepEqual(admission.result.target.members.toSorted(), [admission.primary.registrationID, admission.second.registrationID].toSorted())
    assert.equal(admission.result.copyPairID, input.copyPairID)
    assert.equal(admission.result.directory, path.relative(input.root, admission.primary.worktree).split(path.sep).join("/"))
    assert.equal(admission.result.target.label, admission.result.directory)
    assert.deepEqual(admission.result.commitSHAs, [input.head])
    assert.equal(admission.result.objectStores.length, 2)
    assert.notEqual(admission.result.objectStores[0], admission.result.objectStores[1])
    assert.deepEqual(admission.result.copyWitness, {
      state: "verified", head: input.head,
    })
    assert.equal(admission.result.approvalEligible, false)
    assert.equal(admission.captured, undefined, "a verified copy witness cannot authorize attestation")
    assert.equal(admission.proof?.proof.active, false)
    assert.equal(admission.proof?.proof.snapshotState, "has-commits")
    assert.equal(admission.proof?.proof.copyProof?.multiplicity, "multiple")
    assert.equal(admission.proof?.proof.objectIdentity, admission.result.target.identity)
    assert.equal(admission.inUse, undefined, "a real open file in the registered checkout must refuse R17")
    assert.equal(admission.refused, undefined, "missing live-use proof must refuse the R17 reader")
    assert.equal(admission.afterRefusal, undefined, "a failed live-use scan must clear attest eligibility")
  } finally {
    await rm(databaseDirectory, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [root, projectID, copyProjectID, copyPairID, head, requestFile] = Bun.argv.slice(2)
  if (!root || !projectID || !copyProjectID || !copyPairID || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head ?? ""))
    throw new Error("Activity admission fixture requires a registered pair and full commit SHA")
  await admit({ root, projectID, copyProjectID, copyPairID, head, ...(requestFile ? { requestFile } : {}) })
  console.log("Activity checkout pair: verified working checkouts; approval refused")
}
