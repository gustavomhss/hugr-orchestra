import { expect, test } from "bun:test"
import { EventEmitter } from "node:events"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { registerActivityAttestationIpc } from "./activity-attestation-ipc"

test.skipIf(process.platform !== "linux")("R17 attestation uses Main's exact preview and affirmative native dialog only", async () => {
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>()
  const url = "http://127.0.0.1:9999"
  const frame = { url: "oc://renderer/index.html" }
  const sender = Object.assign(new EventEmitter(), { id: 51, mainFrame: frame, isDestroyed: () => false })
  const win = { webContents: sender, isDestroyed: () => false }
  const event = { sender, senderFrame: frame }
  const request = {
    kind: "landed-commits", target: { targetID: "checkout-1", generation: "3" }, objectIdentity: "inode-77",
    directory: "packages/core\u202e", commitSHAs: ["a".repeat(40)],
    phrase: ActivityAttestation.landedPhrase(["a".repeat(40)], "packages/core\u202e"),
  } satisfies ActivityAttestation.Request
  const previewRequest = { ...request, target: { ...request.target, generation: "4" } } satisfies ActivityAttestation.Request
  const preview: ActivityAttestation.Preview = {
    previewID: "preview-51", kind: request.kind, target: previewRequest.target, objectIdentity: request.objectIdentity,
    statement: request.phrase, expiresAt: Date.now() + 30_000, request: previewRequest,
  }
  const receipt: ActivityAttestation.Receipt = {
    ...previewRequest, receiptID: "receipt-51", actorID: "desktop-main", actorKind: "human", approvalID: "approval-51",
    approvedAt: Date.now(), authorizationDigest: "b".repeat(64),
  }
  const state = { decision: 0, authorizations: 0, confirmations: 0, dialogDetail: "" }
  const owned = {
    url,
    openActivityAttestation: () => ({
      isCurrent: () => true,
      preview: async (input: ActivityAttestation.Request) => JSON.stringify(input) === JSON.stringify(request) ? preview : undefined,
      authorize: async (input: ActivityAttestation.Preview) => {
        expect(input.request).toEqual(previewRequest)
        return { previewID: input.previewID, signature: "c".repeat(64) }
      },
      approve: async (previewID: string, authorization: unknown) => {
        expect(previewID).toBe(preview.previewID)
        expect(authorization).toEqual({ previewID: preview.previewID, signature: "c".repeat(64) })
        state.authorizations++
        return true
      },
      confirm: async () => { state.confirmations++; return receipt },
    }),
  }
  registerActivityAttestationIpc({
    ipcMain: { handle: (name: string, listener: (...args: unknown[]) => Promise<unknown>) => handlers.set(name, listener) },
    BrowserWindow: { fromWebContents: () => win },
    dialog: { showMessageBox: async (_window: unknown, prompt: { defaultId: number; cancelId: number; detail: string }) => {
      expect(prompt.defaultId).toBe(0)
      expect(prompt.cancelId).toBe(0)
      state.dialogDetail = prompt.detail
      return { response: state.decision }
    } },
    rendererDevURL: undefined,
    getOwned: () => owned,
  } as unknown as Parameters<typeof registerActivityAttestationIpc>[0])
  const attest = handlers.get("activity-attest")!
  expect(await attest(event, url, request)).toBeUndefined()
  expect(state.authorizations).toBe(0)
  expect(state.confirmations).toBe(0)
  state.decision = 1
  expect(await attest(event, url, request)).toEqual(receipt)
  expect(state.dialogDetail.replaceAll("\\u202e", "\u202e")).toBe(`Request: ${JSON.stringify(previewRequest)}`)
  expect(state.dialogDetail).toContain("\\u202e")
  expect(state.dialogDetail).not.toContain("\u202e")
  expect(state.authorizations).toBe(1)
  expect(state.confirmations).toBe(1)
})
