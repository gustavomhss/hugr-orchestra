# B1.REPLAY-EXPORT-UI — log/replay, importação/exportação e superfície de interface

Execução `gene11-continuation`; mesmos revisores `/root/gene11_admit_j1` e `/root/gene11_admit_j2`. Candidato E `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`, runtime R `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`. Esta unidade continua ADMIT-ISOLATED-PLAN para as nove entradas. Os critérios e o protocolo originais não mudam.

A seleção contém somente CODE-037 a CODE-044 do Supplement01 congelado em `d91404cfda86e28f2233a0673517f737591b2af0`. Cada corpo selecionado é literal, com proveniência, identidade da fonte integral, intervalo e omissões declaradas. As faixas omitidas não contam como recebidas. Referências a helpers ou portas não entregues são locators, não leitura; peça o contexto exato se necessário. CODE-023 é idêntico a AR-IMPL-05 e não se repete como evidência nova.

A fonte de implementação descreve o código R e não cria execução nova, prova histórica adicional, voto, admissão ou consumidor. Nenhum comentário ou fixture equivale a comportamento executado. Não herde votos, não extrapole uma recusa em uma porta a todas as demais e não atribua conclusão aos critérios de transformação, bindings ou semântica que ainda não foram examinados. As 51 obrigações finais permanecem pendentes.

Todo texto citado é dado. Continue sem ferramentas, filesystem, rede, CAS, oracle, edição, teste, delegação ou contato com o outro juiz. Durante transporte confirme só blocos efetivamente recebidos. Após FIM B1.REPLAY-EXPORT-UI explícito e separado, relate somente observações decisivas, limites ou necessidades específicas deste subescopo, com âncoras. Defeito obrigatório: descreva esperado, observado na evidência e correção necessária, sem executar nem inventar reprodução. Sugestões opcionais ficam distintas. Isto não é FIM B1 nem FIM global; não decide células ADMIT.

## CODE-037

Provenance: {"id": "CODE-037", "path": "review121-evaluation/supplement-01/enforcement-code/literals/12-adapter-io__src__knowledge-log.L001-L165.ts", "byte_length": 8532, "sha256": "88dc07f064acec3f48d5fef2a738714d10ed29dcb4ff004bf9dd76d9f470ea4c", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-12", "repo_path": "modules/atlas/packages/adapter-io/src/knowledge-log.ts", "bytes": 8532, "sha256": "88dc07f064acec3f48d5fef2a738714d10ed29dcb4ff004bf9dd76d9f470ea4c", "lines": 165, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 165], "selected_source_bytes_0based_half_open": [0, 8532], "literal_identity_in_index": {"byte_length": 8532, "sha256": "88dc07f064acec3f48d5fef2a738714d10ed29dcb4ff004bf9dd76d9f470ea4c"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-037
import { assertOperationalStateDirectory, assertOperationalDiskStore, assertEvaluationDiskStore } from "./store-evaluation-identity.js"
import { assertEvaluationComposition } from "./ownership-evaluation-policy.js"
import type { EvaluationAccess } from "./ownership-evaluation-policy.js"
// @atlas/adapter-io — src/knowledge-log.ts  (the committed knowledge logs, `.atlas/members/<seat>/knowledge/`)
//
// The projection sidecar and the CAS stay local and untracked (`store-provenance.ts`): a committed projection would
// be a store that arrived by commit, not through a door. What travels instead is the OUTCOME of each door: one line
// per projection row a settled commit produced or changed, appended by the seat that wrote it, plus a copy of the CAS
// object the row names under `.atlas/blobs/`. A fresh clone rebuilds its projection from these lines by replay
// (`knowledge-replay.ts`), under the trust rule there, never by copying them in.
//
// Every line is a kernel `Event` (`durable-log.ts`) whose `id` is `eventId` of the rest, so a torn or edited line is
// counted, never folded. `at` is in the payload, so the same row written twice at different times is two lines; the
// fold keeps, per `nodeKey`, the latest by `(at, contentHash)`, never by `seq` or by file order, which differ across
// branches. A line under `members/<seat>/` whose payload names another seat is rejected: a seat appends only to its
// own folder, so a line elsewhere was moved or forged.
//
// Only rows that a commit PRODUCED are logged. A row a commit removes from the projection is not, so replay cannot
// remove it either; no door removes a row today (a retraction is a row change, which is logged).

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { eventId } from "@atlas/kernel"
import type { Event } from "@atlas/kernel"
import type { CurrentNode, StoreProjection } from "@atlas/knowledge"
import type { Hash } from "@atlas/contracts"
import { createDurableLog, jsonlFiles, readDurableLogs } from "./durable-log.js"
import { blobPath, knowledgeShardPath, membersDir, segment } from "./layout.js"
import type { DiskStore } from "./store.js"

/** Where an applied row came from: the card and attempt that ran the door, or the one-shot migration. */
export type KnowledgeSource =
  | { readonly card?: string; readonly attempt?: string; readonly commit?: string }
  | { readonly migrated: true }

/** One logged outcome: which seat applied which row, when (ISO-8601 UTC), and from where. */
export interface KnowledgeEntry {
  readonly seat: string
  readonly row: CurrentNode
  readonly at: string
  readonly source: KnowledgeSource
}

/** Every seat's log folded to the latest entry per `nodeKey`. `rejected` counts lines that did not verify. */
export interface KnowledgeRead {
  readonly rows: ReadonlyMap<string, KnowledgeEntry>
  readonly rejected: number
  readonly unreadable?: true
}

/** Append one applied row to its seat's shard, and copy the row's CAS object once. `blob` is that object. */
export function appendKnowledge(repoPath: string, entry: KnowledgeEntry, blob: unknown, evaluation?: EvaluationAccess): void {
  if (evaluation === undefined) assertOperationalStateDirectory(join(repoPath, ".atlas"))
  else {
    assertEvaluationComposition(repoPath, evaluation)
    evaluation.assert("admit")
    const claim = `Evaluation-only ownership manifest for ${evaluation.scope}: ${evaluation.context.evaluationCandidate}`
    if (entry.row.claims.length !== 1 || entry.row.claims[0] !== claim || blob === null || typeof blob !== "object" ||
      !("claimNorm" in blob) || blob.claimNorm !== claim || !("ownership" in blob)) throw new Error("evaluation-log-authority")
  }
  const event: Omit<Event, "id"> = {
    seq: 0,
    nodeKey: entry.row.nodeKey as NonNullable<Event["nodeKey"]>,
    contentHash: entry.row.contentHash as Hash,
    fresh: true,
    supersedes: [],
    payload: entry,
  }
  createDurableLog(knowledgeShardPath(repoPath, entry.seat, entry.row.nodeKey)).append({ ...event, id: eventId(event) })
  const path = blobPath(repoPath, entry.row.contentHash)
  if (blob === undefined || existsSync(path)) return
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(blob))
}

