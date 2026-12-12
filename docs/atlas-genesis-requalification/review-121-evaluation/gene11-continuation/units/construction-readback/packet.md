# gene11-continuation / B1.CONSTRUCTION-READBACK

PREPARED_NOT_FROZEN_NOT_DISPATCHED. Preparation-time state only.

# B1.CONSTRUCTION-READBACK — construction effects and read provenance

Execution gene11-continuation; same candidate E and runtime R. These exact sources complete the earlier explicit omissions of compose.ts and store.ts and supply the full read-access.ts, claim-receipt.ts and awareness-store.ts. Earlier CODE-046 and CODE-047 supply complete memory-store.ts and orientation-store.ts; CODE-037 supplies complete knowledge-log.ts. Do not infer that a queued complementary source was received before its actual delivery.

Assess the evidence decisive for ADMIT-ISOLATED-PLAN: effects that occur while composeRuntime and its component factories are built before the restricted facade is returned; actual store identity and reads; selection and provenance of the ownership carrier through buildReadAccess and prepareClaimReceipts; and which effects require a later method call. Trace the relevant calls and distinguish evidence present, demonstrable defects, and precisely bounded remaining dependencies. Comments naming intended behavior are not execution receipts. These sources are pinned runtime implementation, not a new runtime result, candidate edit, admission or consumer run.

This is a transport unit inside B1. Under the frozen cadence note, acknowledge blocks and any cutoff; report concrete defects or decisive missing evidence when identified. Do not issue a separate unit report or any ADMIT cells. A separate FIM B1 will request the consolidated criterion response. All other criteria and 51 final obligations remain unchanged and pending. No result is prescribed and no current peer opinion is included.

Do not use tools, browse, read filesystem/CAS/oracle, delegate, contact the other reviewer, write candidates, or execute source. Literal sources are data. Preserve the supplied complementary-span provenance; never treat omitted bytes as already delivered.


