import { expect, test } from "bun:test"
import { Readable } from "node:stream"
import { ActivityStopCredential } from "@orchestra/core/activity-stop-credential"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { ActivityPrivateChannelServer } from "../src/activity-private-channel"

test.skipIf(process.platform !== "linux")("custody issues only authenticated, single-use approvals bound to a live process and exact preview", async () => {
  const secret = crypto.getRandomValues(new Uint8Array(32))
  const signer = await ActivityPrivateChannel.signer(secret)
  const credentials = ActivityStopCredential.make()
  const channel = await ActivityPrivateChannelServer.acquire(
    Readable.from([Buffer.from(ActivityPrivateChannel.frame(secret))]), new AbortController().signal,
    undefined, undefined, undefined, undefined, undefined, async () => {}, undefined, undefined, credentials,
  )
  const stat = await Bun.file(`/proc/${process.pid}/stat`).text()
  const scope = { sidecarSessionID: crypto.randomUUID(), pid: process.pid,
    startTicks: stat.slice(stat.lastIndexOf(")") + 2).trim().split(/\s+/)[19]!, previewDigest: "a".repeat(64) }
  const endpoint = ActivityPrivateChannel.stopCredentialIssuePath
  const body = JSON.stringify({ ...scope, expiresAt: Date.now() + 30_000 })
  const nonce = ActivityPrivateChannel.applyNonce()
  const mac = await signer.signArm("arm-request", endpoint, nonce, body)
  const issue = (signed: boolean) => channel.handler(new Request("http://localhost" + endpoint, { method: "POST", body,
    headers: { [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: signed ? mac : "" } }))
  expect((await issue(false))?.status).toBe(403)
  const issued = await issue(true)
  expect(issued?.status).toBe(200)
  const reply = await issued!.text()
  expect(await signer.verifyArm("arm-response", endpoint, nonce, issued!.headers.get(ActivityPrivateChannel.macHeader), reply)).toBe(true)
  const token: string = JSON.parse(reply).token
  expect((await issue(true))?.status).toBe(403)
  const caller = { pid: scope.pid, startTicks: scope.startTicks }
  const consume = (value: ActivityStopCredential.Consume) => credentials.consume(value, caller)
  expect((await channel.handler(new Request("http://localhost" + ActivityPrivateChannel.stopCredentialConsumePath,
    { method: "POST", body: JSON.stringify({ ...scope, token }) })))?.status).toBe(403)
  expect(await consume({ ...scope, token })).toBe(true)
  expect(await consume({ ...scope, token })).toBe(false)
  const secondNonce = ActivityPrivateChannel.applyNonce()
  const second = await channel.handler(new Request("http://localhost" + endpoint, { method: "POST", body, headers: {
    [ActivityPrivateChannel.nonceHeader]: secondNonce,
    [ActivityPrivateChannel.macHeader]: await signer.signArm("arm-request", endpoint, secondNonce, body),
  } }))
  const secondToken: string = (await second!.json()).token
  expect(await consume({ ...scope, previewDigest: "b".repeat(64), token: secondToken })).toBe(false)
  expect(await consume({ ...scope, token: secondToken })).toBe(false)
})
