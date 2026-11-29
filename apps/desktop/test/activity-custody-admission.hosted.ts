import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect, Layer } from "effect"
import { ActivityActionLedger } from "@orchestra/core/activity-action-ledger"
import { ActivityCustodyProvision } from "@orchestra/core/activity-custody-provision"
import { Database } from "@orchestra/core/database/database"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Omni } from "@orchestra/core/omni"
import { AppProcess } from "@orchestra/core/process"

export async function admit(input: {
  readonly root: string
  readonly projectID: string
  readonly copyProjectID: string
  readonly copyPairID: string
  readonly head: string
}) {
  Omni.configure(Omni.locate())
  const databaseDirectory = await mkdtemp(path.join(tmpdir(), "activity-custody-admission-"))
  try {
    const admission = await Effect.runPromise(Effect.gen(function* () {
      const database = yield* Database.Service
      const processService = yield* AppProcess.Service
      const config = yield* ActivityCustodyProvision.read(input.root, processService)
      yield* ActivityCustodyProvision.install(database, config.registrations)
      const primary = config.registrations.find((item) => item.projectID === input.projectID)
      const second = config.registrations.find((item) => item.projectID === input.copyProjectID)
      if (!primary || !second) throw new Error("The registered custody pair is unavailable")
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
      return { primary, second, result, captured }
    }).pipe(Effect.provide(Layer.merge(
      Database.layerFromPath(path.join(databaseDirectory, "admission.sqlite")), LayerNode.compile(AppProcess.node),
    )), Effect.scoped))
    assert.equal(admission.result.target.owner, input.projectID)
    assert.deepEqual(admission.result.target.members.toSorted(), [admission.primary.registrationID, admission.second.registrationID].toSorted())
    assert.equal(admission.result.copyPairID, input.copyPairID)
    assert.equal(admission.result.directory, "worktrees/worktree")
    assert.equal(admission.result.target.label, admission.result.directory)
    assert.deepEqual(admission.result.commitSHAs, [input.head])
    assert.equal(admission.result.objectStores.length, 2)
    assert.notEqual(admission.result.objectStores[0], admission.result.objectStores[1])
    assert.deepEqual(admission.result.copyWitness, {
      state: "partial", reason: "tracked-checkout-content-not-verified",
    })
    assert.equal(admission.result.approvalEligible, false)
    assert.equal(admission.captured, undefined, "a partial copy witness cannot authorize attestation")
  } finally {
    await rm(databaseDirectory, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [root, projectID, copyProjectID, copyPairID, head] = Bun.argv.slice(-5)
  if (!root || !projectID || !copyProjectID || !copyPairID || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head ?? ""))
    throw new Error("Activity admission fixture requires a registered pair and full commit SHA")
  await admit({ root, projectID, copyProjectID, copyPairID, head })
  console.log("Activity checkout pair: exact commits in separate stores; checkout contents unverified; approval refused")
}