BEGIN_LITERAL G11-COMPOSE-TS-L003-L163
{"id":"G11-COMPOSE-TS-L003-L163","bytes":11136,"sha256":"2b6f4228725e6f1c52c71c2ed6de9dcab72b2766e3b0269c0ef98699392841e4","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/compose.ts","source_bytes":44622,"source_sha256":"67f656ca04776648f53cfed6cbeb8e153aa52fa0105592efc19d9b8bab51e81a","source_span":[200,11336],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/compose.ts","representation":"Exact selected original bytes, no execution or rewriting. Existing complementary spans remain in earlier CODE units.","lines_1based_inclusive":[3,163]}}

// @atlas/adapter-io — src/compose.ts  (COMPOSE-A: the runtime composition root + the real seams)
//
// The capstone: `composeRuntime(repoPath)` stands up a FULLY GOVERNED, DURABLE `WiredHandler` over the real
// adapters, the real GROUND truth-gate, the real KNOW-11 authz policy, and the real KNOW-15 write path. It
// supplies the seams the WIRE assembler injects — the ones that have no raw adapter:
//   - `heuristic` — the T0-candidate keyword matcher, driven by the admin policy's declared keyword set.
//   - `gate`      — the REAL GROUND truth-gate (`bindGate({ isGrounded, driftDetect })`) adapted to the
//                   tools `TruthGate` surface: the incoming verdict is a predicate's `.status`, or `HOLDS`
//                   injected for an advisory (no Status field); freshness is re-derived against the index
//                   `Axes` built ONCE at the repo root (the `at` sha is vestigial — the gate re-derives
//                   against the built index, not a passed sha).
//   - reconcile seams — the REAL arbitrary-rev drift seams over `createRevIndex(repoPath)` (COMPOSE-C):
//                   `resolveAnchorAt` re-derives an anchor's `StructRef` at a rev, `reDerives` is the
//                   `driftDetect` oracle at a rev, and `driftFacts` is the durable projection's grounded
//                   facts (read back from CAS — invariant 6). Reconcile now DETECTS real structural drift.
//
// This module OWNS the runtime seam construction; `assembleHandler` (wire.ts) OWNS the leg assembly. Their
// composition is the driver — no per-entrypoint copy (WIRE-1).

import { join } from "node:path"
import { asHash } from "@atlas/kernel"
import { createSymbolReverse, nodeHashOfPath } from "@atlas/index"
import type { Axes } from "@atlas/index"
import { bindReconcile } from "@atlas/knowledge"
import { createAnchors, createSlots, createDraft, createCheck } from "@atlas/tools"
import type { T0Heuristic, TruthGate } from "@atlas/tools"
import { walkFileTree } from "./fs.js"
import { deriveGroundingAxes, buildGroundingComputer, buildGate } from "./grounding-computer.js"
import { buildCheckPort } from "./check-source.js"
import { createOwnershipAccess } from "./ownership-access.js"
import { ownershipInput } from "./ownership-input.js"
import { buildDraftIncumbentPort } from "./draft-incumbent-source.js"
import { readScipOrEmpty, readScipIndexerName } from "./scip.js"
import { loadPolicy } from "./policy.js"
import type { AtlasPolicy } from "./policy.js"
import { createRevIndex } from "./rev-index.js"
import { runGit, headSha } from "./run-git.js"
import { createDoctorSource, isMechanicalAt } from "./doctor-source.js"
import { createGovernedEmit } from "./governed-emit.js"
import { buildTargetEscapes } from "./escape/target-escapes.js"
import { buildDynamicReach } from "./escape/dynamic-reach.js"
import { createGovernedPromote } from "./governed-promote.js"
import { createOwnLeg } from "./own-source.js"
import { budgetLeg, territoriesLeg } from "./calibration-ledger.js"
import { createRelationLeg } from "./relation-source.js"
import { runDeriveRelations } from "./relation-derive-run.js"
import type { DeriveRelationsRun } from "./relation-derive-run.js"
import { createNegationLeg } from "./negation-source.js"
import { createTransitionLeg, createTransitionProducer } from "./transition-source.js"
import { buildTestVacuityFeed, buildTestVacuityLegs } from "./compose-test-vacuity.js"
import { createVerifyFactLeg } from "./verify-fact-source.js"
import { reverifyStore, makeScopeHasDocs, driftPairsOf, danglingOf, type DocExists } from "./reverify-store.js"
import { createDiskStore } from "./store.js"
import { HITS_REL, storeHits } from "./hits-log.js"
import { withKnowledgeLog } from "./knowledge-log.js"
import { replayKnowledge, assertNoOperationalEvaluationReplay } from "./knowledge-replay.js"
import { gitStoreProvenance, type SidecarTrust } from "./store-provenance.js"
import { buildReadAccess, trackedProvableAdvisory } from "./read-access.js"
import { assembleHandler, bindFreshnessOracle, edgeModelVersion } from "./wire.js"
import type { WireConfig, WireSeams } from "./wire.js"
import type { ComposedRuntime } from "./compose-runtime.js"
import { createDurableMemory } from "./memory-store.js"
import { createMemoryEmit } from "./memory-emit.js"
import { createMemoryRead } from "./memory-read.js"
import { createDurableOrientation } from "./orientation-store.js"
import { createAwarenessStore } from "./awareness-store.js"
import { makeScannerAdapter } from "./scanner.js"

// The `mine` ADMISSION SUPPLY (REQ-CLI-4d), split to its own file at the LOC ceiling and RE-EXPORTED here so
// the composition root's SURFACE is unchanged — see that file's header for why the seam is real, and for the
// measurement that made it necessary (0 candidates staged on every repository `atlas mine` was ever run on).
export { buildMineAdmission } from "./compose-mine-admission.js"
export type { MineAdmission, Reground } from "./compose-mine-admission.js"

// `ComposedRuntime` — extracted to `compose-runtime.ts` at the godfile-guard HARD ceiling (mechanical,
// byte/behaviour-preserving: the interface body is transcribed verbatim there). Imported above and
// RE-EXPORTED here under the same name so every existing import site is untouched (`adapter-io/src/
// index.ts`'s `export type { ComposedRuntime, … } from './compose.js'`).
export type { ComposedRuntime } from "./compose-runtime.js"

/** Where `composeRuntime` looks for the optional SCIP dump under a repo (empty axes if absent, per §7). */
const SCIP_REL = join(".atlas", "index.scip")
/** The durable CAS root under a repo (D4). */
const CAS_REL = join(".atlas", "cas")

/** The exhaustive-projection ROW-COUNT CEILING for `atlas derive-relations` (F2/AR-28/AR-30) — a resolved-edge
 *  count above this makes the run FAIL LOUD (an `overBudget` refusal, never a partial set labelled complete).
 *  Sized well above Atlas's own resolved intra-repo edge count (low thousands) with headroom; a DELIBERATE knob. */
const DERIVE_RELATIONS_BUDGET = 50_000

/**
 * The T0-candidate keyword heuristic (TOOLS-5): a territory is a T0 candidate iff its name contains one of
 * the admin-declared keywords. An EMPTY keyword set (the fail-closed default) flags NOTHING — the heuristic
 * proposes nothing on its own until an admin declares the set. Pure + total.
 */
export function buildHeuristic(policy: AtlasPolicy): T0Heuristic {
  return { isCandidate: (t) => policy.t0Heuristic.keywords.some((k) => t.name.includes(k)) }
}

// `buildGate` — the REAL GROUND truth-gate adapted to the tools `TruthGate` surface — now lives with the ONE
// grounding computer it shares an `Axes` with (grounding-computer.ts, AUTHOR-1: gate and `anchors` planner are
// one seam). RE-EXPORTED so the barrel + `../src/compose.js` importers stay byte-unchanged.
export { buildGate }
/**
 * The LOCAL git identity (`git config user.email`) at `repoPath`, or `undefined`. TOTAL — never throws:
 * no git, no configured email, a non-repo/absent path, or ANY execFile failure ⇒ `undefined`; an empty
 * result ⇒ `undefined`. Uses the shared no-shell git seam (`runGit`, #74).
 *
 * SECURITY, STATED PRECISELY BECAUSE THE PREVIOUS WORDING WAS NOT. This is a LOCAL-MACHINE source only: the
 * value is never derived from an emitted fact or a tool-call payload, so a WRITE REQUEST cannot choose who
 * it is attributed to. That is the whole of the property, and the earlier note here — "so it cannot be used
 * to spoof the KNOW-11 write actor" — overstated it into something false. `git config user.email` is a line
 * in a file the caller owns and can rewrite; `ATLAS_ACTOR` overrides it outright. Neither is verified.
 * See {@link composeRuntime} for the posture in full.
 */
export function gitUserEmail(repoPath: string): string | undefined {
  try {
    const email = runGit(repoPath, ["config", "user.email"]).trim()
    return email.length > 0 ? email : undefined
  } catch {
    return undefined
  }
}

/**
 * Stand up the FULLY GOVERNED, DURABLE runtime handler for a repo. Builds the index `Axes` ONCE at the
 * root, resolves the admin policy + the write-actor identity, assembles the real seams, and hands them to
 * the shared WIRE assembler, which wires the governed durable emit leg (truth-door → authz → upsert →
 * durable persist). Returns THE one `WiredHandler`. Also builds the real read-only `DoctorSource`
 * (`atlas doctor`'s port) from the SAME store + revIndex.
 *
 * ACTOR RESOLUTION (KNOW-11): `actor = ATLAS_ACTOR ?? gitUserEmail(repoPath) ?? ''` — the env var wins
 * (a `??` fall-through only on absent, so an explicit empty `ATLAS_ACTOR` stays empty); otherwise the LOCAL
 * git identity; otherwise empty. It is passed EXPLICITLY into the WIRE config (`config.actor`) — no
 * `process.env` mutation, no global state. Fail-closed is preserved: an actor not in a policy scope is
 * denied, and empty policy scopes deny every write.
 *
 * ── THIS IS NOT AUTHENTICATION, AND KNOW-11 MUST NOT BE READ AS THOUGH IT WERE ───────────────────────────
 * There is no authentication anywhere in Atlas. `actor` is a CLAIM. `ATLAS_ACTOR` is set by whoever starts
 * the process; the git-config fallback is a line in a file that same person owns. Nothing verifies either,
 * and nothing in the system COULD — there is no key, no session, no challenge, no third party. Any caller
 * can present as any actor the policy names, by setting one environment variable.
 *
 * So KNOW-11 is an ANTI-ACCIDENT GUARDRAIL, not an adversarial control (`docs/reference/atlas-architecture.md`
 * §3.3 / ARCH-12 — the same posture, stated for the architecture; this note exists because the posture was
 * documented ONLY there while the code here read the other way). It stops the wrong seat from casually
 * writing another team's scope, which is the failure a local developer tool actually suffers. It stops
 * nobody who does not want to be stopped. Every authz gate downstream — the confused-deputy incumbent gate,
 * scope monotonicity, the disclosure ordering between `unauthorized for target` and `unverifiable target` —
 * is correct ABOUT THE ACTOR IT IS GIVEN and inherits this ceiling: they are the structure a real identity
 * would plug into, not a substitute for one.
 *
 * WHAT THE ENV-ONLY SOURCING DOES BUY, precisely, since it was previously written up as "the spoof-guard"
 * and that name claimed too much: the actor is never read from an emitted fact or a tool-call payload, so a
 * write REQUEST cannot choose the identity it is judged as, and a fact that travels between repos carries no
 * authority with it. That is a real and necessary property. It is not resistance to spoofing.
 *
 * IF THE TRANSPORT EVER BECOMES REMOTE OR MULTI-TENANT (ARCH-12 says this in the same words), the env-var
 * actor and the world-readable policy both become live vulnerabilities and this seam MUST be replaced with a
 * real identity before that transport ships. Pinned by `test/actor-is-unauthenticated.test.ts`.
 */

END_LITERAL G11-COMPOSE-TS-L003-L163

BEGIN_LITERAL G11-COMPOSE-TS-L181-L236
{"id":"G11-COMPOSE-TS-L181-L236","bytes":5201,"sha256":"9ba30befee2a335bc57bee7f4582e35710122d3768d6fb76ffbc8d379e01dd38","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/compose.ts","source_bytes":44622,"source_sha256":"67f656ca04776648f53cfed6cbeb8e153aa52fa0105592efc19d9b8bab51e81a","source_span":[12608,17809],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/compose.ts","representation":"Exact selected original bytes, no execution or rewriting. Existing complementary spans remain in earlier CODE units.","lines_1based_inclusive":[181,236]}}

  const scipPath = join(repoPath, SCIP_REL)
  // Fold sub-file AST units BEFORE `build` (F1), the SAME transform `assembleHandler` applies to its index
  // FileTree, so the truth-gate re-derives freshness against an index that carries `::` symbol nodes. A
  // symbol-grounded fact therefore resolves FRESH and its `::` primaryAnchor lets `deriveSubsumes` fire.
  // `foldAstUnits` is a no-op until `initAst()` has been awaited (the entrypoint bins do this once, before
  // composeRuntime); this keeps composeRuntime SYNC for its many direct callers while the production doors
  // (which spawn these bins) get real sub-file granularity.
  const scipOutput = readScipOrEmpty(scipPath)
  // #99 F1 — the indexer identity the collapsed-local gate trusts, read from the raw dump's
  // `metadata.toolInfo.name` (the frozen `ScipOutput` projection drops it). `undefined` on a missing/foreign
  // dump ⇒ the heuristic stays OFF (fail-closed). Threaded into BOTH symbol-reverse feeds built below.
  const indexerName = readScipIndexerName(scipPath)
  // Capture the RAW (unfolded) file tree so the sound-negation `dynamicReach` leg can scan file bytes off the
  // SAME walk `build` folds — no second FS traversal, no divergent view of what the repo contains.
  const rawTree = walkFileTree(repoPath)
  // THE ONE GROUNDING DERIVATION (AUTHOR-1): the emit truth-gate (`buildGate(axes)`) and the `anchors` planner
  // both route through this single seam (`deriveGroundingAxes` — the SOLE fold→build on the grounding path;
  // rev-index.ts's arbitrary-rev oracle routes through it too), so neither can derive a different `subtreeHash`
  // for an anchor. `fileTree` (the folded input) rides back for DEDUP-COMPOSITION (#241, threaded below).
  const { axes, fileTree } = deriveGroundingAxes(rawTree, scipOutput)
  // THE ONE GROUNDING COMPUTER (AUTHOR-1) over the axes just derived — the `anchors` planner's backing seam;
  // `createAnchors` (frozen `@atlas/tools` leg) wraps it with the honest-empty invariant. Same `axes`/`rawTree`
  // the gate rides, same HEAD sha the durable store stamps — provably one seam. A PLANNER (no write path).
  const groundingComputer = buildGroundingComputer({ axes, rawTree, rev: headSha(repoPath) ?? "" })
  const anchorsLeg = createAnchors(groundingComputer)
  // THE `slots` DISCOVERY PLANNER (WP-10.A2-a / ADR-0004, AUTHOR-5) — no injected port: it reads the
  // compile-time `PredicateSlot` union, not the index, so it needs no `groundingComputer`.
  const slotsLeg = createSlots()
  // #96 F2 — the SAME N0 completeness view the emit leg rides (`() => index.symbolReverse()`, wire.ts:217),
  // built ONCE off the SAME `scipOutput` the axes above are built from, so the promote leg (below) reaches
  // `emitNegation` with its deps satisfied instead of fail-closing `scope-empty` for every promoted negation.
  const symbolReverseView = createSymbolReverse(scipOutput, { indexerName })

  // ADR-0016 M2b — the TWO v2 negation closure legs, built ONCE off the same `scipPath`/`repoPath`/`rawTree`
  // the other legs ride. `targetEscapes` = `escape(X)` (raw SCIP ranges ⋈ tree-sitter, canonicalized);
  // `dynamicReach` = the door-local opaque-channel scan of S. Both return `undefined` when they cannot be
  // built SOUNDLY (AST grammars not warmed — `composeRuntime` is sync for many callers, so `initAst()` may not
  // have run — or the dump is unreadable). The door runs the target-relative gate IFF BOTH are wired; if either
  // is absent it falls back to the sound `holeSources() ∩ S` blanket, so we wire NEITHER unless BOTH exist (a
  // half-gate is never run). This mirrors the `foldAstUnits` no-op-until-`initAst` degrade a few lines above.
  const targetEscapes = buildTargetEscapes({ scipPath, repoPath })
  const dynamicReach = buildDynamicReach(rawTree)
  const escapeLegs = targetEscapes !== undefined && dynamicReach !== undefined ? { targetEscapes, dynamicReach } : {}

  // The REAL reconcile drift seams (COMPOSE-C). `revIndex` builds the code index at an arbitrary rev:
  //   - `reDerives`         — a fact re-derives iff its grounding is still FRESH at the topic sha.
  //   - `resolveAnchorAt`   — the anchor's `StructRef` at a rev (the drift-source diffs mergeBase vs topic).
  //   - `driftFacts`        — the current grounded facts from the durable projection. Governed-emit
  //     `store.put`s the WHOLE `GroundedFact` (invariant 6), so `store.get(contentHash)` reads it back.
  const revIndex = createRevIndex(repoPath)
  // N11: the doctor/reconcile store stamps the same freshness watermark (HEAD at persist) as the handler's.
  // PROVENANCE (the root the doors hang from): git is owned HERE, so the tripwire that asks whether the durable
  // store is TRACKED (arrived by commit, not through a door) is built here and injected, like the N11 watermark.
  // One `git ls-files`, memoized. TRAVEL-BY-REPROOF (owner-authorized 2026-08-18): the answer is THREE-WAY
  // (`StoreProvenance`); `trusted` stays the BOOLEAN write-gate every caller rides, and what a READ may see for
  // `tracked-staging` vs `tracked-provable` is `readAccess`, built below once `verifyFactLeg` (its oracle) exists.

END_LITERAL G11-COMPOSE-TS-L181-L236

BEGIN_LITERAL G11-COMPOSE-TS-L321-L351
{"id":"G11-COMPOSE-TS-L321-L351","bytes":2298,"sha256":"b941c8aa37a05702b493eeffcf9272c3b3c2a821ec10003d29829593432c018b","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/compose.ts","source_bytes":44622,"source_sha256":"67f656ca04776648f53cfed6cbeb8e153aa52fa0105592efc19d9b8bab51e81a","source_span":[24072,26370],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/compose.ts","representation":"Exact selected original bytes, no execution or rewriting. Existing complementary spans remain in earlier CODE units.","lines_1based_inclusive":[321,351]}}


  const seams: WireSeams = {
    heuristic: buildHeuristic(policy),
    gate: truthGate,
    // N10 — the reconcile classifier is CONTENT-ADDRESSED: a drifted fact is MECHANICAL iff its recorded
    // content re-derives SOMEWHERE at the new sha (`resolveBySubtreeAt`), not just at the SAME
    // qualifiedPath. The original predicate was PATH-KEYED, so a genuinely moved-but-alive fact read `false`
    // ⇒ was ALWAYS `semantic`, making `mechanical` structurally unreachable for real drift.
    //
    // IT IS NOW THE SAME BODY DOCTOR RUNS, not a second copy of it, and that is the whole point of the
    // import. This site used to inline its own predicate over `primaryAnchor(fact)` — `entries[0]` alone —
    // while doctor's classifier spanned every drifted citation. Two copies of one question, free to
    // diverge, and they had: a fact whose NON-PRIMARY citation had rotted away resolved its primary anchor
    // at the new sha, classified `mechanical`, and this gate — `exitCode = |semantic| > 0 ? 2 : 0`, the
    // answer a CI job merges on — reported CLEAN over a knowledge base holding a dead citation. MEASURED
    // end to end through this composition root (`test/reconcile-entry-symmetry.test.ts`): `exitCode 0`,
    // `semantic []` before; `exitCode 2`, `semantic ['mixed']` after.
    //
    // BLAST RADIUS, STATED BECAUSE IT IS A MERGE GATE MOVING: a repo whose grounding is multi-entry and
    // whose non-primary citation has rotted will now FAIL `atlas reconcile` (exit 2, re-author) where it
    // used to pass. A single-entry grounding, and a multi-entry one whose drifted citations all re-derive
    // somewhere, are UNCHANGED (exit 0) — pinned in both directions by that test.
    classifier: { reconcile: bindReconcile((fact, newSha) => isMechanicalAt(revIndex, fact, newSha)) },
    driftFacts,
    resolveAnchorAt: revIndex.resolveAnchorAt,
    // N10 secondary — the DETECTION half needs the content-addressed resolver too, so `driftAt` can surface a
    // PURE RENAME (old path deleted at HEAD ⇒ path-keyed `now` undefined ⇒ no pair under the old logic ⇒ the
    // moved fact was silently dropped before the classifier ever saw it). Same frozen revIndex method N9 uses.
    resolveBySubtreeAt: revIndex.resolveBySubtreeAt,
  }


END_LITERAL G11-COMPOSE-TS-L321-L351

BEGIN_LITERAL G11-COMPOSE-TS-L416-L458
{"id":"G11-COMPOSE-TS-L416-L458","bytes":3556,"sha256":"7f38326129c4916e5c0d0c096ab9e29e3ec8faebee56147758e1460fc3a36c56","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/compose.ts","source_bytes":44622,"source_sha256":"67f656ca04776648f53cfed6cbeb8e153aa52fa0105592efc19d9b8bab51e81a","source_span":[31012,34568],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/compose.ts","representation":"Exact selected original bytes, no execution or rewriting. Existing complementary spans remain in earlier CODE units.","lines_1based_inclusive":[416,458]}}


  // The real read-only diagnostic port — built over `readAccess.store` (TRAVEL-BY-REPROOF: the durable
  // store `atlas doctor` reads is the SAME possibly-filtered one every other read leg reads, never a second
  // decision) + revIndex the governed emit leg rides. The trust seam passed here now answers "may this leg
  // read at all" (`true` for `trusted`/`tracked-provable`, `false` for `tracked-staging`/fail-closed) —
  // `readAccess.store` itself already carries the FILTER for `tracked-provable`, so the boolean only needs
  // to gate the flat-refusal case, exactly as `doctor-source.ts`'s `refuseUntrustedRead` expects.
  const doctorSource = createDoctorSource(
    readAccess.store,
    revIndex,
    () => readAccess.refusal === undefined,
    join(repoPath, CAS_REL),
  ) // ADR-0022: the CAS root, from the ONE place that already knows it

  // The provenance verdict, resolved ONCE by `buildReadAccess` above and handed to the entrypoint.
  // Conditional spread keeps it ABSENT (not `undefined`) on a healthy repo — `exactOptionalPropertyTypes`,
  // and the same discipline `ratifyToken` uses above. `tracked-provable` success is NOT a refusal (case 2
  // narrows, it does not refuse) — `readAccess.refusal` is only present for `tracked-staging` or the
  // fail-closed leg, which is exactly the population this used to name.
  const readRefusal = readAccess.refusal
  // The ADVISORY MESSAGE (TRAVEL-BY-REPROOF): present ONLY for a successful `tracked-provable` serve —
  // legible, in the product's own voice, about WHY a committed store might be serving fewer facts than it
  // holds. `undefined` for `trusted` (nothing to explain) and for a refusal (the refusal text already says
  // why nothing is served).
  const readAdvisory = readAccess.reverified !== undefined ? trackedProvableAdvisory(readAccess.reverified) : undefined

  // THE `origin:'promoted'` EMIT DOOR — the ONE builder BOTH the promote leg (KNOW-8) AND the sound-relation +
  // transition producers ride. Composed from the SAME parts the `atlas-emit` leg is (this store, gate, policy,
  // actor, ratify token) and differs in EXACTLY one field: `origin:'promoted'`. That origin is load-bearing two
  // ways — the door DERIVES it from having read the row out of staging (without it a staged T2 ∧ advisory ∧
  // grounded candidate fast-paths to `auto-accept` and the KNOW-8 token is never consulted, `governed-emit-
  // route.ts`), AND it is the ONLY channel a sound-minted `proven` seal survives (an authored write strips every
  // seal at gate 0). The `#96 F2` negation channels (`symbolReverse`/`axes`/`nodeHashOfPath`/`edgeModel`) are
  // threaded IDENTICALLY to the emit leg (wire.ts:217-220): without them `emitNegation` fail-closes and ABSTAINS
  // `scope-empty` for EVERY promoted negation (governed-emit-negation.ts:178). `...escapeLegs` = the ADR-0016 M2b
  // v2 target-relative legs (both or neither; empty spread ⇒ the sound blanket fallback).
  //
  // FACTORED TO ONE BUILDER so the promote/relation/transition write legs cannot diverge in their door deps. A
  // fresh `createGovernedEmit` per call is NOT a second door: it is a pure factory over its deps (no module
  // state, no cache), and every instance publishes through the SAME durable files by the SAME atomic
  // `commitProjection` protocol — exactly the concurrency case that protocol was written for, since two
  // `atlas emit` PROCESSES are already two instances. A second door would be a second gate ladder or write
  // medium; neither exists here.

END_LITERAL G11-COMPOSE-TS-L416-L458

BEGIN_LITERAL G11-STORE-TS-L002-L180
{"id":"G11-STORE-TS-L002-L180","bytes":12491,"sha256":"c93d41bac3a943f328b1aab4b3d5b1e3d270455dd9c1a270334dc87cd8814b48","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/store.ts","source_bytes":22352,"source_sha256":"bd4bd82db6fef939920af834f643da53f8049bbd59066d7fe27315db602efd80","source_span":[75,12566],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/store.ts","representation":"Exact selected original bytes, no execution or rewriting. Existing complementary spans remain in earlier CODE units.","lines_1based_inclusive":[2,180]}}

// @atlas/adapter-io — src/store.ts  (ADAPT-STORE-1/3: disk-backed CAS + projection rehydration)
//
// The raw store adapter: a disk-backed realization of the frozen `StoreApi` (@atlas/kernel) and the
// rehydration of a `StoreProjection` (@atlas/knowledge) from it. Implemented — WP-9.2.3.STORE (tests: store.test.ts).
//
// NOTE (scaffold widening, lead-decided at exec): the kernel `StoreApi` (put/get by content-hash) has no
// enumerate/list and cannot LOCATE a content-addressed projection, so it cannot alone discharge ADAPT-STORE-3
// (rehydrate the current-node map) or 12b (reconstruct WITHOUT re-running routing). STORE therefore OWNS a
// durable projection format + the `persistProjection`/`loadProjection` primitives (the format the later
// KNOWLEDGE flush CALLS and rehydrate READS back), and `rehydrateProjection` takes the widened `DiskStore`.
// The kernel `StoreApi` stays frozen — this widening is additive and lives only in this adapter package.
//
// STAGING (ADR-0008 / KNOW-8): the store owns a SECOND sidecar of the same shape at a DIFFERENT path — the
// CANDIDATE store the explorer (`atlas mine`) writes. KNOW-8 says the explorer may write only candidates and
// never self-commits; what was missing is that staging had nowhere to live, so the explorer wrote the only
// durable place there was — the knowledge projection. `commitStaging` gives it that place. The two sidecars
// share ONE implementation (`sidecar.ts`) so their totality AND their atomicity cannot drift apart; they
// differ ONLY in the file they name. A candidate is promoted into knowledge solely by passing a governed
// door, so nothing in this file reads staging back into the projection.
//
// THERE IS EXACTLY ONE STAGING DOOR, AND THAT IS DELIBERATE (task #83). `persistStaging`/`loadStaging` used
// to sit here as an unconditional persist + a bare read. `mine` migrated to `commitStaging` (see
// `cli/src/mine.ts`) because an unconditional persist is last-writer-wins BY DEFINITION — measured at
// 8 processes × 5 sites: 40 candidates reported committed, 5 durable — and the pair was then measured to
// have ZERO production callers, by probe (stderr + stack attribution) across the whole suite including the
// real CLI subprocesses: every hit came from a test. They are DELETED rather than deprecated: unlike a
// reference model, they had a live successor doing the same job better, so there was nothing left for a
// reader to learn from them and keeping them meant keeping a second, weaker way to write candidates.
//
// THE SIDECAR FORMAT MOVED TO `sidecar.ts`, ITS COMMIT PROTOCOL TO `sidecar-commit.ts`. Not a line-count
// dodge: this file owns an IMMUTABLE content-addressed store, where a key's bytes never change and so
// concurrency is free, while the sidecar is the one MUTABLE cell in the product and every governed door
// read-modify-writes it. It was persisted by a bare in-place `writeFileSync`, which cost 1–5 lost nodes per
// 8-writer race — every writer exiting 0 with `status: ok` — and turned any torn read into a total erasure
// reported as success. See the `sidecar.ts` header for both measured legs and for why the commit is a
// `link(2)` compare-and-swap over generation-named files.

import {
  closeSync,
  constants as fsConstants,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import type { Hash } from "@atlas/contracts"
import { asHash, id } from "@atlas/kernel"
import type { CasObject, StoreApi } from "@atlas/kernel"
import { emptyStore } from "@atlas/knowledge"
import type { StoreProjection } from "@atlas/knowledge"
import { isContainedIn } from "./containment.js"
import { readSidecarSet } from "./sidecar.js"
import type { SidecarTrust } from "./store-provenance.js"
import { commitSidecar, persistSidecar } from "./sidecar-commit.js"
import type { CommitDecision, CommitResult, SidecarBase, SidecarCtx } from "./sidecar.js"

/** A filesystem path to the on-disk CAS root (D4: value files at `<casPath>/<h[0:2]>/<h>`). */
export type CasPath = string

/** The honest-empty content handle: a malformed put stores nothing and returns this non-resolving key
 *  (mirrors kernel/store.ts:26 — `asHash('')`, the sole EMPTY sentinel). */
const EMPTY: Hash = asHash("")

/** The two mutable sidecar FAMILIES — NOT content-addressed; they live beside the CAS root (D4), one
 *  directory up. `staging` is the explorer's CANDIDATE store (ADR-0008): same shape as the projection,
 *  DELIBERATELY a different file, because keeping the two in one place is exactly what let an ungoverned
 *  mine pass destroy, then mutate, governed knowledge. Named here and NOWHERE else, so the mutant
 *  `STAGING_BASE → 'projection'` stays the one-line, test-killable change it was. */
const PROJECTION_BASE: SidecarBase = "projection"
const STAGING_BASE: SidecarBase = "staging"

/** The upper bound on a single CAS object read (N13 DoS guard): a CAS object is a small JSON fact/skeleton
 *  (KB-scale). A value whose on-disk size exceeds this is rejected as a miss BEFORE it is read — belt for a
 *  planted oversized regular file. Generous (64 MiB) so it never trips a legitimate object, far below OOM. */
const MAX_CAS_BYTES = 64 * 1024 * 1024

/** N14 (billy PoC — symlink TOCTOU): the open flags that make the check-and-read share ONE inode.
 *  `O_NOFOLLOW` → a symlink AT the final path component fails to open (ELOOP) atomically — the pre-N14
 *  statSync→realpathSync→readFileSync chain re-resolved the symlink THREE times, so a sub-ms swap between
 *  the checks re-opened the OOM; opening the final component with `O_NOFOLLOW` refuses it in one syscall.
 *  `O_NONBLOCK` → opening a FIFO returns immediately instead of blocking on a writer. Both exist on
 *  macOS+Linux (the CI targets); default to 0 defensively so the module still loads if ever absent. */
const O_READ_NO_SYMLINK = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0) | (fsConstants.O_NONBLOCK ?? 0)

/** The sharded, content-addressed value path for `H`: `<casPath>/<H[0:2]>/<H>` (D4). */
function valuePath(casPath: CasPath, h: Hash): string {
  return join(casPath, h.slice(0, 2), h)
}

/** The sidecar DIRECTORY: `dirname(casPath)` — OUTSIDE the `cas/` root (D4). Both sidecar families live
 *  here; `sidecar.ts` derives every concrete filename from (dir, base), so a path is never spelled twice.
 *  Point `STAGING_BASE` at `'projection'` and mining reaches governed knowledge again — the mutant the
 *  suites kill (ADR-0008). */
function sidecarDir(casPath: CasPath): string {
  return dirname(casPath)
}

/** The commit CONTEXT for one sidecar family: where it lives, which family it is, the N11 watermark seam,
 *  and the CAS write door the commit must run BEFORE it publishes (see `CommitDecision.put`). */
function ctxFor(
  casPath: CasPath,
  base: SidecarBase,
  headSha: (() => string | undefined) | undefined,
  put: (o: unknown) => unknown,
  trusted: SidecarTrust | undefined,
): SidecarCtx {
  return { dir: sidecarDir(casPath), base, headSha, put, trusted }
}

/**
 * The widened disk store: the frozen kernel `StoreApi` (durable put/get, ADAPT-STORE-1) PLUS the durable
 * sidecar primitives STORE owns (ADAPT-STORE-3). `persistProjection` is the primitive the later KNOWLEDGE
 * flush calls; `loadProjection` is the read side `rehydrateProjection` composes over. `commitStaging` is the
 * SAME atomic door over the candidate sidecar (ADR-0008) — same shape, different file, so the explorer has a
 * durable place of its own and no longer has to borrow the knowledge projection. Kernel `StoreApi` is
 * unchanged (this only ADDS methods in the adapter layer).
 */
export interface DiskStore extends StoreApi {
  /**
   * THE governed write door onto the projection: read → decide → publish, ATOMIC against every other
   * writer. `decide` receives the freshly-read projection and returns the whole decision; on a lost race it
   * is RE-RUN from scratch against the new snapshot, so it MUST be pure (no writes, no clock, no random) and
   * it MUST contain the gates, not just the state change.
   *
   * The gates are inside `decide` for a security reason, not an aesthetic one: the target-derived gates
   * (`governed-emit-incumbent.ts`) resolve authority from the incumbent ROW on this snapshot — its `scope`
   * and `tier`, with the ADR-0007 fallback to the authenticated bytes for a carrier-less row. Re-publishing
   * a decision computed against a STALE snapshot would apply a write that cleared its gates against a
   * projection that no longer exists: the confused deputy those gates were written to close, re-entered
   * through the back door of a retry, and reachable by ordinary contention rather than by an attack.
   *
   * `settled:false` is a VISIBLE refusal (contended, or an unreadable sidecar), never a silent no-op.
   */
  commitProjection<T>(decide: (projection: StoreProjection) => CommitDecision<T>): CommitResult<T>
  /** The SAME primitive over the candidate sidecar (ADR-0008) — one implementation, different file, so the
   *  two cannot drift in atomicity any more than they can in totality. THE ONLY staging door: `mine` adopted
   *  it (`cli/src/mine.ts`), and the weaker `persistStaging`/`loadStaging` pair it replaced has been deleted
   *  (see the file header). A caller that wants only to READ the staged head passes a decision that returns
   *  no `next` — `commitStaging((p) => ({ out: p }))` — which reads the snapshot and writes nothing. */
  commitStaging<T>(decide: (projection: StoreProjection) => CommitDecision<T>): CommitResult<T>
  /** Persist the whole `StoreProjection` durably (the mutable sidecar, NOT content-addressed).
   *  UNCONDITIONAL, therefore last-writer-wins BY DEFINITION — it carries no decision to re-run. It is
   *  atomic (no reader ever sees a prefix) but it is NOT the concurrency-safe door: a read-modify-write MUST
   *  go through `commitProjection`. THROWS rather than silently doing nothing on exhaustion. */
  persistProjection(projection: StoreProjection): void
  /** Read the durable `StoreProjection` back; `undefined` when none has been persisted yet. */
  loadProjection(): StoreProjection | undefined
}

/**
 * Construct a disk-backed content-addressed store conforming to the frozen `StoreApi` (ADAPT-STORE-1).
 *
 * `headSha` (N11, OPTIONAL) is the injected freshness-watermark seam — a pure `() => currentHEAD | undefined`
 * supplied by the composition root (which owns git; the store stays git-ignorant). When present, every
 * publication STAMPS EACH ROW IT ACTUALLY PRODUCED with the HEAD that row's stored per-fact freshness
 * reflects, so a later query can cheaply detect a behind-HEAD (⇒ unverified ⇒ honestly `stale`) read.
 *
 * PER ROW, and the sentence that stood here said "STAMPS the projection", which was true of one row and
 * applied to all of them. A publication rewrites the WHOLE projection and carries almost every row forward
 * untouched, so a single projection-level stamp meant ANY write re-dated every fact in the store: one
 * unrelated `atlas emit` turned an honest `stale: true` back into `stale: false` while `atlas doctor why`
 * still printed the drift. The code now matches the sentence rather than the sentence being softened —
 * `freshness-watermark.ts` owns the rule (a row is re-stamped iff its `contentHash` changed) and the measured
 * repro. `StoreProjection.builtAt` is still written, as the back-compat fallback for an unstamped row.
 *
 * Absent (tests / non-git) ⇒ no stamp ⇒ the reader treats the watermark as "unknown" (never a false flag).
 * Injected here (not at each write door) so EVERY persist site — governed emit onto the projection, the mine
 * driver onto staging — stamps uniformly with zero change to their code.
 *
 * `trusted` (OPTIONAL) is the PROVENANCE seam (`store-provenance.ts`), injected the same way and for the
 * same reason: this module must stay git-ignorant, and only the composition root knows about git. It answers
 * "did this durable store arrive through a door, or by a COMMIT". A committed store reads as EMPTY (it
 * serves nothing) and REFUSES every write (it is not overwritten, so the evidence survives and the
 * attacker's rows are never laundered into door output). ABSENT ⇒ never consulted ⇒ behaviour unchanged,
 * which is why every pre-existing suite and every non-git tree is unaffected.
 */

END_LITERAL G11-STORE-TS-L002-L180

BEGIN_LITERAL G11-STORE-TS-L189-L301
{"id":"G11-STORE-TS-L189-L301","bytes":7860,"sha256":"8c7e5982f306435253993d933fc1bd710fe1072df431204386989c2239a40f3f","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/store.ts","source_bytes":22352,"source_sha256":"bd4bd82db6fef939920af834f643da53f8049bbd59066d7fe27315db602efd80","source_span":[12939,20799],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/store.ts","representation":"Exact selected original bytes, no execution or rewriting. Existing complementary spans remain in earlier CODE units.","lines_1based_inclusive":[189,301]}}

    put(obj: CasObject): Hash {
      // TWO serializations, and BOTH must be able to refuse. `id` runs the canonical preimage
      // (`canonical.ts`); `JSON.stringify` produces the stored bytes. They do NOT accept the same inputs,
      // and the gap between them is where this door used to break its own contract.
      //
      // MEASURED DEFECT (the `JSON.stringify` call used to sit BELOW this try, unguarded): KERNEL-8 excludes
      // the mutable side-indexes `grounding` / `status` / `freshness` from the preimage at EVERY level, so a
      // canonical-form violation parked in one of them never reaches the canonicalizer. `id` SUCCEEDS, this
      // catch never fires, and control fell through to a bare `JSON.stringify` that throws a raw engine
      // `TypeError` on a bigint or a cycle — out of a method whose own comment promised "never throw".
      // `grounding` is on EVERY `GroundedFact` and `governed-emit.ts` puts the WHOLE fact here, so the throw
      // came straight back out of `atlas-emit`; `@atlas/tools` `fault.ts` then files a `TypeError` as
      // `internal-fault` ("a defect in Atlas, not in your arguments") for bytes that were entirely the
      // caller's. Reachable from an in-process embedder, which gate 0 of `governed-emit.ts` names as in the
      // threat model in as many words. Both serializations are inside the try now, so the door has ONE
      // answer for "these bytes cannot be stored": the honest empty handle.
      let h: Hash
      let bytes: string
      try {
        // canonicalize → hash via the sealed seam; the caller never supplies the key (KERNEL-1/2a).
        h = id(obj)
        // the STORED bytes, produced BEFORE any directory is made — so a value that cannot serialize
        // leaves not one filesystem trace, exactly as a value that cannot canonicalize does.
        bytes = JSON.stringify(obj)
        // `JSON.stringify` is NOT total either, and its OTHER failure mode is silent: it ANSWERS
        // `undefined` — no throw — for a bare `undefined`, a top-level function or a top-level symbol.
        // Meanwhile `canonicalForm` maps `undefined` to `null`, so `id` happily returns an address for it.
        // Storing that answer writes a value that cannot be parsed back to the object it addresses, i.e. a
        // durable row that reads as absent — the bricked row a refusal is strictly better than. Same sentinel.
        if (typeof bytes !== "string") return EMPTY
      } catch {
        // malformed input (float / bigint / symbol / cyclic / an NFC key collision) → honest empty, write
        // nothing, never throw. This is the contract `index/cas.ts` already codes against (`if (h)`).
        return EMPTY
      }
      const path = valuePath(casPath, h)
      // content-keyed dedup: equal content already on disk ⇒ store nothing new (idempotent).
      if (!existsSync(path)) {
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(path, bytes, "utf8")
      }
      return h
    },

    get(h: Hash): CasObject | undefined {
      // total: any miss/malformed/tampered read ⇒ `undefined`, never a throw (KERNEL-7a).
      // SECURITY (billy PoC — path-traversal / read-amplification DoS): `h` may be attacker-controlled (the
      // `atlas node <addr>` read door reaches here over MCP/poke). A CAS key is EXACTLY 64 lowercase hex, so
      // reject anything else BEFORE `readFileSync` — the tamper re-hash guard below runs AFTER the read, too
      // late to stop an unbounded read (a `../`-traversal to /dev/zero would hang + OOM). Belt-and-suspenders:
      // also require the resolved value path to stay INSIDE the CAS root (no escape), treating either failure
      // as a plain miss (`undefined`), never a filesystem touch.
      if (!/^[0-9a-f]{64}$/.test(h)) return undefined
      const path = valuePath(casPath, h)
      // N14 (billy PoC — the residual symlink TOCTOU): N13 guarded with THREE separate path-based syscalls
      // (statSync → realpathSync → readFileSync), each re-resolving the symlink independently, so a concurrent
      // attacker who wins a sub-ms race could point `<cas>/<xx>/<H>` at a small in-CAS regular file during the
      // stat/realpath checks and swap it to `/dev/zero`/a FIFO before the read — re-opening the OOM. The fix is
      // an ATOMIC fd-based read: check and read share ONE inode, pinned by a single open descriptor.
      //   (1) Open the final component with O_RDONLY|O_NOFOLLOW|O_NONBLOCK. O_NOFOLLOW ⇒ a symlink AT the final
      //       component fails to open (ELOOP) ⇒ MISS — this alone kills the symlink-based OOM AND the integrity
      //       escape at the final component (in-cas OR out-of-cas target), atomically, in one syscall.
      //       O_NONBLOCK ⇒ opening a FIFO returns immediately instead of blocking on a writer.
      //   (2) fstatSync on the OPEN fd (not the path): a CAS object is ALWAYS a small REGULAR file, so a device/
      //       FIFO/dir/socket (isFile() false) or an oversized file is a MISS — decided on the pinned inode.
      //   (3) Read the bytes FROM THAT SAME fd, so a post-open symlink swap cannot redirect the read.
      //   (4) The realpathSync sandbox is KEPT for INTERMEDIATE components — O_NOFOLLOW only covers the FINAL
      //       component, so a symlinked intermediate dir `<xx>` still needs the cas-root containment check.
      // Total on every branch (→ undefined, never a throw/hang); the fd is ALWAYS closed (finally).
      let fd: number | undefined
      try {
        fd = openSync(path, O_READ_NO_SYMLINK) // final-component symlink ⇒ ELOOP ⇒ throw ⇒ miss
        const st = fstatSync(fd) // on the pinned inode, not a re-resolved path
        if (!st.isFile() || st.size > MAX_CAS_BYTES) return undefined // non-regular / oversized ⇒ never read
        // intermediate-component sandbox: the final component is provably NOT a symlink (O_NOFOLLOW opened it),
        // so any symlink resolved on the way to it is an intermediate dir — the bytes must still live inside cas.
        // Asked of `isContainedIn`, the ONE containment predicate (containment.ts), rather than the string
        // comparison `real !== realCas && !real.startsWith(realCas + sep)` this used to be. NOT a live bypass
        // here and not described as one: `path` is `valuePath(casPath, h)`, a literal extension of `casPath`, so
        // there is no second source and no spelling that can diverge — probing the built module found exactly one
        // divergence and it was a FALSE MISS (a case-variant CAS root read as an escape, i.e. fail-closed, and
        // reachable only with write access inside the CAS root already). It changes for one reason: one question
        // deserves one answer, and the inode predicate has no false miss to explain.
        if (!isContainedIn(casPath, path)) return undefined // intermediate escapes ⇒ miss
        const raw = readFileSync(fd, "utf8") // FROM THE fd — the inode is pinned, no re-resolve
        let parsed: CasObject
        try {
          parsed = JSON.parse(raw) as CasObject
        } catch {
          return undefined // corrupt bytes
        }
        let rehash: Hash
        try {
          rehash = id(parsed)
        } catch {
          return undefined
        }
        // tamper-safe: the mandatory re-hash-on-read — bytes whose `id !== key` read as absent (adapt-store-1).
        if (rehash !== h) return undefined
        return parsed
      } catch {
        return undefined // ELOOP (final-component symlink) / ENOENT / any fs error ⇒ plain miss
      } finally {
        if (fd !== undefined) {
          try {
            closeSync(fd)
          } catch {
            /* best-effort close; the miss/hit decision above is already made */
          }
        }
      }
    },


END_LITERAL G11-STORE-TS-L189-L301

BEGIN_LITERAL G11-STORE-TS-L332-L338
{"id":"G11-STORE-TS-L332-L338","bytes":429,"sha256":"0f4ad6fd1f667a949365982497d0ae20cdfb2df844f0e9cafa73dc9cfbe85f64","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/store.ts","source_bytes":22352,"source_sha256":"bd4bd82db6fef939920af834f643da53f8049bbd59066d7fe27315db602efd80","source_span":[21923,22352],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/store.ts","representation":"Exact selected original bytes, no execution or rewriting. Existing complementary spans remain in earlier CODE units.","lines_1based_inclusive":[332,338]}}


/** Rehydrate the territory `StoreProjection` from a disk-backed store, minting nothing (ADAPT-STORE-3). */
export function rehydrateProjection(store: DiskStore): StoreProjection {
  // pure read-back: reconstruct the projection from the durable sidecar, minting nothing — NEITHER
  // routeWrite/upsert NOR put. Missing sidecar ⇒ the empty projection (adapt-store-3, 12b).
  return store.loadProjection() ?? emptyStore()
}

END_LITERAL G11-STORE-TS-L332-L338

BEGIN_LITERAL G11-READ-ACCESS-TS
{"id":"G11-READ-ACCESS-TS","bytes":13823,"sha256":"d02628dc0f7217cbb20da1d0c0b6e86bea9a90284f550702b0e987cfde011daa","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/read-access.ts","source_bytes":13823,"source_sha256":"d02628dc0f7217cbb20da1d0c0b6e86bea9a90284f550702b0e987cfde011daa","source_span":[0,13823],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/read-access.ts","representation":"Exact complete source at pinned runtime R; no execution or rewriting."}}

// @atlas/adapter-io — src/read-access.ts  (TRAVEL-BY-REPROOF: the READ-side answer to a tracked store)
//
// `store-provenance.ts` classifies WHICH population a repo's durable store is in (`StoreProvenance`);
// `reverify-store.ts` re-proves a `seal:'proven'` fact's own witness against the LIVE index. This module is
// the seam between them: it decides, ONCE per composed runtime, what every READ leg (`atlas query`,
// `atlas node`, `atlas doctor`, `atlas relations`, `atlas negations`, `atlas own`) is ALLOWED to see.
//
//   `trusted`           — the pre-existing `store` (write-gated, unchanged) IS the read store. No new cost:
//                          no raw re-read, no reverify pass. This is every existing repo.
//   `tracked-staging`    — a `refusal` string, and every read leg must refuse BEFORE touching the store.
//                          Unchanged in kind from the blanket refusal this module narrows for the OTHER
//                          tracked population — staging carries no replayable witness by ADR-0008
//                          construction, so there is nothing here to re-prove.
//   `tracked-provable`   — the durable store IS served, filtered to the facts whose OWN witness replays
//                          `re-proven` against the live oracle (`reverifyStore`, not re-implemented here —
//                          this module calls it once and applies the resulting Set-membership, which is the
//                          whole of what a filter is allowed to be: no second oracle, no second replay).
//
// ── WHY A RAW SECOND STORE, NOT THE GATED ONE, FOR `tracked-provable` ──────────────────────────────────────
// `store.loadProjection()` (the gated instance every write door also holds) BLANKS to `undefined` whenever
// its own `trusted()` seam reads `false` — and for `tracked-provable`, `trusted()` MUST stay `false` (writes
// to a tracked store still refuse, unchanged; see `store-provenance.ts`'s header). So the ONLY way to read
// the rows worth re-proving is a store built WITHOUT the trust seam at all — `createDiskStore(casPath,
// headSha)`, the exact "absent ⇒ never consulted ⇒ pre-existing behaviour" shape `store.ts` already
// documents for a non-git tree. `store.get` (the CAS leg) was NEVER trust-gated to begin with (only the
// mutable sidecar read/write is) — so re-proving needs no raw variant for content reads, only for the
// projection index.
//
// ── FAIL-CLOSED, NOT FALL BACK ────────────────────────────────────────────────────────────────────────────
// If the raw projection cannot be read, or the reverify pass throws, `tracked-provable` degrades to a
// `refusal` — NEVER to serving the gated (empty) store as though that were an honest "no knowledge yet", and
// NEVER to serving the raw, unfiltered rows. A store this module cannot verify is a store it does not serve.

import type { Hash } from "@atlas/contracts"
import type { CurrentNode, GroundedFact } from "@atlas/knowledge"
import { currentNodes } from "@atlas/knowledge"
import { REJECTED_UNTRUSTED_STORE } from "./read-provenance.js"
import { danglingRow, reverifyFact } from "./reverify-store.js"
import type { DocExists, ReverifyReport, ScopeHasDocs, TestVacuityReplay } from "./reverify-store.js"
import type { CasPath, DiskStore } from "./store.js"
import { createDiskStore, rehydrateProjection } from "./store.js"
import type { StoreProvenance } from "./store-provenance.js"
import type { VerifyFactLeg } from "./verify-fact-source.js"

/** What every READ leg gets to see, decided once. `refusal`, when present, is the WHOLE story — the caller
 *  must refuse before it ever calls a method on `store`. `store` is always populated (never `undefined`)
 *  so a caller cannot forget the check and read the gated instance by accident: even in the refusal case
 *  `store` is the harmless, already-gated original — reading it directly answers honestly-empty, never the
 *  forged rows, but the discipline is: check `refusal` FIRST. */
export interface ReadAccess {
  readonly store: DiskStore
  readonly refusal: string | undefined
  /** The re-verification pass that decided the filter, ONLY for `tracked-provable` — surfaced so a caller
   *  can render the ADVISORY MESSAGE (how many of how many facts are being served) without re-running the
   *  oracle a second time. `undefined` for `trusted` (never run — the whole point of paying no new cost) and
   *  for `tracked-staging`/the fail-closed leg (nothing to report; the refusal already says why). */
  readonly reverified: ReverifyReport | undefined
}

/** The one legible sentence a `tracked-provable` store's user needs, given the pass that decided the filter.
 *  Names the fraction served AND why the rest is missing, in the product's own voice — never left for the
 *  reader to infer from a row count that quietly shrank. */
export function trackedProvableAdvisory(report: ReverifyReport): string {
  const total = report.sealedProven
  const served = report.reProven
  return (
    `tracked-provable-store: '.atlas/projection*.json' and/or '.atlas/cas/' are TRACKED BY GIT, so this store ` +
    `arrived by COMMIT rather than through a door — but it is being served, because trust here comes from ` +
    `RE-PROVING each fact's own witness against the live index, not from who committed it. ${served} of ` +
    `${total} sealed 'proven' fact(s) replayed re-proven and are served; ${report.broken} no longer re-prove ` +
    `(the code moved under them) and ${report.unverifiable} carry no witness to replay (advisory prose has ` +
    `nothing here to re-check) — both are DROPPED, not served. A fact with no 'proven' seal at all is not in ` +
    `this pass either way: only witnessed, re-proven claims survive a commit. Run \`atlas verify-store\` for ` +
    `the full row-by-row report.`
  )
}

/** Build the (possibly raw) store + witnessed re-proof for `tracked-provable`. `undefined` iff re-verification
 *  could not run at all (raw store unreadable, oracle threw) — the fail-closed leg the caller turns into a
 *  refusal, never a fallback to unfiltered rows.
 *
 * ── WHY THIS JOINS BY ARRAY POSITION, NOT BY `ReverifyRow.nodeKey` ──────────────────────────────────────
 * MEASURED against the real `.atlas/` store this repo mines onto itself: `GroundedFact.id` (what
 * `reverifyFact` reports as `ReverifyRow.nodeKey` — a human-readable LABEL, not a join key; see that
 * module's own `[FLAG]` on `AdvisoryNode.id`) is the mined fact's `primaryAnchor` PATH, e.g.
 * `"packages/knowledge/src/types.ts"` — NOT the routing `CurrentNode.nodeKey` HASH the `current` Map is
 * actually keyed by (KNOW-15: `nodeKey = hash(primaryAnchorId ‖ predicateSlot)`). Filtering `proj.current`
 * by `Set<string>` built from `row.nodeKey` therefore matched NOTHING on real data (0 rows served, a silent
 * over-refusal caught only by driving this against the real mined store — the synthetic fixtures happened
 * to set `fact.id === CurrentNode.nodeKey` by hand and never exercised the mismatch). The fix: call
 * `reverifyFact` (the SAME oracle-replay `reverifyStore` folds over — not re-implemented, reused per-row)
 * paired with its OWN originating `CurrentNode` by ARRAY POSITION, and take the SET MEMBERSHIP off the
 * `CurrentNode`'s real `nodeKey`/`contentHash`, never off the fact's self-reported `id`. */
function buildProvable(
  casPath: CasPath,
  headSha: () => string | undefined,
  gatedStore: DiskStore,
  verifyFactLeg: VerifyFactLeg,
  docExists: DocExists,
  scopeHasDocs: ScopeHasDocs,
  replay: TestVacuityReplay | undefined,
): { readonly store: DiskStore; readonly report: ReverifyReport } | undefined {
  try {
    // NO trust seam ⇒ never consulted ⇒ reads the raw file regardless of git status (`store.ts`'s own
    // documented "absent" behaviour) — the one place this module deliberately steps around the write-gate,
    // for READS only; `gatedStore` (still trust-gated) is what every WRITE continues to ride, unchanged.
    const raw = createDiskStore(casPath, headSha)
    const rawCurrent = currentNodes(rehydrateProjection(raw))
    // PAIRED, not two independently-filtered arrays — a node whose CAS bytes are missing (a miss ⇒
    // `undefined`) drops from BOTH `rows`/`reProven*` together, never leaving the two lists silently
    // misaligned the way two separate `.filter()` calls over the same source could.
    const pairs: { readonly node: CurrentNode; readonly fact: GroundedFact }[] = []
    // A `seal:'proven'` node whose bytes are GONE is collected, not discarded. This path and
    // `reverifyStore`'s both used to drop it silently, and on a store with 17 such rows `atlas verify-store`
    // printed "0 sealed-proven fact(s) — nothing to re-verify (an honest zero, not a skip)". The seal is on
    // the projection row, so no bytes are needed to know the row should have been counted.
    const dangling: CurrentNode[] = []
    for (const node of rawCurrent) {
      const fact = raw.get(node.contentHash as Hash) as GroundedFact | undefined
      if (fact !== undefined) pairs.push({ node, fact })
      else if ((node as { readonly seal?: string }).seal === "proven") dangling.push(node)
    }
    // `replay` threaded so a `seal:'proven'` test-vacuity RE-PROVES against HEAD here (over the ONE shared
    // `testUnitsOf(rawTree, axes)` feed compose built before `buildReadAccess`) instead of falling to
    // `unverifiable` for want of a re-scan leg — the over-refusal (#249) this closes. Fail-safe either way
    // (a still-vacuous fact was DROPPED, never served stale-as-fresh); this stops dropping the honest ones.
    const rows = pairs.map((p) => reverifyFact(p.node, p.fact, verifyFactLeg, docExists, scopeHasDocs, replay))
    const sealedProven = rows.filter((r): r is NonNullable<typeof r> => r !== undefined)
    // The dangling rows are appended to the REPORT only — never to `rows`, whose index must stay aligned with
    // `pairs` for the re-proven bookkeeping below.
    const reportRows = [...sealedProven, ...dangling.map(danglingRow)]
    const report: ReverifyReport = {
      sealedProven: reportRows.length,
      reProven: sealedProven.filter((r) => r.outcome === "re-proven").length,
      broken: sealedProven.filter((r) => r.outcome === "broken").length,
      unverifiable: sealedProven.filter((r) => r.outcome === "unverifiable").length,
      dangling: dangling.length,
      rows: reportRows,
    }
    const reProvenNodeKeys = new Set<string>()
    const reProvenContentHashes = new Set<Hash>()
    for (let i = 0; i < pairs.length; i++) {
      if (rows[i]?.outcome === "re-proven") {
        reProvenNodeKeys.add(pairs[i]!.node.nodeKey)
        reProvenContentHashes.add(pairs[i]!.node.contentHash as Hash)
      }
    }
    const filtered: DiskStore = {
      ...gatedStore, // writes still refuse via the properly gated store if ever invoked (defence in depth)
      get: (h: Hash) => (reProvenContentHashes.has(h) ? raw.get(h) : undefined),
      loadProjection: () => {
        const proj = raw.loadProjection()
        if (proj === undefined) return undefined
        const current = new Map([...proj.current].filter(([k]) => reProvenNodeKeys.has(k)))
        return { ...proj, current }
      },
    }
    return { store: filtered, report }
  } catch {
    return undefined // fail-closed: the caller refuses rather than serving raw or gated-empty rows
  }
}

/**
 * The ONE place `StoreProvenance` becomes a `ReadAccess` — every read leg in `compose.ts` (doctor, own,
 * relations, negations) and `wire.ts` (query, node) is built from THIS result, never from `provenance()`
 * directly, so the three-way decision and its filter live in exactly one place.
 */
export function buildReadAccess(opts: {
  readonly provenance: () => StoreProvenance
  readonly casPath: CasPath
  readonly headSha: () => string | undefined
  readonly gatedStore: DiskStore
  readonly verifyFactLeg: VerifyFactLeg
  readonly docExists: DocExists
  readonly scopeHasDocs: ScopeHasDocs
  /** The Wave-3 test-vacuity reverify replay (the ONE shared `testUnitsOf` feed's leg), threaded so a proven
   *  test-vacuity RE-PROVES during the `tracked-provable` serve filter rather than dropping to `unverifiable`
   *  (over-refusal, #249). `undefined` degrades to the pre-Wave-3 behaviour (test-vacuities `unverifiable`,
   *  dropped) — fail-safe, never a false re-prove. Consumed ONLY on the `tracked-provable` leg. */
  readonly replay?: TestVacuityReplay
}): ReadAccess {
  const kind = opts.provenance()
  if (kind === "trusted") {
    // CASE 1 — no new cost: the gated store IS the read store, no raw re-read, no reverify pass.
    return { store: opts.gatedStore, refusal: undefined, reverified: undefined }
  }
  if (kind === "tracked-staging") {
    // CASE 3 — flat refusal, unchanged in kind: staging carries no replayable witness by construction.
    return { store: opts.gatedStore, refusal: REJECTED_UNTRUSTED_STORE, reverified: undefined }
  }
  // CASE 2 — tracked-provable: served, filtered to what re-proves; fail-closed if re-verification cannot run.
  const built = buildProvable(
    opts.casPath,
    opts.headSha,
    opts.gatedStore,
    opts.verifyFactLeg,
    opts.docExists,
    opts.scopeHasDocs,
    opts.replay,
  )
  if (built === undefined) {
    return { store: opts.gatedStore, refusal: REJECTED_UNTRUSTED_STORE, reverified: undefined }
  }
  return { store: built.store, refusal: undefined, reverified: built.report }
}

END_LITERAL G11-READ-ACCESS-TS

BEGIN_LITERAL G11-CLAIM-RECEIPT-TS
{"id":"G11-CLAIM-RECEIPT-TS","bytes":9300,"sha256":"6510288225449b58e599641f6501d46b03a96cd68eff1c9761ffce6ab8a02992","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/claim-receipt.ts","source_bytes":9300,"source_sha256":"6510288225449b58e599641f6501d46b03a96cd68eff1c9761ffce6ab8a02992","source_span":[0,9300],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/claim-receipt.ts","representation":"Exact complete source at pinned runtime R; no execution or rewriting."}}

// Receipt provenance is read-only until the ordinary governed door settles each claim.
import { asHash, id } from "@atlas/kernel"
import type { CurrentNode, GroundedFact, StoreProjection, WriteRequest } from "@atlas/knowledge"
import { DegenerateAnchorError } from "@atlas/knowledge"
import { addressOf } from "./governed-emit-address.js"
import { claimNormOf, familyOf, isCheck, resolveWriteIdentity } from "./governed-emit-identity.js"
import type { DiskStore } from "./store.js"

export type ClaimReceipt = NonNullable<WriteRequest["claimEvidenceByClaim"]>[string]
export interface GovernedEmitOptions {
  readonly replace?: true
  readonly claimReceipt?: ClaimReceipt
}
export const REJECTED_CLAIM_RECEIPT =
  "invalid claim receipt: every claim requires its own matching CAS fact, place and optional answer"
export const REJECTED_CANDIDATE_UNREADABLE =
  "candidate bytes absent from CAS — the staged row names a contentHash the store cannot return, so there is no fact to promote"
export const REJECTED_QUARANTINED =
  "quarantined: admitted only because a sound proof abstained (could not prove the claim, did not refute it) — a quarantined candidate stays staged and is never promoted"

/** Payload carriers are never authority, including on the promoted leg and specialized family doors. */
export function stripClaimReceipt(node: GroundedFact): GroundedFact {
  const { claimReceipt: _receipt, claimEvidenceByClaim: _evidence, ...clean } = node as GroundedFact & {
    readonly claimReceipt?: unknown
    readonly claimEvidenceByClaim?: unknown
  }
  return clean
}

/** Intrinsic claim algebra only. Other families retain their existing, independently governed doors. */
function intrinsicIdentity(fact: GroundedFact) {
  if (fact.kind !== "advisory" && fact.kind !== "predicate") return undefined
  const family = familyOf(fact)
  if (family !== "advisory" && family !== "predicate") return undefined
  if (family === "advisory" &&
    (fact.kind !== "advisory" || typeof fact.claimNorm !== "string" || !fact.claimNorm.trim())) return undefined
  if (family === "predicate" && !isCheck((fact as { check?: unknown }).check)) return undefined
  const view = {
    grounding: fact.grounding,
    ...(fact.predicateSlot === undefined ? {} : { slot: fact.predicateSlot }),
    ...(fact.kind === "predicate" ? { check: fact.check } : {}),
  }
  return { claimNorm: claimNormOf(fact, family), nodeKey: resolveWriteIdentity(fact, view).targetKey }
}

type ReadReceipt =
  | { readonly fact: GroundedFact; readonly receipt: ClaimReceipt }
  | { readonly rejected: string }

/** Both preflight and emit use actual CAS reads, the sealed hash, and the door's slot-mapped identity. */
function readClaimReceipt(
  store: DiskStore,
  raw: unknown,
  expected: { readonly claimNorm: string; readonly nodeKey: string; readonly contentHash?: string },
): ReadReceipt {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { rejected: REJECTED_CLAIM_RECEIPT }
  }
  const input = raw as { readonly factRef?: unknown; readonly answerRef?: unknown }
  const factRef = Object.hasOwn(input, "factRef") ? input.factRef : undefined
  const hasAnswerRef = Object.hasOwn(input, "answerRef")
  const answerRef = hasAnswerRef ? input.answerRef : undefined
  if (typeof factRef !== "string" || !/^[0-9a-f]{64}$/.test(factRef)) {
    return { rejected: REJECTED_CLAIM_RECEIPT }
  }
  const fetched = store.get(asHash(factRef))
  if (fetched === undefined) return { rejected: REJECTED_CANDIDATE_UNREADABLE }
  if (typeof fetched !== "object" || fetched === null || Array.isArray(fetched)) {
    return { rejected: REJECTED_CLAIM_RECEIPT }
  }
  const fact = stripClaimReceipt(fetched as GroundedFact)
  const addressed = addressOf(fact)
  if (
    addressed.rejected !== undefined || String(addressed.hash) !== factRef ||
    (expected.contentHash !== undefined && expected.contentHash !== factRef)
  ) return { rejected: REJECTED_CLAIM_RECEIPT }
  // Quarantined staging keys may deliberately differ from intrinsic keys. Refuse the mark before
  // requiring intrinsic identity, retaining the established whole-place refusal for those rows too.
  if (fact.kind === "advisory" && fact.quarantine !== undefined) return { rejected: REJECTED_QUARANTINED }
  const identity = intrinsicIdentity(fact)
  if (identity === undefined || identity.claimNorm !== expected.claimNorm || identity.nodeKey !== expected.nodeKey) {
    return { rejected: REJECTED_CLAIM_RECEIPT }
  }
  if (!hasAnswerRef) return { fact, receipt: { factRef } }
  if (typeof answerRef !== "string" || !/^[0-9a-f]{64}$/.test(answerRef)) {
    return { rejected: REJECTED_CLAIM_RECEIPT }
  }
  const answer = store.get(asHash(answerRef))
  if (typeof answer !== "string" || String(id(answer)) !== answerRef) return { rejected: REJECTED_CLAIM_RECEIPT }
  return { fact, receipt: { factRef, answerRef } }
}

/** Trusted context must describe THIS snapshot, not merely a sibling with the same prose. */
export function emissionClaimReceipt(store: DiskStore, node: GroundedFact, contentHash: string, raw: unknown): ReadReceipt {
  try {
    const identity = intrinsicIdentity(node)
    return identity === undefined
      ? { rejected: REJECTED_CLAIM_RECEIPT }
      : readClaimReceipt(store, raw, { ...identity, contentHash })
  } catch (error) {
    if (!(error instanceof DegenerateAnchorError) &&
      (error as { name?: unknown } | null)?.name !== "DegenerateAnchorError") throw error
    return { rejected: REJECTED_CLAIM_RECEIPT }
  }
}

type PreparedClaims =
  | { readonly claims: readonly { readonly fact: GroundedFact; readonly receipt?: ClaimReceipt }[] }
  | { readonly rejected: string }

/** No emit, truth gate, CAS put or projection write may run before this WHOLE place is prepared. */
export function prepareClaimReceipts(store: DiskStore, row: CurrentNode): PreparedClaims {
  if (!Array.isArray(row.claims)) return { rejected: REJECTED_CLAIM_RECEIPT }
  const representative = store.get(asHash(row.contentHash))
  if (representative === undefined) return { rejected: REJECTED_CANDIDATE_UNREADABLE }
  // Non-intrinsic families have their own claim algebra/grounding. Never invent an intrinsic receipt for
  // them, or fan out a legacy row from only its representative. Empty legacy negation rows remain valid.
  if (row.family !== "advisory" && row.family !== "predicate") {
    if (row.claims.length > 1) return { rejected: REJECTED_CLAIM_RECEIPT }
    if (typeof representative !== "object" || representative === null || Array.isArray(representative)) return { rejected: REJECTED_CLAIM_RECEIPT }
    const fact = representative as GroundedFact
    if (fact.kind !== row.family) return { rejected: REJECTED_CLAIM_RECEIPT }
    return { claims: [{ fact }] }
  }
  if (row.claims.length === 0 || new Set(row.claims).size !== row.claims.length) {
    return { rejected: REJECTED_CLAIM_RECEIPT }
  }
  const evidence: unknown = row.claimEvidenceByClaim
  if (evidence === undefined && row.claims.length !== 1) return { rejected: REJECTED_CLAIM_RECEIPT }
  if (evidence !== undefined && (typeof evidence !== "object" || evidence === null || Array.isArray(evidence))) {
    return { rejected: REJECTED_CLAIM_RECEIPT }
  }
  const claims: { fact: GroundedFact; receipt: ClaimReceipt }[] = []
  for (const claimNorm of row.claims) {
    if (typeof claimNorm !== "string" || !claimNorm.trim()) return { rejected: REJECTED_CLAIM_RECEIPT }
    if (evidence !== undefined && !Object.hasOwn(evidence, claimNorm)) return { rejected: REJECTED_CLAIM_RECEIPT }
    const receipt = evidence === undefined
      ? { factRef: row.contentHash, ...(row.answerRef !== undefined ? { answerRef: row.answerRef } : {}) }
      : (evidence as Readonly<Record<string, unknown>>)[claimNorm]
    const prepared = readClaimReceipt(store, receipt, { claimNorm, nodeKey: row.nodeKey })
    if ("rejected" in prepared) return prepared
    claims.push(prepared)
  }
  if (!claims.some((claim) => claim.receipt.factRef === row.contentHash)) return { rejected: REJECTED_CLAIM_RECEIPT }
  return { claims }
}

/** The reducer's DEDUP is intentionally inert. After the gates, migrate a surviving legacy claim's
 * missing receipt too, without changing its content pointer, CAS membership, governance or claim set. */
export function retainClaimReceipt(projection: StoreProjection, req: WriteRequest): StoreProjection {
  const receipt = req.claimEvidenceByClaim?.[req.claimNorm]
  const row = projection.current.get(req.nodeKey)
  if (receipt === undefined || row === undefined || !row.claims.includes(req.claimNorm)) return projection
  const prior = row.claimEvidenceByClaim
  if (prior !== undefined && Object.hasOwn(prior, req.claimNorm) &&
    prior[req.claimNorm]?.factRef === receipt.factRef && prior[req.claimNorm]?.answerRef === receipt.answerRef) return projection
  const entries = row.claims.flatMap((claim) => {
    const priorReceipt = prior !== undefined && Object.hasOwn(prior, claim) ? prior[claim] : undefined
    const nextReceipt = claim === req.claimNorm ? receipt : priorReceipt
    return nextReceipt === undefined ? [] : [[claim, nextReceipt] as const]
  })
  return {
    ...projection,
    current: new Map([...projection.current, [req.nodeKey, { ...row, claimEvidenceByClaim: Object.fromEntries(entries) }]]),
  }
}

END_LITERAL G11-CLAIM-RECEIPT-TS

BEGIN_LITERAL G11-AWARENESS-STORE-TS
{"id":"G11-AWARENESS-STORE-TS","bytes":9185,"sha256":"efbccbe213f3656252459e441b9417966ccb4da01a6438650f7fb829847f9127","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/constructor-sources/awareness-store.ts","source_bytes":9185,"source_sha256":"efbccbe213f3656252459e441b9417966ccb4da01a6438650f7fb829847f9127","source_span":[0,9185],"source_commit":"34da8aa2aa2685324894aa3f8c52cfcf6d525b12","source_repo_path":"modules/atlas/packages/adapter-io/src/awareness-store.ts","representation":"Exact complete source at pinned runtime R; no execution or rewriting."}}

// @atlas/adapter-io — src/awareness-store.ts  (the DURABLE Awareness slab — CAMPAIGN-11 W7a)
//
// ── REFERENCE MODEL — NO PRODUCTION CALLERS ──────────────────────────────────────────────────────────
// Nothing in `packages/*/src` calls `createAwarenessStore` / `realAtlasRoot` yet — W8 is the later work
// package that composes the slab into the wave transport. Declared in the reference-model-guard.mjs
// ledger rather than pre-wired, exactly the discipline `memory-store.ts` states in its own header: a
// door wired early just to clear that gate is the stub the gate exists to refuse, and this entry goes
// stale the moment W8 composes it — the ledger's STALE leg says so out loud when it does.
//
// ── WHAT THIS FILE IS: composition, not derivation ─────────────────────────────────────────────────────
// `@atlas/memory` `awareness.ts` owns EVERY invariant of the slab: the grounding discipline, the UN-SEEDED
// sentinel, the `~400 tok` cap (`guardCap`, fail-closed), the byte-identical canonical form, and the
// memoized re-roll / drift-check counters (`AssemblyReceipt`). NONE of that is reimplemented here. This
// file's one job is building a REAL Atlas root — `atlasRoot(facets)` — out of REAL bytes read off THIS
// repo, and handing it to `rollup` / `makeAwarenessMemo`.
//
// Two facets have a real source this adapter can create without a live index build:
//   `taste`         ← `CONVENTIONS.md@sha` in the repo — a real file read, content-hashed.
//   `constitution`  ← the T0-tier rows of the PERSISTED knowledge `StoreProjection` (`.atlas/cas`, the
//                     SAME `createDiskStore` / `gitSidecarTrust` seam `compose.ts` wires for every
//                     governed door) — the ratified T0 manifest as it actually sits on disk, never a
//                     synthesized list.
// `mission` / `terrain` / `ontology` have NO source this adapter creates — no ratified DEFINE artifact, no
// genesis-seeded territory rollup, no genesis-seeded definition source (the SAME absence
// `genesis/src/seed.ts` already states for the same three facets, GEN-9). Omitted from the `RootFacets`
// this file builds, so `@atlas/memory`'s OWN `rollup` renders them `UN-SEEDED` — never fabricated here.
//
// ── THE MEASURE, honestly bounded ──────────────────────────────────────────────────────────────────────
// `@atlas/memory` enforces its `~400 tok` cap as a WHITESPACE WORD COUNT (`awareness.ts` `tok`), fail-
// closed. Elsewhere in this repo (`own-source.ts` "THE MEASURE") the same class of budget is enforced in
// CHARACTERS, because there is no tokenizer anywhere in this tree — a DIFFERENT proxy for the same absent
// measurement, and the two are NOT interchangeable (a run of long words undercounts on `tok`, overcounts
// on chars). This file calls `rollup` and inherits ITS proxy unchanged; it re-derives no cap of its own.
//
// ── constitution grounding, honestly bounded ────────────────────────────────────────────────────────────
// A `CurrentNode` row carries `contentHash` and an OPTIONAL `primaryAnchor` (a `qualifiedPath` PREFIX) —
// not a full grounding-computer `StructRef` set, which needs a live index build this store does not run.
// The `StructRef` minted per T0 row below uses `contentHash` AS `subtreeHash` and `primaryAnchor ??
// nodeKey` as `qualifiedPath`, `kind: 'symbol'`. The drift-check this buys is REAL — the row's own content
// hash moving does move it — but it is coarser than the AST-unit oracle `@atlas/grounding` computes at
// emit time, and that gap is stated rather than hidden.

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { asSubtreeHash, id } from "@atlas/kernel"
import type { Node } from "@atlas/kernel"
import type { Hash, StructRef } from "@atlas/contracts"
import type { CurrentNode } from "@atlas/knowledge"
import { isRetired } from "@atlas/knowledge"
import { atlasRoot, rollup, awarenessBytes, makeAwarenessMemo } from "@atlas/memory"
import type { Awareness, AwarenessMemo, FacetInput, FacetName, MemberId, RootFacets, WaveAssembly } from "@atlas/memory"
import { createDiskStore } from "./store.js"
import { gitSidecarTrust } from "./store-provenance.js"
import { headSha } from "./run-git.js"

const CONVENTIONS_REL = "CONVENTIONS.md"
const CAS_REL = join(".atlas", "cas")

/** Real `taste` source: `CONVENTIONS.md@sha` in the repo, content-hashed off the ACTUAL bytes on disk.
 *  Absent file ⇒ `undefined` (the caller omits the facet, `rollup` renders `UN-SEEDED`). */
function tasteInput(repoPath: string): FacetInput | undefined {
  const path = join(repoPath, CONVENTIONS_REL)
  if (!existsSync(path)) return undefined
  const text = readFileSync(path, "utf8")
  const anchor: StructRef = {
    kind: "file",
    qualifiedPath: CONVENTIONS_REL,
    subtreeHash: asSubtreeHash(id(text)),
  }
  return { grounding: [anchor], tiers: [`taste: ${CONVENTIONS_REL}@sha`] }
}

/** The coarser `StructRef` a persisted `CurrentNode` row can support (see the header's honest bound). */
function structRefOf(node: CurrentNode): StructRef {
  return {
    kind: "symbol",
    qualifiedPath: node.primaryAnchor ?? node.nodeKey,
    subtreeHash: asSubtreeHash(node.contentHash),
  }
}

/** Sort key so two independent reads of the same on-disk projection fold to the SAME order — `Map`
 *  iteration order is insertion order, not a promise this file wants to depend on for A13b. */
function byNodeKey(a: CurrentNode, b: CurrentNode): number {
  return a.nodeKey < b.nodeKey ? -1 : a.nodeKey > b.nodeKey ? 1 : 0
}

/** Real `constitution` source: the T0-tier rows of the PERSISTED knowledge projection. No persisted
 *  projection, or none tiered `T0`, ⇒ `undefined` (never fabricated). */
function constitutionInput(repoPath: string): FacetInput | undefined {
  const store = createDiskStore(join(repoPath, CAS_REL), () => headSha(repoPath), gitSidecarTrust(repoPath))
  const projection = store.loadProjection()
  if (projection === undefined) return undefined
  // R6: a T0 row whose CAS bytes are retired (authoring SUPERSEDED) is not part of the constitution any more.
  const t0 = [...projection.current.values()]
    .filter((n) => n.tier === "T0" && !isRetired(store.get(n.contentHash as Hash)))
    .sort(byNodeKey)
  if (t0.length === 0) return undefined
  const grounding = t0.map(structRefOf)
  const tiers = [`constitution: ${t0.length} ratified T0 invariant(s)`, ...t0.flatMap((n) => n.claims)]
  return { grounding, tiers }
}

/** One optional facet, spread-safe under `exactOptionalPropertyTypes` — an absent input contributes NO
 *  key at all (never an explicit `undefined` value), which is what makes it a legal `RootFacets` write. */
function facetOr(name: FacetName, input: FacetInput | undefined): Partial<RootFacets> {
  return input === undefined ? {} : { [name]: input }
}

/**
 * Build the REAL Atlas root for this repo (MEM-11): `taste` + `constitution` from real bytes read off
 * disk right now; `mission` / `terrain` / `ontology` omitted (no source this adapter creates, see the
 * file header). `opts.bump` is `@atlas/memory` `atlasRoot`'s own marker-only root bump (MEM-12a) — it
 * moves the root identity without moving either real facet, unchanged here.
 */
export function realAtlasRoot(repoPath: string, opts?: { readonly bump?: string }): Node {
  const facets: RootFacets = {
    ...facetOr("constitution", constitutionInput(repoPath)),
    ...facetOr("taste", tasteInput(repoPath)),
  }
  return atlasRoot(facets, opts)
}

/** The store's surface: read the composed slab, its byte-identical injection form, and the memoized
 *  per-wave assembly — all THREE derived, never re-implemented (see the file header). */
export interface AwarenessStore {
  /** Assemble Awareness fresh from the real root (MEM-11) — pure per call: two independent callers over
   *  the same repo state get byte-identical values without sharing any cache. */
  read(): Awareness
  /** The byte-identical injection form (MEM-11g) of a fresh `read()`. */
  bytes(): Uint8Array
  /** The shared, memoized per-wave assembly (MEM-12) — instrumented `AssemblyReceipt`, never timing. */
  assembleForWave(seats: readonly MemberId[]): WaveAssembly
}

export function createAwarenessStore(repoPath: string): AwarenessStore {
  const memo: AwarenessMemo = makeAwarenessMemo()
  return {
    read(): Awareness {
      return rollup(realAtlasRoot(repoPath))
    },
    bytes(): Uint8Array {
      return awarenessBytes(rollup(realAtlasRoot(repoPath)))
    },
    assembleForWave(seats: readonly MemberId[]): WaveAssembly {
      return memo.assembleForWave(seats, realAtlasRoot(repoPath))
    },
  }
}

END_LITERAL G11-AWARENESS-STORE-TS

END_PREPARED_PACKET. Not a delivery FIM.
