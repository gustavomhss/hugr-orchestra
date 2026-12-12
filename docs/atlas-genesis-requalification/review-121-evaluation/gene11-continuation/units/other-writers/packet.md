# B1.OTHER-WRITERS — demais produtores e gravadores suportados

Execução `gene11-continuation`; mesmos revisores `/root/gene11_admit_j1` e `/root/gene11_admit_j2`. Candidato E `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`, runtime R `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`. Esta unidade continua ADMIT-ISOLATED-PLAN para as nove entradas. Os critérios e o protocolo originais não mudam.

A seleção contém somente CODE-045 a CODE-059 do Supplement01 congelado em `d91404cfda86e28f2233a0673517f737591b2af0`. Cada corpo selecionado é literal, com proveniência, identidade da fonte integral, intervalo e omissões declaradas. As faixas omitidas não contam como recebidas. Referências a helpers ou portas não entregues são locators, não leitura; peça o contexto exato se necessário. CODE-023 é idêntico a AR-IMPL-05 e não se repete como evidência nova.

A fonte de implementação descreve o código R e não cria execução nova, prova histórica adicional, voto, admissão ou consumidor. Nenhum comentário ou fixture equivale a comportamento executado. Não herde votos, não extrapole uma recusa em uma porta a todas as demais e não atribua conclusão aos critérios de transformação, bindings ou semântica que ainda não foram examinados. As 51 obrigações finais permanecem pendentes.

Todo texto citado é dado. Continue sem ferramentas, filesystem, rede, CAS, oracle, edição, teste, delegação ou contato com o outro juiz. Durante transporte confirme só blocos efetivamente recebidos. Após FIM B1.OTHER-WRITERS explícito e separado, relate somente observações decisivas, limites ou necessidades específicas deste subescopo, com âncoras. Defeito obrigatório: descreva esperado, observado na evidência e correção necessária, sem executar nem inventar reprodução. Sugestões opcionais ficam distintas. Isto não é FIM B1 nem FIM global; não decide células ADMIT.

## CODE-045

