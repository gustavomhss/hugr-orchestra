import { lstat, readFile, realpath } from "node:fs/promises"
import { isDeepStrictEqual } from "node:util"
import { Schema } from "effect"

// A read-only comparison of native preparation receipts. Never produce binding decisions here.
const Digest = Schema.String.check(Schema.makeFilter((value: string) => /^[0-9a-f]{64}$/.test(value)))
const Entry = Schema.Struct({
  key: Schema.String,
  inputs_id: Digest,
  artifact: Schema.Struct({ result: Digest }),
})
const Prepared = Schema.Struct({
  schema: Schema.Literal("genesis-native-prepared/v1"),
  candidate_id: Digest,
  candidate: Schema.Struct({
    kind: Schema.Literal("genesis-native-candidate"),
    version: Schema.Literal(1),
    repo_root: Schema.String,
    scope: Schema.String,
    transport: Schema.Struct({ path: Schema.String }),
    contract: Digest,
    criteria: Schema.Array(Schema.String),
    entries: Schema.Array(Entry).check(Schema.isMinLength(1)),
  }),
})
const decode = Schema.decodeUnknownSync(Prepared)

export function parsePrepared(value: unknown) {
  const prepared = decode(value)
  const { entries, transport, scope } = prepared.candidate
  if (!scope || entries.some((entry) => !entry.key) || new Set(entries.map((e) => e.key)).size !== entries.length)
    throw new Error("Invalid Genesis scope or duplicate entry")
  if (/[\\:\0]/.test(transport.path) || transport.path.split("/").some((s) => !s || s === "." || s === ".."))
    throw new Error("Expected a repository-relative Genesis package")
  return { ...prepared, original: value }
}

export async function readPrepared(repo: string, file: string) {
  const stat = await lstat(file)
  if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw new Error("Invalid Genesis candidate file")
  const prepared = parsePrepared(JSON.parse(await readFile(file, "utf8")))
  if (prepared.candidate.repo_root !== await realpath(repo)) throw new Error("Genesis carrier mismatch")
  return prepared
}

type Receipt = ReturnType<typeof parsePrepared>

export function comparePrepared(previous: Receipt, next: Receipt) {
  const before = previous.candidate
  const after = next.candidate
  if (before.repo_root !== after.repo_root || before.scope !== after.scope || before.transport.path !== after.transport.path)
    throw new Error("Genesis carrier, scope or package changed")
  const same = previous.candidate_id === next.candidate_id
  if (same && !isDeepStrictEqual(previous.original, next.original)) throw new Error("Inconsistent Genesis candidate identity")
  const byKey = new Map(before.entries.map((entry) => [entry.key, entry]))
  const changes = after.entries.flatMap((entry) => {
    const old = byKey.get(entry.key)
    byKey.delete(entry.key)
    if (!old) return [{ key: entry.key, change: "added" }]
    if (old.artifact.result !== entry.artifact.result) return [{ key: entry.key, change: "result" }]
    if (old.inputs_id !== entry.inputs_id) return [{ key: entry.key, change: "inputs-or-dependencies" }]
    return []
  })
  const contractChanged = before.contract !== after.contract || !isDeepStrictEqual(before.criteria, after.criteria)
  return {
    kind: same ? "unchanged" : "prepared",
    scope: after.scope,
    candidate_id: next.candidate_id,
    contractChanged,
    changes: [...changes, ...Array.from(byKey.keys(), (key) => ({ key, change: "removed" }))],
    identicalTuples: after.entries.length - changes.length,
    // The candidate identity also covers HEAD, evidence and carrier. Even an empty delta cannot approve it.
    publication: "not-requested",
  }
}
