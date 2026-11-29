export * as ActivityPrivateChannelServer from "./activity-private-channel"

import { createHash } from "node:crypto"
import type { ActivityArmLedger } from "@orchestra/core/activity-arm"
import type { ActivityApplyService } from "@orchestra/core/activity-apply"
import type { ActivityRestoreService } from "@orchestra/core/activity-restore"
import type { ActivityFreezeService } from "@orchestra/core/activity-freeze-service"
import type { ActivityStopService } from "@orchestra/core/activity-stop-service"
import type { ActivityStopQueryAuthority } from "@orchestra/core/activity-stop-query-authority"
import { ActivityStopQueryHuman } from "@orchestra/core/activity-stop-query-human"
import type { ActivityStopCredential } from "@orchestra/core/activity-stop-credential"
import type { ActivityQuarantineCustody } from "@orchestra/core/activity-quarantine-custody"
import { ActivityArm } from "@orchestra/schema/activity-arm"
import { ActivityApply } from "@orchestra/schema/activity-apply"
import { ActivityRestore } from "@orchestra/schema/activity-restore"
import { ActivityFreeze } from "@orchestra/schema/activity-freeze"
import { ActivityStop } from "@orchestra/schema/activity-stop"
import { ActivityStopQuery } from "@orchestra/schema/activity-stop-query"
import { ActivityEmpty } from "@orchestra/schema/activity-empty"
import { Effect, Option } from "effect"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import type { Readable } from "node:stream"
import type { HttpExtension } from "./http-extensions"

export const maxBodyBytes = ActivityPrivateChannel.maxBodyBytes

export type StopQueryFactory = (input: {
  readonly sidecarSessionID: string
  readonly humanID: string
  readonly authorizeHuman: Parameters<typeof ActivityStopQueryAuthority.make>[0]["authorizeHuman"]
}) => Pick<ReturnType<typeof ActivityStopQueryAuthority.make>, "preview" | "confirm">

function decodeInspect(body: unknown) {
  return body !== null && typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0
    ? Option.some({})
    : Option.none()
}

function decodeRestoreRead(body: unknown): Option.Option<ActivityRestore.Request | undefined> {
  return Option.isSome(decodeInspect(body)) ? Option.some(undefined) : ActivityRestore.decodeRequest(body)
}

