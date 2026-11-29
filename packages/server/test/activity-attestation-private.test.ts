import { expect, test } from "bun:test"
import { Readable } from "node:stream"
import { Effect } from "effect"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import type { ActivityAttestationPreview } from "@orchestra/core/activity-attestation-preview"
import { ActivityPrivateChannelServer } from "../src/activity-private-channel"

test("private attestation requires exact Main signature, consumes approval once, and confirms through the native gate", async () => {
  const secret = crypto.getRandomValues(new Uint8Array(32))
  const signer = await ActivityPrivateChannel.signer(secret)
  const frame = ActivityPrivateChannel.frame(secret)
  secret.fill(0)
  const request = {
    kind: "regenerates-directory", target: { targetID: "target-1", generation: "4" },
    objectIdentity: "checkout-inode-99", directory: "packages/core", phrase: "I confirm this named directory can be regenerated.",
  } satisfies ActivityAttestation.Request
  const preview: ActivityAttestation.Preview = {
    previewID: "preview-1", kind: request.kind, target: request.target, objectIdentity: request.objectIdentity,
    statement: request.phrase, expiresAt: Date.now() + 30_000, request,
  }
  expect(ActivityAttestation.decodePreview(preview)._tag).toBe("Some")
  const receipt: ActivityAttestation.Receipt = {
    ...request, receiptID: "receipt-1", actorID: "desktop-main", actorKind: "human", approvalID: "approval-1",
    approvedAt: Date.now(), authorizationDigest: "a".repeat(64),
  }
  let approved = false
  let persisted = 0
  const service = (verifyBootstrapApproval: ActivityAttestationPreview.BootstrapVerifier): ActivityAttestationPreview.Interface => ({
    preview: () => Effect.succeed(preview),
    approve: (previewID, authorization) => Effect.gen(function* () {
      if (approved || previewID !== preview.previewID || !(yield* verifyBootstrapApproval(preview, authorization))) return undefined
      approved = true
      return {} as ActivityAttestationPreview.ApprovedConfirmation
    }),
    confirm: () => Effect.sync(() => {
      if (!approved || persisted) return undefined
      persisted++
      return receipt
    }),
  })
  const channel = await ActivityPrivateChannelServer.acquire(
    Readable.from([Buffer.from(frame)]), new AbortController().signal, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, service,
  )
  frame.fill(0)
  const send = async (endpoint: ActivityPrivateChannel.ArmPath, body: string) => {
    const nonce = ActivityPrivateChannel.nonce()
    const reply = await channel.handler(new Request("http://127.0.0.1" + endpoint, { method: "POST", headers: {
      [ActivityPrivateChannel.nonceHeader]: nonce,
      [ActivityPrivateChannel.macHeader]: await signer.signArm("arm-request", endpoint, nonce, body),
    }, body }))
    return reply ? { reply, nonce } : undefined
  }

  const previewResponse = await send(ActivityPrivateChannel.attestPreviewPath, JSON.stringify(request))
  expect(previewResponse?.reply.status).toBe(200)
  const previewBody = await previewResponse!.reply.text()
  expect(await signer.verifyArm("arm-response", ActivityPrivateChannel.attestPreviewPath, previewResponse!.nonce,
    previewResponse!.reply.headers.get(ActivityPrivateChannel.macHeader), previewBody)).toBe(true)
  const returnedPreview = ActivityAttestation.decodePreview(JSON.parse(previewBody))
  expect(returnedPreview._tag).toBe("Some")
  if (returnedPreview._tag === "None") throw new Error("Missing attestation preview")
  const signature = await signer.signAttestation(returnedPreview.value)
  const reorderedRequest = {
    phrase: request.phrase, commitSHAs: request.commitSHAs, directory: request.directory,
    objectIdentity: request.objectIdentity, target: { generation: request.target.generation, targetID: request.target.targetID },
    kind: request.kind,
  } satisfies ActivityAttestation.Request
  expect(await signer.verifyAttestation({ ...returnedPreview.value, request: reorderedRequest }, signature)).toBe(true)
  const authorization = { previewID: preview.previewID, signature }
  const approveResponse = await send(ActivityPrivateChannel.attestApprovePath, JSON.stringify(authorization))
  expect(approveResponse?.reply.status).toBe(200)
  expect(await approveResponse!.reply.text()).toBe("true")
  const confirmResponse = await send(ActivityPrivateChannel.attestConfirmPath, JSON.stringify({ previewID: preview.previewID }))
  expect(confirmResponse?.reply.status).toBe(200)
  const confirmed = ActivityAttestation.decodeReceipt(JSON.parse(await confirmResponse!.reply.text()))
  expect(confirmed._tag).toBe("Some")
  expect(persisted).toBe(1)
  expect((await send(ActivityPrivateChannel.attestConfirmPath, JSON.stringify({ previewID: preview.previewID })))?.reply.status).toBe(409)

  const forged = { ...returnedPreview.value, request: { ...request, directory: "other" } }
  const forgedAuthorization = { previewID: preview.previewID, signature: await signer.signAttestation(forged) }
  expect((await send(ActivityPrivateChannel.attestApprovePath, JSON.stringify(forgedAuthorization)))?.reply.status).toBe(409)
  expect(persisted).toBe(1)
})
