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

export async function admit(input: { readonly root: string; readonly projectID: string; readonly head: string }) {
  Omni.configure(Omni.locate())
  const databaseDirectory = await mkdtemp(path.join(tmpdir(), "activity-custody-admission-"))
  try {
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
      Database.layerFromPath(path.join(databaseDirectory, "admission.sqlite")), LayerNode.compile(AppProcess.node),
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
  } finally {
    await rm(databaseDirectory, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [root, projectID, head] = Bun.argv.slice(-3)
  if (!root || !projectID || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head ?? ""))
    throw new Error("Activity admission fixture requires root, project ID, and a full commit SHA")
  await admit({ root, projectID, head })
  console.log("Activity checkout admission: exact commit observed; copy witness unavailable; approval refused")
}
