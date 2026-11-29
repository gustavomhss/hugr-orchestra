from hashlib import sha256
from pathlib import Path

base = Path('/private/tmp/orchestra-s5-runtime-prepare/modules/atlas/scripts/genesis-root-isolated-parallel.ts')
source = base.read_text()
assert sha256(source.encode()).hexdigest() == 'd6d0866a17d32b64b128adbdfa5091f52811f12b99cb8c6c9f3b8621fe0fe2a6'
source = 'import { genPath, generations } from "../packages/adapter-io/src/sidecar.ts"\nimport { IDENTITY_SCHEMA } from "../packages/adapter-io/src/identity-schema.ts"\n' + source
source = source.replace('import type { GroundedFact, OwnershipManifest }', 'import type { CurrentNode, GroundedFact, OwnershipManifest }')
source = source.replace('"historical","status"].includes', '"historical","status","recover"].includes')
start = source.index('function carrier(')
end = source.index('\nfunction donor(',start)
source = source[:start] + '''function rootRow(nodes: Iterable<CurrentNode>) {
  const rows = [...nodes].filter(row => row.scope === scope && row.slot === "ownership")
  if (rows.length > 1) throw new Error("root selection ambiguous")
  return rows[0]
}

function fromRow(row: CurrentNode) {
  const prepared = prepareClaimReceipts(store, row)
  if ("rejected" in prepared) throw new Error(prepared.rejected)
  const fact = prepared.claims.find(entry => id(entry.fact) === row.contentHash)?.fact
  if (fact?.kind !== "advisory" || fact.scope !== scope || !fact.claimNorm.startsWith(prefix)) throw new Error("root generation not published")
  const generation = fact.claimNorm.slice(prefix.length) as Hash
  nativeDigest(generation,64,"root generation")
  requireSelection(generation)
  return generation
}

function carrier() {
  const row = rootRow(store.loadProjection()?.current.values() ?? [])
  return { generation: row ? fromRow(row) : null }
}

const sidecar = join(root, ".atlas")

async function historicalCarrier(asked: Hash) {
  const current = carrier().generation
  if (current === asked) throw new Error("root historical generation must be a predecessor")
  let next = current
  const visited = new Set<Hash>()
  while (next !== null && next !== asked) {
    if (visited.has(next)) throw new Error("root history cycle")
    visited.add(next)
    next = requireSelection(next).parent
  }
  if (next !== asked) throw new Error("root generation outside current history")
  for (const version of generations(sidecar, "projection")) {
    const raw = await Bun.file(genPath(sidecar,"projection",version)).json()
    if (raw?.identity !== IDENTITY_SCHEMA || raw?.gen !== version || !Array.isArray(raw?.current) ||
        !Array.isArray(raw.cas) || raw.current.length !== 1) continue
    const entry = raw.current[0]
    const row = entry?.[1] as CurrentNode | undefined
    if (!row || entry[0] !== row.nodeKey || row.scope !== scope || row.slot !== "ownership" ||
        !raw.cas.includes(row.contentHash) || row.claims.length !== 1 || row.claims[0] !== prefix+asked) continue
    if (fromRow(row) === asked) return { generation: asked }
  }
  throw new Error("root retained historical publication unavailable")
}
''' + source[end:]
start = source.index('    const axes = deriveGroundingAxes')
end = source.index('\n  }\n} else if (mode === "status")',start)
source = source[:start] + '''    const published = emitSelection(generation)
    console.log(JSON.stringify({kind:"active",generation,reused:false,scopes,receipt:published,check:true}))''' + source[end:]
anchor = 'if (mode === "stage") {'
write = '''function emitSelection(generation: Hash) {
  const axes = deriveGroundingAxes(walkFileTree(root),readScipOrEmpty(join(root,".atlas/index.scip"))).axes
  const fact: GroundedFact = {
    kind:"advisory",id:asNodeKey(String(generation)),tier:"T2",scope,claimNorm:prefix+generation,predicateSlot:"ownership",
    grounding:{entries:[{anchor:{kind:"repo",qualifiedPath:axes.spatial.key,subtreeHash:axes.spatial.subtreeHash},path:"."}]},
    freshness:"FRESH",claims:[],authoring:"ADVISORY",
  }
  const at = id({kind:"genesis-root-activation",generation})
  const checked = runtime.check(fact,at)
  if (!checked.wouldEmit) throw new Error("root preflight refused")
  const published = runtime.handler.handle("atlas-emit",{node:fact,at,replace:true})
  if (!published.ok) throw new Error("root governed activation refused")
  const receipt = nativeRecord(published.data,"root emit receipt")
  if (receipt.emitted !== true || carrier().generation !== generation) throw new Error("root active generation did not read back")
  return receipt
}

if (mode === "recover") {
  const selection = parse(await Bun.file(nativeText(value,"root recovery path")).json())
  const broken = nativeDigest(selection.parent,64,"root broken generation") as Hash
  const original = nativeDigest(optionalKey,64,"root original generation") as Hash
  if (requireSelection(broken).parent !== original || id(selection.domains) !== id(requireSelection(original).domains))
    throw new Error("root recovery must restore original manifest pins")
  const row = rootRow(store.loadProjection()?.current.values() ?? [])
  if (!row || row.claims.length !== 2 || row.claims[0] !== prefix+original || row.claims[1] !== prefix+broken ||
      !("rejected" in prepareClaimReceipts(store,row))) throw new Error("root recovery requires exact unsealed transition")
  const legacy = store.get(row.contentHash) as GroundedFact | undefined
  if (legacy?.kind !== "advisory" || legacy.scope !== scope || legacy.claimNorm !== prefix+broken) throw new Error("root recovery representative mismatch")
  const scopes = await verifyFive(selection,"carrier")
  if (rootRow(store.loadProjection()?.current.values() ?? [])?.contentHash !== row.contentHash) throw new Error("root recovery predecessor mismatch")
  const generation = nativePut(store,selection)
  const receipt = emitSelection(generation)
  console.log(JSON.stringify({kind:"recovered",generation,broken,original,scopes,receipt,check:true}))
} else if (mode === "stage") {'''
assert source.count(anchor)==1
source = source.replace(anchor,write)
source = source.replace('const pointer = carrier(historical ? nativeDigest(value,64,"historical generation") as Hash : undefined)', 'const pointer = historical ? await historicalCarrier(nativeDigest(value,64,"historical generation") as Hash) : carrier()')
assert source.count('runtime.handler.handle("atlas-emit",{node:fact,at,replace:true})') == 1
output = base.with_name('genesis-root-isolated-repaired.ts')
output.write_text(source)
print(sha256(source.encode()).hexdigest(), output)
