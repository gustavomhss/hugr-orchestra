import { Option } from "effect"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import type { IpcMainInvokeEvent } from "electron"
import { isRendererOrigin } from "./renderer-origin"
import { nativeLocale } from "./native-translations"

export type ActivityAttestationClient = {
  isCurrent(): boolean
  preview(request: ActivityAttestation.Request, signal?: AbortSignal): Promise<ActivityAttestation.Preview | undefined>
  authorize(preview: ActivityAttestation.Preview): Promise<unknown>
  approve(previewID: string, authorization: unknown, signal?: AbortSignal): Promise<unknown>
  confirm(confirmation: unknown, signal?: AbortSignal): Promise<ActivityAttestation.Receipt | undefined>
}

export function registerActivityAttestationIpc(deps: {
  ipcMain: typeof import("electron").ipcMain
  BrowserWindow: typeof import("electron").BrowserWindow
  dialog: typeof import("electron").dialog
  rendererDevURL: string | undefined
  getOwned: () => { url: string; openActivityAttestation?: () => ActivityAttestationClient | undefined } | undefined
}) {
  const pending = new Set<number>()
  deps.ipcMain.handle("activity-attest", async (event: IpcMainInvokeEvent, serverURL: unknown, request: unknown) => {
    const decoded = ActivityAttestation.decodeRequest(request)
    const owned = deps.getOwned()
    const win = deps.BrowserWindow.fromWebContents(event.sender)
    const frame = event.senderFrame
    if (Option.isNone(decoded) || process.platform !== "linux" || !owned || typeof serverURL !== "string" ||
      serverURL !== owned.url || !win || win.isDestroyed() || win.webContents !== event.sender || !frame ||
      frame !== event.sender.mainFrame || !isRendererOrigin(frame.url, deps.rendererDevURL) || pending.has(event.sender.id))
      return undefined
    const client = owned.openActivityAttestation?.()
    if (!client) return undefined
    const controller = new AbortController()
    const invalidate = () => controller.abort()
    const senderID = event.sender.id
    const frameURL = frame.url
    const current = () => !controller.signal.aborted && client.isCurrent() && !win.isDestroyed() && !event.sender.isDestroyed() &&
      deps.BrowserWindow.fromWebContents(event.sender) === win && win.webContents === event.sender &&
      event.sender.mainFrame === frame && frame.url === frameURL && isRendererOrigin(frame.url, deps.rendererDevURL) &&
      deps.getOwned() === owned
    pending.add(senderID)
    event.sender.on("did-start-navigation", invalidate)
    event.sender.on("destroyed", invalidate)
    try {
      const requestValue = decoded.value
      const preview = await client.preview(requestValue, controller.signal)
      if (!current() || !preview || preview.expiresAt <= Date.now() || preview.kind !== requestValue.kind ||
        preview.target.targetID !== requestValue.target.targetID || preview.target.generation !== requestValue.target.generation ||
        preview.objectIdentity !== requestValue.objectIdentity || preview.statement !== requestValue.phrase ||
        JSON.stringify(preview.request) !== JSON.stringify(requestValue)) return undefined
      const title = nativeLocale() === "br" ? "Confirmar atestação" : "Confirm activity attestation"
      const cancel = nativeLocale() === "br" ? "Cancelar" : "Cancel"
      const result = await deps.dialog.showMessageBox(win, {
        type: "warning", title, message: title,
        detail: `Request: ${JSON.stringify(preview.request)}`,
        buttons: [cancel, title], defaultId: 0, cancelId: 0, noLink: true,
      })
      if (result.response !== 1 || !current() || preview.expiresAt <= Date.now()) return undefined
      // Main constructs this authority only after the native affirmative response. Renderer data never enters it.
      const authorization = await client.authorize(preview)
      if (!authorization || !current()) return undefined
      if (!await client.approve(preview.previewID, authorization, controller.signal) || !current()) return undefined
      const receipt = await client.confirm(authorization, controller.signal)
      return current() && receipt && receipt.kind === requestValue.kind &&
        receipt.target.targetID === requestValue.target.targetID && receipt.target.generation === requestValue.target.generation &&
        receipt.objectIdentity === requestValue.objectIdentity && receipt.phrase === requestValue.phrase &&
        receiptMatches(receipt, requestValue) ? receipt : undefined
    } catch {
      return undefined
    } finally {
      event.sender.removeListener("did-start-navigation", invalidate)
      event.sender.removeListener("destroyed", invalidate)
      pending.delete(senderID)
    }
  })
}

function receiptMatches(receipt: ActivityAttestation.Receipt, request: ActivityAttestation.Request) {
  if (receipt.kind !== request.kind || receipt.target.targetID !== request.target.targetID ||
    receipt.target.generation !== request.target.generation || receipt.objectIdentity !== request.objectIdentity ||
    receipt.phrase !== request.phrase) return false
  if (request.kind === "landed-commits") return receipt.kind === request.kind && receipt.directory === request.directory &&
    JSON.stringify(receipt.commitSHAs) === JSON.stringify(request.commitSHAs)
  if (request.kind === "regenerates-directory") return receipt.kind === request.kind && receipt.directory === request.directory
  return receipt.kind === request.kind && receipt.cost === request.cost
}
