export * as ActivityStopQueryHuman from "./activity-stop-query-human"

import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import type { ActivityStopQueryAuthority } from "./activity-stop-query-authority"

const version = "orchestra.activity.stop-query-human.v1"
const sessionID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** Verify the desktop-owned child's proof. This does not consume an authority preview token. */
export function make(input: {
  readonly secret: Uint8Array
  readonly humanID: string
  readonly sidecarSessionID?: string
  readonly now?: () => number
}): Parameters<typeof ActivityStopQueryAuthority.make>[0]["authorizeHuman"] {
  const secret = new Uint8Array(input.secret)
  const now = input.now ?? Date.now
  return async ({ humanID, proof, preview }) => {
    if (secret.length !== 32 || !validHuman(input.humanID) || humanID !== input.humanID ||
      (input.sidecarSessionID !== undefined && !sessionID.test(input.sidecarSessionID)) ||
      !proof || typeof proof !== "object" || Array.isArray(proof)) return false
    const candidate = proof as { version?: unknown; sidecarSessionID?: unknown; nonce?: unknown; body?: unknown; mac?: unknown }
    if (candidate.version !== version || typeof candidate.sidecarSessionID !== "string" || !sessionID.test(candidate.sidecarSessionID) ||
      (input.sidecarSessionID !== undefined && candidate.sidecarSessionID !== input.sidecarSessionID) ||
      typeof candidate.nonce !== "string" || typeof candidate.mac !== "string" || typeof candidate.body !== "string" ||
      Buffer.byteLength(candidate.body, "utf8") > ActivityPrivateChannel.maxBodyBytes) return false
    const current = now()
    if (!Number.isSafeInteger(current) || !Number.isSafeInteger(preview.expiresAt) ||
      preview.expiresAt <= current || preview.expiresAt > current + 60_000) return false
    try {
      const signer = await ActivityPrivateChannel.signer(secret)
      if (!await signer.verifyArm("arm-request", ActivityPrivateChannel.stopQueryHumanPath, candidate.nonce, candidate.mac, candidate.body)) return false
      return candidate.body === JSON.stringify({ version, sidecarSessionID: candidate.sidecarSessionID,
        decision: "affirmative", humanID, preview }) && now() < preview.expiresAt
    } catch {
      return false
    }
  }
}

function validHuman(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && value.trim() === value
}