/** Acquired only by the desktop-owned server before any listener or installation starts. */
export async function acquire(
  input: Readable,
  signal: AbortSignal,
  arm?: ActivityArmLedger.Interface,
  stop?: ActivityStopService.Interface,
  custody?: Pick<ActivityQuarantineCustody.Interface, "state" | "preview" | "confirm">,
  freeze?: ActivityFreezeService.Interface,
  apply?: ActivityApplyService.Interface,
  claimCredential?: (fingerprint: string) => Promise<void>,
  restore?: ActivityRestoreService.Interface,
  stopQuery?: StopQueryFactory,
  stopCredential?: ReturnType<typeof ActivityStopCredential.make>,
): Promise<HttpExtension> {
  const frame = new Uint8Array(ActivityPrivateChannel.sessionFrameBytes)
  const channel = await new Promise<{ key: Uint8Array; sidecarSessionID: string | undefined; humanID: string | undefined }>((resolve, reject) => {
    let size = 0
    let finished = false
    const cleanup = () => {
      clearTimeout(timer)
      input.off("data", data)
      input.off("end", end)
      input.off("error", fail)
      input.off("close", close)
      signal.removeEventListener("abort", fail)
    }
    const fail = () => {
      if (finished) return
      finished = true
      cleanup()
      frame.fill(0)
      input.destroy()
      reject(new Error("Activity private channel startup failed"))
    }
    const data = (chunk: Buffer | string) => {
      if (typeof chunk === "string" || size + chunk.length > frame.length) return fail()
      frame.set(chunk, size)
      size += chunk.length
      chunk.fill(0)
    }
    const end = () => {
      if (finished) return
      const requestFrame = frame.slice(0, size)
      const secret = ActivityPrivateChannel.keyFromFrame(requestFrame)
      const sidecarSessionID = ActivityPrivateChannel.sessionIDFromFrame(requestFrame)
      const humanID = ActivityPrivateChannel.humanIDFromFrame(requestFrame)
      requestFrame.fill(0)
      frame.fill(0)
      if (!secret) return fail()
      finished = true
      cleanup()
      resolve({ key: secret, sidecarSessionID, humanID })
    }
    const close = () => { if (!input.readableEnded) fail() }
    const timer = setTimeout(fail, 5_000)
    input.on("data", data)
    input.once("end", end)
    input.once("error", fail)
    input.once("close", close)
    signal.addEventListener("abort", fail, { once: true })
    if (signal.aborted || input.destroyed) fail()
  })
  const key = channel.key
  const sidecarSessionID = channel.sidecarSessionID
  const humanID = channel.humanID
  const signer = await (async () => {
    if (claimCredential) await claimCredential(createHash("sha256").update(key).digest("hex"))
    return ActivityPrivateChannel.signer(key)
  })().finally(() => key.fill(0))
  const queryAuthority = stopQuery && sidecarSessionID && humanID ? stopQuery({
    sidecarSessionID,
    humanID,
    authorizeHuman: async (input) => input.humanID === humanID && ActivityStopQueryHuman.make({
      verifier: signer,
      humanID,
      sidecarSessionID,
    })(input),
  }) : undefined
  const custodyNonces = new Map<string, number>()
  let latestTime = 0
  return {
    mount: ActivityPrivateChannel.mount,
    async handler(request) {
      const url = new URL(request.url)
      const forbidden = () => new Response(null, { status: 403, headers: { "cache-control": "no-store" } })
      if (request.method !== "POST" || url.search || request.headers.has("origin")) return forbidden()
      const nonce = request.headers.get(ActivityPrivateChannel.nonceHeader)
      const mac = request.headers.get(ActivityPrivateChannel.macHeader)
      if (url.pathname === ActivityPrivateChannel.path) {
        if (request.body !== null || request.headers.has("transfer-encoding") ||
          (request.headers.has("content-length") && request.headers.get("content-length") !== "0") ||
          !nonce || !await signer.verify("probe-request", nonce, mac)) return forbidden()
        return new Response(null, { status: 204, headers: {
          "cache-control": "no-store", [ActivityPrivateChannel.macHeader]: await signer.sign("probe-response", nonce),
        } })
      }
      const endpoint = url.pathname
      if (endpoint === ActivityPrivateChannel.stopCredentialConsumePath) {
        if (!stopCredential || !claimCredential) return forbidden()
        const body = await readBody(request)
        if (body === undefined || request.signal.aborted) return forbidden()
        const decoded = decodeStopCredential(parseBody(body), true)
        if (!decoded || !("token" in decoded)) return forbidden()
        // This is a bearer capability, not kernel-authenticated peer identity. The client must
        // keep it inside the protected Desktop/sidecar channel and authenticate this broker socket.
        const accepted = await stopCredential.consume(decoded, { pid: decoded.pid, startTicks: decoded.startTicks })
        return new Response(null, { status: accepted ? 204 : 403, headers: { "cache-control": "no-store" } })
      }
      const armPath = endpoint === ActivityPrivateChannel.inspectArmPath ||
        endpoint === ActivityPrivateChannel.previewPath || endpoint === ActivityPrivateChannel.confirmPath
      const applyPath = endpoint === ActivityPrivateChannel.applyStatePath ||
        endpoint === ActivityPrivateChannel.applyPreviewPath || endpoint === ActivityPrivateChannel.applyConfirmPath
      const restorePath = endpoint === ActivityPrivateChannel.restoreStatePath ||
        endpoint === ActivityPrivateChannel.restorePreviewPath || endpoint === ActivityPrivateChannel.restoreConfirmPath
      const stopPath = endpoint === ActivityPrivateChannel.stopPreviewPath || endpoint === ActivityPrivateChannel.stopConfirmPath
      const stopQueryPath = endpoint === ActivityPrivateChannel.stopQueryPreviewPath || endpoint === ActivityPrivateChannel.stopQueryConfirmPath
      const stopCredentialIssue = endpoint === ActivityPrivateChannel.stopCredentialIssuePath
      const emptyPath = endpoint === ActivityPrivateChannel.emptyPreviewPath || endpoint === ActivityPrivateChannel.emptyConfirmPath ||
        endpoint === ActivityPrivateChannel.emptyStatePath
      const freezePath = endpoint === ActivityPrivateChannel.freezeStatePath || endpoint === ActivityPrivateChannel.freezePreviewPath ||
        endpoint === ActivityPrivateChannel.freezeConfirmPath
      if (!armPath && !applyPath && !restorePath && !stopPath && !stopQueryPath && !stopCredentialIssue && !emptyPath && !freezePath) return forbidden()
      if ((armPath && !arm) || (applyPath && !apply) || (restorePath && !restore) || (stopPath && !stop) ||
        (stopQueryPath && !queryAuthority) || (stopCredentialIssue && (!stopCredential || !claimCredential)) ||
        (emptyPath && !custody) || (freezePath && !freeze)) return forbidden()
      const body = await readBody(request)
      if (body === undefined || !nonce || !await signer.verifyArm("arm-request", endpoint, nonce, mac, body)) return forbidden()
      if (applyPath || restorePath || stopQueryPath || stopCredentialIssue || (emptyPath && claimCredential)) {
        // Keep the high-water clock even if the wall clock moves backwards, so expired nonces cannot reopen.
        latestTime = Math.max(latestTime, Date.now())
        const issued = Number.parseInt(nonce.slice(0, 12), 16)
        if (issued > latestTime + 60_000 || issued < latestTime - 60_000) return forbidden()
        for (const [seen, time] of custodyNonces) {
          if (time < latestTime - 60_000) custodyNonces.delete(seen)
        }
        if (custodyNonces.has(nonce) || custodyNonces.size >= 4096) return forbidden()
        custodyNonces.set(nonce, issued)
      }
      const decoded = parseBody(body)
      if (request.signal.aborted) return forbidden()
      if (stopCredentialIssue && stopCredential) {
        const issue = decodeStopCredential(decoded, false)
        if (!issue || !("expiresAt" in issue)) return forbidden()
        const token = stopCredential.issue(issue)
        if (!token) return forbidden()
        const json = JSON.stringify({ token })
        return new Response(json, { status: 200, headers: {
          "cache-control": "no-store", "content-type": "application/json",
          [ActivityPrivateChannel.macHeader]: await signer.signArm("arm-response", endpoint, nonce, json),
        } })
      }
      const operation = armPath && arm ? (
        endpoint === ActivityPrivateChannel.inspectArmPath
          ? arm.inspect && run(decoded, decodeInspect, arm.inspect, ActivityArm.decodePlanSnapshot, encodeInspection)
          : endpoint === ActivityPrivateChannel.previewPath
            ? run(decoded, ActivityArm.decodeRequest, arm.preview, ActivityArm.decodePreview)
            : run(decoded, ActivityArm.decodeConfirm, arm.confirm, ActivityArm.decodeReceipt)
      ) : applyPath && apply ? (
        endpoint === ActivityPrivateChannel.applyStatePath
          ? run(decoded, decodeInspect, apply.state, ActivityApply.decodeState, encodeApplyState)
          : endpoint === ActivityPrivateChannel.applyPreviewPath
            ? run(decoded, ActivityApply.decodeRequest, apply.preview, ActivityApply.decodePreview)
            : run(decoded, ActivityApply.decodeConfirm, apply.confirm, ActivityApply.decodeReceipt)
      ) : restorePath && restore ? (
        endpoint === ActivityPrivateChannel.restoreStatePath
          ? run(decoded, decodeRestoreRead, restore.state, ActivityRestore.decodeState, encodeRestoreState)
          : endpoint === ActivityPrivateChannel.restorePreviewPath
            ? run(decoded, ActivityRestore.decodeRequest, restore.preview, ActivityRestore.decodePreview)
            : run(decoded, ActivityRestore.decodeConfirm, restore.confirm, ActivityRestore.decodeReceipt)
      ) : stopPath && stop ? (
        endpoint === ActivityPrivateChannel.stopPreviewPath
          ? run(decoded, ActivityStop.decodeRequest, stop.preview, ActivityStop.decodePreview)
          : run(decoded, ActivityStop.decodeConfirm, stop.confirm, ActivityStop.decodeReceipt)
      ) : stopQueryPath && queryAuthority && sidecarSessionID ? (
        endpoint === ActivityPrivateChannel.stopQueryPreviewPath
          ? run(decoded, (body) => Option.filter(ActivityStopQuery.decodePreviewRequest(body), (value) => value.instanceID === sidecarSessionID),
            (input) => Effect.promise(() => queryAuthority.preview(input)), ActivityStopQuery.decodePreview)
          : run(decoded, (body) => Option.filter(ActivityStopQuery.decodeConfirmation(body), (value) => {
            const proof = value.proof
            return proof !== null && typeof proof === "object" && !Array.isArray(proof) &&
              Reflect.get(proof, "sidecarSessionID") === sidecarSessionID
          }), (input) => Effect.promise(() => queryAuthority.confirm(input)), ActivityStopQuery.decodeResult)
      ) : emptyPath && custody ? (
        endpoint === ActivityPrivateChannel.emptyPreviewPath
          ? run(decoded, ActivityEmpty.decodeRequest, () => custody.preview(), ActivityEmpty.decodePreview)
          : endpoint === ActivityPrivateChannel.emptyStatePath
            ? run(decoded, ActivityEmpty.decodeRequest, () => custody.state(), ActivityEmpty.decodeSnapshot)
            : run(decoded, ActivityEmpty.decodeConfirm, custody.confirm, ActivityEmpty.decodeReceipt)
      ) : freezePath && freeze ? (
        endpoint === ActivityPrivateChannel.freezeStatePath
          ? run(decoded, ActivityFreeze.decodeRead, freeze.read, ActivityFreeze.decodeState)
          : endpoint === ActivityPrivateChannel.freezePreviewPath
            ? run(decoded, ActivityFreeze.decodeRequest, freeze.preview, ActivityFreeze.decodePreview)
            : run(decoded, ActivityFreeze.decodeConfirm, freeze.confirm, ActivityFreeze.decodeReceipt)
      ) : undefined
      if (!operation) return forbidden()
      const json = await Effect.runPromise(operation, { signal: request.signal }).catch(() => undefined)
      if (json === undefined) return new Response(null, { status: 409, headers: { "cache-control": "no-store" } })
      return new Response(json, { status: 200, headers: {
        "cache-control": "no-store", "content-type": "application/json",
        [ActivityPrivateChannel.macHeader]: await signer.signArm("arm-response", endpoint, nonce, json),
      } })
    },
  }
}

