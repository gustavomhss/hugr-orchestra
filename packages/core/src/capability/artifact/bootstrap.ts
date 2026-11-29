export * as ArtifactBootstrap from "./bootstrap"

import path from "node:path"
import { ActivityStopBootstrap } from "../../activity-stop-bootstrap"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"

const prefix = new TextEncoder().encode("ORCHESTRA-ARTIFACT-BOOTSTRAP-V1\n")
const decoder = new TextDecoder("utf-8", { fatal: true })
const encoder = new TextEncoder()

/** This envelope is sent only on the inherited private pipe, never argv or environment. */
export function encode(activity: Uint8Array, key: Uint8Array, socket: string) {
  const name = encoder.encode(socket)
  const checked = activityKey(activity)
  if (!checked || key.length !== 32 || !validSocket(socket)) {
    checked?.fill(0)
    throw new Error("Invalid artifact bootstrap")
  }
  checked.fill(0)
  const result = new Uint8Array(prefix.length + 4 + activity.length + 32 + name.length)
  result.set(prefix)
  const view = new DataView(result.buffer)
  view.setUint16(prefix.length, activity.length)
  view.setUint16(prefix.length + 2, name.length)
  result.set(activity, prefix.length + 4)
  result.set(key, prefix.length + 4 + activity.length)
  result.set(name, prefix.length + 4 + activity.length + 32)
  return result
}

export function decode(input: Uint8Array) {
  if (!prefix.every((value, index) => input[index] === value)) return undefined
  if (input.length < prefix.length + 4 + 32) throw new Error("Invalid artifact bootstrap")
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength)
  const activityLength = view.getUint16(prefix.length)
  const socketLength = view.getUint16(prefix.length + 2)
  const offset = prefix.length + 4
  if (activityLength > ActivityStopBootstrap.maxBytes || socketLength > 107 ||
    input.length !== offset + activityLength + 32 + socketLength) throw new Error("Invalid artifact bootstrap")
  const activity = Uint8Array.from(input.subarray(offset, offset + activityLength))
  const key = Uint8Array.from(input.subarray(offset + activityLength, offset + activityLength + 32))
  const socket = (() => {
    try { return decoder.decode(input.subarray(offset + activityLength + 32)) }
    catch {
      activity.fill(0)
      key.fill(0)
      throw new Error("Invalid artifact bootstrap")
    }
  })()
  const checked = (() => {
    try { return activityKey(activity) }
    catch {
      activity.fill(0)
      key.fill(0)
      throw new Error("Invalid artifact bootstrap")
    }
  })()
  if (!checked || !validSocket(socket)) {
    activity.fill(0)
    key.fill(0)
    checked?.fill(0)
    throw new Error("Invalid artifact bootstrap")
  }
  checked.fill(0)
  return { activity, key, socket }
}

function validSocket(socket: string) {
  return socket.startsWith("/run/") && path.posix.resolve(socket) === socket && path.posix.dirname(socket) !== "/run" &&
    !socket.includes("\0") && Buffer.byteLength(socket) <= 107
}

function activityKey(activity: Uint8Array) {
  const stop = ActivityStopBootstrap.decode(activity)
  try {
    return ActivityPrivateChannel.keyFromFrame(stop?.frame ?? activity)
  } finally {
    stop?.frame.fill(0)
  }
}
