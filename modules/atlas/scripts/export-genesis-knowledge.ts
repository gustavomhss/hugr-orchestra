import { createHash } from "node:crypto"
import { lstat, readFile, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, join } from "node:path"
import { id } from "../packages/kernel/src/index.ts"

// Run with a receipt from the native generation-read operator for the same configuration. This
// export is a search index over the approved bytes and never publishes or reclassifies claims.
const [configurationFile, readbackFile, output] = process.argv.slice(2)
if (!configurationFile || !readbackFile || !output || ![configurationFile, readbackFile, output].every(isAbsolute))
  throw new Error("Usage: bun export-genesis-knowledge.ts <configuration.json> <generation-readback.json> <index.json>")

const digest = /^[a-f0-9]{64}$/
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const json = async <T>(path: string): Promise<T> => JSON.parse(decoder.decode(await readFile(path))) as T
type Scope = { scope: string; manifest: string; entry: string; result: string; artifacts: number }
type Manifest = { kind: string; scope: string; entries: { key: string; artifact: string }[] }
type Artifact = { kind: string; key: string; scope: string; title: string; layer: number; result: string; receipt: string }
type Result = { kind: string; body: string; validity: string; authority: { basis: string }; evidence: string[]; gaps: string[] }
type Approval = { kind: string; reviews: string[]; inputs: { key: string; version: string }[] }
type Body = { kind: string; bytes: number[] }

const configuration = await json<{ generation: string; request: string }>(configurationFile)
const readback = await json<{ kind: string; generation: string; scopes: Scope[] }>(readbackFile)
const { mounts } = await json<{ mounts: { root: string; scope: string; manifest: string }[] }>(configuration.request)
if (readback.kind !== "generation" || !digest.test(readback.generation) ||
    readback.generation !== configuration.generation || readback.scopes.length !== 5 || mounts.length !== 5 ||
    new Set(readback.scopes.map((scope) => scope.scope)).size !== 5)
  throw new Error("Native readback does not match the configured Genesis generation")

const documents = (await Promise.all(readback.scopes.map(async (scope) => {
  const mount = mounts.find((row) => row.scope === scope.scope && row.manifest === scope.manifest)
  if (!mount) throw new Error("Missing mount for " + scope.scope)
  const cas = join(mount.root, ".atlas", "cas")
  const load = async <T>(hash: string): Promise<T> => {
    if (!digest.test(hash)) throw new Error("Invalid CAS identity")
    const path = join(cas, hash.slice(0, 2), hash)
    if (!(await lstat(path)).isFile()) throw new Error("Genesis CAS object is not a file")
    const value = await json<Parameters<typeof id>[0]>(path)
    if (id(value) !== hash) throw new Error("Genesis CAS identity mismatch " + hash)
    return value as T
  }

  const manifest = await load<Manifest>(scope.manifest)
  if (manifest.kind !== "ownership-manifest" || manifest.scope !== scope.scope ||
      manifest.entries.length !== scope.artifacts || new Set(manifest.entries.map((entry) => entry.key)).size !== scope.artifacts)
    throw new Error("Invalid Genesis manifest " + scope.scope)

  const rows = []
  for (const entry of manifest.entries) {
    const artifact = await load<Artifact>(entry.artifact)
    if (artifact.kind !== "ownership-artifact" || artifact.key !== entry.key || artifact.scope !== scope.scope)
      throw new Error("Invalid approved artifact " + entry.key)
    const result = await load<Result>(artifact.result)
    const approval = await load<Approval>(artifact.receipt)
    if (result.kind !== "ownership-result" || result.validity !== "supported" ||
        approval.kind !== "ownership-receipt" || approval.reviews.length < 2)
      throw new Error("Approval or result missing " + entry.key)
    const body = await load<Body>(result.body)
    if (body.kind !== "ownership-body" || !body.bytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255))
      throw new Error("Invalid result body " + entry.key)
    rows.push({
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
      reviews: approval.reviews,
      inputs: approval.inputs,
      evidence: result.evidence,
      gaps: result.gaps,
      text: decoder.decode(Uint8Array.from(body.bytes)),
    })
  }
  if (!rows.some((row) => row.key === scope.entry && row.result === scope.result))
    throw new Error("Scope entry differs from native readback " + scope.scope)
  return rows
}))).flat()

const bytes = new TextEncoder().encode(JSON.stringify({ kind: "knowledge", generation: readback.generation, documents }))
if (!(await lstat(dirname(output))).isDirectory()) throw new Error("Output directory does not exist")
await writeFile(output, bytes, { flag: "wx", mode: 0o600 })
console.log(JSON.stringify({ path: output, sha256: sha256(bytes), generation: readback.generation, documents: documents.length }))
