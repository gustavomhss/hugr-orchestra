import assert from "node:assert/strict"
import path from "node:path"
import { Effect, Layer } from "effect"
import { ActivityActionLedger } from "@orchestra/core/activity-action-ledger"
import { ActivityCustodyProvision } from "@orchestra/core/activity-custody-provision"
import { Database } from "@orchestra/core/database/database"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Omni } from "@orchestra/core/omni"
import { AppProcess } from "@orchestra/core/process"

export async function admit(input: { readonly root: string; readonly projectID: string; readonly head: string }) {
  Omni.configure(Omni.locate())
  const admission = await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const processService = yield* AppProcess.Service
    const config = yield* ActivityCustodyProvision.read(input.root, processService)
    yield* ActivityCustodyProvision.install(database, config.registrations)
    const registration = config.registrations.find((item) => item.projectID === input.projectID)
    if (!registration) throw new Error("The registered custody worktree is unavailable")
    const result = yield* ActivityCustodyProvision.admitCheckout({
      root: input.root, registrationID: registration.registrationID, commitSHAs: [input.head],
    }, database, processService)
    if (!result) throw new Error("The exact registered checkout commit was not admitted")
    const ledger = yield* ActivityActionLedger.make
    const captured = yield* ledger.capture("attest", [{ targetID: result.target.targetID, generation: result.target.generation }])
    return { registration, result, captured }
  }).pipe(Effect.provide(Layer.merge(
    Database.layerFromPath(path.join(input.root, "admission.sqlite")), LayerNode.compile(AppProcess.node),
  )), Effect.scoped))
  assert.equal(admission.result.target.owner, input.projectID)
  assert.equal(admission.result.target.members[0], admission.registration.registrationID)
  assert.equal(admission.result.directory, "worktrees/worktree")
  assert.equal(admission.result.target.label, admission.result.directory)
  assert.equal(admission.result.head, input.head)
  assert.deepEqual(admission.result.commitSHAs, [input.head])
  assert.deepEqual(admission.result.copyWitness, {
    state: "unavailable", reason: "independent-copy-witness-not-provisioned",
  })
  assert.equal(admission.result.approvalEligible, false)
  assert.equal(admission.captured, undefined, "checkout admission without copy evidence cannot authorize attestation")
}