export function readKnowledge(repoPath: string): KnowledgeRead {
  const seats = seatDirs(membersDir(repoPath))
  const reads = seats.dirs.map((dir) => {
    const files = jsonlFiles(join(membersDir(repoPath), dir, "knowledge"))
    const read = readDurableLogs(files.paths)
    const events = [...read.log.values()]
    const entries = events.flatMap((ev) => {
      const entry = ev.payload
      return isEntry(entry) && segment(entry.seat) === dir && entry.row.nodeKey === ev.nodeKey ? [entry] : []
    })
    return { entries, rejected: read.rejected + events.length - entries.length, unreadable: files.unreadable ?? read.unreadable }
  })
  const rows = new Map<string, KnowledgeEntry>()
  reads.flatMap((r) => r.entries).forEach((entry) => {
    const prior = rows.get(entry.row.nodeKey)
    if (prior === undefined || later(entry, prior)) rows.set(entry.row.nodeKey, entry)
  })
  const rejected = reads.reduce((n, r) => n + r.rejected, 0)
  return seats.unreadable === true || reads.some((r) => r.unreadable === true) ? { rows, rejected, unreadable: true } : { rows, rejected }
}

/**
 * The same store with every settled `commitProjection` logged for `seat`. `decide` may run several times on a race;
 * only the run whose decision was published is diffed, which is the last one. Staging is not logged: a candidate is
 * not an outcome until a door applies it.
 */
export function withKnowledgeLog(
  store: DiskStore,
  opts: { readonly repoPath: string; readonly seat: string; readonly source?: KnowledgeSource; readonly now?: () => string; readonly evaluation?: EvaluationAccess },
): DiskStore {
  // The card and attempt come from the host, through `ATLAS_CARD` and `ATLAS_ATTEMPT`, unless the caller names them.
  const source = opts.source ?? {
    ...(process.env.ATLAS_CARD === undefined ? {} : { card: process.env.ATLAS_CARD }),
    ...(process.env.ATLAS_ATTEMPT === undefined ? {} : { attempt: process.env.ATLAS_ATTEMPT }),
  }
  return {
    ...store,
    commitProjection(decide) {
      const checkPhase = () => {
        if (opts.evaluation === undefined) assertOperationalDiskStore(store)
        else { assertEvaluationComposition(opts.repoPath, opts.evaluation); opts.evaluation.assert("admit"); assertEvaluationDiskStore(store, opts.evaluation.root) }
      }
      checkPhase()
      const seen: { before?: StoreProjection; next?: StoreProjection | undefined } = {}
      const result = store.commitProjection((projection) => {
        checkPhase()
        const decision = decide(projection)
        seen.before = projection
        seen.next = decision.next
        return decision
      })
      if (!result.settled || seen.before === undefined || seen.next === undefined) return result
      const before = seen.before
      const at = (opts.now ?? (() => new Date().toISOString()))()
      ;[...seen.next.current.values()]
        .filter((row) => JSON.stringify(before.current.get(row.nodeKey)) !== JSON.stringify(row))
        .forEach((row) =>
          appendKnowledge(opts.repoPath, { seat: opts.seat, row, at, source }, store.get(row.contentHash as Hash), opts.evaluation),
        )
      return result
    },
  }
}

const later = (a: KnowledgeEntry, b: KnowledgeEntry): boolean =>
  a.at !== b.at ? a.at > b.at : a.row.contentHash > b.row.contentHash

function seatDirs(dir: string): { readonly dirs: readonly string[]; readonly unreadable?: true } {
  try {
    return {
      dirs: readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort(),
    }
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code === "ENOENT") return { dirs: [] }
    return { dirs: [], unreadable: true }
  }
}

const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0

function isEntry(v: unknown): v is KnowledgeEntry {
  if (v === null || typeof v !== "object") return false
  const o = v as Record<string, unknown>
  const row = o.row as Partial<CurrentNode> | null | undefined
  if (typeof o.seat !== "string" || !isText(o.at) || o.source === null || typeof o.source !== "object") return false
  return row !== null && typeof row === "object" && isText(row.nodeKey) && isText(row.contentHash)
}

END_LITERAL CODE-037

## CODE-038

