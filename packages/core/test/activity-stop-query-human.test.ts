import { expect, test } from "bun:test"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { ActivityStopQueryHuman } from "../src/activity-stop-query-human"
import type { ActivityStopQueryAuthority } from "../src/activity-stop-query-authority"

const version = "orchestra.activity.stop-query-human.v1"
const sidecarSessionID = "a9c05bc7-4253-4590-a82f-9843c2cff35f"
const secret = new Uint8Array(32).fill(7)
const preview: ActivityStopQueryAuthority.Preview = {
  token: "token", expiresAt: 61_000, ownerID: "owner", instanceID: "instance", query: "worker",
  selected: [{ recordID: "record", treeID: "tree", generation: "1", members: ["1:2"], executable: "worker",
    owner: "backend", memberNames: [{ id: "1:2", name: "worker" }] }], kept: [],
}

async function proof(path: ActivityPrivateChannel.ArmPath = ActivityPrivateChannel.stopQueryHumanPath, key = secret) {
  const signer = await ActivityPrivateChannel.signer(key)
  const nonce = ActivityPrivateChannel.nonce()
  const body = JSON.stringify({ version, sidecarSessionID, decision: "affirmative", humanID: "human", preview })
  return { version, sidecarSessionID, nonce, body, mac: await signer.signArm("arm-request", path, nonce, body) }
}

test("verifies the exact desktop proof with the child key and domain", async () => {
  const verify = ActivityStopQueryHuman.make({ secret, humanID: "human", sidecarSessionID, now: () => 1000 })
  expect(await verify({ humanID: "human", preview, proof: await proof() })).toBe(true)
})

test("rejects altered proof, another child key or legacy domain", async () => {
  const verify = ActivityStopQueryHuman.make({ secret, humanID: "human", sidecarSessionID, now: () => 1000 })
  const signed = await proof()
  expect(await verify({ humanID: "human", preview, proof: { ...signed, body: signed.body + " " } })).toBe(false)
  expect(await verify({ humanID: "human", preview, proof: await proof(ActivityPrivateChannel.stopConfirmPath) })).toBe(false)
  expect(await verify({ humanID: "human", preview, proof: await proof(ActivityPrivateChannel.stopQueryHumanPath, new Uint8Array(32).fill(8)) })).toBe(false)
  expect(await verify({ humanID: "human", preview: { ...preview, query: "other" }, proof: signed })).toBe(false)
  expect(await verify({ humanID: "other", preview, proof: signed })).toBe(false)
  expect(await verify({ humanID: "human", preview, proof: { ...signed, sidecarSessionID: "c9c05bc7-4253-4590-a82f-9843c2cff35f" } })).toBe(false)
})

test("rejects expired, oversized and invalid session proofs", async () => {
  const signed = await proof()
  expect(await ActivityStopQueryHuman.make({ secret, humanID: "human", now: () => 61_000 })({ humanID: "human", preview, proof: signed })).toBe(false)
  const verify = ActivityStopQueryHuman.make({ secret, humanID: "human", sidecarSessionID, now: () => 1000 })
  expect(await verify({ humanID: "human", preview, proof: { ...signed, body: "x".repeat(ActivityPrivateChannel.maxBodyBytes + 1) } })).toBe(false)
  expect(await verify({ humanID: "human", preview, proof: { ...signed, sidecarSessionID: "invalid" } })).toBe(false)
})

test("uses the signed bytes captured before asynchronous verification", async () => {
  const signed = await proof()
  const requested = { ...preview, query: "different" }
  const verify = ActivityStopQueryHuman.make({ secret, humanID: "human", sidecarSessionID, now: () => 1000 })
  const pending = verify({ humanID: "human", preview: requested, proof: signed })
  signed.body = JSON.stringify({ version, sidecarSessionID, decision: "affirmative", humanID: "human", preview: requested })
  expect(await pending).toBe(false)
})
