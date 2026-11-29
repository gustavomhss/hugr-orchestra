export * as ActivityStopCredential from "./activity-stop-credential"

import { randomBytes } from "node:crypto"
import { ActivityStopLocalTrust } from "./activity-stop-local-trust"

export type Identity = { readonly pid: number; readonly startTicks: string }
export type Scope = Identity & {
  readonly sidecarSessionID: string
  readonly previewDigest: string
}
export type Issue = Scope & { readonly expiresAt: number }
export type Consume = Scope & { readonly token: string }

const sessionID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const digest = /^[0-9a-f]{64}$/
const ticks = /^[1-9][0-9]{0,19}$/

export function decodeConsume(value: unknown): Consume | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const keys = ["sidecarSessionID", "pid", "startTicks", "previewDigest", "token"]
  if (Object.keys(record).length !== keys.length || keys.some((key) => !Object.hasOwn(record, key)) ||
    typeof record.sidecarSessionID !== "string" || typeof record.pid !== "number" || typeof record.startTicks !== "string" ||
    typeof record.previewDigest !== "string" || typeof record.token !== "string") return undefined
  const result = { sidecarSessionID: record.sidecarSessionID, pid: record.pid, startTicks: record.startTicks,
    previewDigest: record.previewDigest, token: record.token }
  return validScope(result) && digest.test(result.token) ? result : undefined
}

/**
 * Broker-local, ephemeral authorization. Only the authenticated Desktop may issue.
 * The transport must independently authenticate `caller`; request-body identity is not proof
 * of the caller. The broker must never expose this service to a caller that can choose `caller`.
 */
export function make(input: { readonly now?: () => number; readonly live?: (identity: Identity) => Promise<boolean> } = {}) {
  const now = input.now ?? Date.now
  const live = input.live ?? isLive
  const issued = new Map<string, Issue>()
  let highWater = 0
  const time = () => {
    const current = now()
    if (!Number.isSafeInteger(current) || current < 0) return undefined
    highWater = Math.max(highWater, current)
    return highWater
  }
  return {
    issue(request: Issue): string | undefined {
      const current = time()
      if (current === undefined || !validScope(request) || !Number.isSafeInteger(request.expiresAt) ||
        request.expiresAt <= current || request.expiresAt > current + 60_000) return undefined
      for (const [token, item] of issued) if (item.expiresAt <= current) issued.delete(token)
      if (issued.size >= 4096) return undefined
      const token = randomBytes(32).toString("hex")
      if (issued.has(token)) return undefined
      issued.set(token, { sidecarSessionID: request.sidecarSessionID, pid: request.pid, startTicks: request.startTicks,
        previewDigest: request.previewDigest, expiresAt: request.expiresAt })
      return token
    },
    async consume(request: Consume, caller: Identity): Promise<boolean> {
      if (!request || typeof request.token !== "string" || !digest.test(request.token)) return false
      const saved = issued.get(request.token)
      console.error("[stop-trace] credential", !!saved, saved?.pid === caller.pid, saved?.startTicks === caller.startTicks,
        saved?.sidecarSessionID === request.sidecarSessionID, saved?.previewDigest === request.previewDigest)
      // Remove before any asynchronous observation; concurrent attempts cannot both succeed.
      issued.delete(request.token)
      const current = time()
      if (!saved || current === undefined || current >= saved.expiresAt || !validScope(request) || !validIdentity(caller) ||
        request.sidecarSessionID !== saved.sidecarSessionID || request.pid !== saved.pid ||
        request.startTicks !== saved.startTicks || request.previewDigest !== saved.previewDigest ||
        caller.pid !== saved.pid || caller.startTicks !== saved.startTicks) return false
      try {
        if (!await live({ pid: saved.pid, startTicks: saved.startTicks })) return false
        const after = time()
        return after !== undefined && after < saved.expiresAt
      } catch {
        return false
      }
    },
  }
}

function validIdentity(identity: Identity) {
  return !!identity && Number.isSafeInteger(identity.pid) && identity.pid > 0 &&
    typeof identity.startTicks === "string" && ticks.test(identity.startTicks)
}

function validScope(scope: Scope) {
  return validIdentity(scope) && typeof scope.sidecarSessionID === "string" && sessionID.test(scope.sidecarSessionID) &&
    typeof scope.previewDigest === "string" && digest.test(scope.previewDigest)
}

async function isLive(identity: Identity) {
  return await ActivityStopLocalTrust.processBirth(identity.pid) === identity.startTicks
}
