export * as ArtifactCustodyChannel from "./custody-channel"

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import type { WorktreeProvider } from "./worktree-provider"

const path = "/_orchestra-artifact-custody/v1"
const limit = 16 * 1024 * 1024
const hex = /^[a-f0-9]{64}$/
const registration = /^[A-Za-z0-9_-]{1,160}$/
const digest = (body: Uint8Array) => createHash("sha256").update(body).digest("hex")
const mac = (key: Uint8Array, values: readonly (string | number)[]) =>
  createHmac("sha256", key).update(JSON.stringify(["orchestra-artifact-custody-v1", ...values])).digest("hex")
const equal = (a: string, b: string) => hex.test(a) && hex.test(b) && timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"))

/** Derive a capability that can sign artifact requests but cannot sign Activity operations. */
export function deriveKey(secret: Uint8Array) {
  if (secret.byteLength !== 32) throw new Error("Invalid custody key")
  return new Uint8Array(createHmac("sha256", secret).update("orchestra-artifact-custody-key-v1").digest())
}

/** The secret is supplied only by the trusted process supervising the custody service. */
export function handler(secret: Uint8Array, provider: WorktreeProvider) {
  if (secret.byteLength !== 32) throw new Error("Invalid artifact custody key")
  const key = Uint8Array.from(secret)
  const seen = new Map<string, number>()
  let latest = 0
  const reject = () => new Response(null, { status: 403, headers: { "cache-control": "no-store" } })
  const admit = (request: Request) => {
    const url = new URL(request.url)
    if (url.pathname !== path) return undefined
    if (request.method !== "POST" || url.search || request.headers.has("origin") || request.headers.has("transfer-encoding")) return undefined
    const operation = request.headers.get("x-artifact-operation") ?? ""
    const id = request.headers.get("x-artifact-registration") ?? ""
    const hash = request.headers.get("x-artifact-hash") ?? ""
    const nonce = request.headers.get("x-artifact-nonce") ?? ""
    const length = request.headers.get("content-length") ?? ""
    const supplied = request.headers.get("x-artifact-mac") ?? ""
    const bytes = request.headers.get("x-artifact-bytes") ?? ""
    if (!registration.test(id) || !hex.test(hash) || !hex.test(nonce) || !/^(0|[1-9][0-9]*)$/.test(length) ||
      !/^(0|[1-9][0-9]*)$/.test(bytes) || Number(length) > limit || Number(bytes) > limit ||
      !["publish", "read", "authorize", "registrations"].includes(operation) || ((operation === "read" || operation === "registrations") && Number(length) !== 0) ||
      ((operation === "publish" || operation === "authorize") && length !== bytes) ||
      (operation === "authorize" && Number(length) > 4096)) return undefined
    latest = Math.max(latest, Date.now())
    const issued = Number.parseInt(nonce.slice(0, 12), 16)
    if (issued > latest + 60_000 || issued < latest - 60_000 || seen.has(nonce)) return undefined
    for (const [value, time] of seen) if (time < latest - 60_000) seen.delete(value)
    if (seen.size >= 4096) return undefined
    const bodyDigest = operation !== "read" ? hash : digest(new Uint8Array())
    if (!equal(supplied, mac(key, ["request", operation, id, hash, nonce, bytes, length, bodyDigest]))) return undefined
    seen.set(nonce, issued)
    return async (request: Request) => {
      const body = await readBounded(request, Number(length))
      if (!body || digest(body) !== bodyDigest) return reject()
      if (request.signal.aborted) return reject()
      try {
        const result = operation === "registrations"
          ? new TextEncoder().encode(JSON.stringify(await provider.registrations?.() ?? []))
          : operation === "publish"
          ? new TextEncoder().encode(await provider.publish({ registrationID: id, hash, data: body }))
          : operation === "authorize" ? new TextEncoder().encode(await (async () => {
            const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body))
            if (!value || typeof value !== "object" || Object.keys(value).sort().join(",") !== "directory,projectID" ||
              !("projectID" in value) || typeof value.projectID !== "string" || !("directory" in value) ||
              typeof value.directory !== "string" || !provider.authorize) throw new Error("Invalid authorization request")
            return await provider.authorize({ registrationID: id, projectID: value.projectID, directory: value.directory }) ? "allowed" : "denied"
          })()) : await provider.read({ registrationID: id, hash, bytes: Number(bytes) })
        if (result.byteLength > limit) return reject()
        const signature = mac(key, ["response", operation, id, hash, nonce, result.byteLength, digest(result)])
        return new Response(Uint8Array.from(result), { status: 200, headers: { "cache-control": "no-store", "content-length": result.byteLength.toString(), "x-artifact-mac": signature } })
      } catch {
        return new Response(null, { status: 409, headers: { "cache-control": "no-store" } })
      }
    }
  }
  return Object.assign(async (request: Request): Promise<Response | undefined> => {
    if (new URL(request.url).pathname !== path) return undefined
    const accepted = admit(request)
    return accepted ? accepted(request) : reject()
  }, { admit })
}

