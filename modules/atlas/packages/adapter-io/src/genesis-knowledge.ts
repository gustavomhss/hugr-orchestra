import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { lstat, open } from "node:fs/promises"
import { join } from "node:path"
import { id } from "@atlas/kernel"
import { isContainedIn } from "./containment.js"

type Mount = { root: string; scope: string; manifest: string }
type Scope = { scope: string; manifest: string; entry: string; result: string; artifacts: number }
type Manifest = { kind: string; scope: string; entries: { key: string; artifact: string }[] }
type Artifact = { kind: string; key: string; scope: string; title: string; layer: number; result: string; receipt: string }
type Result = { kind: string; body: string; validity: string; authority: { basis: string }; evidence: string[]; gaps: string[] }
type Receipt = { kind: string; reviews: string[]; inputs: { key: string; version: string }[] }
type Body = { kind: string; bytes: number[] }
type Review = { kind: string; result: string; reviewer: string; verdict: string; provenance: string }

// Match the native store limit, including the serialized byte arrays in ownership bodies.
const maxCasBytes = 64 * 1024 * 1024
const digest = /^[a-f0-9]{64}$/
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** Derive the search projection from the manifest identities returned by the governed reader. */
export async function readGenesisKnowledge(scopes: readonly Scope[], mounts: readonly Mount[]) {
  // Limit open files across all scopes, documents and review batches in this read.
  let available = 32
  const waiting: (() => void)[] = []
  const read = async <T>(cas: string, hash: string) => {
    if (available === 0) await new Promise<void>((resolve) => waiting.push(resolve))
    else available--
    try {
      return await readObject<T>(cas, hash)
    } finally {
      const next = waiting.shift()
      if (next) next()
      else available++
    }
  }
  const rows = await Promise.all(scopes.map(async (scope) => {
    const matching = mounts.filter((mount) => mount.scope === scope.scope && mount.manifest === scope.manifest)
    const [mount] = matching
    if (!mount || matching.length !== 1) throw new Error("Missing or duplicate Genesis mount")
    const cas = join(mount.root, ".atlas", "cas")
    const manifest = await read<Manifest>(cas, scope.manifest)
    if (manifest.kind !== "ownership-manifest" || manifest.scope !== scope.scope ||
        manifest.entries.length !== scope.artifacts || new Set(manifest.entries.map((entry) => entry.key)).size !== scope.artifacts)
      throw new Error("Invalid Genesis manifest")
    const documents = []
    // Bound concurrent file reads while avoiding a serial filesystem round trip per document.
    for (let offset = 0; offset < manifest.entries.length; offset += 4) {
      const batch = await Promise.all(manifest.entries.slice(offset, offset + 4).map(async (entry) => {
        const artifact = await read<Artifact>(cas, entry.artifact)
        if (artifact.kind !== "ownership-artifact" || artifact.key !== entry.key || artifact.scope !== scope.scope)
          throw new Error("Invalid Genesis artifact")
        const [result, receipt] = await Promise.all([
          read<Result>(cas, artifact.result),
          read<Receipt>(cas, artifact.receipt),
        ])
        if (result.kind !== "ownership-result" || result.validity !== "supported" ||
            receipt.kind !== "ownership-receipt" || receipt.reviews.length < 2)
          throw new Error("Missing Genesis result or review receipt")
        const [reviews, body] = await Promise.all([
          (async () => {
            const reviews = []
            for (let offset = 0; offset < receipt.reviews.length; offset += 8) {
              reviews.push(...await Promise.all(receipt.reviews.slice(offset, offset + 8).map(async (hash) => {
                const review = await read<Review>(cas, hash)
                if (review.kind !== "ownership-review" || review.result !== artifact.result || review.verdict !== "pass")
                  throw new Error("Invalid Genesis review binding")
                return { hash, reviewer: review.reviewer, provenance: review.provenance }
              })))
            }
            return reviews
          })(),
          read<Body>(cas, result.body),
        ])
        if (body.kind !== "ownership-body" || !body.bytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255))
          throw new Error("Invalid Genesis body")
        return {
          scope: scope.scope,
          key: entry.key,
          title: artifact.title,
          layer: artifact.layer,
          manifest: scope.manifest,
          artifact: entry.artifact,
          result: artifact.result,
          body: result.body,
          authority: result.authority.basis,
          receipt: artifact.receipt,
          reviews,
          inputs: receipt.inputs,
          evidence: result.evidence,
          gaps: result.gaps,
          text: decoder.decode(Uint8Array.from(body.bytes)),
        }
      }))
      documents.push(...batch)
    }
    if (!documents.some((document) => document.key === scope.entry && document.result === scope.result))
      throw new Error("Genesis scope entry differs from native readback")
    return documents
  }))
  return rows.flat()
}

// Cache the successful identity check only. Always reopen the file, fingerprint its exact
// bytes and decode a fresh value. Equal sizes, timestamps or paths never establish a hit.
const verified = new Map<string, string>()
const maxIdentities = 2048

async function readObject<T>(cas: string, hash: string): Promise<T> {
  if (!digest.test(hash)) throw new Error("Invalid Genesis CAS identity")
  const path = join(cas, hash.slice(0, 2), hash)
  if (!isContainedIn(cas, path)) throw new Error("Invalid Genesis CAS path")
  const bytes = await readGenesisBytes(path, maxCasBytes)
  const fingerprint = createHash("sha256").update(bytes).digest("hex")
  const value = JSON.parse(decoder.decode(bytes)) as Parameters<typeof id>[0]
  if (verified.get(hash) !== fingerprint) {
    if (id(value) !== hash) throw new Error("Genesis CAS identity mismatch")
    verified.set(hash, fingerprint)
    if (verified.size > maxIdentities) {
      const oldest = verified.keys().next().value
      if (oldest !== undefined) verified.delete(oldest)
    }
  }
  return value as T
}

/** Read a regular local Genesis file without following the final symlink or reading past its byte limit. */
export async function readGenesisJSON(path: string, maxBytes: number): Promise<unknown> {
  return JSON.parse(decoder.decode(await readGenesisBytes(path, maxBytes))) as unknown
}

async function readGenesisBytes(path: string, maxBytes: number) {
  const before = await lstat(path)
  if (!before.isFile() || before.size > maxBytes) throw new Error("Invalid Genesis file")
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
  const file = await open(path, flags)
  try {
    const metadata = await file.stat()
    if (!metadata.isFile() || metadata.size !== before.size || metadata.ino !== before.ino || metadata.dev !== before.dev)
      throw new Error("Genesis file changed")
    // Read at most the measured size plus one byte, even if the file grows after stat.
    const bytes = Buffer.alloc(metadata.size + 1)
    let length = 0
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, length)
      if (!bytesRead) break
      length += bytesRead
    }
    if (length !== metadata.size) throw new Error("Genesis file changed")
    return bytes.subarray(0, length)
  } finally {
    await file.close()
  }
}
