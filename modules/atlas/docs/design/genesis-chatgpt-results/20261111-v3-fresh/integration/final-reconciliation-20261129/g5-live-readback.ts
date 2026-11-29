import { join } from "node:path"
import { Buffer } from "node:buffer"
import { asHash, id } from "../packages/kernel/src/index.ts"
import { composeRuntime } from "../packages/adapter-io/src/compose.ts"
import { createDiskStore } from "../packages/adapter-io/src/store.ts"
import { prepareClaimReceipts } from "../packages/adapter-io/src/claim-receipt.ts"
import { nativeCasDirectory, nativeRoot, nativeSha256 } from "../packages/adapter-io/src/genesis-native-io.ts"

type Reading = { scope: string; root: string; manifest: string; candidate: string; key: string; result: string; body_sha256: string; body_bytes: number }

const [folder, rawGeneration, requestPath] = process.argv.slice(2)
if (!folder || !rawGeneration || !requestPath || !/^[0-9a-f]{64}$/.test(rawGeneration)) throw new Error("ROOT generation and one read request required")
const generation = asHash(rawGeneration)
const root = nativeRoot(folder)
if ((await Bun.file(join(root, "ROOT.md")).text()).trim() !== "Genesis ROOT isolated activation") throw new Error("ROOT isolation marker required")
const read = await Bun.file(requestPath).json() as Reading
if (!Number.isInteger(read.body_bytes) || read.body_bytes <= 0 || read.body_bytes > 20_000) throw new Error("ROOT read exceeds the oracle bound")

const store = createDiskStore(nativeCasDirectory(root))
const selected = store.loadProjection()
const rows = [...(selected?.current.values() ?? [])].filter(row => row.scope === "genesis-root" && row.slot === "ownership")
if (rows.length !== 1) throw new Error("ROOT current generation missing or ambiguous")
const claims = prepareClaimReceipts(store, rows[0]!)
if ("rejected" in claims) throw new Error(claims.rejected)
const holder = claims.claims.find(claim => id(claim.fact) === rows[0]!.contentHash)
if (holder?.fact.kind !== "advisory" || holder.fact.claimNorm !== "Genesis ROOT generation " + generation) throw new Error("ROOT publication changed")
const selection = store.get(generation) as { domains?: Array<{ scope: string; manifest: string; candidate: string }> } | undefined
if (!selection || id(selection) !== generation || selection.domains?.length !== 5 ||
    !selection.domains.some(domain => domain.scope === read.scope && domain.manifest === read.manifest && domain.candidate === read.candidate))
  throw new Error("ROOT desired domain pin is not current")

const runtime = composeRuntime(nativeRoot(read.root))
if (runtime.readRefusal !== undefined) throw new Error("ROOT domain provenance refused")
const index = runtime.ownership.index(read.scope, "entry")
if (index.kind !== "index" || index.manifest !== read.manifest) throw new Error("ROOT domain index does not match the current scoped manifest")
const result = runtime.ownership.read({scope: read.scope, key: read.key, maxBytes: read.body_bytes})
if (result.kind !== "ready" || result.historical || result.manifest !== read.manifest || result.result !== read.result)
  throw new Error("ROOT domain read does not match the frozen result")
const digest = nativeSha256(new TextEncoder().encode(result.body))
if (digest !== read.body_sha256 || Buffer.byteLength(result.body) !== read.body_bytes) throw new Error("ROOT frozen consumer body changed")
if (store.loadProjection()?.current.get(rows[0]!.nodeKey)?.contentHash !== rows[0]!.contentHash) throw new Error("ROOT publication changed during the read")
console.log(JSON.stringify({
  generation, scope: read.scope, candidate: read.candidate, manifest: read.manifest,
  index: {broad_need: "entry", key: index.key, result: index.result}, key: read.key,
  result: result.result, receipt: result.receipt, body_sha256: digest, body_bytes: read.body_bytes, historical: false, body: result.body,
}))