/** Kept in the trusted host; never expose this provider or its secret to a renderer or model. */
export function client(secret: Uint8Array, send: (request: Request) => Promise<Response>): WorktreeProvider {
  if (secret.byteLength !== 32) throw new Error("Invalid artifact custody key")
  const key = Uint8Array.from(secret)
  const call = async (operation: "publish" | "read" | "authorize" | "registrations", id: string, hash: string, bytes: number, body: Uint8Array) => {
    if (!registration.test(id) || !hex.test(hash) || !Number.isSafeInteger(bytes) || bytes < 0 || bytes > limit || body.byteLength > limit)
      throw new Error("Invalid artifact custody request")
    if (operation !== "read" && (body.byteLength !== bytes || digest(body) !== hash))
      throw new Error("Invalid artifact custody request")
    const nonce = Date.now().toString(16).padStart(12, "0") + randomBytes(26).toString("hex")
    const length = body.byteLength.toString()
    const signature = mac(key, ["request", operation, id, hash, nonce, bytes.toString(), length, digest(body)])
    const response = await send(new Request("http://localhost" + path, { method: "POST", headers: {
      "content-length": length, "x-artifact-operation": operation, "x-artifact-registration": id,
      "x-artifact-hash": hash, "x-artifact-nonce": nonce, "x-artifact-bytes": bytes.toString(), "x-artifact-mac": signature,
    }, ...(body.byteLength ? { body: Uint8Array.from(body) } : {}) }))
    if (response.status !== 200) throw new Error("Artifact custody unavailable")
    const responseLength = response.headers.get("content-length") ?? ""
    if (!/^(0|[1-9][0-9]*)$/.test(responseLength) || Number(responseLength) > limit ||
      (operation === "read" && Number(responseLength) !== bytes) || (operation !== "read" && Number(responseLength) > (operation === "registrations" ? 16384 : 9)))
      throw new Error("Artifact custody response invalid")
    const result = await readBounded(response, Number(responseLength))
    if (!result || !equal(response.headers.get("x-artifact-mac") ?? "", mac(key,
      ["response", operation, id, hash, nonce, result.byteLength, digest(result)]))) throw new Error("Artifact custody response invalid")
    return result
  }
  return {
    async registrations() {
      const empty = new Uint8Array()
      const result: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(
        await call("registrations", "bootstrap", digest(empty), 0, empty)))
      if (!Array.isArray(result) || result.length > 8 || result.some((item) => !item || typeof item !== "object" ||
        Object.keys(item).sort().join(",") !== "directory,projectID,registrationID,repository" ||
        typeof item.registrationID !== "string" || !registration.test(item.registrationID) ||
        typeof item.projectID !== "string" || typeof item.directory !== "string" || typeof item.repository !== "string"))
        throw new Error("Artifact custody response invalid")
      return result as { registrationID: string; projectID: string; directory: string; repository: string }[]
    },
    async authorize(input) {
      const body = new TextEncoder().encode(JSON.stringify({ projectID: input.projectID, directory: input.directory }))
      if (body.byteLength > 4096) throw new Error("Invalid artifact custody request")
      const result = new TextDecoder().decode(await call("authorize", input.registrationID, digest(body), body.byteLength, body))
      if (result !== "allowed" && result !== "denied") throw new Error("Artifact custody response invalid")
      return result === "allowed"
    },
    async publish(input) {
      const result = new TextDecoder().decode(await call("publish", input.registrationID, input.hash, input.data.byteLength, input.data))
      if (result !== "published" && result !== "existing") throw new Error("Artifact custody response invalid")
      return result
    },
    async read(input) {
      const result = await call("read", input.registrationID, input.hash, input.bytes, new Uint8Array())
      if (digest(result) !== input.hash) throw new Error("Artifact custody response invalid")
      return result
    },
  }
}

async function readBounded(message: Request | Response, expected: number) {
  if (!message.body) return expected === 0 ? new Uint8Array() : undefined
  const reader = message.body.getReader()
  const result = new Uint8Array(expected)
  let offset = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) return offset === expected ? result : undefined
      if (offset + chunk.value.byteLength > expected) return undefined
      result.set(chunk.value, offset)
      offset += chunk.value.byteLength
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}
