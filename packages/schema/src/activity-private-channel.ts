export * as ActivityPrivateChannel from "./activity-private-channel"

export const option = "activity-approval-stdin"
export const path = "/_orchestra-activity/v1/probe"
export const mount = "/_orchestra-activity/v1"
export const inspectArmPath = `${mount}/arm-inspect`
export const previewPath = `${mount}/arm-preview`
export const confirmPath = `${mount}/arm-confirm`
export const applyStatePath = `${mount}/apply-state`
export const applyPreviewPath = `${mount}/apply-preview`
export const applyConfirmPath = `${mount}/apply-confirm`
export const restoreStatePath = `${mount}/restore-state`
export const restorePreviewPath = `${mount}/restore-preview`
export const restoreConfirmPath = `${mount}/restore-confirm`
export const moveStatePath = `${mount}/move-state`
export const movePreviewPath = `${mount}/move-preview`
export const moveConfirmPath = `${mount}/move-confirm`
export const stopPreviewPath = `${mount}/stop-preview`
export const stopConfirmPath = `${mount}/stop-confirm`
export const stopQueryHumanPath = `${mount}/stop-query-human`
export const stopQueryPreviewPath = `${mount}/stop-query-preview`
export const stopQueryConfirmPath = `${mount}/stop-query-confirm`
export const stopCredentialIssuePath = `${mount}/stop-credential-issue`
export const stopCredentialConsumePath = `${mount}/stop-credential-consume`
export const emptyPreviewPath = `${mount}/empty-preview`
export const emptyConfirmPath = `${mount}/empty-confirm`
export const emptyStatePath = `${mount}/empty-state`
export const freezeStatePath = `${mount}/freeze-state`
export const freezePreviewPath = `${mount}/freeze-preview`
export const freezeConfirmPath = `${mount}/freeze-confirm`
export const attestPairsPath = `${mount}/attest-pairs`
export const attestBindPath = `${mount}/attest-bind`
export const attestPreviewPath = `${mount}/attest-preview`
export const attestApprovePath = `${mount}/attest-approve`
export const attestConfirmPath = `${mount}/attest-confirm`
export const maxBodyBytes = 96 * 1024
export const nonceHeader = "x-orchestra-activity-nonce"
export const macHeader = "x-orchestra-activity-mac"

const keyBytes = 32
const encoder = new TextEncoder()
const prefix = encoder.encode("ORCHESTRA-ACTIVITY-APPROVAL-V1\n")
const sessionPrefix = encoder.encode("ORCHESTRA-ACTIVITY-APPROVAL-V2\n")
const hex256 = /^[a-f0-9]{64}$/
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const frameBytes = prefix.length + keyBytes
export const sessionFrameBytes = sessionPrefix.length + keyBytes + 36 + 2 + 160

export function frame(secret: Uint8Array, sidecarSessionID?: string, humanID?: string) {
  if (secret.length !== keyBytes) throw new Error("Invalid activity channel key length")
  if ((sidecarSessionID === undefined) !== (humanID === undefined) ||
    sidecarSessionID !== undefined && (!uuid.test(sidecarSessionID) || !humanID || !humanID.trim() ||
      humanID.length > 160 || encoder.encode(humanID).length > 160 || humanID.trim() !== humanID))
    throw new Error("Invalid activity channel session identity")
  const human = humanID === undefined ? undefined : encoder.encode(humanID)
  const encoded = new Uint8Array(human ? sessionPrefix.length + keyBytes + 36 + 2 + human.length : frameBytes)
  const header = human ? sessionPrefix : prefix
  encoded.set(header)
  encoded.set(secret, header.length)
  if (sidecarSessionID !== undefined && human) {
    encoded.set(encoder.encode(sidecarSessionID), header.length + keyBytes)
    new DataView(encoded.buffer).setUint16(header.length + keyBytes + 36, human.length)
    encoded.set(human, header.length + keyBytes + 38)
  }
  return encoded
}

export function keyFromFrame(input: Uint8Array) {
  if (input.length === frameBytes && prefix.every((byte, index) => input[index] === byte)) return input.slice(prefix.length)
  if (sessionFrameIdentity(input))
    return input.slice(sessionPrefix.length, sessionPrefix.length + keyBytes)
  return undefined
}

export function sessionIDFromFrame(input: Uint8Array) {
  if (!sessionFrameIdentity(input)) return undefined
  return new TextDecoder("utf-8", { fatal: true }).decode(input.subarray(sessionPrefix.length + keyBytes, sessionPrefix.length + keyBytes + 36))
}

export function humanIDFromFrame(input: Uint8Array) {
  if (!sessionFrameIdentity(input)) return undefined
  try {
    const offset = sessionPrefix.length + keyBytes + 36
    const length = new DataView(input.buffer, input.byteOffset, input.byteLength).getUint16(offset)
    return new TextDecoder("utf-8", { fatal: true }).decode(input.subarray(offset + 2, offset + 2 + length))
  } catch {
    return undefined
  }
}

