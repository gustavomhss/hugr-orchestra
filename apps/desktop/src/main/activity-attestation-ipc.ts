import { Option } from "effect"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import type { IpcMainInvokeEvent } from "electron"
import { isRendererOrigin } from "./renderer-origin"
import { nativeLocale } from "./native-translations"

export type ActivityAttestationClient = {
  isCurrent(): boolean
  pairs(signal?: AbortSignal): Promise<ActivityAttestation.CheckoutPairs | undefined>
  bind(claim: ActivityAttestation.CheckoutClaim, signal?: AbortSignal): Promise<ActivityAttestation.CheckoutBinding | undefined>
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
  deps.ipcMain.handle("activity-attest-discover", async (event: IpcMainInvokeEvent, serverURL: unknown, claim: unknown) => {
    const decoded = claim === undefined ? undefined : ActivityAttestation.decodeCheckoutClaim(claim)
    const owned = deps.getOwned()
    const win = deps.BrowserWindow.fromWebContents(event.sender)
    const frame = event.senderFrame
    if ((decoded && Option.isNone(decoded)) || process.platform !== "linux" || !owned || typeof serverURL !== "string" ||
      serverURL !== owned.url || !win || win.isDestroyed() || win.webContents !== event.sender || !frame ||
      frame !== event.sender.mainFrame || !isRendererOrigin(frame.url, deps.rendererDevURL)) return undefined
    const client = owned.openActivityAttestation?.()
    if (!client) return undefined
    const controller = new AbortController()
    const invalidate = () => controller.abort()
    const frameURL = frame.url
    event.sender.on("did-start-navigation", invalidate)
    event.sender.on("destroyed", invalidate)
    try {
      const result = decoded && Option.isSome(decoded) ? await client.bind(decoded.value, controller.signal) : await client.pairs(controller.signal)
      if (controller.signal.aborted || !client.isCurrent() || win.isDestroyed() || event.sender.isDestroyed() ||
        deps.BrowserWindow.fromWebContents(event.sender) !== win || win.webContents !== event.sender ||
        event.sender.mainFrame !== frame || frame.url !== frameURL || !isRendererOrigin(frame.url, deps.rendererDevURL) ||
        deps.getOwned() !== owned) return undefined
      return result
    } catch {
      return undefined
    } finally {
      event.sender.removeListener("did-start-navigation", invalidate)
      event.sender.removeListener("destroyed", invalidate)
    }
  })
  const attest = async (event: IpcMainInvokeEvent, serverURL: unknown, request: unknown) => {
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
      const previewRequest = preview?.request
      if (!current() || !preview || preview.expiresAt <= Date.now() || preview.kind !== requestValue.kind ||
        !previewRequest || preview.target.targetID !== previewRequest.target.targetID ||
        preview.target.generation !== previewRequest.target.generation ||
        preview.target.targetID !== requestValue.target.targetID ||
        preview.objectIdentity !== requestValue.objectIdentity || previewRequest.objectIdentity !== requestValue.objectIdentity ||
        preview.statement !== requestValue.phrase || previewRequest.phrase !== requestValue.phrase ||
        !sameClaimExceptGeneration(previewRequest, requestValue)) return undefined
      const title = nativeLocale() === "br" ? "Confirmar atestação" : "Confirm activity attestation"
      const cancel = nativeLocale() === "br" ? "Cancelar" : "Cancel"
      const detail = `Request: ${JSON.stringify(preview.request).replace(/\p{Cf}/gu, (character) =>
        `\\u${character.codePointAt(0)!.toString(16).padStart(4, "0")}`)}`
      if (Buffer.byteLength(detail) > 48 * 1024) return undefined
      const result = await deps.dialog.showMessageBox(win, {
        type: "warning", title, message: title,
        detail,
        buttons: [cancel, title], defaultId: 0, cancelId: 0, noLink: true,
      })
      if (result.response !== 1 || !current() || preview.expiresAt <= Date.now()) return undefined
      // Main constructs this authority only after the native affirmative response. Renderer data never enters it.
      const authorization = await client.authorize(preview)
      if (!authorization || !current()) return undefined
      if (!await client.approve(preview.previewID, authorization, controller.signal) || !current()) return undefined
      const receipt = await client.confirm(authorization, controller.signal)
      return current() && receipt && ActivityAttestation.sameRequest(receipt, previewRequest) ? receipt : undefined
    } catch {
      return undefined
    } finally {
      event.sender.removeListener("did-start-navigation", invalidate)
      event.sender.removeListener("destroyed", invalidate)
      pending.delete(senderID)
    }
  }
  deps.ipcMain.handle("activity-attest", attest)
  deps.ipcMain.handle("activity-attest-checkout", (event: IpcMainInvokeEvent, serverURL: unknown, binding: unknown) => {
    const decoded = ActivityAttestation.decodeCheckoutBinding(binding)
    if (Option.isNone(decoded)) return undefined
    // Preview refreshes this provisional generation and Main displays and validates the resulting live binding.
    return attest(event, serverURL, { kind: "landed-commits", target: { targetID: decoded.value.targetID, generation: "1" },
      objectIdentity: decoded.value.objectIdentity, directory: decoded.value.directory, commitSHAs: decoded.value.commitSHAs,
      phrase: decoded.value.phrase })
  })
}

function sameClaimExceptGeneration(left: ActivityAttestation.Request, right: ActivityAttestation.Request) {
  if (left.kind !== right.kind) return false
  if (left.kind !== "landed-commits" || right.kind !== "landed-commits")
    return ActivityAttestation.sameRequest(left, right)
  return ActivityAttestation.sameRequest({ ...left, target: right.target }, right)
}
