/** Synthetic read-parity corpus. No real project data, model, or scanner is involved. */
import { execFileSync } from "node:child_process"
import { appendFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import type { MemoryRecord } from "../../src/generated/native-memory"
import type { AtlasSnapshot } from "../../src/generated/surface"

type Event = { readonly id: string; readonly contentHash: string; readonly seq: number; readonly fresh: boolean;
  readonly supersedes: readonly string[]; readonly payload: unknown }
type Read = { readonly log: ReadonlyMap<string, Event>; readonly rejected: number; readonly unreadable?: true }
type Stamp = { readonly at: string; readonly by: string }
type Proposal = Stamp & { readonly kind: "memory-proposal"; readonly member: string; readonly rule: string; readonly scope: string }
type Decision = Stamp & { readonly kind: "memory-decision"; readonly proposalId: string; readonly verdict: "indexed"; readonly id: string }
type MemoryState = { readonly memory: AtlasSnapshot["memory"]; readonly digest: string; readonly eventIds: readonly string[];
  readonly rejected: number; readonly unreadable: boolean }
export type FoldApi = {
  versioned(records: readonly MemoryRecord[]): ReadonlyMap<string, Event>
  createDurableLog(file: string): { read(): Read; append(event: Event): void }
  createDurableMemory(root: string): { read(): Read & { readonly store: readonly MemoryRecord[] } }
  createDurableOrientation(root: string): { append(channel: "state" | "milestone", label: string): void }
  readMemoryState(root: string): MemoryState
  readOrientationState(root: string): { readonly orientation: AtlasSnapshot["orientation"]; readonly digest: string;
    readonly eventIds: readonly string[]; readonly rejected: number; readonly unreadable: boolean }
  appendReview(root: string, input: Proposal): Proposal & { readonly id: string }
  readRawReview(root: string): unknown
  memoryDecisionInput(input: { proposalId: string; verdict: "indexed"; by: string }, at: string): Decision | undefined
  publishMemoryDecisionReceipt(root: string, proposal: Proposal & { readonly id: string }, decision: Decision,
    raw: unknown, indexed: { record: MemoryRecord; ref: { contentHash: string; eventId: string }; sequence: number }): { ok: boolean }
}

/** Bundle actual source using the boundary's pinned dependency resolution, never a reimplementation of the fold. */
export async function buildFoldApi(root: string): Promise<FoldApi> {
  const boundary = path.resolve(import.meta.dir, "../..")
  const packages = path.resolve(boundary, "../packages")
  const adapter = path.join(packages, "adapter-io/src")
  const entry = path.join(root, "entry.ts")
  await Bun.write(entry, [
    `export { createDurableLog } from ${JSON.stringify(path.join(adapter, "durable-log.ts"))}`,
    `export { createDurableMemory } from ${JSON.stringify(path.join(adapter, "memory-store.ts"))}`,
    `export { createDurableOrientation } from ${JSON.stringify(path.join(adapter, "orientation-store.ts"))}`,
    `export { readMemoryState, readOrientationState } from ${JSON.stringify(path.join(adapter, "surface/read-own-memory.ts"))}`,
    `export { appendReview } from ${JSON.stringify(path.join(adapter, "review-log.ts"))}`,
    `export { readRawReview } from ${JSON.stringify(path.join(adapter, "review-records.ts"))}`,
    `export { memoryDecisionInput, publishMemoryDecisionReceipt } from ${JSON.stringify(path.join(adapter, "memory-decision-receipts.ts"))}`,
    `export { versioned } from "@atlas/memory"`,
  ].join("\n"))
  const built = await Bun.build({ entrypoints: [entry], target: "node", format: "esm", plugins: [{
    name: "canonical-memory-fold-parity", setup(builder) {
      builder.onResolve({ filter: /^@atlas\// }, (args) => ({
        path: path.join(packages, args.path.slice("@atlas/".length), "src/index.ts"),
      }))
      builder.onResolve({ filter: /^@noble\/hashes\// }, (args) => ({ path: Bun.resolveSync(args.path, boundary) }))
      builder.onResolve({ filter: /^@bufbuild\/protobuf(\/.*)?$|^@c4312\/scip$/ }, (args) => ({ path: Bun.resolveSync(args.path, boundary) }))
    },
  }] })
  if (!built.success || built.outputs.length !== 1) throw new Error(`Actual adapter fixture build: ${built.logs.join("\n")}`)
  const target = path.join(realpathSync(root), "fold.mjs")
  await Bun.write(target, built.outputs[0]!)
  return await import(pathToFileURL(target).href) as FoldApi
}

const date = "2026-01-01T00:00:00Z"
export const rule = (owner: string, text: string): MemoryRecord => ({ owner, kind: "project", entry: { rule: text, scope: "src", frecency: 1 } })
export function event(api: FoldApi, record: MemoryRecord, seq: number): Event {
  const value = api.versioned([record]).values().next().value
  if (!value) throw new Error("Fixture record cannot be versioned")
  return { ...value, seq }
}
export function lines(target: string, ...values: unknown[]) {
  mkdirSync(path.dirname(target), { recursive: true })
  writeFileSync(target, values.map((value) => typeof value === "string" ? value : JSON.stringify(value)).join("\n") + "\n")
}
function receipt(api: FoldApi, root: string, record: ReturnType<typeof rule>, text: string, sequence: number) {
  // These are synthetic valid immutable receipt inputs, not evidence of scanner admission.
  const proposal = api.appendReview(root, { kind: "memory-proposal", member: record.owner,
    rule: text, scope: "src", at: date, by: "synthetic-member" })
  const decision = api.memoryDecisionInput({ proposalId: proposal.id, verdict: "indexed", by: "synthetic-owner" }, date)
  const native = event(api, record, sequence)
  if (!decision || !api.publishMemoryDecisionReceipt(root, proposal, decision, api.readRawReview(root), {
    record, ref: { contentHash: native.contentHash, eventId: native.id }, sequence,
  }).ok) throw new Error("Synthetic joint receipt refused")
}

export function parityCorpus(api: FoldApi, root: string) {
  const git = (...args: string[]) => execFileSync("git", ["-c", "core.autocrlf=false", "-c", "core.filemode=false",
    "-c", "commit.gpgsign=false", "-c", "user.name=Synthetic Fold", "-c", "user.email=fold@example.invalid", ...args], {
    cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env,
      GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: "Synthetic Fold", GIT_COMMITTER_NAME: "Synthetic Fold",
      GIT_AUTHOR_EMAIL: "fold@example.invalid", GIT_COMMITTER_EMAIL: "fold@example.invalid", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(root, "never-existing-config") },
  }).trim()
  git("init", "-q", "--object-format=sha1", "--initial-branch=main")
  writeFileSync(path.join(root, ".gitignore"), ".atlas/\n")
  writeFileSync(path.join(root, "value.ts"), "export const value = 1\n")
  git("add", "--", ".gitignore", "value.ts")
  git("commit", "-qm", "synthetic fold parity")
  const legacy = event(api, rule("backend", "legacy authority"), 9)
  const native = event(api, rule("backend", "native tie"), 9)
  const other = event(api, rule("alpha", "other owner tie"), 9)
  const ten = event(api, rule("10", "numeric key ten"), 7)
  const two = event(api, rule("2", "numeric key two"), 8)
  const receiptOnly = event(api, rule("backend", "receipt only tie"), 9)
  const invalidKernelShape = event(api, rule("backend", "non-finite seq ignored"), 9)
  const legacyPath = path.join(root, ".atlas/memory.jsonl")
  lines(legacyPath, legacy, { ...legacy, seq: 1 }, "", "{torn", { ...native, id: "0".repeat(64) },
    { ...invalidKernelShape, seq: "not-a-number" })
  const shard = (owner: string) => path.join(root, ".atlas/members", owner, "memory/project.jsonl")
  lines(shard("backend"), { ...legacy, seq: 2 }, native, { ...native, seq: 3 })
  lines(shard("alpha"), other)
  lines(shard("10"), ten)
  lines(shard("2"), two)
  // Valid legacy rows outrank a joint receipt with the same native ID.
  receipt(api, root, rule("backend", "legacy authority"), "legacy authority", 2)
  receipt(api, root, rule("backend", "receipt only tie"), "receipt only tie", 9)
  // A malformed receipt and unreadable native shard stay visible diagnostics, without blocking other readable rows.
  lines(path.join(root, ".atlas/project/memory-decisions", "0".repeat(64) + ".jsonl"), "{torn")
  mkdirSync(shard("unreadable"), { recursive: true })
  lines(path.join(root, ".atlas/members/ignored/knowledge/aa.jsonl"), "{not memory")
  const orientation = api.createDurableOrientation(root)
  orientation.append("state", "synthetic green")
  orientation.append("milestone", "synthetic milestone")
  const orientationPath = path.join(root, ".atlas/project/orientation.jsonl")
  const [first] = readFileSync(orientationPath, "utf8").trim().split("\n")
  if (!first) throw new Error("Missing orientation fixture")
  lines(path.join(root, ".atlas/orientation.jsonl"), { ...JSON.parse(first), seq: 4 })
  appendFileSync(orientationPath, "{torn\n")
  return { ordered: [ten, two, legacy, other, native, receiptOnly], legacyPath, shard }
}

export function adapterWitness(api: FoldApi, root: string) {
  const durable = api.createDurableMemory(root).read()
  const memory = api.readMemoryState(root)
  return { events: [...durable.log.values()], store: durable.store, rejected: durable.rejected,
    unreadable: durable.unreadable === true, keys: Object.keys(memory.memory), memory, orientation: api.readOrientationState(root) }
}
