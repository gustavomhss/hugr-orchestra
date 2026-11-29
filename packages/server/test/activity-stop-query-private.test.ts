import { expect, test } from "bun:test"
import { Readable } from "node:stream"
import { ActivityStopQueryAuthority } from "@orchestra/core/activity-stop-query-authority"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { ActivityPrivateChannelServer } from "../src/activity-private-channel"

test("legacy V1 sidecar frames cannot activate the optional query authority", async () => {
  const secret = new Uint8Array(32).fill(17)
  const signer = await ActivityPrivateChannel.signer(secret)
  let factoryCalls = 0
  const channel = await ActivityPrivateChannelServer.acquire(
    Readable.from([Buffer.from(ActivityPrivateChannel.frame(secret))]), new AbortController().signal,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    ({ authorizeHuman }) => {
      factoryCalls++
      return ActivityStopQueryAuthority.make({
        read: async () => undefined,
        authorizeHuman,
        reserve: async () => undefined,
        finish: async () => {},
        stopBatch: async () => {},
      })
    },
  )
  const endpoint = ActivityPrivateChannel.stopQueryPreviewPath
  const body = JSON.stringify({ ownerID: "fixture-owner", instanceID: crypto.randomUUID(), query: "cat" })
  const nonce = ActivityPrivateChannel.applyNonce()
  const response = await channel.handler(new Request(`http://127.0.0.1${endpoint}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [ActivityPrivateChannel.nonceHeader]: nonce,
      [ActivityPrivateChannel.macHeader]: await signer.signArm("arm-request", endpoint, nonce, body),
    },
    body,
  }))
  expect(response?.status).toBe(403)
  expect(factoryCalls).toBe(0)
})