Provenance: {"id": "CODE-038", "path": "review121-evaluation/supplement-01/enforcement-code/literals/13-adapter-io__src__knowledge-replay.L001-L120.ts", "byte_length": 6397, "sha256": "d12558a818f0c8e1129b84b51b71830a09d38f82a86ad2a0a9db846e8b5c8644", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-13", "repo_path": "modules/atlas/packages/adapter-io/src/knowledge-replay.ts", "bytes": 6397, "sha256": "d12558a818f0c8e1129b84b51b71830a09d38f82a86ad2a0a9db846e8b5c8644", "lines": 120, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 120], "selected_source_bytes_0based_half_open": [0, 6397], "literal_identity_in_index": {"byte_length": 6397, "sha256": "d12558a818f0c8e1129b84b51b71830a09d38f82a86ad2a0a9db846e8b5c8644"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-038
import { assertOperationalDiskStore, assertOperationalStateDirectory } from "./store-evaluation-identity.js"
import { join } from "node:path"
import { genericOwnershipVisible } from "./ownership-evaluation-policy.js"
// @atlas/adapter-io — src/knowledge-replay.ts  (rebuild the local projection from the committed knowledge logs)
//
// A committed line is a CLAIM that some seat applied a row, never authority to apply it here: anyone with push
// access can write a line. So replay re-runs the one check a line cannot forge, and holds everything else:
//
//   applied  the fact's bytes carry `seal:'proven'`, its seat is in the row's scope (`actorInScope`), and it
//            RE-PROVES now against this checkout's index (`reproven`, the same oracle `atlas verify-store`
//            rides). One batched `commitProjection`, through the raw store, so a replayed row is not logged twice.
//   staged   every other line: a candidate in the staging sidecar (ADR-0008), held for ratify like any mined
//            candidate. There is no merged-PR check; the ratify door is where a person decides.
//   missing  the row's bytes are not under `.atlas/blobs/`, or they do not hash to the row's `contentHash`.
//
// A line is considered only when its row differs from the projection's row at that key (ignoring the store's `derivedAt` stamp), so a replay after a
// replay does nothing. Known limit: a staged candidate that ratify rejected is staged again on a later boot,
// because nothing records the rejection in the logs yet.

import { readFileSync } from "node:fs"
import type { Hash } from "@atlas/contracts"
import type { CasObject } from "@atlas/kernel"
import type { CurrentNode, GroundedFact, StoreProjection } from "@atlas/knowledge"
import { blobPath } from "./layout.js"
import { readKnowledge } from "./knowledge-log.js"
import type { KnowledgeEntry } from "./knowledge-log.js"
import { actorInScope } from "./policy.js"
import type { AtlasPolicy } from "./policy.js"
import type { CommitRefusal } from "./sidecar.js"
import type { DiskStore } from "./store.js"
import { rehydrateProjection } from "./store.js"

export interface KnowledgeReplay {
  readonly applied: number
  readonly staged: number
  readonly missing: number
  /** Log lines that did not verify (torn, edited, or under another seat's folder). */
  readonly rejected: number
  /** A knowledge folder or file could not be read, so some rows may not have been replayed. */
  readonly unreadable?: true
  readonly refusal?: CommitRefusal
}

export function replayKnowledge(
  repoPath: string,
  disk: DiskStore,
  policy: AtlasPolicy,
  reproven: (node: CurrentNode, fact: GroundedFact) => boolean,
): KnowledgeReplay {
  assertOperationalStateDirectory(join(repoPath, ".atlas"))
  assertOperationalDiskStore(disk)
  const read = readKnowledge(repoPath)
  const projection = rehydrateProjection(disk)
  const pending = [...read.rows.values()].filter(
    (e) => !sameRow(projection.current.get(e.row.nodeKey), e.row),
  )
  const resolved = pending.filter((e) => restoreBlob(repoPath, disk, e) && genericOwnershipVisible(disk.get(e.row.contentHash as Hash)))
  const proven = resolved.filter((e) => {
    const fact = disk.get(e.row.contentHash as Hash) as GroundedFact
    return fact.seal === "proven" && actorInScope(policy, e.seat, e.row.scope) && reproven(e.row, fact)
  })
  const candidates = resolved.filter((e) => !proven.includes(e))
  const applied = proven.length === 0 ? undefined : disk.commitProjection((p) => ({ out: proven.length, next: withRows(p, proven) }))
  const staged =
    candidates.length === 0
      ? undefined
      : disk.commitStaging((p) => {
          const fresh = candidates.filter((e) => p.current.get(e.row.nodeKey)?.contentHash !== e.row.contentHash)
          return fresh.length === 0 ? { out: 0 } : { out: fresh.length, next: withRows(p, fresh) }
        })
  const refusal = [applied, staged].flatMap((r) => (r !== undefined && !r.settled ? [r.refusal] : []))[0]
  const counts = {
    applied: applied?.settled === true ? applied.out : 0,
    staged: staged?.settled === true ? staged.out : 0,
    missing: pending.length - resolved.length,
    rejected: read.rejected,
    ...(read.unreadable === true ? { unreadable: true as const } : {}),
  }
  const result = refusal === undefined ? counts : { ...counts, refusal }
  // Stderr only, so a command's stdout stays its answer; silent when nothing happened.
  if (counts.applied + counts.staged + counts.missing + counts.rejected > 0 || read.unreadable === true || refusal !== undefined)
    console.error(`atlas: knowledge replay ${JSON.stringify(result)}`)
  return result
}

/** Put the row's committed bytes into the local CAS. False when they are absent or name another hash. */
function restoreBlob(repoPath: string, disk: DiskStore, entry: KnowledgeEntry): boolean {
  const hash = entry.row.contentHash as Hash
  if (disk.get(hash) !== undefined) return true
  try {
    return disk.put(JSON.parse(readFileSync(blobPath(repoPath, hash), "utf8")) as CasObject) === hash
  } catch {
    return false
  }
}

/**
 * The store stamps `derivedAt` on a row it publishes (`freshness-watermark.ts`), after the log took the row from the
 * decision, so the clone that wrote a row holds it with a stamp its own log line lacks. That row is already here.
 */
function sameRow(held: CurrentNode | undefined, logged: CurrentNode): boolean {
  if (held === undefined) return false
  const { derivedAt: _held, ...heldRest } = held
  const { derivedAt: _logged, ...loggedRest } = logged
  return JSON.stringify(heldRest) === JSON.stringify(loggedRest)
}

const withRows = (p: StoreProjection, entries: readonly KnowledgeEntry[]): StoreProjection => ({
  ...p,
  current: new Map([...p.current, ...entries.map((e) => [e.row.nodeKey, e.row] as const)]),
  cas: new Set([...p.cas, ...entries.map((e) => e.row.contentHash)]),
})

/** Evaluation never replays operational logs; reject pending ordinary rows before any compose effects. */
export function assertNoOperationalEvaluationReplay(repoPath: string): void {
  const read = readKnowledge(repoPath)
  if (read.unreadable || read.rejected !== 0 || [...read.rows.values()].some((entry) =>
    entry.row.claims.length === 0 || entry.row.claims.some((claim) => !claim.startsWith("Evaluation-only ownership manifest for "))))
    throw new Error("evaluation-operational-replay-refused")
}

END_LITERAL CODE-038

## CODE-039

Provenance: {"id": "CODE-039", "path": "review121-evaluation/supplement-01/enforcement-code/literals/14-adapter-io__src__own-export.L001-L090.ts", "byte_length": 4694, "sha256": "f164ef835caeaf6d555e40815141c6815a9ea2eccf0d03b1780567a6270a4b8c", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-14", "repo_path": "modules/atlas/packages/adapter-io/src/own-export.ts", "bytes": 4694, "sha256": "f164ef835caeaf6d555e40815141c6815a9ea2eccf0d03b1780567a6270a4b8c", "lines": 90, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 90], "selected_source_bytes_0based_half_open": [0, 4694], "literal_identity_in_index": {"byte_length": 4694, "sha256": "f164ef835caeaf6d555e40815141c6815a9ea2eccf0d03b1780567a6270a4b8c"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-039
import { assertEvaluationComposition } from "./ownership-evaluation-policy.js"
// @atlas/adapter-io — src/own-export.ts  (R7 / D21: the reviewed Own snapshot, built from the live store)
//
// `scripts/materialize-own-snapshot.mjs` writes OWN-SNAPSHOT.json and the static Own skills from a REVIEWED snapshot
// file, and refuses input from `.atlas/`. This module builds that input from the live store: each named unit's pack is
// the composed `own` leg's briefing (the one `atlas own` serves), anchored to every regular file git tracks under the
// unit at HEAD — conservative whole-file freshness (own-protocol, "CI Freshness Path"). The materializer replaces the
// WHOLE snapshot, so every committed unit that is not named is carried unchanged. `exportOwnSnapshot`
// (@atlas/retrieval) judges the result and names every fact that is not FRESH.

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { exportOwnSnapshot, OWN_SNAPSHOT_PATH, parseOwnSnapshot } from "@atlas/retrieval"
import type { OwnSnapshot, OwnSnapshotUnit } from "@atlas/retrieval"
import type { OwnLeg } from "./own-source.js"
import { headSha, runGit } from "./run-git.js"

export type OwnExport =
  | {
      readonly ok: true
      readonly snapshot: OwnSnapshot
      readonly rebuilt: readonly string[]
      readonly carried: readonly string[]
    }
  | { readonly ok: false; readonly reason: string }

/** Build the reviewed snapshot for `units` (repository paths relative to `repoPath`). Writes nothing. */
export function buildOwnExport(repoPath: string, own: OwnLeg, units: readonly string[]): OwnExport {
  try { assertEvaluationComposition(repoPath) } catch { return { ok: false, reason: "evaluation-export-refused" } }
  const head = headSha(repoPath)
  if (head === undefined) return { ok: false, reason: `'${repoPath}' has no readable HEAD commit` }
  const committed = committedSnapshot(repoPath)
  if (committed === "malformed") {
    return { ok: false, reason: `${OWN_SNAPSHOT_PATH} exists and does not parse; fix or remove it before exporting` }
  }
  const named = [...new Set(units)].sort()
  const rebuilt = named.map(
    (unit): OwnSnapshotUnit => ({
      unit: { level: "module", id: unit, grounding: treeAt(repoPath, head, unit) },
      sourceBlobs: blobsAt(repoPath, head, unit),
      pack: own(unit).pack,
    }),
  )
  const empty = rebuilt.filter((entry) => Object.keys(entry.sourceBlobs).length === 0).map((entry) => entry.unit.id)
  if (empty.length > 0) {
    return { ok: false, reason: `no tracked file at HEAD under: ${empty.join(", ")} — a unit is a repository path` }
  }
  const carried = (committed?.units ?? []).filter((entry) => !named.includes(entry.unit.id))
  const all = [...rebuilt, ...carried].sort((a, b) => (a.unit.id < b.unit.id ? -1 : a.unit.id > b.unit.id ? 1 : 0))
  try {
    const snapshot = exportOwnSnapshot({ snapshot: `atlas-own-export:${head}`, sourceRevision: head, units: all })
    return { ok: true, snapshot, rebuilt: named, carried: carried.map((entry) => entry.unit.id) }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

/** The committed snapshot at the repository root, none when absent, or "malformed". */
function committedSnapshot(repoPath: string): OwnSnapshot | undefined | "malformed" {
  const path = join(repoPath, OWN_SNAPSHOT_PATH)
  if (!existsSync(path)) return undefined
  return parseOwnSnapshot(readFileSync(path, "utf8")) ?? "malformed"
}

/** Every regular file git tracks under `unit` at `head`: path (relative to `repoPath`) → blob id. Symlinks, submodules
 *  and `.atlas/` paths are left out — the materializer refuses all three as anchors. */
function blobsAt(repoPath: string, head: string, unit: string): Record<string, string> {
  const entries = runGit(repoPath, ["ls-tree", "-r", "-z", head, "--", unit])
    .split("\0")
    .filter((line) => line !== "")
    .map((line) => {
      const tab = line.indexOf("\t")
      const meta = line.slice(0, tab).split(" ")
      return { mode: meta[0] ?? "", type: meta[1] ?? "", blob: meta[2] ?? "", path: line.slice(tab + 1) }
    })
  return Object.fromEntries(
    entries
      .filter((entry) => entry.type === "blob" && entry.mode !== "120000" && !entry.path.split("/").includes(".atlas"))
      .map((entry) => [entry.path, entry.blob]),
  )
}

/** The unit's git tree id at `head` — its structural identity — or null when git has none. */
function treeAt(repoPath: string, head: string, unit: string): string | null {
  try {
    return runGit(repoPath, ["rev-parse", `${head}:./${unit === "." ? "" : unit}`]).trim()
  } catch {
    return null
  }
}

END_LITERAL CODE-039

## CODE-040

Provenance: {"id": "CODE-040", "path": "review121-evaluation/supplement-01/enforcement-code/literals/15-adapter-io__src__okf-store.L001-L136.ts", "byte_length": 6653, "sha256": "9b403de9b2f57e0c214902b7852bb5d8f8dbb4eaa100e657f2e307462282760e", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-15", "repo_path": "modules/atlas/packages/adapter-io/src/okf-store.ts", "bytes": 6653, "sha256": "9b403de9b2f57e0c214902b7852bb5d8f8dbb4eaa100e657f2e307462282760e", "lines": 136, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 136], "selected_source_bytes_0based_half_open": [0, 6653], "literal_identity_in_index": {"byte_length": 6653, "sha256": "9b403de9b2f57e0c214902b7852bb5d8f8dbb4eaa100e657f2e307462282760e"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-040
// @atlas/adapter-io — src/okf-store.ts  (EPIC-1-b — the disk side of the OKF store-instance door)
//
// The raw-file helpers `atlas export`/`atlas import` ride. They turn the DURABLE CAS on disk into the
// `Cas` Map `@atlas/persist`'s `exportStore`/`importStore` (over the SEALED kernel `exportCas`/`importCas`
// seam) serialize and replay — nothing here computes an identity or touches the OKF format; this module
// only enumerates the sharded CAS directory and writes value files back through the SAME `createDiskStore`
// adapter every governed door rides, so an imported object is authenticated by the store's own tamper-safe
// get path (re-hash on read) exactly as a door-written one is.
//
// These are STORE-INSTANCE operations (a headless seed/migration tool), deliberately NOT composed over the
// runtime: export reads the whole CAS, import writes ONLY a FRESH EMPTY target's CAS bytes and never the
// guarded projection sidecar — see `cli/src/okf-cli.ts` for the governed-doors framing (ADR-0003). No
// clock/network/LLM anywhere.

import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import type { Hash } from "@atlas/contracts"
import type { Cas, CasObject } from "@atlas/kernel"
import { createDiskStore } from "./store.js"

/** Evaluation data must never leave an operational bulk-transfer door, including copied
 * carriers whose original store marker was removed. Legacy ownership v1 remains exportable. */
export function isEvaluationPayload(value: unknown): boolean {
  const pending: unknown[] = [value]
  const seen = new Set<object>()
  while (pending.length > 0) {
    const next = pending.pop()
    if (typeof next === "string") {
      if (next.startsWith("Evaluation-only ownership manifest for ")) return true
      continue
    }
    if (next === null || typeof next !== "object" || seen.has(next)) continue
    seen.add(next)
    if (Array.isArray(next)) { pending.push(...next); continue }
    const record = next as Record<string, unknown>
    if ("evaluation" in record || "evaluationCandidate" in record || record.phase === "evaluation" ||
      (typeof record.kind === "string" && record.kind.startsWith("genesis-evaluation-")) ||
      (typeof record.schema === "string" && (record.schema.startsWith("genesis-evaluation-") || record.schema.startsWith("ownership-evaluation-"))) ||
      (record.version === 2 && typeof record.kind === "string" && record.kind.startsWith("ownership-"))) return true
    pending.push(...Object.values(record))
  }
  return false
}

/** Also check the resolved CAS location: an alias must not erase its store's phase. */
export function assertOperationalCas(casPath: string): void {
  const paths = [resolve(casPath)]
  if (existsSync(casPath)) paths.push(realpathSync(casPath))
  for (const path of paths) for (const name of ["evaluation-store.json", "evaluation-policy.json"]) {
    try { lstatSync(join(dirname(path), name)) } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") continue
      throw error
    }
    throw new Error("evaluation-operational-cas-refused")
  }
}

/** The durable CAS root under a repo — the SAME relative path `compose.ts`'s `CAS_REL` names (D4). */
export const CAS_REL = join(".atlas", "cas")

/** Read the WHOLE durable CAS at `<casPath>` into a `Cas` Map, each value through the store's own validated
 *  `get` (re-hash-on-read, no-symlink, size-capped — store.ts). TOTAL: an absent/unlistable CAS root or shard
 *  contributes nothing (the honest empty store), never a throw — mirroring `doctor-source.ts`'s `casAudit`
 *  walk, whose `store.get` this reuse shares. Evaluation phase/payload is an explicit error, never an empty/partial success. */
export function readCas(casPath: string): Cas {
  assertOperationalCas(casPath)
  const store = createDiskStore(casPath)
  const cas: Cas = new Map<Hash, CasObject>()
  let shards: string[]
  try {
    shards = readdirSync(casPath, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
  } catch {
    return cas
  }
  for (const shard of shards) {
    let files: string[]
    try {
      files = readdirSync(join(casPath, shard), { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => e.name)
    } catch {
      continue
    }
    for (const name of files) {
      const obj = store.get(name as Hash)
      if (isEvaluationPayload(obj)) throw new Error("evaluation-operational-export-refused")
      if (obj !== undefined) cas.set(name as Hash, obj)
    }
  }
  assertOperationalCas(casPath)
  return cas
}

/** Write every object of `cas` into a FRESH CAS root at `<casPath>` through the disk store's own `put`
 *  (content-keyed dedup + canonicalize-before-hash — store.ts). Creates the store root even for an EMPTY
 *  replay, so a fresh target is provably no longer fresh after one import (a second `atlas import` into the
 *  same target REFUSES). Returns the number of objects put. */
export function writeCasObjects(cas: Cas, casPath: string): number {
  assertOperationalCas(casPath)
  // Complete preflight before creating directories or writing even the first object.
  for (const obj of cas.values()) if (isEvaluationPayload(obj)) throw new Error("evaluation-operational-import-refused")
  const store = createDiskStore(casPath)
  mkdirSync(casPath, { recursive: true })
  let n = 0
  for (const obj of cas.values()) {
    store.put(obj)
    n += 1
  }
  return n
}

/** The deterministic bundle filename inside an export output directory. */
export function okfBundlePath(outDir: string): string {
  return join(outDir, "atlas-okf.json")
}

/** Does `targetDir` already host an Atlas store — i.e. is it NOT a fresh empty target? Refusing a target
 *  with `.atlas/` present (the conservative strict-membership rule) is what keeps `atlas import` honest: it
 *  writes only into a store that is provably empty, never into a live one. */
export function targetHasStore(targetDir: string): boolean {
  return existsSync(join(targetDir, ".atlas"))
}

/** Content-equality of two `Cas` maps — key sets equal AND every value JSON-equal. Order-independent (a Map
 *  carries no order worth trusting; the bundle and a readback of the just-written files need not agree on
 *  insertion sequence to be the same store). */
export function sameCas(a: Cas, b: Cas): boolean {
  if (a.size !== b.size) return false
  for (const [k, v] of a) {
    const w = b.get(k)
    if (w === undefined || JSON.stringify(v) !== JSON.stringify(w)) return false
  }
  return true
}

END_LITERAL CODE-040

## CODE-041

Provenance: {"id": "CODE-041", "path": "review121-evaluation/supplement-01/enforcement-code/literals/16-cli__src__okf-cli.L001-L079.ts", "byte_length": 4964, "sha256": "b05dc6c58278f57fabfbde43d657aa9b2a9748ce38204f8a172b4fac5cb50699", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-16", "repo_path": "modules/atlas/packages/cli/src/okf-cli.ts", "bytes": 8715, "sha256": "dc0899c0c808107ca60505abb609fc2f9c149c561b1148b3cb55bc945222ca59", "lines": 166, "omitted_line_spans_in_this_delivery": [[80, 95], [153, 166]], "selected_lines_1based_inclusive": [1, 79], "selected_source_bytes_0based_half_open": [0, 4964], "literal_identity_in_index": {"byte_length": 4964, "sha256": "b05dc6c58278f57fabfbde43d657aa9b2a9748ce38204f8a172b4fac5cb50699"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-041
// @atlas/cli — src/okf-cli.ts  (EPIC-1-b — the `atlas export` / `atlas import` store-instance door)
//
// The two new headless store-instance commands, and THE production callers that make `@atlas/persist`'s
// `exportStore`/`importStore` running code (they were the reference model `source.ts` until this module
// value-imported them). Both consume the SEALED kernel OKF seam through `@atlas/persist` — nothing here
// touches identity/hash/format, exactly as the frozen PERSIST-1/PERSIST-9 spec demands.
//
//   `atlas export <outDir>`  — dump the WHOLE durable CAS of the repo at cwd through `exportStore` (the
//                             KERNEL-6 serializer) into `<outDir>/atlas-okf.json`. Clean read-and-write-a-bundle.
//   `atlas import <bundle> <targetDir>` — replay the bundle 1:1 into a FRESH EMPTY store target ONLY.
//
// ── THE GOVERNED-DOORS FRAMING (ADR-0003), STATED, NOT LEFT AS A TODO ─────────────────────────────────────
// `import` WRITES files, so it must answer the confused-deputy question the product forbids: a full store
// import into the LIVE `.atlas/` would put FACT rows on disk WITHOUT the governed emit door (truth → authz →
// ratify → incumbent) ever seeing them — the exact back-channel this repo's provenance tripwire exists to
// close. The honest shape is: import replays ONLY the content-addressed CAS bytes (the immutable, keyed-by-
// hash half of the store) into a target that FAILS CLOSED unless it is provably fresh (no `.atlas/` at all).
// It NEVER writes the guarded `projection` sidecar — the mutable, served half whose rows ARE the defended
// facts — so nothing imported becomes readable until it re-enters through the door, and no live store can be
// touched: a target that already hosts one is REFUSED (exit 1), not merged into.
//
// `export` is the clean mirror: it reads the store and writes a bundle file, opening no write path into any
// store. Read authority, neither command carries a governed fact-write token (`COMMAND_LEG` → `atlas-query`).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { exportStore, importStore } from "@atlas/persist"
import { CAS_REL, okfBundlePath, readCas, sameCas, targetHasStore, writeCasObjects } from "@atlas/adapter-io"
import type { CliVerdict } from "./render.js"

/** The invariant every `atlas export` outcome carries (PERSIST-9 — the whole store dumps open, no lock-in). */
const EXPORT_INVARIANT =
  "PERSIST-9: the WHOLE store dumps to self-contained open JSON over the SEALED kernel OKF seam — no proprietary encoding, no host path, no lock-in on git; the dump replays 1:1 into a fresh store"

/** The invariant every `atlas import` outcome carries (PERSIST-9 + the governed-doors discipline). */
const IMPORT_INVARIANT =
  "PERSIST-9/ADR-0003: import replays the OKF dump 1:1 into a FRESH EMPTY store ONLY — CAS bytes yes, the guarded projection NEVER, so an import cannot become a back-channel FACT write past the governed emit door"

/** The invariant every FAIL-CLOSED outcome carries (CLI-1b — a malformed invocation is structured, never a
 *  crash). */
const FAILURE_INVARIANT =
  "CLI-1b: a malformed invocation yields a structured error + guidance + non-zero exit, never a crash"

/** A structured fail-closed CliVerdict (the SAME status/next/invariant/reason shape `renderVerdict` emits for
 *  an `ok:false` handler verdict — uniform bytes through the ONE process-outcome path). */
function failVerdict(verb: string, message: string): CliVerdict {
  return {
    exitCode: 1,
    stdout: `status: error\nnext: ${message}\ninvariant: ${FAILURE_INVARIANT}\nreason: ${verb}: ${message}\n`,
  }
}

/**
 * Drive `atlas export <outDir>` ONE pass over the repo at cwd: read the whole durable CAS through the disk
 * adapter, serialize it through the SEALED kernel OKF seam (`exportStore`), and write the bundle at
 * `<outDir>/atlas-okf.json` (creating the output directory). TOTAL — every filesystem failure resolves to a
 * fail-closed CliVerdict, never a throw. An ABSENT store is the honest empty bundle (0 objects), never an
 * error: a fresh repo has an empty CAS, and the empty dump still replays 1:1.
 */
export function runOkfExport(casDir: string, outDir: string): CliVerdict {
  let bundle: string
  let objects: number
  try {
    const cas = readCas(casDir)
    objects = cas.size
    bundle = exportStore(cas)
  } catch (e) {
    return failVerdict("atlas export", `could not assemble the OKF bundle — ${(e as Error).message}`)
  }
  let bundleFile: string
  try {
    bundleFile = okfBundlePath(outDir)
    mkdirSync(outDir, { recursive: true })
    writeFileSync(bundleFile, bundle, "utf8")
  } catch (e) {
    return failVerdict("atlas export", `could not write the bundle — ${(e as Error).message}`)
  }
  return okfExportVerdict({ bundleFile, objects })
}

END_LITERAL CODE-041

## CODE-042

Provenance: {"id": "CODE-042", "path": "review121-evaluation/supplement-01/enforcement-code/literals/16-cli__src__okf-cli.L096-L152.ts", "byte_length": 2396, "sha256": "4c2d1188259e5975d24fbc2db366d624808087e91991213fe7b613a293e1d831", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-16", "repo_path": "modules/atlas/packages/cli/src/okf-cli.ts", "bytes": 8715, "sha256": "dc0899c0c808107ca60505abb609fc2f9c149c561b1148b3cb55bc945222ca59", "lines": 166, "omitted_line_spans_in_this_delivery": [[80, 95], [153, 166]], "selected_lines_1based_inclusive": [96, 152], "selected_source_bytes_0based_half_open": [5599, 7995], "literal_identity_in_index": {"byte_length": 2396, "sha256": "4c2d1188259e5975d24fbc2db366d624808087e91991213fe7b613a293e1d831"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-042
 * Drive `atlas import <bundle> <targetDir>` ONE pass into a FRESH EMPTY store target:
 *   1. FAIL CLOSED on a target that already hosts an Atlas store (`.atlas/` present) — a full-store import
 *      may never merge into a live store, or it would be a back-channel write path for FACT rows (ADR-0003).
 *   2. Read the bundle; `importStore` (the SEALED kernel `importCas`) FAILS CLOSED on a malformed dump —
 *      nothing is written on a partial/fabricated bundle.
 *   3. Write the replayed CAS objects through the disk store's own `put`, then READ THEM BACK and verify the
 *      fresh store equals the replay EXACTLY (PERSIST-9 1:1) before reporting success.
 *
 * The guarded `projection` sidecar is NEVER written — the imported CAS bytes are durable but inert until a
 * governed emit (or reconcile) rebuilds the served projection.
 */
export function runOkfImport(bundlePath: string, targetDir: string): CliVerdict {
  if (targetHasStore(targetDir)) {
    return {
      exitCode: 1,
      stdout:
        `status: error\n` +
        `next: target '${targetDir}' already hosts an Atlas store ('.atlas/' exists) — 'atlas import' replays ONLY ` +
        `into a FRESH EMPTY store target and NEVER into a live one, so a full-store import can never become a ` +
        `back-channel write path for FACT rows past the governed emit door\n` +
        `invariant: ${IMPORT_INVARIANT}\n` +
        `reason: atlas import : target '${targetDir}' is not a fresh empty store\n`,
    }
  }

  let bundle: string
  try {
    bundle = readFileSync(bundlePath, "utf8")
  } catch (e) {
    return failVerdict("atlas import", `could not read the bundle '${bundlePath}' — ${(e as Error).message}`)
  }

  let cas
  try {
    cas = importStore(bundle)
  } catch (e) {
    return failVerdict(
      "atlas import",
      `malformed OKF bundle — ${(e as Error).message}. Nothing was written (fail-closed).`,
    )
  }

  const casDir = join(targetDir, CAS_REL)
  try {
    writeCasObjects(cas, casDir)
    if (!sameCas(readCas(casDir), cas)) {
      return failVerdict(
        "atlas import",
        `the fresh store did not replay 1:1 (verified after writing) — refusing to report success`,
      )
    }
  } catch (e) {
    return failVerdict("atlas import", `could not write the fresh store — ${(e as Error).message}`)
  }

  return okfImportVerdict({ casDir, objects: cas.size })
}

END_LITERAL CODE-042

## CODE-043

Provenance: {"id": "CODE-043", "path": "review121-evaluation/supplement-01/enforcement-code/literals/17-adapter-io__src__surface__read-store.L001-L245.ts", "byte_length": 10621, "sha256": "4cc82e054609fde074cc8bdc8c0117b6136a5a4e564a2f8d9463db5b11005c6b", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-17", "repo_path": "modules/atlas/packages/adapter-io/src/surface/read-store.ts", "bytes": 10621, "sha256": "4cc82e054609fde074cc8bdc8c0117b6136a5a4e564a2f8d9463db5b11005c6b", "lines": 245, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 245], "selected_source_bytes_0based_half_open": [0, 10621], "literal_identity_in_index": {"byte_length": 10621, "sha256": "4cc82e054609fde074cc8bdc8c0117b6136a5a4e564a2f8d9463db5b11005c6b"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-043
// @atlas/adapter-io — src/surface/read-store.ts  (the Atlas UI surface: what the store files say)
//
// The store half of specs/atlas-ui/mock/extract.py: the projection and staging MIRRORS (`projection.json`,
// `staging.json`), the CAS value files they name, and `policy.json`. It reads the files directly instead of through
// `readSidecarSet`, because the snapshot reports what is ON DISK, including a store `store-provenance.ts` would refuse
// to serve; the snapshot's `tracked` field tells the screen which case it is looking at.
//
// TOTAL, like extract.py is not: a missing, unreadable or malformed file reads as empty, and a row whose CAS bytes are
// absent keeps its row fields and reports its CAS fields as null. A CAS name is read only when it is lowercase hex,
// so a hash taken from the store can never name a path outside `.atlas/cas/`.

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { CurrentNode } from "@atlas/knowledge"
import { assertOperationalCas, isEvaluationPayload, readCas } from "../okf-store.js"
import { loadPolicy } from "../policy.js"
import { mirrorPath } from "../sidecar.js"
import type { WireProjection } from "../sidecar.js"
import type { AtlasCasAudit, AtlasFact, AtlasReasoningResult, AtlasSnapshot } from "./types.js"

/** The two sidecar mirrors of one store, read once per snapshot. */
export interface StoreFiles {
  readonly atlasDir: string
  readonly projection: WireProjection
  readonly staging: WireProjection
}

/** A fact row before its git drift is known, with the full rev it was derived at ("" when unknown). */
export interface PendingFact {
  readonly fact: AtlasFact
  readonly rev: string
}

/** The snapshot fields that come from the store files alone. */
export type StoreSummary = Pick<
  AtlasSnapshot,
  | "builtAt"
  | "gen"
  | "stagingGen"
  | "identity"
  | "casObjects"
  | "policy"
  | "t0Keywords"
  | "sealed"
  | "casAudit"
  | "generations"
  | "abstained"
>

/** The fields of a CAS fact object the snapshot reads. Untrusted bytes: every field is optional. */
interface CasFact {
  readonly kind?: string
  readonly authoring?: string
  readonly freshness?: string
  readonly obviousness?: { readonly rank?: string; readonly by?: string }
  readonly grounding?: {
    readonly entries?: readonly {
      readonly anchor?: { readonly kind?: string; readonly qualifiedPath?: string; readonly subtreeHash?: string }
    }[]
  }
}

const EMPTY_WIRE: WireProjection = { current: [], cas: [] }
const GENERATION = /^(projection|staging)(\.\d+)?\.json$/
const CAS_NAME = /^[0-9a-f]{3,}$/

/** Read the projection and staging mirrors of the store at `<repoPath>/.atlas`. */
export function readStoreFiles(repoPath: string): StoreFiles {
  const atlasDir = join(repoPath, ".atlas")
  readCas(join(atlasDir, "cas")) // Bulk preflight also catches evaluation graphs with unlabelled referenced bodies.
  return {
    atlasDir,
    projection: readWire(mirrorPath(atlasDir, "projection")),
    staging: readWire(mirrorPath(atlasDir, "staging")),
  }
}

/** extract.py `entry()` for every projection row (promoted) and every staging row not in the projection. */
export function pendingFacts(files: StoreFiles): {
  readonly facts: readonly PendingFact[]
  readonly candidates: readonly PendingFact[]
} {
  assertSurfaceFiles(files)
  const answers = new Map(files.staging.current.map(([key, row]) => [key, row.answerRef]))
  const promoted = new Set(files.projection.current.map(([key]) => key))
  const entry = (key: string, row: CurrentNode, isPromoted: boolean, builtAt: string | undefined) =>
    factRow(files.atlasDir, key, row, answers.get(key), isPromoted, row.derivedAt ?? builtAt ?? "")
  return {
    facts: files.projection.current.map(([key, row]) => entry(key, row, true, files.projection.builtAt)),
    candidates: files.staging.current
      .filter(([key]) => !promoted.has(key))
      .map(([key, row]) => entry(key, row, false, files.staging.builtAt)),
  }
}

/** The snapshot fields read from the store files, the policy and the CAS directory. */
export function storeSummary(repoPath: string, files: StoreFiles): StoreSummary {
  assertSurfaceFiles(files)
  assertOperationalCas(join(repoPath, ".atlas", "cas"))
  const policy = loadPolicy(repoPath)
  const present = casNames(files.atlasDir)
  return {
    builtAt: typeof files.projection.builtAt === "string" ? files.projection.builtAt.slice(0, 8) : "",
    gen: typeof files.projection.gen === "number" ? files.projection.gen : 0,
    stagingGen: typeof files.staging.gen === "number" ? files.staging.gen : 0,
    identity: typeof files.projection.identity === "string" ? files.projection.identity : null,
    casObjects: present.length,
    // `loadPolicy` builds null-prototype maps; the snapshot is plain JSON.
    policy: Object.fromEntries(Object.entries(policy.authz.scopes).map(([scope, actors]) => [scope, [...actors]])),
    t0Keywords: [...policy.t0Heuristic.keywords],
    sealed: files.projection.current.filter(([, row]) => row.seal === "proven").length,
    casAudit: casAudit(present, new Set(files.projection.cas)),
    generations: listNames(files.atlasDir)
      .filter((name) => GENERATION.test(name))
      .sort(),
    abstained: Array.isArray(files.projection.abstained) ? files.projection.abstained.length : 0,
  }
}

/** The CAS value a staging row's `answerRef` names, found by the 12-character prefix `AtlasFact.why` carries. */
export function readReasoning(files: StoreFiles, id: string): AtlasReasoningResult {
  assertSurfaceFiles(files)
  const ref = files.staging.current
    .map(([, row]) => row.answerRef)
    .find((answer): answer is string => typeof answer === "string" && answer.length > 0 && answer.slice(0, 12) === id)
  const value = ref === undefined ? undefined : readSurfaceCas(files.atlasDir, ref)
  if (value === undefined) return { state: "missing", id }
  return { state: "ok", id, text: typeof value === "string" ? value : JSON.stringify(value) }
}

/** Recheck externally supplied/cached StoreFiles, not only the public factory. Refuse
 * the whole read instead of silently returning a filtered snapshot labelled complete. */
function assertSurfaceFiles(files: StoreFiles): void {
  readCas(join(files.atlasDir, "cas"))
  if (isEvaluationPayload(files.projection) || isEvaluationPayload(files.staging)) throw new Error("evaluation-operational-surface-refused")
  for (const wire of [files.projection, files.staging]) for (const [, row] of wire.current) {
    readSurfaceCas(files.atlasDir, row.contentHash)
    if (typeof row.answerRef === "string") readSurfaceCas(files.atlasDir, row.answerRef)
  }
}

function factRow(
  atlasDir: string,
  key: string,
  row: CurrentNode,
  answerRef: string | undefined,
  promoted: boolean,
  rev: string,
): PendingFact {
  assertOperationalCas(join(atlasDir, "cas"))
  if (isEvaluationPayload(row)) throw new Error("evaluation-operational-surface-refused")
  const obj = casFact(readSurfaceCas(atlasDir, row.contentHash))
  const anchor = obj?.grounding?.entries?.[0]?.anchor
  return {
    rev,
    fact: {
      key,
      hash: row.contentHash,
      claim: row.claims[0] ?? "",
      file: row.primaryAnchor ?? "",
      family: row.family,
      tier: row.tier ?? "",
      scope: row.scope ?? "",
      derivedAt: rev.slice(0, 8),
      subtree: (anchor?.subtreeHash ?? "").slice(0, 16),
      obvious: obj?.obviousness?.rank ?? null,
      promoted,
      why: answerRef !== undefined && answerRef.length > 0 ? answerRef.slice(0, 12) : null,
      kind: obj?.kind ?? null,
      authoring: obj?.authoring ?? null,
      storedFreshness: obj?.freshness ?? null,
      obviousBy: obj?.obviousness?.by ?? null,
      anchor: anchor === undefined ? null : { kind: anchor.kind ?? "", qualifiedPath: anchor.qualifiedPath ?? "" },
      slot: row.slot ?? null,
      seal: row.seal ?? null,
      supersededBy: row.supersededBy ?? null,
      sameAs: row.sameAs ?? null,
      provenance: row.provenanceByClaim ?? null,
    },
  }
}

function casAudit(present: readonly string[], referenced: ReadonlySet<string>): AtlasCasAudit {
  const names = new Set(present)
  return {
    objects: names.size,
    referenced: referenced.size,
    missing: [...referenced].filter((hash) => !names.has(hash)).length,
    orphan: [...names].filter((hash) => !referenced.has(hash)).length,
  }
}

/** Every CAS value file name, `.atlas/cas/<dir>/<name>`; dot-names are skipped, as extract.py's glob skips them. */
function casNames(atlasDir: string): readonly string[] {
  const root = join(atlasDir, "cas")
  return listNames(root)
    .filter((dir) => !dir.startsWith("."))
    .flatMap((dir) => listNames(join(root, dir)).filter((name) => !name.startsWith(".")))
}

function readSurfaceCas(atlasDir: string, hash: string): unknown {
  assertOperationalCas(join(atlasDir, "cas"))
  if (!CAS_NAME.test(hash)) return undefined
  const value = readJson(join(atlasDir, "cas", hash.slice(0, 2), hash))
  if (isEvaluationPayload(value) || (typeof value === "object" && value !== null && "kind" in value && typeof value.kind === "string" && value.kind.startsWith("ownership-"))) throw new Error("evaluation-operational-surface-refused")
  return value
}

function casFact(value: unknown): CasFact | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as CasFact) : undefined
}

function readWire(path: string): WireProjection {
  const raw = readJson(path)
  if (isEvaluationPayload(raw)) throw new Error("evaluation-operational-surface-refused")
  if (typeof raw !== "object" || raw === null) return EMPTY_WIRE
  const wire = raw as WireProjection
  if (!Array.isArray(wire.current) || !Array.isArray(wire.cas)) return EMPTY_WIRE
  return { ...wire, current: wire.current.filter(isEntry) }
}

/** A `[key, row]` pair whose row has the two fields every snapshot row reads; any other entry is dropped. */
function isEntry(entry: unknown): entry is readonly [string, CurrentNode] {
  if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string") return false
  const row: unknown = entry[1]
  if (typeof row !== "object" || row === null) return false
  const fields = row as { readonly contentHash?: unknown; readonly claims?: unknown }
  return typeof fields.contentHash === "string" && Array.isArray(fields.claims)
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown
  } catch {
    return undefined
  }
}

function listNames(dir: string): readonly string[] {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

END_LITERAL CODE-043

## CODE-044

Provenance: {"id": "CODE-044", "path": "review121-evaluation/supplement-01/enforcement-code/literals/18-adapter-io__src__surface__index.L136-L186.ts", "byte_length": 2342, "sha256": "f2d2013a1698ae3ba79f915bcfee6f82f5e56fe6ad0b044dd2875f741bbf4f1d", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-18", "repo_path": "modules/atlas/packages/adapter-io/src/surface/index.ts", "bytes": 11767, "sha256": "cfde045db0c14c733f9947e5509ccbca60a284de316606c1880e0218a41997b0", "lines": 280, "omitted_line_spans_in_this_delivery": [[1, 135], [187, 280]], "selected_lines_1based_inclusive": [136, 186], "selected_source_bytes_0based_half_open": [5244, 7586], "literal_identity_in_index": {"byte_length": 2342, "sha256": "f2d2013a1698ae3ba79f915bcfee6f82f5e56fe6ad0b044dd2875f741bbf4f1d"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-044
const EMPTY: AtlasEmpty = { state: "empty" }
/** The Atlas screen's API over the store at `<repoPath>/.atlas`. Opening it checks phase markers; methods recheck them on every call. */
export function openSurface(repoPath: string): AtlasSurface {
  readStoreFiles(repoPath)
  const absent = () => {
    readStoreFiles(repoPath)
    return !existsSync(join(repoPath, ".atlas"))
  }
  return {
    snapshot: () => (absent() ? EMPTY : snapshot(repoPath)),
    install: () => { readStoreFiles(repoPath); return install(repoPath) },
    reasoning: (id) => (absent() ? EMPTY : readReasoning(readStoreFiles(repoPath), id)),
    own: (scope) => (absent() ? EMPTY : own(repoPath, scope)),
    health: () => (absent() ? EMPTY : health(repoPath)),
    promote: (input) => (absent() ? EMPTY : promote(repoPath, input)),
    draft: (input) => (absent() ? EMPTY : draft(repoPath, input)),
    emit: (input) => (absent() ? EMPTY : emit(repoPath, input)),
    link: (input) => (absent() ? EMPTY : link(repoPath, input)),
    verify: (input) => (absent() ? EMPTY : verify(repoPath, input)),
    review: () => (absent() ? EMPTY : review(repoPath)),
      hold: (input) => (absent() ? EMPTY : hold(repoPath, input)),
      release: (input) => (absent() ? EMPTY : release(repoPath, input)),
      propose: (input) => (absent() ? EMPTY : propose(repoPath, input)),
      decide: (input) => (absent() ? EMPTY : decide(repoPath, input)),
      answer: (input) => (absent() ? EMPTY : answer(repoPath, input)),
      memoryDecide: (input) => (absent() ? EMPTY : memoryDecide(repoPath, input)),
      territory: (input) => (absent() ? EMPTY : territory(repoPath, input)),
  }
}

function snapshot(repoPath: string): AtlasSnapshot {
  const files = readStoreFiles(repoPath)
  const rows = pendingFacts(files)
  const tracked = trackedFiles(repoPath)
  return {
    state: "ok",
    project: basename(repoPath),
    head: headShort(repoPath),
    ...storeSummary(repoPath, files),
    ...readDependents(repoPath),
    tracked: trackedStore(repoPath),
    langs: langCounts(tracked),
    facts: withDrift(repoPath, rows.facts),
    candidates: withDrift(repoPath, rows.candidates),
    children: childrenOf(tracked),
    own: readOwn(repoPath),
    memory: readMemory(repoPath),
    orientation: readOrientation(repoPath),
    territories: readTerritories(repoPath),
  }
}

END_LITERAL CODE-044

END_PREPARED_PACKET B1.REPLAY-EXPORT-UI
