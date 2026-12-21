export * as ZCodeWireAssembly from "./wire-assembly"

/** Pinned upstream V4 (wire version 3) bounds. This is a single owned topic, not a multi-client router. */
const MAX_PHYSICAL_BYTES = 1024 * 1024
const MAX_LOGICAL_BYTES = 16 * 1024 * 1024
const MAX_FRAGMENTS = 1024
const ASSEMBLY_MS = 30_000
type Delivery = "initial" | "online" | "recovery"
type Envelope = {
  readonly wireVersion: 3
  readonly topic: string
  readonly subscriptionId: string
  readonly deliveryKind: Delivery
  readonly logicalFrameId: string
  readonly logicalFrameOrdinal: number
}
type Complete = Envelope & { readonly kind: "complete"; readonly frame: Record<string, unknown> }
type Staging = {
  readonly envelope: Envelope
  readonly count: number
  readonly size: number
  readonly checksum: string
  readonly started: number
  readonly fragments: Map<number, Buffer>
  bytes: number
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}
function id(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 512
}
const envelopeKeys = ["wireVersion", "topic", "subscriptionId", "deliveryKind", "logicalFrameId", "logicalFrameOrdinal", "kind"]
const only = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
function invalid(reason: string): never {
  throw new Error("ZCode wire qualification: " + reason)
}

// IEEE CRC-32; not an authentication primitive. The trusted process/route owns authorization.
const table = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
  return value >>> 0
})
function checksum(bytes: Uint8Array) {
  let value = 0xffffffff
  for (const byte of bytes) value = (value >>> 8) ^ table[(value ^ byte) & 255]!
  return ((value ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0")
}
function base64(value: unknown) {
  if (typeof value !== "string" || !value.length || value.length > MAX_PHYSICAL_BYTES ||
      value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return invalid("invalid base64")
  const bytes = Buffer.from(value, "base64")
  if (!bytes.length || bytes.toString("base64") !== value) return invalid("noncanonical base64")
  return bytes
}
function complete(envelope: Envelope, frame: unknown): Complete {
  if (!record(frame) || frame.topic !== envelope.topic || frame.subscriptionId !== envelope.subscriptionId)
    return invalid("logical identity mismatch")
  return { ...envelope, kind: "complete", frame }
}

export function make(options: { readonly topic: string; readonly subscriptionId: string; readonly now?: () => number }) {
  let stage: Staging | undefined
  let last: Envelope | undefined
  let failed = false
  const now = options.now ?? (() => performance.now())
  function checkExpiry() {
    if (stage && now() - stage.started >= ASSEMBLY_MS) invalid("fragment assembly expired")
  }
  function accept(value: unknown): Complete | undefined {
    checkExpiry()
    if (!record(value) || value.wireVersion !== 3 || value.topic !== options.topic ||
        value.subscriptionId !== options.subscriptionId || !id(value.logicalFrameId) ||
        !integer(value.logicalFrameOrdinal) || value.logicalFrameOrdinal === 0 ||
        (value.deliveryKind !== "initial" && value.deliveryKind !== "online" && value.deliveryKind !== "recovery"))
      return invalid("physical identity mismatch")
    const envelope: Envelope = {
      wireVersion: 3, topic: options.topic, subscriptionId: options.subscriptionId,
      deliveryKind: value.deliveryKind, logicalFrameId: value.logicalFrameId, logicalFrameOrdinal: value.logicalFrameOrdinal,
    }
    if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_PHYSICAL_BYTES) return invalid("physical frame too large")
    if (last && envelope.logicalFrameOrdinal <= last.logicalFrameOrdinal) return invalid("settled frame replay")
    if (stage && (stage.envelope.logicalFrameOrdinal !== envelope.logicalFrameOrdinal ||
        stage.envelope.logicalFrameId !== envelope.logicalFrameId || stage.envelope.deliveryKind !== envelope.deliveryKind))
      return invalid("incomplete frame superseded")
    if (value.kind === "complete") {
      if (stage || !only(value, [...envelopeKeys, "frame"])) return invalid("complete envelope mismatch")
      const result = complete(envelope, value.frame)
      last = envelope
      return result
    }
    if (value.kind !== "fragment" ||
        !only(value, [...envelopeKeys, "fragmentIndex", "fragmentCount", "logicalBytes", "checksum", "dataBase64"]) ||
        !integer(value.fragmentIndex) || !integer(value.fragmentCount) || value.fragmentCount < 1 ||
        value.fragmentCount > MAX_FRAGMENTS || value.fragmentIndex >= value.fragmentCount ||
        !integer(value.logicalBytes) || value.logicalBytes < value.fragmentCount || value.logicalBytes > MAX_LOGICAL_BYTES ||
        !record(value.checksum) || !only(value.checksum, ["algorithm", "value"]) ||
        value.checksum.algorithm !== "crc32" || typeof value.checksum.value !== "string" ||
        !/^[0-9a-f]{8}$/.test(value.checksum.value)) return invalid("invalid fragment metadata")
    const data = base64(value.dataBase64)
    const current = stage ??= {
      envelope, count: value.fragmentCount, size: value.logicalBytes, checksum: value.checksum.value,
      started: now(), fragments: new Map(), bytes: 0,
    }
    if (current.count !== value.fragmentCount || current.size !== value.logicalBytes || current.checksum !== value.checksum.value)
      return invalid("fragment metadata changed")
    const previous = current.fragments.get(value.fragmentIndex)
    if (previous) {
      if (!previous.equals(data)) return invalid("fragment conflict")
      return undefined
    }
    if (current.bytes + data.length > current.size) return invalid("fragment byte count exceeded")
    current.fragments.set(value.fragmentIndex, data)
    current.bytes += data.length
    if (current.fragments.size !== current.count) return undefined
    if (current.bytes !== current.size) return invalid("logical length mismatch")
    const logical = Buffer.concat(Array.from({ length: current.count }, (_, index) => current.fragments.get(index)!), current.bytes)
    if (checksum(logical) !== current.checksum) return invalid("checksum mismatch")
    let frame: unknown
    try { frame = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(logical)) }
    catch { return invalid("invalid logical JSON or UTF-8") }
    const result = complete(envelope, frame)
    stage = undefined
    last = envelope
    return result
  }
  function guard<A>(use: () => A): A {
    if (failed) return invalid("assembly unavailable")
    try { return use() } catch (error) { stage = undefined; failed = true; throw error }
  }
  return {
    accept: (value: unknown) => guard(() => accept(value)),
    /** EOF or terminal evidence cannot settle an incomplete logical frame. */
    assertDrained: () => guard(() => {
      checkExpiry()
      if (stage) invalid("incomplete logical frame")
    }),
  }
}