function decodeStopCredential(value: unknown, consume: boolean): ActivityStopCredential.Issue | ActivityStopCredential.Consume | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const keys = consume ? ["sidecarSessionID", "pid", "startTicks", "previewDigest", "token"] :
    ["sidecarSessionID", "pid", "startTicks", "previewDigest", "expiresAt"]
  if (Object.keys(record).length !== keys.length || keys.some((key) => !Object.hasOwn(record, key)) ||
    typeof record.sidecarSessionID !== "string" || typeof record.pid !== "number" || typeof record.startTicks !== "string" ||
    typeof record.previewDigest !== "string") return undefined
  const scope = { sidecarSessionID: record.sidecarSessionID, pid: record.pid, startTicks: record.startTicks,
    previewDigest: record.previewDigest }
  if (consume) return typeof record.token === "string" ? { ...scope, token: record.token } : undefined
  return typeof record.expiresAt === "number" ? { ...scope, expiresAt: record.expiresAt } : undefined
}


function parseBody(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

function run<Input, Result>(
  body: unknown,
  read: (body: unknown) => Option.Option<Input>,
  evaluate: (input: Input) => Effect.Effect<unknown, unknown>,
  reply: (result: unknown) => Option.Option<Result>,
  encode: (result: Result) => string | undefined = JSON.stringify,
) {
  const decoded = read(body)
  if (Option.isNone(decoded)) return undefined
  return Effect.map(evaluate(decoded.value), (result) => {
    const response = reply(result)
    return Option.isSome(response) ? encode(response.value) : undefined
  })
}

function encodeInspection(snapshot: ActivityArm.PlanSnapshot) {
  return encodePlan(snapshot, JSON.stringify)
}

function encodeApplyState(state: ActivityApply.State) {
  if (!state.custodyPlan) return JSON.stringify(state)
  return encodePlan(state.custodyPlan, (custodyPlan) =>
    JSON.stringify({ ...state, custodyPlan, partial: state.partial || custodyPlan.partial }))
}

function encodeRestoreState(state: ActivityRestore.State) {
  const encoded = JSON.stringify(state)
  if (Buffer.byteLength(encoded) <= maxBodyBytes) return encoded
  const rows: ActivityRestore.Row[] = []
  const bounded = { partial: true, rows }
  let bytes = Buffer.byteLength(JSON.stringify(bounded))
  for (const row of state.rows) {
    bytes += Buffer.byteLength(JSON.stringify(row)) + (rows.length ? 1 : 0)
    if (bytes > maxBodyBytes) break
    rows.push(row)
  }
  return JSON.stringify(bounded)
}

function encodePlan(snapshot: ActivityArm.PlanSnapshot, encode: (plan: ActivityArm.PlanSnapshot) => string) {
  const full = encode(snapshot)
  const limit = ActivityPrivateChannel.maxBodyBytes
  if (Buffer.byteLength(full) <= limit) return full

  // Keep the verified targets and a prefix of whole receipts. Count JSON bytes, including array commas.
  const approvals: ActivityArm.PlanSnapshot["approvals"][number][] = []
  const bounded = { ...snapshot, approvals, partial: true }
  let bytes = Buffer.byteLength(encode(bounded))
  if (bytes > limit) return undefined
  for (const approval of snapshot.approvals) {
    bytes += Buffer.byteLength(JSON.stringify(approval)) + (approvals.length === 0 ? 0 : 1)
    if (bytes > limit) break
    approvals.push(approval)
  }
  return encode(bounded)
}

async function readBody(request: Request): Promise<string | undefined> {
  if (!request.body || request.signal.aborted) return undefined
  const length = request.headers.get("content-length")
  if (length !== null && (!/^[0-9]+$/.test(length) || Number(length) > ActivityPrivateChannel.maxBodyBytes)) return undefined
  const reader = request.body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
  const controller = new AbortController()
  const abort = () => controller.abort()
  request.signal.addEventListener("abort", abort, { once: true })
  const timer = setTimeout(abort, 5_000)
  const interrupted = new Promise<undefined>((resolve) => {
    controller.signal.addEventListener("abort", () => resolve(undefined), { once: true })
  })
  try {
    const read = async () => {
      let size = 0
      let body = ""
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) return body + decoder.decode()
        size += chunk.value.byteLength
        if (size > ActivityPrivateChannel.maxBodyBytes) return undefined
        body += decoder.decode(chunk.value, { stream: true })
      }
    }
    return await Promise.race([read(), interrupted])
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
    request.signal.removeEventListener("abort", abort)
    void reader.cancel().catch(() => undefined)
  }
}
