export * as ActivityStopQueryHuman from "./activity-stop-query-human"

import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import type { ActivityStopQueryAuthority } from "./activity-stop-query-authority"

const version = "orchestra.activity.stop-query-human.v1"
const sessionID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** Verify the desktop-owned child's proof. This does not consume an authority preview token. */
export function make(input: {
  readonly secret?: Uint8Array
  readonly verifier?: Pick<Awaited<ReturnType<typeof ActivityPrivateChannel.signer>>, "verifyArm">
  readonly humanID: string
  readonly sidecarSessionID?: string
  readonly now?: () => number
}): Parameters<typeof ActivityStopQueryAuthority.make>[0]["authorizeHuman"] {
  const secret = input.secret ? new Uint8Array(input.secret) : undefined
  const verifier = input.verifier
  if (!secret && !verifier) throw new Error("Activity query confirmation verifier is required")
  const now = input.now ?? Date.now
  const expectedHumanID = input.humanID
  const expectedSessionID = input.sidecarSessionID
  return async ({ humanID, proof, preview }) => {
    if ((secret && secret.length !== 32) || !validHuman(expectedHumanID) || humanID !== expectedHumanID ||
      (expectedSessionID !== undefined && !sessionID.test(expectedSessionID)) ||
      !proof || typeof proof !== "object" || Array.isArray(proof)) return false
    const supplied = proof as { version?: unknown; sidecarSessionID?: unknown; nonce?: unknown; body?: unknown; mac?: unknown }
    const candidate = { version: supplied.version, sidecarSessionID: supplied.sidecarSessionID,
      nonce: supplied.nonce, body: supplied.body, mac: supplied.mac }
    if (candidate.version !== version || typeof candidate.sidecarSessionID !== "string" || !sessionID.test(candidate.sidecarSessionID) ||
      (expectedSessionID !== undefined && candidate.sidecarSessionID !== expectedSessionID) ||
      typeof candidate.nonce !== "string" || typeof candidate.mac !== "string" || typeof candidate.body !== "string" ||
      Buffer.byteLength(candidate.body, "utf8") > ActivityPrivateChannel.maxBodyBytes) return false
    const current = now()
    const expiresAt = preview.expiresAt
    if (!Number.isSafeInteger(current) || !Number.isSafeInteger(expiresAt) ||
      expiresAt <= current || expiresAt > current + 60_000) return false
    try {
      const expectedBody = JSON.stringify({ version, sidecarSessionID: candidate.sidecarSessionID,
        decision: "affirmative", humanID, preview })
      const signer = verifier ?? await ActivityPrivateChannel.signer(secret!)
      if (!await signer.verifyArm("arm-request", ActivityPrivateChannel.stopQueryHumanPath, candidate.nonce, candidate.mac, candidate.body)) return false
      return candidate.body === expectedBody && now() < expiresAt
    } catch {
      return false
    }
  }
}

function validHuman(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && value.trim() === value
}
