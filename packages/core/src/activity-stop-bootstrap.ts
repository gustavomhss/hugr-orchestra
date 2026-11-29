export * as ActivityStopBootstrap from "./activity-stop-bootstrap"

import { createHash } from "node:crypto"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import type { ActivityStopQuery } from "@orchestra/schema/activity-stop-query"

const prefix = new TextEncoder().encode("ORCHESTRA-STOP-BOOTSTRAP-V1\n")
const encoder = new TextEncoder()
const decoder = new TextDecoder("utf-8", { fatal: true })
const tokenLength = 64
const socketLimit = 107
export const maxBytes = prefix.length + 2 + tokenLength + socketLimit + ActivityPrivateChannel.sessionFrameBytes
export const maxConsumeBytes = 1024

export function consumeSocketPath(issueSocket: string) {
  return `${issueSocket}.stop`
}

/** The broker token travels only in the inherited bootstrap pipe. */
export function encode(input: { frame: Uint8Array; socketPath: string; token: string }) {
  const socket = encoder.encode(input.socketPath)
  if (!validV2(input.frame) || !validToken(input.token) || socket.length === 0 || socket.length > socketLimit)
    throw new Error("Invalid Stop bootstrap")
  const payload = new Uint8Array(prefix.length + 2 + tokenLength + socket.length + input.frame.length)
  payload.set(prefix)
  new DataView(payload.buffer).setUint16(prefix.length, socket.length)
  payload.set(encoder.encode(input.token), prefix.length + 2)
  payload.set(socket, prefix.length + 2 + tokenLength)
  payload.set(input.frame, prefix.length + 2 + tokenLength + socket.length)
  return payload
}

export function decode(input: Uint8Array) {
  if (!prefix.every((byte, index) => input[index] === byte)) return undefined
  const offset = prefix.length + 2
  if (input.length <= offset + tokenLength || input.length > maxBytes) throw new Error("Invalid Stop bootstrap")
  const socketLength = new DataView(input.buffer, input.byteOffset, input.byteLength).getUint16(prefix.length)
  const frameOffset = offset + tokenLength + socketLength
  if (socketLength === 0 || socketLength > socketLimit || frameOffset >= input.length) throw new Error("Invalid Stop bootstrap")
  const token = decoder.decode(input.subarray(offset, offset + tokenLength))
  const socketPath = decoder.decode(input.subarray(offset + tokenLength, frameOffset))
  const frame = input.subarray(frameOffset)
  const sidecarSessionID = ActivityPrivateChannel.sessionIDFromFrame(frame)
  const humanID = ActivityPrivateChannel.humanIDFromFrame(frame)
  if (!validToken(token) || !sidecarSessionID || !humanID) throw new Error("Invalid Stop bootstrap")
  return { frame: Uint8Array.from(frame), socketPath, token, sidecarSessionID, humanID }
}

export function bootstrapDigest(input: { sidecarSessionID: string; humanID: string }) {
  return digest(["orchestra.activity.stop-bootstrap.v1", input.sidecarSessionID, input.humanID])
}

export function approvalDigest(input: { sidecarSessionID: string; humanID: string; preview: ActivityStopQuery.Preview }) {
  const preview = input.preview
  const entry = (item: ActivityStopQuery.Preview["selected"][number]) =>
    [item.recordID, item.treeID, item.generation, item.members, item.executable, item.owner, item.memberNames.map((member) => [member.id, member.name])]
  return digest(["orchestra.activity.stop-approval.v1", input.sidecarSessionID, input.humanID, preview.ownerID, preview.instanceID,
    preview.query, preview.token, preview.expiresAt, preview.selected.map(entry), preview.kept.map((item) => [entry(item), item.reason])])
}

export function validToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value)
}

function validV2(input: Uint8Array) {
  return Boolean(ActivityPrivateChannel.sessionIDFromFrame(input) && ActivityPrivateChannel.humanIDFromFrame(input))
}

function digest(input: unknown) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex")
}