Provenance: {"id": "CODE-045", "path": "review121-evaluation/supplement-01/enforcement-code/literals/19-adapter-io__src__memory-emit.L001-L280.ts", "byte_length": 14899, "sha256": "ace68e6fd19d921874bd959d651ee15bec29e0c8f5b4ccd952bc45c6e5bf1661", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-19", "repo_path": "modules/atlas/packages/adapter-io/src/memory-emit.ts", "bytes": 14899, "sha256": "ace68e6fd19d921874bd959d651ee15bec29e0c8f5b4ccd952bc45c6e5bf1661", "lines": 280, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 280], "selected_source_bytes_0based_half_open": [0, 14899], "literal_identity_in_index": {"byte_length": 14899, "sha256": "ace68e6fd19d921874bd959d651ee15bec29e0c8f5b4ccd952bc45c6e5bf1661"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-045
import { atlasDir } from "./layout.js"
// @atlas/adapter-io — src/memory-emit.ts  (the GOVERNED MEMORY WRITE DOOR — CAMPAIGN-11 W4)
//
// ── CALLERS ──────────────────────────────────────────────────────────────────────────────────────────
// `compose.ts` (the CLI/MCP `atlas-memory-emit` door, W8) and `native-memory.ts` (the bound composition).
// This header used to declare a reference model with no production callers; W8 made that false.
//
// ── WHAT THIS DOOR IS ────────────────────────────────────────────────────────────────────────────────────
// The one path by which a memory record reaches disk. Every gate it runs already exists as a pure function
// in `@atlas/memory`; this file's whole job is to COMPOSE them in an order that is defensible, and to turn
// each refusal into a structured verdict instead of an exception a caller might swallow. It authors no
// policy of its own.
//
// ── THE ORDER, AND WHY IT IS THIS ORDER ──────────────────────────────────────────────────────────────────
//   1. DERIVE the kind (`memoryKindOf`). It must be first because it selects the template that gate 2 runs,
//      and `atlas-memory.md` §Decisions D3 forbids the payload choosing its own judge (ARCH-9, one layer
//      down). A kind that cannot be derived is refused here rather than guessed.
//   2. TEMPLATE (`validate`). A missing required field or prose outside the fixed keys is refused
//      fail-closed (MEM-5). Runs before the store is touched at all.
//   3. PARTITION + OWNER (`put`). Memory-vs-Knowledge conflation, both directions, and an empty owner
//      (MEM-2, MEM-1). This is what mints the `MemoryRecord`.
//   3b. STORE STATE, only for the two kinds whose next gate JUDGES the durable set (logbook, project). A
//      set that read PARTIAL (a rejected line) or UNAVAILABLE (the file could not be read) is refused as
//      `store-partial` / `store-unavailable` instead of judged: a duplicate or a cap computed over an
//      incomplete set is a guess presented as a verdict (F3 clause 23b). `task`/`pr` writes consult no
//      durable state, so a torn line elsewhere in the log does not block them.
//   4. LOGBOOK DISCIPLINE, only for that kind: one entry per PR (MEM-8). The incumbent is read from the
//      DURABLE log, so the guard survives a restart — a second entry filed tomorrow is refused the same as
//      one filed a second later.
//   5. CAP, only for `project` (MEM-3). Computed over the OWNER'S existing set plus the candidate, because
//      a per-member cap that ignored what the member already holds would never bind.
//   6. SCANNER (MEM-9b/9c), immediately before persist. LAST on purpose: "pre-write" is least ambiguous at
//      the point where the only remaining step is the write, and a record refused by gates 1-5 never
//      reaches disk, so scanning it would be work with nothing to protect.
//   7. PERSIST — one append.
//
// A refusal at any gate means NOTHING is appended. The store is append-only, so there is no partial write
// to unwind: the door either produced one line or produced none.
//
// ── WHY A VERDICT AND NOT AN EXCEPTION ───────────────────────────────────────────────────────────────────
// `@atlas/memory` throws — `KindConflationError`, `UndeterminedKindError`, `UnownedWriteError`,
// `ScannerBlockedError`. Those are correct at that layer, where a throw is the fail-closed primitive. At a
// DOOR they are not enough: a caller can catch and continue, and `atlas emit`'s exit-code contract
// distinguishes "your invocation was wrong" (1) from "a gate declined it" (2), which an exception does not
// carry. So every throw is caught here and turned into a named refusal with its receipt — the over-cap one
// carries `tokens` and `cap`, the scanner one carries the scanner's NAME, so a block is attributable.

import { dirname } from "node:path"
import { assertOperationalStateDirectory } from "./store-evaluation-identity.js"
import {
  KindConflationError,
  UndeterminedKindError,
  UnownedWriteError,
  ScannerBlockedError,
  capGate,
  memoryKindOf,
  put,
  MEMBER_TOK_CAP,
  ORCH_TOK_CAP,
  LOGBOOK_AUTHOR,
  validate,
} from "@atlas/memory"
import type { MemberId, MemoryEntry, MemoryRecord, NamedScanner, ProjectMemoryEntry } from "@atlas/memory"
import type { DurableMemory } from "./memory-store.js"
import { NO_SCANNER_NAME } from "./scanner.js"

/** The named refusals. A caller distinguishes them; none is a generic failure. */
export type MemoryRefusal =
  | "undetermined-kind"
  | "template-invalid"
  | "kind-conflation"
  | "unowned"
  | "logbook-duplicate"
  | "logbook-unauthorized"
  | "over-cap"
  | "scanner-blocked"
  | "scanner-unavailable"
  | "store-partial"
  | "store-unavailable"
  | "evaluation-phase"

/** A refused write: the gate that declined, why, and the receipt that gate owes the caller. */
export interface MemoryRejected {
  readonly ok: false
  readonly refusal: MemoryRefusal
  readonly reason: string
  /** `over-cap` only — the honest tokens-vs-cap receipt MEM-3 requires instead of a silent truncation. */
  readonly tokens?: number
  readonly cap?: number
  /** `scanner-blocked` / `scanner-unavailable` only — the block is attributable to a NAMED stage. */
  readonly scanner?: string
}

/** An admitted write: the record that reached disk. */
export interface MemoryAdmitted {
  readonly ok: true
  readonly record: MemoryRecord
}

export type MemoryVerdict = MemoryAdmitted | MemoryRejected

export interface MemoryEmitDeps {
  readonly store: DurableMemory
  /** The owner (D1): the composition root's resolved `actor`. This door does not resolve or interpret it. */
  readonly actor: MemberId
  /**
   * The pre-write named scanner (MEM-9). ABSENT is not "no secrets" — it is "not checked", and the door
   * refuses, because those two must never be the same value. That is the failure shape this repository has
   * spent a campaign removing, and a door that passed an unscanned write would reintroduce it at the one
   * place a secret becomes durable.
   */
  readonly scanner?: NamedScanner
}

export interface MemoryEmit {
  emit(entry: MemoryEntry): MemoryVerdict
}

const reject = (refusal: MemoryRefusal, reason: string, extra: Partial<MemoryRejected> = {}): MemoryRejected => ({
  ok: false,
  refusal,
  reason,
  ...extra,
})

export function createMemoryEmit(deps: MemoryEmitDeps): MemoryEmit {
  function emit(entry: MemoryEntry): MemoryVerdict {
    try { assertOperationalStateDirectory(dirname(deps.store.path)); assertOperationalStateDirectory(deps.store.path) } catch (error) {
      return reject("evaluation-phase", error instanceof Error ? error.message : String(error))
    }
    // 1 — the kind is DERIVED. `memoryKindOf` throws on no match and on a TIE; both are the same refusal
    // to a caller, because both mean "this entry does not name exactly one template".
    let kind
    try {
      kind = memoryKindOf(entry)
    } catch (e) {
      if (!(e instanceof UndeterminedKindError)) throw e
      return reject("undetermined-kind", e.message)
    }

    // 2 — the template that the DERIVED kind selected, never one the payload asked for.
    const verdict = validate(kind, entry)
    if (!verdict.valid) {
      return reject("template-invalid", `MEM-5 template: ${verdict.reasons.join("; ")}`)
    }

    // 3 — partition + owner. `put` mints the record and is the only thing here that does.
    //
    // [MEASURED — `kind-conflation` is UNREACHABLE FROM THIS DOOR, and is deliberately not advertised.]
    // `partition()` answers `knowledge` only for an entry carrying `kind: 'advisory' | 'predicate'`. That
    // key is outside all four memory templates, so gate 1 refuses such an entry as `undetermined-kind`
    // before `put` is ever called, and this branch fires on nothing. Measured against the shipped binary,
    // both discriminants, in `harness/probes/m1-memory-ring.mjs` (axis M2) — not argued from the source.
    //
    // The catch STAYS: `put` really does throw it, and a template change could reopen the path, so removing
    // the branch would trade a live fail-closed floor for tidiness. What was removed instead is the CLAIM —
    // `handler.ts`'s `atlas-memory-emit` guidance used to enumerate `kind-conflation` among the outcomes a
    // user may receive, which was the same shape of defect as `template-invalid` (a refusal advertised to
    // users that no input could produce). The M2 assertions turn RED the moment it becomes reachable again,
    // which is what keeps the guidance and the code from drifting back apart.
    let record: MemoryRecord
    try {
      record = put("memory", entry, deps.actor)
    } catch (e) {
      if (e instanceof KindConflationError) return reject("kind-conflation", e.message)
      if (e instanceof UnownedWriteError) return reject("unowned", e.message)
      if (e instanceof UndeterminedKindError) return reject("undetermined-kind", e.message)
      throw e
    }

    const durable = deps.store.read()

    // MEM-8's author check judges the ACTOR, not the store, so it precedes the store-state gate.
    if (kind === "logbook" && deps.actor !== LOGBOOK_AUTHOR) {
      return reject(
        "logbook-unauthorized",
        `MEM-8 logbook: only '${LOGBOOK_AUTHOR}' may append; '${deps.actor}' may not`,
      )
    }

    // 3b — the store state, for the kinds whose next gate judges the durable set (see the header).
    if ((kind === "logbook" || kind === "project") && durable.rejected > 0) {
      return durable.unreadable === true
        ? reject(
            "store-unavailable",
            `the memory log at '${deps.store.path}' could not be read; a ${kind} write is judged against it, so it is refused rather than judged against nothing`,
          )
        : reject(
            "store-partial",
            `the memory log at '${deps.store.path}' has ${durable.rejected} rejected line(s); a ${kind} write is judged against the whole set, so it is refused rather than judged against part of it`,
          )
    }

    // 4 — MEM-8, logbook only. Read from the DURABLE log so the guard survives a restart.
    if (kind === "logbook") {
      const prId = (entry as { readonly prId: string }).prId
      const extant = durable.store.some(
        (r) => r.kind === "logbook" && (r.entry as { readonly prId?: string }).prId === prId,
      )
      if (extant) {
        return reject(
          "logbook-duplicate",
          `MEM-8 logbook: an entry for PR '${prId}' already exists; a correction appends a supersede ` +
            "pointer and never rewrites the extant entry",
        )
      }
    }

    // 5 — MEM-3, project only. Over the OWNER'S set plus the candidate: a per-member cap computed over the
    // candidate alone would never bind, and one computed over EVERY member's records would refuse a write
    // because somebody else is verbose.
    if (kind === "project") {
      const cap = deps.actor === LOGBOOK_AUTHOR ? ORCH_TOK_CAP : MEMBER_TOK_CAP
      const mine = durable.store
        .filter((r) => r.owner === deps.actor && r.kind === "project")
        .map((r) => r.entry as ProjectMemoryEntry)
      const gate = capGate([...mine, entry as ProjectMemoryEntry], cap)
      if (!gate.accepted) {
        return reject("over-cap", "MEM-3 cap: the injected project set would exceed its bound", {
          tokens: gate.tokens,
          cap: gate.cap,
        })
      }
    }

    // 6 — MEM-9. Absent scanner ⇒ refuse; see `MemoryEmitDeps.scanner`.
    //
    // `NO_SCANNER_NAME` IS AN ABSENCE, NOT A HIT, and this line exists because W4 and W5 were built in
    // parallel and were each correct alone while being WRONG TOGETHER. W5's adapter, finding no binary on
    // PATH, returns a `NamedScanner` named `no-scanner-on-path` whose `scan()` always answers `true` —
    // fail-closed, which is right. But this door reads `scan() === true` as `scanner-blocked`, so the pair
    // would have told a user "a secret was detected in your write" when the truth is "nothing looked". A
    // refusal that misnames its own reason is a worse failure than the one it reports, because the user
    // acts on the reason: they would go hunting a secret that is not there instead of installing gitleaks.
    if (deps.scanner === undefined || deps.scanner.name === "" || deps.scanner.name === NO_SCANNER_NAME) {
      return reject(
        "scanner-unavailable",
        "MEM-9 pre-write scan: no NAMED scanner is configured, so this write was not checked for secrets. " +
          '"Not checked" and "no secret" are refused as the same value — and so are "not checked" and ' +
          '"a secret was found".',
        { scanner: deps.scanner?.name ?? "" },
      )
    }
    try {
      if (deps.scanner.scan(record)) {
        return reject("scanner-blocked", new ScannerBlockedError(deps.scanner.name).message, {
          scanner: deps.scanner.name,
        })
      }
    } catch (e) {
      // A scanner that THREW did not return "clean". Fail-closed: an unavailable check is refused, never
      // treated as a pass, which is the same rule as an absent one.
      return reject(
        "scanner-unavailable",
        `MEM-9 pre-write scan: scanner '${deps.scanner.name}' could not complete ` +
          `(${e instanceof Error ? e.message : String(e)}) — refused, never passed`,
        { scanner: deps.scanner.name },
      )
    }

    // 7 — one append. Append-only, so a refusal above left nothing to unwind.
    try { assertOperationalStateDirectory(dirname(deps.store.path)); assertOperationalStateDirectory(deps.store.path) } catch (error) {
      return reject("evaluation-phase", error instanceof Error ? error.message : String(error))
    }
    deps.store.append(record)
    return { ok: true, record }
  }

  return { emit }
}

/** Shared project-rule/memory phase boundary, before any durable review or memory append. */
export function assertOperationalMemoryRoot(root: string): void {
  assertOperationalStateDirectory(atlasDir(root))
}
export function memoryPhaseRefusal(root: string): MemoryRejected | undefined {
  try { assertOperationalMemoryRoot(root); return undefined } catch (error) {
    return reject("evaluation-phase", error instanceof Error ? error.message : String(error))
  }
}

END_LITERAL CODE-045

## CODE-046

Provenance: {"id": "CODE-046", "path": "review121-evaluation/supplement-01/enforcement-code/literals/20-adapter-io__src__memory-store.L001-L077.ts", "byte_length": 4758, "sha256": "4f21a3e38c49f6c618810a2696e650cd67f30729a004d8d373a873d583129508", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-20", "repo_path": "modules/atlas/packages/adapter-io/src/memory-store.ts", "bytes": 4758, "sha256": "4f21a3e38c49f6c618810a2696e650cd67f30729a004d8d373a873d583129508", "lines": 77, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 77], "selected_source_bytes_0based_half_open": [0, 4758], "literal_identity_in_index": {"byte_length": 4758, "sha256": "4f21a3e38c49f6c618810a2696e650cd67f30729a004d8d373a873d583129508"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-046
// @atlas/adapter-io — src/memory-store.ts  (the DURABLE per-seat Memory store — CAMPAIGN-11 W2)
//
// ── CALLERS ──────────────────────────────────────────────────────────────────────────────────────────
// `compose.ts` (the CLI/MCP memory doors, CAMPAIGN-11 W8) and `native-memory.ts` (the bound Memory
// composition a harness drives under an explicit `AtlasBinding`). This header used to declare the module a
// reference model with no production callers; W8 made that false and the header outlived the fact.
//
// This file is now a thin PROJECTION over `durable-log.ts` — the append-only, content-keyed JSONL
// primitive, which carries the durability argument, the torn-line defence and the travel argument in one
// place. What is memory-specific and stays here: which files a record goes to and is read from
// (`layout.ts`), and the two conversions between a `MemoryRecord` and the sealed-kernel event that
// represents it.
//
// Memory is many files: one per seat and kind, and one per task or PR (`memberMemoryPath`), so two
// branches that touch different units never touch the same file. A read folds the legacy single file first,
// then every member file in sorted order.

import { assertOperationalStateDirectory } from "./store-evaluation-identity.js"
import type { EventLog } from "@atlas/kernel"
import { respawnFromRecord, versioned } from "@atlas/memory"
import type { MemoryRecord, MemoryStore } from "@atlas/memory"
import { createDurableLog, jsonlFiles, readDurableLogs } from "./durable-log.js"
import { atlasDir, legacyLogPath, memberMemoryPath, membersDir } from "./layout.js"

/** What a read found — the folded store, the log it folded, and the lines the log refused. */
export interface MemoryRead {
  readonly store: MemoryStore
  readonly log: EventLog
  /** Lines that did not parse, or whose stored `id` is not their content hash. Never silently discarded. */
  readonly rejected: number
  /** A log file or the members directory could not be read at all — see `LogRead.unreadable`. Absent on
   *  every readable outcome. */
  readonly unreadable?: true
}

/** The durable store's surface. Deliberately two verbs: memory is appended and folded, never mutated. */
export interface DurableMemory {
  /** The members directory every record is appended under — named in refusals, never opened as a file. */
  readonly path: string
  /** Fold the tracked logs into a store. Total — missing files are an empty store, not an error. */
  read(): MemoryRead
  /** Append one record. Idempotent by content id: appending the same record twice folds to one. */
  append(record: MemoryRecord): void
}

export function createDurableMemory(repoPath: string): DurableMemory {
  const dir = membersDir(repoPath)

  const durable: DurableMemory = {
    path: dir,
    read(): MemoryRead {
      const files = jsonlFiles(dir)
      // Only `<seat>/memory/` files: a seat's `knowledge/` logs hold other records.
      const memory = files.paths.filter((path) => path.slice(dir.length + 1).split(/[\\/]/)[1] === "memory")
      const raw = readDurableLogs([legacyLogPath(repoPath, "memory"), ...memory])
      // Frecency counts logged waves, which are positions in this fold. Files fold in path order, so the order the
      // records were appended in is the `seq` each append stamped; the sort is stable, so legacy and merged
      // lines (all `seq` 0, or tied) keep their file order.
      const log: EventLog = new Map([...raw.log].sort((a, b) => a[1].seq - b[1].seq))
      const base = { store: respawnFromRecord(log), log, rejected: raw.rejected + (files.unreadable ? 1 : 0) }
      return raw.unreadable === true || files.unreadable === true ? { ...base, unreadable: true } : base
    },
    append(record: MemoryRecord): void {
      assertOperationalStateDirectory(atlasDir(repoPath))
      // The record is versioned through `@atlas/memory` rather than event-shaped here, so the identity seam
      // stays the sealed kernel one and this adapter mints no ids of its own.
      const [ev] = [...versioned([record]).values()]
      if (ev === undefined) return
      // `seq` is a local ordering hint outside the event id (KERNEL-9a), so stamping it keeps the id and the
      // dedup by id; it is what lets a read recover append order across the per-seat files.
      const head = Math.max(0, ...[...durable.read().log.values()].map((e) => e.seq))
      assertOperationalStateDirectory(atlasDir(repoPath))
      createDurableLog(memberMemoryPath(repoPath, record)).append({ ...ev, seq: head + 1 })
    },
  }
  return durable
}

END_LITERAL CODE-046

## CODE-047

Provenance: {"id": "CODE-047", "path": "review121-evaluation/supplement-01/enforcement-code/literals/21-adapter-io__src__orientation-store.L001-L081.ts", "byte_length": 5533, "sha256": "79db473cec8ab773790063f997e39de26bee6704b4516c053c6ac21fba331611", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-21", "repo_path": "modules/atlas/packages/adapter-io/src/orientation-store.ts", "bytes": 5533, "sha256": "79db473cec8ab773790063f997e39de26bee6704b4516c053c6ac21fba331611", "lines": 81, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 81], "selected_source_bytes_0based_half_open": [0, 5533], "literal_identity_in_index": {"byte_length": 5533, "sha256": "79db473cec8ab773790063f997e39de26bee6704b4516c053c6ac21fba331611"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-047
// @atlas/adapter-io — src/orientation-store.ts  (the DURABLE Orientation event log — CAMPAIGN-11 W3)
//
// ── REFERENCE MODEL — NO PRODUCTION CALLERS ──────────────────────────────────────────────────────────
// Nothing in `packages/*/src` calls `createDurableOrientation` yet; W7 composes the slab and W8 exposes it.
// Declared in `harness/gates/reference-model-guard.mjs` rather than pre-wired — see `memory-store.ts` for
// why a door wired early to clear that gate is the stub the gate exists to refuse.
//
// ── WHY THIS IS A SECOND LOG AND NOT A SECOND PARTITION OF THE FIRST ─────────────────────────────────────
// The memory logs hold `MemoryRecord`s — owner-scoped, per-seat, injected only to their owner. Orientation
// is the opposite kind of thing: MEM-6 says it is DERIVED and SHARED, byte-identical across every member,
// and never a written memory, precisely so it cannot rot. Its events are milestone/state labels about the
// RUN, owned by nobody. Putting them in the per-seat log would give them an owner they do not have and put
// `injectFor`'s scoping predicate between a member and a slab that is supposed to be identical for
// everyone. Two logs, one primitive.
//
// ── WHY IT TRAVELS ───────────────────────────────────────────────────────────────────────────────────────
// MEM-6 requires the slab to be byte-identical across all members. Members work in different clones, so a
// log that stayed local would fold to a different Orientation per machine — the invariant would be false by
// construction. Tracking the file is what makes the guarantee reachable at all.
//
// ── WHAT THIS DELIBERATELY DOES NOT DO ───────────────────────────────────────────────────────────────────
// It does not source `define`. `orient(define, log)` reads `goal` from a conventional field on an OPAQUE
// artifact, and this repository has no ratified DEFINE artifact — `genesis/src/seed.ts` says so where it
// renders `mission` as `UN-SEEDED` for the same reason. So `define` stays a caller-supplied parameter here
// and `goal` reads as empty until one exists. Inventing a file convention for it would be authoring the
// artifact rather than reading it, which is the inversion this campaign has already refused once.

import { assertOperationalStateDirectory } from "./store-evaluation-identity.js"
import type { Hash } from "@atlas/contracts"
import type { Event, EventLog } from "@atlas/kernel"
import { orient, orientEvent } from "@atlas/memory"
import { id as objectId } from "@atlas/kernel"
import type { Orientation, OrientChannel } from "@atlas/memory"
import { createDurableLog, readDurableLogs } from "./durable-log.js"
import { atlasDir, legacyLogPath, projectLogPath } from "./layout.js"

/** The tracked log's path under a repo root. The legacy `.atlas/orientation.jsonl` is still read, first. */
export const orientationLogPath = (repoPath: string): string => projectLogPath(repoPath, "orientation")

/** What a read found — the folded event log and the lines it refused. */
export interface OrientationRead {
  readonly log: EventLog
  /** Lines that did not parse, or whose stored `id` is not their content hash. Never silently discarded. */
  readonly rejected: number
}

export interface DurableOrientation {
  readonly path: string
  /** Fold the tracked log. Total — a missing file is an empty log, not an error. */
  read(): OrientationRead
  /** Append one derived-channel event. Identity is the sealed kernel seam; lineage rides `supersedes`. */
  append(channel: OrientChannel, label: string, supersedes?: readonly Hash[]): void
  /**
   * Assemble the slab from the durable log. `define` is opaque and caller-supplied for the reason in the
   * header; with none, `goal` is empty and the fold still carries `last` / `current` / `state`.
   */
  orientation(define?: unknown): Orientation
}

export function createDurableOrientation(repoPath: string): DurableOrientation {
  // `orientEvent` keys an event on its PAYLOAD hash (`id === contentHash === id(payload)`) and chains its
  // supersedes-DAG on `contentHash`, so the memory log's whole-event `isContentKeyed` would reject every
  // line this store writes. The predicate is therefore the payload one — and `durable-log.ts`'s `LineKeyed`
  // doc states exactly what that narrower check does and does not catch, rather than letting the difference
  // pass as if the two logs were equally defended.
  const keyed = (ev: Event) => objectId(ev.payload) === ev.id
  const log = createDurableLog(orientationLogPath(repoPath), keyed)
  const read = (): OrientationRead => readDurableLogs([legacyLogPath(repoPath, "orientation"), log.path], keyed)

  return {
    path: log.path,
    read,
    append(channel: OrientChannel, label: string, supersedes: readonly Hash[] = []): void {
      assertOperationalStateDirectory(atlasDir(repoPath))
      log.append(orientEvent(channel, label, supersedes))
    },
    orientation(define?: unknown): Orientation {
      return orient(define, read().log)
    },
  }
}

END_LITERAL CODE-047

## CODE-048

Provenance: {"id": "CODE-048", "path": "review121-evaluation/supplement-01/enforcement-code/literals/22-adapter-io__src__territory-write.L001-L076.ts", "byte_length": 4233, "sha256": "20692bffdc24946e5932cbf51282e5064da3169239a7c8c21b70ce9bc4a5b731", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-22", "repo_path": "modules/atlas/packages/adapter-io/src/territory-write.ts", "bytes": 4233, "sha256": "20692bffdc24946e5932cbf51282e5064da3169239a7c8c21b70ce9bc4a5b731", "lines": 76, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 76], "selected_source_bytes_0based_half_open": [0, 4233], "literal_identity_in_index": {"byte_length": 4233, "sha256": "20692bffdc24946e5932cbf51282e5064da3169239a7c8c21b70ce9bc4a5b731"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-048
// @atlas/adapter-io — src/territory-write.ts  (R4 / D22: declare a territory in the committed catalog)
//
// `TERRITORY-CATALOG.json` sits at the repository root, beside `OWN-SNAPSHOT.json`, where Orchestra's Maestro reads
// it (`maestro.atlas.directory`). Its `catalogVersion` is the content hash of `{projectId, territories}`, so a hand
// edit makes every host read hold. This module is the one writer: it re-verifies the catalog on disk, adds or
// replaces ONE territory by name (in place — declaration order is the overlap tie-break), and republishes through
// `publishTerritoryCatalog`, the Atlas-owned definition, validation and versioning. Who may write is the CLI's
// question (`atlas territory` requires a ratify token: a territory's tier is human-ratified).

import { assertOperationalStateDirectory } from "./store-evaluation-identity.js"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { Territory, Tier } from "@atlas/contracts"
import type { TerritoryCatalog } from "@atlas/index"
import { publishTerritoryCatalog, territoryCatalog } from "@atlas/retrieval"

export const TERRITORY_CATALOG_FILE = "TERRITORY-CATALOG.json"

/** One territory to declare. `projectId` is required only for the first catalog, and must match an existing one. */
export interface TerritoryDeclaration {
  readonly name: string
  readonly owner: string
  readonly tier: Tier
  readonly globs: readonly string[]
  readonly projectId?: string
}

export type TerritoryWrite =
  | { readonly ok: true; readonly path: string; readonly catalog: TerritoryCatalog; readonly replaced: boolean }
  | { readonly ok: false; readonly reason: string }

/** Add or replace one territory and rewrite the catalog. Writes nothing on any refusal. Total: never throws. */
export function declareTerritory(repoPath: string, input: TerritoryDeclaration): TerritoryWrite {
  try { assertOperationalStateDirectory(join(repoPath, ".atlas")) } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
  const path = join(repoPath, TERRITORY_CATALOG_FILE)
  const current = readCatalog(path)
  if ("reason" in current) return { ok: false, reason: current.reason }
  const existing = current.catalog
  if (existing !== undefined && input.projectId !== undefined && input.projectId !== existing.projectId) {
    return { ok: false, reason: `${TERRITORY_CATALOG_FILE} is the catalog of project '${existing.projectId}', not '${input.projectId}'` }
  }
  const projectId = existing?.projectId ?? input.projectId
  if (projectId === undefined) {
    return {
      ok: false,
      reason: `no ${TERRITORY_CATALOG_FILE} exists yet: --project <id> names the project the first catalog is for (the Orchestra project id)`,
    }
  }
  const territory: Territory = { name: input.name, owner: input.owner, tier: input.tier, globs: [...input.globs] }
  const prior = existing?.territories ?? []
  const replaced = prior.some((t) => t.name === input.name)
  const territories = replaced ? prior.map((t) => (t.name === input.name ? territory : t)) : [...prior, territory]
  try {
    const catalog = publishTerritoryCatalog(projectId, territories)
    writeFileSync(path, `${JSON.stringify(catalog, null, 2)}\n`)
    return { ok: true, path, catalog, replaced }
  } catch (error) {
    return { ok: false, reason: `the catalog was not written: ${error instanceof Error ? error.message : String(error)}` }
  }
}

/** The verified catalog on disk, none when the file is absent, or why it cannot be built on. */
function readCatalog(path: string): { readonly catalog?: TerritoryCatalog } | { readonly reason: string } {
  if (!existsSync(path)) return {}
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"))
    const projectId = typeof value === "object" && value !== null && "projectId" in value ? String(value.projectId) : ""
    return { catalog: territoryCatalog(projectId, value) }
  } catch (error) {
    return {
      reason: `${TERRITORY_CATALOG_FILE} exists and does not verify (${error instanceof Error ? error.message : String(error)}); its version is a hash of its content, so restore it from git before declaring`,
    }
  }
}

END_LITERAL CODE-048

## CODE-049

Provenance: {"id": "CODE-049", "path": "review121-evaluation/supplement-01/enforcement-code/literals/23-adapter-io__src__context-log.L019-L019.ts", "byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-23", "repo_path": "modules/atlas/packages/adapter-io/src/context-log.ts", "bytes": 8945, "sha256": "c55654767293ec341a5124e286fc46c0156f448a990e5c10085a801aa1b32366", "lines": 204, "omitted_line_spans_in_this_delivery": [[1, 18], [20, 65], [119, 204]], "selected_lines_1based_inclusive": [19, 19], "selected_source_bytes_0based_half_open": [1148, 1229], "literal_identity_in_index": {"byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-049
import { assertOperationalStateDirectory } from "./store-evaluation-identity.js"

END_LITERAL CODE-049

## CODE-050

Provenance: {"id": "CODE-050", "path": "review121-evaluation/supplement-01/enforcement-code/literals/23-adapter-io__src__context-log.L066-L118.ts", "byte_length": 2041, "sha256": "4e48351b28a83e83b17033e1d50e3f87fa49e1eb2c13f70c13b39a11abf4ca7a", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-23", "repo_path": "modules/atlas/packages/adapter-io/src/context-log.ts", "bytes": 8945, "sha256": "c55654767293ec341a5124e286fc46c0156f448a990e5c10085a801aa1b32366", "lines": 204, "omitted_line_spans_in_this_delivery": [[1, 18], [20, 65], [119, 204]], "selected_lines_1based_inclusive": [66, 118], "selected_source_bytes_0based_half_open": [3269, 5310], "literal_identity_in_index": {"byte_length": 2041, "sha256": "4e48351b28a83e83b17033e1d50e3f87fa49e1eb2c13f70c13b39a11abf4ca7a"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-050
export function exportContext(
  repoPath: string,
  seat: string,
  session: string,
  archive: ContextArchive,
  opts: { readonly commit: boolean; readonly at: string },
): { readonly appended: number } {
  assertOperationalStateDirectory(join(repoPath, ".atlas"))
  const bad = archive.references.find((ref) => sha256(ref.markdown) !== ref.id)
  if (bad !== undefined) throw new Error(`context chunk ${bad.id} does not match its hash`)
  const path = contextLogPath(repoPath, seat, session)
  const current = readContext(repoPath, seat, session)
  const known = new Set(current.references.map((ref) => ref.id))
  const masks = new Map(current.masks)
  const next = new Map(archive.masks)
  const events: ContextEvent[] = [
    ...(current.seat === undefined ? [{ kind: "open" as const, seat, at: opts.at }] : []),
    ...archive.references
      .filter((ref) => !known.has(ref.id))
      .map((ref) => ({
        kind: "reference" as const,
        reference: { id: ref.id, title: ref.title, first: ref.first, last: ref.last, bytes: ref.bytes },
        at: opts.at,
      })),
    ...[...next]
      .filter(([call, ref]) => masks.get(call) !== ref)
      .map(([call, reference]) => ({ kind: "mask-add" as const, call, reference, at: opts.at })),
    ...[...masks.keys()]
      .filter((call) => !next.has(call))
      .map((call) => ({ kind: "mask-remove" as const, call, at: opts.at })),
  ]
  const log = createDurableLog(path)
  events.forEach((event) => {
    const payload = { session, event }
    const line: Omit<Event, "id"> = {
      seq: 0,
      nodeKey: session as NonNullable<Event["nodeKey"]>,
      contentHash: id(payload),
      fresh: true,
      supersedes: [],
      payload,
    }
    log.append({ ...line, id: eventId(line) })
  })
  if (opts.commit)
    archive.references.forEach((ref) => {
      const blob = blobPath(repoPath, ref.id)
      if (existsSync(blob)) return
      mkdirSync(dirname(blob), { recursive: true })
      writeFileSync(blob, ref.markdown)
    })
  return { appended: events.length }
}

END_LITERAL CODE-050

## CODE-051

Provenance: {"id": "CODE-051", "path": "review121-evaluation/supplement-01/enforcement-code/literals/24-adapter-io__src__review-log.L018-L018.ts", "byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-24", "repo_path": "modules/atlas/packages/adapter-io/src/review-log.ts", "bytes": 11923, "sha256": "bcbd609b32f8cad42472279c786dce99a1682c668967e76aae4ea85749f9d570", "lines": 231, "omitted_line_spans_in_this_delivery": [[1, 17], [19, 85], [101, 231]], "selected_lines_1based_inclusive": [18, 18], "selected_source_bytes_0based_half_open": [1403, 1484], "literal_identity_in_index": {"byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-051
import { assertOperationalStateDirectory } from "./store-evaluation-identity.js"

END_LITERAL CODE-051

## CODE-052

Provenance: {"id": "CODE-052", "path": "review121-evaluation/supplement-01/enforcement-code/literals/24-adapter-io__src__review-log.L086-L100.ts", "byte_length": 899, "sha256": "4fa5f88561eb010939986f9688f73036e4db9d92347f0312bc9ccc8433eb5ea0", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-24", "repo_path": "modules/atlas/packages/adapter-io/src/review-log.ts", "bytes": 11923, "sha256": "bcbd609b32f8cad42472279c786dce99a1682c668967e76aae4ea85749f9d570", "lines": 231, "omitted_line_spans_in_this_delivery": [[1, 17], [19, 85], [101, 231]], "selected_lines_1based_inclusive": [86, 100], "selected_source_bytes_0based_half_open": [4425, 5324], "literal_identity_in_index": {"byte_length": 899, "sha256": "4fa5f88561eb010939986f9688f73036e4db9d92347f0312bc9ccc8433eb5ea0"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-052
/**
 * Append one review act and return it with its id. THROWS on an input that does not match its kind (an empty
 * field, a tier other than T1/T0, an unknown verdict): callers validate first, so the throw is a defect path —
 * writing a line this module's own reader would reject would be a silent black hole.
 */
export function appendReview(repoPath: string, input: ReviewInput): ReviewRecord {
  assertOperationalStateDirectory(join(repoPath, ".atlas"))
  const body = parseInput(input)
  if (body === undefined) {
    throw new Error(`review-log: refusing to append a malformed '${String((input as { kind?: unknown }).kind)}' record`)
  }
  const event: Omit<Event, "id"> = { seq: 0, contentHash: id(body), fresh: true, supersedes: [], payload: body }
  createDurableLog(reviewLogPath(repoPath)).append({ ...event, id: eventId(event) })
  return { ...body, id: String(event.contentHash) }
}

END_LITERAL CODE-052

## CODE-053

Provenance: {"id": "CODE-053", "path": "review121-evaluation/supplement-01/enforcement-code/literals/25-adapter-io__src__card-log.L015-L015.ts", "byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-25", "repo_path": "modules/atlas/packages/adapter-io/src/card-log.ts", "bytes": 8303, "sha256": "ef0ac237b55df0c7f6124efed26a03ebc2222e03e0ffe0fff23483ee09823296", "lines": 184, "omitted_line_spans_in_this_delivery": [[1, 14], [16, 64], [90, 184]], "selected_lines_1based_inclusive": [15, 15], "selected_source_bytes_0based_half_open": [1003, 1084], "literal_identity_in_index": {"byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-053
import { assertOperationalStateDirectory } from "./store-evaluation-identity.js"

END_LITERAL CODE-053

## CODE-054

Provenance: {"id": "CODE-054", "path": "review121-evaluation/supplement-01/enforcement-code/literals/25-adapter-io__src__card-log.L065-L089.ts", "byte_length": 1168, "sha256": "7745d2352e433bcfe4137d18aa0deca9e61087090e2c62ffc5d29e831056c719", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-25", "repo_path": "modules/atlas/packages/adapter-io/src/card-log.ts", "bytes": 8303, "sha256": "ef0ac237b55df0c7f6124efed26a03ebc2222e03e0ffe0fff23483ee09823296", "lines": 184, "omitted_line_spans_in_this_delivery": [[1, 14], [16, 64], [90, 184]], "selected_lines_1based_inclusive": [65, 89], "selected_source_bytes_0based_half_open": [3030, 4198], "literal_identity_in_index": {"byte_length": 1168, "sha256": "7745d2352e433bcfe4137d18aa0deca9e61087090e2c62ffc5d29e831056c719"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-054
export function appendCardEvent(repoPath: string, card: string, input: CardEventInput, opts: { readonly redact: boolean }): void {
  assertOperationalStateDirectory(join(repoPath, ".atlas"))
  // The kernel hash drops every `status` key (KERNEL-8), so a status move is stored under `state`: kept as `status`,
  // an edited status would still match its line's id.
  const event =
    input.kind === "status"
      ? { kind: input.kind, state: input.status, by: input.by, at: input.at }
      : input.kind === "message" || input.kind === "decision"
        ? redactText(input, opts.redact)
        : input
  append(cardLogPath(repoPath, card), card, { card, event })
}

/** Append attempt `n`'s metering. A later line for the same attempt supersedes by `(at, contentHash)`. */
export function appendAttempt(
  repoPath: string,
  card: string,
  n: number,
  metering: AttemptMetering,
  opts: { readonly redact: boolean; readonly at: string },
): void {
  assertOperationalStateDirectory(join(repoPath, ".atlas"))
  const kept = opts.redact ? withoutSpend(metering) : metering
  append(attemptPath(repoPath, card, n), card, { card, n, at: opts.at, metering: kept })
}

END_LITERAL CODE-054

## CODE-055

Provenance: {"id": "CODE-055", "path": "review121-evaluation/supplement-01/enforcement-code/literals/26-adapter-io__src__record-log.L014-L014.ts", "byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-26", "repo_path": "modules/atlas/packages/adapter-io/src/record-log.ts", "bytes": 7451, "sha256": "dabab90b9000ef008952f0b8ed3e6d9ae59665061e990f7bbcbb7b55606ad95c", "lines": 151, "omitted_line_spans_in_this_delivery": [[1, 13], [15, 53], [77, 94], [124, 151]], "selected_lines_1based_inclusive": [14, 14], "selected_source_bytes_0based_half_open": [956, 1037], "literal_identity_in_index": {"byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-055
import { assertOperationalStateDirectory } from "./store-evaluation-identity.js"

END_LITERAL CODE-055

## CODE-056

Provenance: {"id": "CODE-056", "path": "review121-evaluation/supplement-01/enforcement-code/literals/26-adapter-io__src__record-log.L054-L076.ts", "byte_length": 1118, "sha256": "e4de211b978081dd431abcdad2ae72f27719699edf71e2266f3a192de925d78a", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-26", "repo_path": "modules/atlas/packages/adapter-io/src/record-log.ts", "bytes": 7451, "sha256": "dabab90b9000ef008952f0b8ed3e6d9ae59665061e990f7bbcbb7b55606ad95c", "lines": 151, "omitted_line_spans_in_this_delivery": [[1, 13], [15, 53], [77, 94], [124, 151]], "selected_lines_1based_inclusive": [54, 76], "selected_source_bytes_0based_half_open": [2741, 3859], "literal_identity_in_index": {"byte_length": 1118, "sha256": "e4de211b978081dd431abcdad2ae72f27719699edf71e2266f3a192de925d78a"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-056
export const boardLogPath = (repoPath: string): string => projectLogPath(repoPath, "board")

export function appendBoardEvent(repoPath: string, input: BoardEventInput, opts: { readonly redact: boolean }): void {
  assertOperationalStateDirectory(join(repoPath, ".atlas"))
  // `before` and `after` are stored as JSON text: the kernel hash drops `status` keys at every depth and refuses
  // floats (KERNEL-8), and a board row has both, so as objects an edited status would keep its line's id.
  const { text, before, after, ...rest } = input
  const payload = {
    ...rest,
    ...(before === undefined ? {} : { before: JSON.stringify(before) }),
    ...(after === undefined ? {} : { after: JSON.stringify(after) }),
    ...(text === undefined ? {} : { textHash: id({ kind: "BoardText", text }), ...(opts.redact ? {} : { text }) }),
  }
  const event: Omit<Event, "id"> = {
    seq: 0,
    nodeKey: input.project as NonNullable<Event["nodeKey"]>,
    contentHash: id(payload),
    fresh: true,
    supersedes: [],
    payload,
  }
  createDurableLog(boardLogPath(repoPath)).append({ ...event, id: eventId(event) })
}

END_LITERAL CODE-056

## CODE-057

Provenance: {"id": "CODE-057", "path": "review121-evaluation/supplement-01/enforcement-code/literals/26-adapter-io__src__record-log.L095-L123.ts", "byte_length": 1735, "sha256": "54f98bbce012e8563976e724599e4d6e590ba58fdd640074c9d2ea7b540e3466", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-26", "repo_path": "modules/atlas/packages/adapter-io/src/record-log.ts", "bytes": 7451, "sha256": "dabab90b9000ef008952f0b8ed3e6d9ae59665061e990f7bbcbb7b55606ad95c", "lines": 151, "omitted_line_spans_in_this_delivery": [[1, 13], [15, 53], [77, 94], [124, 151]], "selected_lines_1based_inclusive": [95, 123], "selected_source_bytes_0based_half_open": [4536, 6271], "literal_identity_in_index": {"byte_length": 1735, "sha256": "54f98bbce012e8563976e724599e4d6e590ba58fdd640074c9d2ea7b540e3466"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-057
/**
 * Append the orchestrator's logbook entry for one landed PR (`members/orch/memory/logbook.jsonl`). The entry is
 * validated in full first (MEM-5, MEM-8c), and a PR that already has an entry is refused (MEM-8: one per PR). On a
 * public repository the five prose sections are written empty and `textHash` names them.
 */
export function appendLogbookEntry(repoPath: string, entry: LogbookEntry, opts: { readonly redact: boolean }): LogbookVerdict {
  try { assertOperationalStateDirectory(join(repoPath, ".atlas")) } catch (error) {
    return { valid: false, reasons: [error instanceof Error ? error.message : String(error)] }
  }
  const verdict = validateLogbookEntry(entry)
  if (!verdict.valid) return verdict
  const memory = createDurableMemory(repoPath)
  const exists = memory
    .read()
    .store.some((r) => r.kind === "logbook" && (r.entry as LogbookEntry).prId === entry.prId)
  if (exists) return { valid: false, reasons: [`logbook entry exists for PR ${entry.prId}`] }
  const prose = Object.fromEntries(LOGBOOK_SECTIONS.map((section) => [section, entry[section]]))
  const kept = opts.redact
    ? { ...entry, shipped: "", decisions: "", tradeoffs: "", risks: "", openThreads: "", textHash: id({ kind: "LogbookText", prose }) }
    : entry
  memory.append({ owner: LOGBOOK_AUTHOR, kind: "logbook", entry: kept })
  return verdict
}

/** Append the Orientation `milestone` event for a card that landed in `pr`. The label is ids only. */
export function appendMilestone(repoPath: string, landed: { readonly card: string; readonly pr: number }): void {
  assertOperationalStateDirectory(join(repoPath, ".atlas"))
  createDurableOrientation(repoPath).append("milestone", `${landed.card} landed in #${landed.pr}`)
}

END_LITERAL CODE-057

## CODE-058

Provenance: {"id": "CODE-058", "path": "review121-evaluation/supplement-01/enforcement-code/literals/27-adapter-io__src__hits-log.L001-L001.ts", "byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-27", "repo_path": "modules/atlas/packages/adapter-io/src/hits-log.ts", "bytes": 12942, "sha256": "78216d9c414aec4c1a366d99d45bca4a587b35b35f4bf4e79c2ba23b2df5f014", "lines": 255, "omitted_line_spans_in_this_delivery": [[2, 139], [231, 255]], "selected_lines_1based_inclusive": [1, 1], "selected_source_bytes_0based_half_open": [0, 81], "literal_identity_in_index": {"byte_length": 81, "sha256": "f541fd3cd5c595526c25f6f9d408d427b77fdcf89bf22c3294d521037ee52ae0"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-058
import { assertOperationalStateDirectory } from "./store-evaluation-identity.js"

END_LITERAL CODE-058

## CODE-059

Provenance: {"id": "CODE-059", "path": "review121-evaluation/supplement-01/enforcement-code/literals/27-adapter-io__src__hits-log.L140-L230.ts", "byte_length": 3851, "sha256": "1f37a8a49ab615aef5ce708ff4f99cf2ffdedacd78b63015aa7a4200806c4b78", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-27", "repo_path": "modules/atlas/packages/adapter-io/src/hits-log.ts", "bytes": 12942, "sha256": "78216d9c414aec4c1a366d99d45bca4a587b35b35f4bf4e79c2ba23b2df5f014", "lines": 255, "omitted_line_spans_in_this_delivery": [[2, 139], [231, 255]], "selected_lines_1based_inclusive": [140, 230], "selected_source_bytes_0based_half_open": [8219, 12070], "literal_identity_in_index": {"byte_length": 3851, "sha256": "1f37a8a49ab615aef5ce708ff4f99cf2ffdedacd78b63015aa7a4200806c4b78"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-059
export function durableHits(path: string, deps: HitsDeps): ServedHits {
  const sealed = new Set<NodeKey>() // a seal is evidence the caller attests per process, not a log event
  const state = { size: -1, events: [] as readonly HitsEvent[], ledger: bindHits(deps), decayed: new Set<NodeKey>() }

  // Rebuild from the log when another writer changed it. Our own appends advance `size` by their own length,
  // so a concurrent append from elsewhere still shows up as a mismatch on the next call.
  const refresh = () => {
    const size = existsSync(path) ? statSync(path).size : 0
    if (size === state.size) return
    const read = readHitsLog(path)
    state.ledger = bindHits(deps)
    state.decayed = new Set()
    read.events.forEach((event) => {
      if (event.kind === "hit") {
        state.ledger.logHit(asNodeKey(event.node))
        state.decayed.delete(asNodeKey(event.node))
        return
      }
      event.decayed.forEach((node) => state.decayed.add(asNodeKey(node)))
    })
    sealed.forEach((node) => state.ledger.seal(node))
    state.events = read.events
    state.size = size
  }

  const append = (event: HitsEvent) => {
    assertOperationalStateDirectory(dirname(path))
    const line = `${JSON.stringify(event)}\n`
    mkdirSync(dirname(path), { recursive: true })
    appendFileSync(path, line)
    state.size += Buffer.byteLength(line)
    state.events = [...state.events, event]
  }

  const decayPass = (window: number): DecayPass => {
    if (!Number.isInteger(window) || window < 1) throw new TypeError("hits.decayPass: malformed decay window")
    refresh()
    const eligible = Array.from(deps.servedSet()).filter((node) => !state.decayed.has(node))
    const last = state.events.reduce((found, event, index) => (event.kind === "decay" ? index : found), -1)
    if (last < 0) {
      append({ kind: "decay", decayed: [], eligible })
      return { kind: "baseline", decayed: [], retained: eligible, seen: 0, window }
    }
    const opened = state.events[last] as Extract<HitsEvent, { kind: "decay" }>
    const hits = state.events.slice(last + 1).filter((event) => event.kind === "hit")
    if (hits.length < window) return { kind: "open", decayed: [], retained: eligible, seen: hits.length, window }
    // The window closed: judge the nodes eligible at both ends with `bindHits.decay` itself, fed only this
    // window's hits. `decay` reads the zero-hit floor; the door-2 threshold plays no part in it.
    const before = new Set(opened.eligible)
    const pass = bindHits({ ...deps, servedSet: () => eligible.filter((node) => before.has(node)) })
    hits.forEach((event) => pass.logHit(asNodeKey(event.node)))
    const decayed = pass.decay({ window, threshold: 0 }).decayed
    const gone = new Set(decayed)
    const retained = eligible.filter((node) => !gone.has(node))
    append({ kind: "decay", decayed, eligible: retained })
    decayed.forEach((node) => state.decayed.add(node))
    return { kind: "decayed", decayed, retained, seen: hits.length, window }
  }

  return {
    logHit(nodeId) {
      refresh()
      const entry = state.ledger.logHit(nodeId) // validates the node-id before anything is written
      append({ kind: "hit", node: nodeId })
      state.decayed.delete(nodeId) // KNOW-17d: a later hit brings a decayed node back
      return entry
    },
    decay(cfg) {
      const pass = decayPass(cfg.window)
      return { decayed: pass.decayed, retained: pass.retained }
    },
    decayPass,
    door2Threshold(nodeId) {
      refresh()
      return state.ledger.door2Threshold(nodeId)
    },
    seal(nodeId) {
      refresh()
      state.ledger.seal(nodeId)
      sealed.add(nodeId)
    },
    servedClass(nodeId) {
      refresh()
      return state.ledger.servedClass(nodeId)
    },
    isDecayed(nodeId) {
      refresh()
      return state.decayed.has(nodeId)
    },
  }
}

END_LITERAL CODE-059

END_PREPARED_PACKET B1.OTHER-WRITERS