function sessionFrameIdentity(input: Uint8Array) {
  if (input.length < sessionPrefix.length + keyBytes + 38 || input.length > sessionFrameBytes ||
    !sessionPrefix.every((byte, index) => input[index] === byte)) return false
  try {
    const offset = sessionPrefix.length + keyBytes
    const sidecarSessionID = new TextDecoder("utf-8", { fatal: true }).decode(input.subarray(offset, offset + 36))
    const length = new DataView(input.buffer, input.byteOffset, input.byteLength).getUint16(offset + 36)
    if (!uuid.test(sidecarSessionID) || length === 0 || length > 160 || input.length !== offset + 38 + length) return false
    const humanID = new TextDecoder("utf-8", { fatal: true }).decode(input.subarray(offset + 38))
    return humanID.length > 0 && humanID.length <= 160 && humanID.trim() === humanID
  } catch {
    return false
  }
}

export function nonce() {
  return hex(crypto.getRandomValues(new Uint8Array(keyBytes)))
}

export function applyNonce() {
  return Date.now().toString(16).padStart(12, "0") + nonce().slice(12)
}

type Direction = "probe-request" | "probe-response"
export type ArmDirection = "arm-request" | "arm-response"
export type ArmPath = typeof inspectArmPath | typeof previewPath | typeof confirmPath | typeof stopPreviewPath | typeof stopConfirmPath |
  typeof stopQueryHumanPath | typeof stopQueryPreviewPath | typeof stopQueryConfirmPath |
  typeof stopCredentialIssuePath |
  typeof applyStatePath | typeof applyPreviewPath | typeof applyConfirmPath |
  typeof restoreStatePath | typeof restorePreviewPath | typeof restoreConfirmPath |
  typeof moveStatePath | typeof movePreviewPath | typeof moveConfirmPath |
  typeof emptyPreviewPath | typeof emptyConfirmPath | typeof emptyStatePath |
  typeof freezeStatePath | typeof freezePreviewPath | typeof freezeConfirmPath | typeof attestPairsPath | typeof attestBindPath | typeof attestPreviewPath | typeof attestApprovePath | typeof attestConfirmPath

export async function signer(secret: Uint8Array) {
  if (secret.length !== keyBytes) throw new Error("Invalid activity channel key length")
  const key = await crypto.subtle.importKey("raw", new Uint8Array(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"])
  const message = (direction: Direction, nonce: string) => encoder.encode(JSON.stringify([path, direction, nonce]))
  const armMessage = (direction: ArmDirection, endpoint: ArmPath, nonce: string, body: string) =>
    encoder.encode(JSON.stringify([endpoint, direction, nonce, body]))
  const attestationMessage = (preview: {
    readonly previewID: string
    readonly kind: string
    readonly target: { readonly targetID: string; readonly generation: string }
    readonly objectIdentity: string
    readonly statement: string
    readonly expiresAt: number
    readonly request: unknown
  }) => encoder.encode(JSON.stringify([
    "orchestra-activity-human-attestation-v1", preview.previewID, preview.kind, preview.target.targetID,
    preview.target.generation, preview.objectIdentity, preview.statement, preview.expiresAt, canonicalJSON(preview.request),
  ]))
  return {
    async sign(direction: Direction, nonce: string) {
      if (!hex256.test(nonce)) throw new Error("Invalid activity channel nonce")
      return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, message(direction, nonce))))
    },
    async verify(direction: Direction, nonce: string | null, mac: string | null) {
      if (!nonce || !mac || !hex256.test(nonce) || !hex256.test(mac)) return false
      const bytes = Uint8Array.from({ length: keyBytes }, (_value, index) => Number.parseInt(mac.slice(index * 2, index * 2 + 2), 16))
      return crypto.subtle.verify("HMAC", key, new Uint8Array(bytes), message(direction, nonce))
    },
    async signArm(direction: ArmDirection, endpoint: ArmPath, nonce: string, body: string) {
      if (!hex256.test(nonce)) throw new Error("Invalid activity channel nonce")
      return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, armMessage(direction, endpoint, nonce, body))))
    },
    async verifyArm(direction: ArmDirection, endpoint: ArmPath, nonce: string | null, mac: string | null, body: string) {
      if (!nonce || !mac || !hex256.test(nonce) || !hex256.test(mac)) return false
      const bytes = Uint8Array.from({ length: keyBytes }, (_value, index) => Number.parseInt(mac.slice(index * 2, index * 2 + 2), 16))
      return crypto.subtle.verify("HMAC", key, new Uint8Array(bytes), armMessage(direction, endpoint, nonce, body))
    },
    async signAttestation(preview: Parameters<typeof attestationMessage>[0]) {
      return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, attestationMessage(preview))))
    },
    async verifyAttestation(preview: Parameters<typeof attestationMessage>[0], signature: string) {
      if (!hex256.test(signature)) return false
      const bytes = Uint8Array.from({ length: keyBytes }, (_value, index) => Number.parseInt(signature.slice(index * 2, index * 2 + 2), 16))
      return crypto.subtle.verify("HMAC", key, new Uint8Array(bytes), attestationMessage(preview))
    },
  }
}

function hex(data: Uint8Array) {
  return Array.from(data, (byte) => byte.toString(16).padStart(2, "0")).join("")
}

function canonicalJSON(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null"
  if (Array.isArray(value)) return "[" + value.map(canonicalJSON).join(",") + "]"
  return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonicalJSON((value as Record<string, unknown>)[key])).join(",") + "}"
}
