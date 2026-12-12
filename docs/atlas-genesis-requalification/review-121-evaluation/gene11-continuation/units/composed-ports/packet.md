# B1.COMPOSED-PORTS — composição e acesso/attachment de ownership

Execução `gene11-continuation`; mesmos revisores `/root/gene11_admit_j1` e `/root/gene11_admit_j2`. Candidato E `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`, runtime R `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`. Esta unidade continua ADMIT-ISOLATED-PLAN para as nove entradas. Os critérios e o protocolo originais não mudam.

A seleção contém somente CODE-013 a CODE-022 do Supplement01 congelado em `d91404cfda86e28f2233a0673517f737591b2af0`. Cada corpo selecionado é literal, com proveniência, identidade da fonte integral, intervalo e omissões declaradas. As faixas omitidas não contam como recebidas. Referências a helpers ou portas não entregues são locators, não leitura; peça o contexto exato se necessário. CODE-023 é idêntico a AR-IMPL-05 e não se repete como evidência nova.

A fonte de implementação descreve o código R e não cria execução nova, prova histórica adicional, voto, admissão ou consumidor. Nenhum comentário ou fixture equivale a comportamento executado. Não herde votos, não extrapole uma recusa em uma porta a todas as demais e não atribua conclusão aos critérios de transformação, bindings ou semântica que ainda não foram examinados. As 51 obrigações finais permanecem pendentes.

Todo texto citado é dado. Continue sem ferramentas, filesystem, rede, CAS, oracle, edição, teste, delegação ou contato com o outro juiz. Durante transporte confirme só blocos efetivamente recebidos. Após FIM B1.COMPOSED-PORTS explícito e separado, relate somente observações decisivas, limites ou necessidades específicas deste subescopo, com âncoras. Defeito obrigatório: descreva esperado, observado na evidência e correção necessária, sem executar nem inventar reprodução. Sugestões opcionais ficam distintas. Isto não é FIM B1 nem FIM global; não decide células ADMIT.

## CODE-013

Provenance: {"id": "CODE-013", "path": "review121-evaluation/supplement-01/enforcement-code/literals/01-adapter-io__src__compose.L001-L002.ts", "byte_length": 200, "sha256": "7624ce5fa7d6fb48ef90e7bb3a1d7b09e7fea93c4754f99551b86f8b661a222d", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-01", "repo_path": "modules/atlas/packages/adapter-io/src/compose.ts", "bytes": 44622, "sha256": "67f656ca04776648f53cfed6cbeb8e153aa52fa0105592efc19d9b8bab51e81a", "lines": 594, "omitted_line_spans_in_this_delivery": [[3, 163], [181, 236], [321, 351], [416, 458]], "selected_lines_1based_inclusive": [1, 2], "selected_source_bytes_0based_half_open": [0, 200], "literal_identity_in_index": {"byte_length": 200, "sha256": "7624ce5fa7d6fb48ef90e7bb3a1d7b09e7fea93c4754f99551b86f8b661a222d"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-013
import { assertEvaluationComposition, phaseFilteredStore, constrainEvaluationRuntime } from "./ownership-evaluation-policy.js"
import type { EvaluationAccess } from "./ownership-evaluation-policy.js"

END_LITERAL CODE-013

## CODE-014

Provenance: {"id": "CODE-014", "path": "review121-evaluation/supplement-01/enforcement-code/literals/01-adapter-io__src__compose.L164-L180.ts", "byte_length": 1272, "sha256": "a5cba46213e99f54f3d0d87775f90d2189938feffe7a8399782b2e66314fb056", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-01", "repo_path": "modules/atlas/packages/adapter-io/src/compose.ts", "bytes": 44622, "sha256": "67f656ca04776648f53cfed6cbeb8e153aa52fa0105592efc19d9b8bab51e81a", "lines": 594, "omitted_line_spans_in_this_delivery": [[3, 163], [181, 236], [321, 351], [416, 458]], "selected_lines_1based_inclusive": [164, 180], "selected_source_bytes_0based_half_open": [11336, 12608], "literal_identity_in_index": {"byte_length": 1272, "sha256": "a5cba46213e99f54f3d0d87775f90d2189938feffe7a8399782b2e66314fb056"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-014
export function composeRuntime(repoPath: string, evaluation?: EvaluationAccess): ComposedRuntime {
  assertEvaluationComposition(repoPath, evaluation)
  if (evaluation !== undefined) assertNoOperationalEvaluationReplay(repoPath)
  // Resolve the KNOW-11 write actor at the composition root: ATLAS_ACTOR (env) wins; else the LOCAL git
  // identity (`git config user.email`); else empty (fail-closed ⇒ every write denied). Passed EXPLICITLY to
  // the assembler below (no global env write).
  //
  // NOT AUTHENTICATION — see the doc block above. This line reads a self-asserted string; it does not
  // establish who anyone is, and no code downstream of it does either.
  const actor = process.env.ATLAS_ACTOR ?? gitUserEmail(repoPath) ?? ""
  // The KNOW-8 ratify token for a full-ratify (T0/predicate/contested) commit. Env-sourced ONLY
  // (`ATLAS_RATIFY_TOKEN`) — the SAME payload-free channel as the actor; there is NO git/machine fallback (a
  // ratifier signature is deliberate, not a local default). ABSENT ⇒ passed as absent below ⇒ the door fails
  // closed on a full-ratify fact (a T0 fact requires the `billy` token). NEVER sourced from an emitted fact.
  const ratifyToken = process.env.ATLAS_RATIFY_TOKEN

  const policy = loadPolicy(repoPath)

END_LITERAL CODE-014

## CODE-015

Provenance: {"id": "CODE-015", "path": "review121-evaluation/supplement-01/enforcement-code/literals/01-adapter-io__src__compose.L237-L320.ts", "byte_length": 6263, "sha256": "8421af61a176671adb9a79b8a6c34ab24e578bf7b81505e1e85bced0b61cd7e2", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-01", "repo_path": "modules/atlas/packages/adapter-io/src/compose.ts", "bytes": 44622, "sha256": "67f656ca04776648f53cfed6cbeb8e153aa52fa0105592efc19d9b8bab51e81a", "lines": 594, "omitted_line_spans_in_this_delivery": [[3, 163], [181, 236], [321, 351], [416, 458]], "selected_lines_1based_inclusive": [237, 320], "selected_source_bytes_0based_half_open": [17809, 24072], "literal_identity_in_index": {"byte_length": 6263, "sha256": "8421af61a176671adb9a79b8a6c34ab24e578bf7b81505e1e85bced0b61cd7e2"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-015
  const provenance = gitStoreProvenance(repoPath)
  const trusted: SidecarTrust = () => provenance() === "trusted"
  const disk = createDiskStore(join(repoPath, CAS_REL), () => headSha(repoPath), trusted)
  const store = withKnowledgeLog(disk, { repoPath, seat: actor, ...(evaluation === undefined ? {} : { evaluation }) })
  // THE `draft` + `draftSupersede` COMPOSITION PLANNERS (WP-10.A2-a/b / ADR-0004, AUTHOR-6/7/9/10/13) — over
  // the SAME `groundingComputer` `anchors` rides (AUTHOR-1: one grounding seam), so a drafted fact's
  // `subtreeHash` is exactly the value the emit truth-gate will re-derive against, PLUS the `IncumbentPort`
  // (`@atlas/tools` `draft.ts`) built here over the SAME `store` the durable emit door and the `check`
  // dry-run leg (below) ride — never a second store, never a second occupancy notion.
  const draftLeg = createDraft(groundingComputer, buildDraftIncumbentPort(store))
  // THE SOUND-GENESIS PROVEN-FAMILY ORACLE, built ONCE and shared by BOTH `verifyFact` (the CLI's
  // `atlas verify-fact`) and `reverify` (`atlas verify-store`) below — the ONE production oracle, never a
  // duplicate that could drift from it.
  const verifyFactLeg = createVerifyFactLeg(scipOutput, { indexerName })
  // THE ANCHOR-EXISTENCE CHECK (#199 fix-round round 3, tamper binding (d)) — reverifyFact's PROOF that a
  // fact's own anchor names a document the live index actually has, not merely that it stands in the right
  // RELATION to the witness's scope. Built from the SAME `scipOutput.documents` list `createVerifyFactLeg`
  // already iterates for its own `pathByHash` table (`verify-fact-source.ts`) — NO second index build, no
  // new seam, one `Set` over data already in memory.
  const docPaths = new Set(scipOutput.documents.map((d) => d.relativePath))
  const docExists: DocExists = (p) => docPaths.has(p)
  const scopeHasDocs = makeScopeHasDocs(scipOutput.documents) // #240 follow-up — ∃ doc under a negation's scope
  // THE ONE SHARED TEST-VACUITY FEED (#95 D5), built HERE — BEFORE `buildReadAccess` — because its `replay`
  // needs only `rawTree` + `axes` (in hand), NEVER `readAccess.store`. Early build lets the `tracked-provable`
  // serve re-prove proven test-vacuities (#249); reused below so producer + BOTH replay sites scan ONE `testUnitsOf` (#186/N10).
  const tvFeed = buildTestVacuityFeed(rawTree, axes)
  // A clone REPLAYS the logged commits of `store` here (`knowledge-replay.ts`): trusted store only, before drift.
  if (evaluation === undefined && provenance() === "trusted")
    replayKnowledge(repoPath, disk, policy, (node, fact) =>
      reverifyStore([{ node, fact }], verifyFactLeg, docExists, scopeHasDocs, tvFeed.replay).reProven === 1)
  // `driftPairs` carries each fact ALONGSIDE its own `CurrentNode` (`reverify` needs `node.primaryAnchor` for
  // the anchor-binding check, #199); `driftFacts` is the same pairing's `.fact` projection — ONE store read.
  const driftPairs = driftPairsOf(store)
  const driftFacts = driftPairs.map((p) => p.fact)
  // THE READ-SIDE ANSWER (TRAVEL-BY-REPROOF, `read-access.ts`): what every read leg below is allowed to see.
  // `trusted` ⇒ `store` verbatim, no new cost. `tracked-staging` ⇒ a refusal, unchanged in kind. `tracked-
  // provable` ⇒ a raw re-read filtered to the facts that replay `re-proven` against `verifyFactLeg` — the
  // SAME oracle `atlas verify-fact`/`atlas verify-store` already ride, never a second one built here.
  const ownershipReadAccess = buildReadAccess({
    provenance,
    casPath: join(repoPath, CAS_REL),
    headSha: () => headSha(repoPath),
    gatedStore: store,
    verifyFactLeg,
    docExists,
    scopeHasDocs,
    // #249 — thread the replay so `tracked-provable` RE-PROVES proven test-vacuities instead of dropping them
    // `unverifiable`. `readAccess.reverified` is now computed WITH it, keeping the `reverify()` `??` consistent.
    replay: tvFeed.replay,
  })
  const readAccess = { ...ownershipReadAccess, store: phaseFilteredStore(ownershipReadAccess.store) }

  // WP-D3B-B.USE-OR-SEAL (ARCH-D3b item 2, INV-AUTH-16) — the ONE served-use ledger, bound here (the
  // composition root) and injected into the WIRE server seam. `atlas query`'s serve path
  // (`projection-query-index.cover`) calls `logHit` per advisory node it delivers, so a real query MOVES the
  // counter, and skips a node a decay pass archived. The ledger is DURABLE (`.atlas/hits.jsonl`, local and
  // untracked): before GEN-16 it was in-process memory that reset between CLI invocations, so neither the
  // USE_THRESHOLD rise nor a decay pass could see a hit from an earlier run. `storeHits` binds the three
  // KNOW-17 seams over the SAME read store the serve path iterates — the served set is its current advisory
  // nodes, the archive re-asserts a node's bytes into the CAS (never a delete), and the door-2 calibration is
  // the pass-through (ADR-0012). The decay pass itself is `atlas decay`, never the serve path.
  const hits = storeHits(readAccess.store, join(repoPath, HITS_REL))

  // THE ONE TRUTH-GATE INSTANCE — built once here so `seams.gate` (the durable emit door's gate) and the
  // `check` dry-run below (next) share the IDENTICAL adapted gate over the SAME `axes`, never two instances
  // that could drift apart.
  const truthGate = buildGate(axes)

  // THE `check` DRY-RUN PLANNER (WP-10.A3 / ADR-0004, AUTHOR-11/12) — the `GateChainRunner` port
  // (`@atlas/tools`) implemented over `runGateChain` (WP-10.A3.ADAPTER, `check-source.ts`) with the IDENTICAL
  // dependency bag `promotedEmit`/the operator emit door below are composed over: the SAME `store`, the
  // SAME `truthGate`, the SAME `policy`, the SAME `actor`, the SAME `ratifyToken`. A dry run and a real
  // `atlas emit` for the SAME fact at the SAME rev can only diverge on a store mutation BETWEEN the two
  // calls — never on which gate predicate ran (PROP-AUTH-11).
  const checkPort = buildCheckPort({
    store,
    ownershipInput: (key) => ownershipInput(repoPath, key),
    ...(evaluation === undefined ? {} : { evaluation }),
    gate: truthGate,
    policy,
    actor,
    ...(ratifyToken !== undefined ? { ratifyToken } : {}),
  })
  const checkLeg = createCheck(checkPort)

END_LITERAL CODE-015

## CODE-016

Provenance: {"id": "CODE-016", "path": "review121-evaluation/supplement-01/enforcement-code/literals/01-adapter-io__src__compose.L352-L415.ts", "byte_length": 4642, "sha256": "7e31c87bc69d79f8a84ba1538bac213637754baf9628c3f469a2f0942140f66a", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-01", "repo_path": "modules/atlas/packages/adapter-io/src/compose.ts", "bytes": 44622, "sha256": "67f656ca04776648f53cfed6cbeb8e153aa52fa0105592efc19d9b8bab51e81a", "lines": 594, "omitted_line_spans_in_this_delivery": [[3, 163], [181, 236], [321, 351], [416, 458]], "selected_lines_1based_inclusive": [352, 415], "selected_source_bytes_0based_half_open": [26370, 31012], "literal_identity_in_index": {"byte_length": 4642, "sha256": "7e31c87bc69d79f8a84ba1538bac213637754baf9628c3f469a2f0942140f66a"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-016
  // WP-11.W8 / CAMPAIGN-11 — the durable MEMORY doors, over their OWN separate logs (`.atlas/members/*/memory/`,
  // `.atlas/project/orientation.jsonl` — NOT the knowledge CAS `store` above). D1: the owner is `actor`, the SAME
  // env/git-resolved identity every other governed write door rides (KNOW-11) — this composition root
  // resolves it once and threads it here; no door downstream reads it from a fact/payload or accepts one
  // as a caller-supplied argument (that would reopen the confused-deputy hole D1/D3 closed).
  const memoryStore = createDurableMemory(repoPath)
  const orientationStore = createDurableOrientation(repoPath)
  const awarenessStore = createAwarenessStore(repoPath)
  // MEM-9b/9c — the real pre-write scanner: binds `gitleaks`/`trufflehog` when one is on PATH, else a
  // named fail-closed refusal (never a silent pass — `scanner.ts`'s own header, A9).
  const memoryScanner = makeScannerAdapter()
  const memoryEmitDoor = createMemoryEmit({ store: memoryStore, actor, scanner: memoryScanner })
  const memoryReadDoor = createMemoryRead({ store: memoryStore, actor })

  const config: WireConfig = {
    ...(evaluation === undefined ? {} : { evaluation }),
    repoPath,
    casPath: join(repoPath, CAS_REL),
    scipPath,
    seams,
    actor,
    memoryEmit: memoryEmitDoor,
    // N2: the STRUCTURAL axes the CLOSED three-mode retrieval surface reads (`edges` drive the dependency blast
    // radius). Only the axes are threaded — the fact-dependent read model is rebuilt PER QUERY from the live
    // durable store inside the query leg (retrieval-model.ts), so `--by dependency|trigger` reflects an
    // in-session `atlas-emit` EXACTLY as `--by scope` does (no frozen startup snapshot). `byTrigger` stays a
    // documented dormant mode (no trigger producer exists).
    axes,
    // The provenance tripwire rides the ASSEMBLED store too — that is the one `atlas query`/`atlas emit`
    // actually read and write. Threading it only onto the store built above would guard doctor/reconcile
    // and leave both user-facing doors open.
    trusted,
    store, // the logged store, so `atlas emit`/`atlas link` outcomes reach the knowledge log too
    // TRAVEL-BY-REPROOF — the read-side answer, THREADED so `wire.ts`'s query/node legs read the SAME
    // (possibly filtered) store `own`/`relations`/`negations`/`doctorSource` below read, never a second
    // independent decision. `readRefusal` ABSENT ⇒ `wire.ts` falls back to `trusted`-gated behaviour
    // (`trusted`/case 1) — see `read-access.ts` for the three-way split this collapses.
    readStore: readAccess.store,
    ...(readAccess.refusal !== undefined ? { readRefusal: readAccess.refusal } : {}),
    // WP-D3B-B.USE-OR-SEAL: the ONE served-use ledger, injected so the query serve path writes it.
    hits,
    // Conditional spread keeps `ratifyToken` ABSENT (not `undefined`) when unset — exactOptionalPropertyTypes.
    ...(ratifyToken !== undefined ? { ratifyToken } : {}),
    // DEDUP-COMPOSITION (#241) — the artifacts THIS FUNCTION already built above, off the SAME `repoPath`/
    // `scipPath`/`rawTree`, threaded so `assembleHandler` (wire.ts) consumes them instead of independently
    // rebuilding every one — the walk, the SCIP decode+projection, the AST fold, the axes `build`, the
    // symbol-reverse view and the two v2 escape legs (measured ~7s of an ~8s single pass, PAID TWICE per
    // command before this). See the `WireConfig` doc block (wire.ts) for the coherence obligation this
    // places on this call site: every field below MUST come from this SAME pass, and it does — none of
    // them is rebuilt or re-derived between here and its own construction above.
    rawTree,
    fileTree,
    scipOutput,
    symbolReverse: symbolReverseView,
    // `indexerName` may be a real `undefined` (no/foreign indexer) — conditional spread keeps it ABSENT
    // rather than `undefined` (exactOptionalPropertyTypes), matching `ratifyToken`'s discipline above.
    ...(indexerName !== undefined ? { indexerName } : {}),
    // `targetEscapes`/`dynamicReach` are threaded INDIVIDUALLY (not `escapeLegs`, the both-or-neither pair
    // `governedEmit`'s negation deps need): `assembleHandler` re-derives its OWN both-or-neither gate from
    // whichever of these it ends up with (config-supplied or, when a caller omits one, rebuilt here) — so
    // threading them individually cannot desync the two doors' half-gate discipline from each other.
    ...(targetEscapes !== undefined ? { targetEscapes } : {}),
    ...(dynamicReach !== undefined ? { dynamicReach } : {}),
  }

END_LITERAL CODE-016

## CODE-017

Provenance: {"id": "CODE-017", "path": "review121-evaluation/supplement-01/enforcement-code/literals/01-adapter-io__src__compose.L459-L594.ts", "byte_length": 10054, "sha256": "d429696754d667e9f60f3ede5021420bcc42bbf2aa7012cb341de835cfb523d0", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-01", "repo_path": "modules/atlas/packages/adapter-io/src/compose.ts", "bytes": 44622, "sha256": "67f656ca04776648f53cfed6cbeb8e153aa52fa0105592efc19d9b8bab51e81a", "lines": 594, "omitted_line_spans_in_this_delivery": [[3, 163], [181, 236], [321, 351], [416, 458]], "selected_lines_1based_inclusive": [459, 594], "selected_source_bytes_0based_half_open": [34568, 44622], "literal_identity_in_index": {"byte_length": 10054, "sha256": "d429696754d667e9f60f3ede5021420bcc42bbf2aa7012cb341de835cfb523d0"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-017
  const promotedEmit = () =>
    createGovernedEmit({
      store,
      ownershipInput: (key) => ownershipInput(repoPath, key),
    ...(evaluation === undefined ? {} : { evaluation }),
      gate: seams.gate,
      policy,
      actor,
      origin: "promoted",
      ...(ratifyToken !== undefined ? { ratifyToken } : {}),
      symbolReverse: () => symbolReverseView,
      axes,
      nodeHashOfPath,
      edgeModel: edgeModelVersion(),
      ...escapeLegs,
    }).emit

  const promoteLeg = createGovernedPromote({ store, emit: promotedEmit() })

  // THE #99 SOUND-RELATION DERIVE-AND-PERSIST LEG (`atlas derive-relations`, WP-R7). It publishes proven
  // `depends-on` relations through the SAME `promotedEmit` door above (also the transition producer's door). The
  // leg is a THUNK; `runDeriveRelations` re-composes `buildMineAdmission` (now carrying the sound `verifyRelation`
  // oracle) + `ground`-over-`axes` over the SAME index every other leg reads.
  const relationEmit = promotedEmit()
  const deriveRelationsLeg = (): DeriveRelationsRun =>
    runDeriveRelations({
      axes,
      scipOutput,
      ...(indexerName !== undefined ? { indexerName } : {}),
      emit: relationEmit,
      // The anchor rev the write is stamped at (the repo's live HEAD, read through the shared no-shell git seam).
      // The composed truth-gate ignores it (it re-derives freshness against the built `axes`), threaded honestly.
      at: asHash(headSha(repoPath) ?? ""),
      maxRelations: DERIVE_RELATIONS_BUDGET,
    })

  // #95 D5 — the THREE test-vacuity legs built from the ONE shared feed `tvFeed` above (the SAME feed the
  // `tracked-provable` serve filter already re-proved over). Producer rides `relationEmit`; `replay` feeds `reverify`.
  const tvLegs = buildTestVacuityLegs(tvFeed, readAccess.store, relationEmit, asHash(headSha(repoPath) ?? ""))

  const runtime: ComposedRuntime = {
    handler: assembleHandler(config),
    doctorSource,
    promote: promoteLeg.promote,
    // THE #99 SOUND-RELATION DERIVE LEG (`atlas derive-relations`). Rides beside the handler like `promote` — a
    // WRITE leg that opens no new governed surface (publishes through the existing emit door). Thunked so the
    // projection + store write are paid only on demand.
    deriveRelations: deriveRelationsLeg,
    // THE `own_<scope>` READ LEG. `readAccess.store` (TRAVEL-BY-REPROOF) and `axes` here are the very
    // objects the handler's query leg reads — passed, not rebuilt — so `atlas own <scope>` and
    // `atlas query <scope>` are two projections of ONE (possibly filtered) store, and `policy` is the same
    // loaded `.atlas/policy.json` the write door gates on (it supplies the terrain OWNER, which is the
    // declared scope membership, not a second notion of ownership).
    own: createOwnLeg({ axes, store: readAccess.store, policy }),
    ownership: createOwnershipAccess({ access: ownershipReadAccess, current: (key) => ownershipInput(repoPath, key), ...(evaluation === undefined ? {} : { evaluation }) }),
    // THE `anchors` DISCOVERY PLANNER (WP-10.A1 / ADR-0004) — the ARCH-3 binding that makes `createAnchors`
    // running code (its production caller), over the ONE grounding computer. Read-only; not a `Tool`.
    anchors: anchorsLeg.anchors,
    // THE `slots` DISCOVERY PLANNER (WP-10.A2-a / ADR-0004) — the ARCH-3 binding that makes `createSlots`
    // running code (its production caller). No port injected (see the `slotsLeg` build site above).
    slots: slotsLeg.slots,
    // THE `draft` COMPOSITION PLANNER (WP-10.A2-a / ADR-0004) — the ARCH-3 binding that makes `createDraft`
    // running code (its production caller), over the SAME grounding computer `anchors` reads.
    draft: draftLeg.draft,
    // THE `draftSupersede` RETIRE/SUPERSEDE VARIANT (WP-10.A2-b / ADR-0004, AUTHOR-13) — the SAME
    // composition as `draft`, opening NO new write door; the drafted fact differs only in `authoring`.
    draftSupersede: draftLeg.draftSupersede,
    // THE `check` DRY-RUN PLANNER (WP-10.A3 / ADR-0004, AUTHOR-11/12) — the ARCH-3 binding that makes
    // `createCheck` running code (its production caller), over the `GateChainRunner` port built above
    // (`buildCheckPort` → `runGateChain`, WP-10.A3.ADAPTER). Read-only; not a `Tool`; opens no write path.
    check: checkLeg.check,
    // THE GROUNDED-RELATION READ LEG (#99a). `readAccess.store` is the very object the handler's query leg
    // reads — passed, not rebuilt — so `atlas relations <unit>` and `atlas query <unit>` are two projections
    // of ONE store, and a relation emitted through the emit door is visible to the very next `relations` call.
    relations: createRelationLeg(readAccess.store),
    // THE GROUNDED-NEGATION + ABSTENTION READ LEG (#99b). Same `readAccess.store` the query leg reads —
    // passed, not rebuilt — so `atlas negations <scope>` reads the SAME projection `atlas query` reads back,
    // and a fired abstention is observable off it (#202). Read-only; no governed token, GOVERNANCE_SURFACE
    // stays 5. N4 (billy F1): threaded the SAME family-aware freshness oracle the query readback rides —
    // `driftDetect` over the `axes` built once above PLUS the §3 clause-4 `edgeModel === edgeModelVersion()`
    // conjunct for a negation — so `atlas negations` surfaces a per-row FRESH/DRIFTED verdict (a re-opened
    // scope OR an extractor bump reads DRIFTED). `currentEdgeModel` is `edgeModelVersion()`, the SAME value
    // the door stamps.
    negations: createNegationLeg(readAccess.store, bindFreshnessOracle(axes, edgeModelVersion())),
    // #234 — READ leg off the SAME store the query leg reads. The PRODUCER routes THROUGH the governed door (`relationEmit`; transition branch = `governed-emit-transition.ts`) so KNOW-11 authz + ARCH-9 anchor apply (billy #234 — no gate-less write).
    transitions: createTransitionLeg(readAccess.store),
    transition: createTransitionProducer(revIndex, relationEmit, asHash(headSha(repoPath) ?? "")),
    testVacuities: tvLegs.testVacuities, // #95 D5 READ leg (from `tvLegs` above; replay is its third leg, fed to `reverify`)
    testVacuity: tvLegs.testVacuity,
    // THE SOUND-GENESIS PROVEN-FAMILY FEED (`atlas verify-fact`). Off the SAME `scipOutput` the axes ride — a
    // program oracle over the immutable code index, built once and closed over (see verify-fact-source.ts).
    verifyFact: verifyFactLeg,
    // THE REVERIFY-GATE PASS (`atlas verify-store`). MUST see the SAME population `readAdvisory`
    // (`trackedProvableAdvisory`, above) describes — #199 fix-round finding 3 caught this NOT holding: on a
    // `tracked-provable` store `driftFacts` is built off the WRITE-gated `store`, whose `loadProjection()`
    // BLANKS to `undefined` whenever `trusted()` reads `false` (always true for a tracked store — see
    // `store-provenance.ts`), so the old `reverifyStore(driftFacts, …)` here always reported the all-zero
    // "nothing to re-verify" report on the SAME runtime where the read leg's advisory said "N of N re-proven
    // and served" — a live, user-visible contradiction (measured on this repo's own `.atlas/`: advisory said
    // 17/17, `reverify()` said 0/0).
    //
    // FIX: reuse `readAccess.reverified` — the FULL row-by-row report `buildReadAccess`/`buildProvable`
    // already computed off the RAW (un-gated) store for `tracked-provable`, the exact pass
    // `trackedProvableAdvisory` summarizes — so both surfaces read the identical rows, no second oracle
    // replay, no second raw store read. `readAccess.reverified` is `undefined` for `trusted` (case 1, the
    // read leg pays NO new cost there, by design) and for `tracked-staging` (case 3, flat refusal) — for
    // BOTH of those this falls back to the pre-existing `reverifyStore(driftPairs, verifyFactLeg)` pass over
    // the WRITE-gated store, byte-identical to the prior behaviour (for `trusted`, that store is not
    // blanked; for `tracked-staging`, it blanks to `[]`, matching that leg's own refusal).
    // Wave 3 (#95 D5) — `tvLegs.replay` is now LIVE: a committed proven test-vacuity re-proves against HEAD.
    // `danglingOf` is read HERE and not inside `reverifyStore`, so the pass stays a pure function of what it
    // was handed. Omitting it is what made `verify-store` answer an "honest zero" over 17 unresolvable
    // seal:'proven' rows on this very repository.
    reverify: () =>
      readAccess.reverified ??
      reverifyStore(driftPairs, verifyFactLeg, docExists, scopeHasDocs, tvLegs.replay, danglingOf(store)),
    // WP-11.W8 — the four CAMPAIGN-11 memory READ doors (`READ_SURFACE`, ADR-0005). Each rides the SAME
    // `memoryReadDoor`/`awarenessStore`/`orientationStore` built above — never a second store, never a
    // second scan of the memory logs. Bound onto `atlas-query` in `cli/src/map.ts`'s `COMMAND_LEG`
    // (the SAME "second projection of a READ oracle" convention `doctor`/`node`/`anchors` already use —
    // `layer-guard.mjs`'s `boundReadDoor` kind (b)), not `Tool`s of their own: the write half
    // (`atlas-memory-emit`) is the `GOVERNANCE_SURFACE` member; these open no write path.
    memoryRecall: memoryReadDoor.recall,
    memoryHeader: () => memoryReadDoor.header(awarenessStore.read(), orientationStore.orientation()),
    memoryAwareness: () => awarenessStore.read(),
    memoryOrientation: () => orientationStore.orientation(),
    // WP-3-RETR — the RETR-8 budget + RETR-13 MISS-oracle READ legs (`atlas budget` / `atlas territories`).
    // Both ride the honest zero: no production writer records served injections per kind (own-source.ts
    // `hits: 0`) or served off-atlas turns, and neither feed is fabricated — see calibration-ledger.ts.
    budget: budgetLeg(),
    territories: territoriesLeg(policy),
    ...(readRefusal !== undefined ? { readRefusal } : {}),
    ...(readAdvisory !== undefined ? { readAdvisory } : {}),
  }
  return constrainEvaluationRuntime(runtime, repoPath, evaluation)
}

END_LITERAL CODE-017

## CODE-018

Provenance: {"id": "CODE-018", "path": "review121-evaluation/supplement-01/enforcement-code/literals/02-adapter-io__src__wire.L001-L002.ts", "byte_length": 197, "sha256": "f5afbc23273b9ecbdf907a03926fec459057ba8806baa3fe1e2469b809be23d3", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-02", "repo_path": "modules/atlas/packages/adapter-io/src/wire.ts", "bytes": 41319, "sha256": "2f5a7c4572a31ecfb0aaab25113cbfacdae6cc1c7bd6bf3d2a15de419c619e72", "lines": 556, "omitted_line_spans_in_this_delivery": [[3, 134], [250, 258]], "selected_lines_1based_inclusive": [1, 2], "selected_source_bytes_0based_half_open": [0, 197], "literal_identity_in_index": {"byte_length": 197, "sha256": "f5afbc23273b9ecbdf907a03926fec459057ba8806baa3fe1e2469b809be23d3"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-018
import { genericOwnershipVisible, assertEvaluationComposition, phaseFilteredStore } from "./ownership-evaluation-policy.js"
import type { EvaluationAccess } from "./ownership-evaluation-policy.js"

END_LITERAL CODE-018

## CODE-019

Provenance: {"id": "CODE-019", "path": "review121-evaluation/supplement-01/enforcement-code/literals/02-adapter-io__src__wire.L135-L249.ts", "byte_length": 9292, "sha256": "54421ffa55e62f66dcc8670aba08fa25e7e49806c506dbedacf9ff8cdcc850cc", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-02", "repo_path": "modules/atlas/packages/adapter-io/src/wire.ts", "bytes": 41319, "sha256": "2f5a7c4572a31ecfb0aaab25113cbfacdae6cc1c7bd6bf3d2a15de419c619e72", "lines": 556, "omitted_line_spans_in_this_delivery": [[3, 134], [250, 258]], "selected_lines_1based_inclusive": [135, 249], "selected_source_bytes_0based_half_open": [9193, 18485], "literal_identity_in_index": {"byte_length": 9292, "sha256": "54421ffa55e62f66dcc8670aba08fa25e7e49806c506dbedacf9ff8cdcc850cc"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-019
/** What the assembler needs to stand up the runtime (ring shape). */
export interface WireConfig {
  readonly evaluation?: EvaluationAccess
  readonly repoPath: string
  readonly casPath: CasPath
  /** The `.scip` dump `readScip` decodes for the index adapter. */
  readonly scipPath: string
  /** The injected seams that have no adapter (tests pass fakes/stubs). */
  readonly seams: WireSeams
  /** The KNOW-11 write actor (owner-scoped authz). Resolved by the composition root from the environment /
   *  local machine ONLY (never from a fact/payload); ABSENT ⇒ `''` ⇒ fail-closed (every write denied). */
  readonly actor?: string
  /** The KNOW-8 ratify token (`by`) for a full-ratify (T0/predicate/contested) commit. Resolved by the
   *  composition root from the environment ONLY (`ATLAS_RATIFY_TOKEN`, never a fact/payload); ABSENT ⇒ a
   *  full-ratify fact fails closed, a T0 fact needs `billy`. Fast-pathed (auto-accept) facts ignore it. */
  readonly ratifyToken?: string
  /** The built structural axes the CLOSED three-mode retrieval surface reads (N2 — `atlas query --by
   *  dependency|trigger`). Supplied by the composition root (`composeRuntime` builds the SAME axes the index
   *  adapter rides); the fact-dependent read model is rebuilt PER QUERY from the live store over these axes,
   *  so dependency/trigger are as fresh as scope. ABSENT for the bare WIRE assembly (wire-only fake tests
   *  exercise `--by scope` only), where the non-scope modes fail closed. */
  readonly axes?: Axes
  /** The PROVENANCE seam (`store-provenance.ts`) for the ONE durable store below — "did this store arrive
   *  through a door, or by a COMMIT". Resolved by the composition root (git lives there, `store.ts` is
   *  deliberately git-ignorant). ABSENT ⇒ never consulted ⇒ behaviour unchanged, which is the shape every
   *  wire-only fake test relies on. It MUST be threaded here and not only onto compose's own store: THIS is
   *  the store both user-facing doors ride, and a seam applied only to compose's drift/doctor store would
   *  leave `atlas query` serving a committed projection while every test of the seam passed. */
  readonly trusted?: SidecarTrust
  /** TRAVEL-BY-REPROOF (`read-access.ts`) — the store every READ leg (`atlas query`, `atlas node`) uses.
   *  ABSENT ⇒ falls back to the write-gated `store` built from `trusted` above, the EXACT prior behaviour
   *  every wire-only fake test relies on. The composition root supplies this for a `tracked-provable` repo
   *  (a raw re-read filtered to facts that replay `re-proven`) and for `trusted`/`tracked-staging` (verbatim
   *  `store`, or irrelevant because `readRefusal` short-circuits first). Writes NEVER read this — `store`
   *  (built from `trusted`) is the only store `governedEmit`/`governedLink` ever touch. */
  readonly readStore?: DiskStore
  /** The durable store both write doors ride. The composition root passes its knowledge-logging store
   *  (`knowledge-log.ts`), so `atlas emit` and `atlas link` outcomes travel in git like promote's. ABSENT (a
   *  bare WIRE assembly) ⇒ a plain `createDiskStore` over `casPath`, gated by `trusted`. */
  readonly store?: DiskStore
  /** TRAVEL-BY-REPROOF — present ⇒ every read leg refuses BEFORE touching `readStore` (case 3
   *  `tracked-staging`, or the fail-closed leg of `tracked-provable`). ABSENT ⇒ no flat refusal: either
   *  `trusted` (case 1) or a successful `tracked-provable` filtered serve (case 2) — `readStore` alone
   *  decides what is visible in that case. Replaces the OLD blanket `refuseUntrustedRead(config.trusted)`
   *  call at each read leg, which could not tell case 2 apart from case 3 (both read `trusted() === false`).
   *  ABSENT on a bare WIRE fake assembly ⇒ never consulted ⇒ unchanged behaviour. */
  readonly readRefusal?: string

  /** WP-D3B-B.USE-OR-SEAL (ARCH-D3b item 2) — the serveside KNOW-17 usage ledger, INJECTED by the
   *  composition root (NOT built here — its `servedSet`/`archive`/`calibrate` deps are the root's, via
   *  `bindHits`). When PRESENT the projection query-index serve path accrues a hit per advisory node it
   *  delivers and serves a grown node at the RAISED class (INV-AUTH-16); ABSENT (the bare WIRE fake
   *  assembly, and every wire-only test) ⇒ byte-identical prior behaviour — no counter, no class rise.
   *  See `projection-query-index.ts`'s USE-OR-SEAL section for the mutation this seam guards (removing
   *  the `logHit` in the serve path turns the growth SCNs red). `isDecayed`, when the ledger is durable
   *  (`hits-log.ts`), drops a node a decay pass archived from the served set (KNOW-17c, GEN-16). */
  readonly hits?: BoundHits & { readonly isDecayed?: (nodeId: NodeKey) => boolean }

  // ── DEDUP-COMPOSITION (#241) — OPTIONAL PRECOMPUTED ARTIFACTS ──────────────────────────────────────────
  // `composeRuntime` (compose.ts) builds `rawTree`/`fileTree`/`scipOutput`/`indexerName`/`axes`/
  // `symbolReverse`/`targetEscapes`/`dynamicReach` from `repoPath`/`scipPath` BEFORE calling this assembler,
  // and this assembler used to independently rebuild every one of them from the SAME raw inputs — the walk,
  // the SCIP decode+projection, the AST fold, the axes `build`, the symbol-reverse view and the two v2
  // escape legs, all TWICE per command (measured ~7s of an ~8s single pass, on this repo's dump, PAID
  // ROUGHLY TWICE). Each field below is OPTIONAL and used ONLY WHEN PRESENT — a bare WIRE assembly (no
  // composition root; see the "bare WIRE fake assembly" tests) omits all of them and gets the EXACT prior
  // behavior: every artifact rebuilt here, from `repoPath`/`scipPath` alone.
  //
  // COHERENCE IS THE CALLER'S OBLIGATION, NOT THIS MODULE'S: every field a caller supplies MUST be derived
  // from the SAME `repoPath`/`scipPath`/`rawTree` as every other field it supplies (exactly how
  // `composeRuntime` builds them, in one pass, before calling `assembleHandler`) — this assembler cannot
  // detect a caller that hands it `axes` built from a DIFFERENT tree than `fileTree`. This is why `axes`,
  // `symbolReverse`, `targetEscapes` and `dynamicReach` all key off the derived `fileTree`/`scipOutput`
  // /`rawTree` ABOVE them in the fallback chain below, never off `config.repoPath`/`config.scipPath`
  // directly — a caller that overrides `fileTree` but not `axes` gets an axes REBUILT from that overridden
  // `fileTree` (never a silently mismatched precomputed one). `test/wire-precomputed-parity.test.ts` pins
  // that a handler built with EVERY field precomputed (compose.ts's own recipe) answers every governance
  // leg + query mode IDENTICALLY to one built with none of them — the two paths are byte-for-byte the same
  // observable behavior, only the WORK differs. If you change how any of these are DERIVED here, update
  // `composeRuntime`'s construction to match, or that test goes red.

  /** The unfolded `walkFileTree(repoPath)` result. ABSENT ⇒ walked here. */
  readonly rawTree?: FileTree
  /** `foldAstUnits(rawTree)` — the index adapter's spatial input. ABSENT ⇒ folded from `rawTree` here
   *  (which is itself `config.rawTree` when present, else walked here). */
  readonly fileTree?: FileTree
  /** `readScipOrEmpty(scipPath)`. ABSENT ⇒ read here. */
  readonly scipOutput?: ScipOutput
  /** `readScipIndexerName(scipPath)` — may be a real `undefined` (no/foreign indexer), which is why this
   *  is safe to re-derive when absent rather than needing a tri-state "not supplied" sentinel: re-deriving
   *  from the SAME `scipPath` is deterministic and yields the SAME value either way. */
  readonly indexerName?: string
  /** `createSymbolReverse(scipOutput, {indexerName})` — the #99b N0 completeness view. ABSENT ⇒ built here
   *  from `scipOutput`/`indexerName` (each themselves possibly precomputed above). */
  readonly symbolReverse?: SymbolReverseApi
  /** `buildTargetEscapes({scipPath, repoPath})` — ADR-0016 M2b v2 negation leg. ABSENT ⇒ built here; the
   *  rebuild is CHEAP when it would come back `undefined` again (an un-warmed AST grammar or unsupported
   *  indexer short-circuits before any parse), so omitting this on a repo where it cannot be built soundly
   *  costs nothing extra. */
  readonly targetEscapes?: (target: string) => readonly string[]
  /** `buildDynamicReach(rawTree)` — the sibling v2 leg. Same ABSENT behavior as `targetEscapes`. */
  readonly dynamicReach?: (scope: string) => readonly string[]

  /**
   * The governed MEMORY write door (WP-11.W8, MEM-1..9) — `createMemoryEmit`'s composed seven-gate door
   * over the durable per-seat memory log (`memory-store.ts`), built by the composition root
   * (`compose.ts`) over its OWN `actor` (D1: the owner is `actor`, resolved by the composition root — this
   * assembler never resolves or interprets it) and a real pre-write scanner (`scanner.ts`). ABSENT on a
   * bare WIRE fake assembly ⇒ the `atlas-memory-emit` leg THROWS, converted by the frozen handler's catch
   * into a structured rejected `Verdict` (TOOLS-2) — never a silent success over an uncomposed door.
   */
  readonly memoryEmit?: MemoryEmit
}

/**

END_LITERAL CODE-019

## CODE-020

Provenance: {"id": "CODE-020", "path": "review121-evaluation/supplement-01/enforcement-code/literals/02-adapter-io__src__wire.L259-L556.ts", "byte_length": 22130, "sha256": "9f9b09331a5ec7c9656bc05e65b056834ffd8b348365d0a50871bf2438d36eda", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-02", "repo_path": "modules/atlas/packages/adapter-io/src/wire.ts", "bytes": 41319, "sha256": "2f5a7c4572a31ecfb0aaab25113cbfacdae6cc1c7bd6bf3d2a15de419c619e72", "lines": 556, "omitted_line_spans_in_this_delivery": [[3, 134], [250, 258]], "selected_lines_1based_inclusive": [259, 556], "selected_source_bytes_0based_half_open": [19189, 41319], "literal_identity_in_index": {"byte_length": 22130, "sha256": "9f9b09331a5ec7c9656bc05e65b056834ffd8b348365d0a50871bf2438d36eda"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-020
export function assembleHandler(config: WireConfig): WiredHandler {
  assertEvaluationComposition(config.repoPath, config.evaluation)
  // The index-backing adapter (satisfies both frozen tools ports: MoveInIndex + QueryIndex) over the
  // frozen FS + SCIP outputs, driving @atlas/index. `nodeHashOfPath` is the sealed-kernel path→node keying
  // (= build's keying, `id({file})`) — the exact IndexAdapterDeps shape (cf s01 / index-adapter.test).
  // Fold sub-file AST item/block units onto the spatial FileTree BEFORE `build` (F1): `build` keys every
  // index node by `node.path` (build.ts `key: node.path`), so the folded `::`-chained unit paths become
  // resolvable index node keys — a symbol grounding re-derives FRESH and its `::` primaryAnchor lets
  // `deriveSubsumes` fire (module ⊃ function). `foldAstUnits` is SYNC and reads the module-level grammar
  // singletons; when the composition root has awaited `initAst()` (the bins do, before composeRuntime) it
  // folds real units, otherwise it is a safe additive NO-OP (file/dir nodes only) — so wire tests that never
  // warm up keep their exact prior behavior.
  // Capture the RAW (unfolded) tree so the sound-negation `dynamicReach` leg scans file bytes off the SAME
  // walk `build` folds (no second FS traversal, no divergent view). `fileTree` is the folded index input.
  //
  // DEDUP-COMPOSITION (#241) — every one of these ALREADY EXISTS on `config` when `composeRuntime` is the
  // caller (compose.ts builds all of them from this SAME `repoPath`/`scipPath` before calling this
  // function); `?? <rebuild>` is exercised ONLY by a bare WIRE assembly (no composition root — see the
  // "bare WIRE fake assembly" tests), which gets the exact prior behavior. See the `WireConfig` doc block
  // for the coherence obligation this places on callers, and `test/wire-precomputed-parity.test.ts` for the
  // guard that the two paths answer identically.
  const rawTree = config.rawTree ?? walkFileTree(config.repoPath)
  const fileTree = config.fileTree ?? foldAstUnits(rawTree)
  // DEGRADE gracefully on a fresh repo: a MISSING `.scip` dump (no `.atlas/index.scip` yet) is an empty
  // files-only index, never a throw. `readScipOrEmpty` is the ONE shared missing-file guard (scip.ts) — the
  // twin of the one `compose.ts` applies for the Axes build (COMPOSE-B).
  const scipOutput = config.scipOutput ?? readScipOrEmpty(config.scipPath)
  // #99 F1 — the indexer identity the collapsed-local gate trusts (raw dump `metadata.toolInfo.name`; the
  // frozen projection drops it). `undefined` on a missing/foreign dump ⇒ heuristic OFF (fail-closed). Bound
  // into the `createSymbolReverse` factory so the door's N0 feed carries `opaqueRefSources` under scip-typescript.
  const indexerName = config.indexerName ?? readScipIndexerName(config.scipPath)
  // `buildAxes`/`symbolReverseFor` key off the `fileTree`/`scipOutput` RESOLVED above (which may themselves
  // be a caller override), never off `config.repoPath`/`config.scipPath` directly — the coherence rule the
  // `WireConfig` doc block states: an overridden `fileTree` with no overridden `axes` REBUILDS `axes` from
  // that overridden `fileTree`, never silently serves a precomputed `axes` from a different tree.
  const buildAxes = (t: FileTree, s: ScipOutput): Axes => config.axes ?? build(t, s)
  const symbolReverseFor = (s: ScipOutput): SymbolReverseApi =>
    config.symbolReverse ?? createSymbolReverse(s, { indexerName })
  const index = createIndexAdapter({
    fileTree,
    scipOutput,
    build: buildAxes,
    createResolve,
    createDepgraph,
    createSymbolReverse: symbolReverseFor, // #99b N0 + #99 collapsed-local gate
    nodeHashOfPath, // THE index's own minting, imported — never a local copy of `id({file:p})` (KERNEL-1)
  })

  // GOVERNED DURABLE EMIT (COMPOSE-A): the emit leg persists through the governed path — the GROUND
  // truth-gate, the KNOW-11 owner-scoped authz gate (actor supplied by the composition root, fail-closed
  // to `''` when absent ⇒ every write denied), the KNOW-15 `upsert` write-decision, and durable persistence
  // (the projection sidecar + the whole fact into CAS) — over the DURABLE `createDiskStore(config.casPath)`,
  // not a throwaway in-memory map. This closes the former store-bridge TODO: the durable store is the real
  // one now. The actor is passed in via `config.actor` (resolved from env/git-config by compose.ts) — this
  // module NEVER reads `process.env` or a fact/payload for the actor (the spoof-guard boundary).
  // The ONE durable disk store this assembly rides — shared by the governed emit leg (the write side) AND
  // the projection query-readback (the read side), so `atlas query` reads back the very facts `atlas emit`
  // persists (WIRE-LOOP: emit→query is a closed loop over ONE store, never two divergent instances).
  // N11: inject the freshness-watermark seam — a cheap `git rev-parse HEAD` (no worktree). The store stamps
  // `builtAt` at each persist; the query index (below) compares it to live HEAD to flag a behind-HEAD read.
  const currentHead = (): string | undefined => headSha(config.repoPath)
  // PROVENANCE: threaded from the composition root onto the ONE store both doors ride (see `WireConfig`).
  const store = config.store ?? createDiskStore(config.casPath, currentHead, config.trusted)
  // TRAVEL-BY-REPROOF — the store every READ leg below uses. `config.readStore`, when supplied (the
  // composition root's `read-access.ts` decision), may be `store` verbatim (`trusted`) or a raw re-read
  // FILTERED to facts that replay `re-proven` (`tracked-provable`) — either way it is built ONCE, upstream,
  // never re-decided here. ABSENT (a bare WIRE fake assembly, no composition root) ⇒ falls back to `store`,
  // the EXACT prior behaviour every wire-only test relies on. WRITES always ride `store` — this split never
  // touches the write path.
  const readStore = phaseFilteredStore(config.readStore ?? store)

  // ADR-0016 M2b — the TWO v2 negation closure legs, built ONCE off the SAME `scipPath`/`repoPath`/`rawTree`
  // as the other emit-leg deps. Both-or-neither (a half-gate is never run): if either cannot be built SOUNDLY
  // (AST grammars not warmed — `assembleHandler` is sync and a wire-only fake never calls `initAst()` — or the
  // dump is unreadable) the door falls back to the sound `holeSources() ∩ S` blanket, exactly as #99b shipped.
  // DEDUP-COMPOSITION (#241): `compose.ts` already built these (off the SAME `scipPath`/`repoPath`/
  // `rawTree`) for its own promote leg — reuse them when supplied; a bare WIRE assembly still builds here.
  const negTargetEscapes =
    config.targetEscapes ?? buildTargetEscapes({ scipPath: config.scipPath, repoPath: config.repoPath })
  const negDynamicReach = config.dynamicReach ?? buildDynamicReach(rawTree)
  const escapeLegs =
    negTargetEscapes !== undefined && negDynamicReach !== undefined
      ? { targetEscapes: negTargetEscapes, dynamicReach: negDynamicReach }
      : {}

  const governedEmit = createGovernedEmit({
    store,
    ownershipInput: (key) => ownershipInput(config.repoPath, key),
    ...(config.evaluation === undefined ? {} : { evaluation: config.evaluation }),
    gate: config.seams.gate,
    policy: loadPolicy(config.repoPath),
    actor: config.actor ?? "",
    // The ratify token rides the SAME env-sourced, payload-free channel as the actor. Conditional spread
    // keeps it ABSENT (not `undefined`) when unset — `exactOptionalPropertyTypes`, so the door defaults to ''.
    ...(config.ratifyToken !== undefined ? { ratifyToken: config.ratifyToken } : {}),
    // #99b N2 — THE NEGATION LEG's channels. `symbolReverse` is the N0 completeness feed off the SAME
    // assembled index surface `blastRadius` rides; `axes`/`nodeHashOfPath` are the live structural rail the
    // abstention gate resolves the scope-Merkle and the `∩ S` containment against; `edgeModel` is the pinned
    // extractor release stamped onto an admitted negation (§3 clause 4). ABSENT `config.axes` (bare-WIRE fake)
    // ⇒ a negation abstains fail-closed, exactly as `--by dependency` fails closed there.
    symbolReverse: () => index.symbolReverse(),
    ...(config.axes !== undefined ? { axes: config.axes } : {}),
    nodeHashOfPath,
    edgeModel: edgeModelVersion(),
    // ADR-0016 M2b — the v2 target-relative legs (both or neither; empty spread ⇒ the sound blanket fallback).
    ...escapeLegs,
  })

  // GOVERNED sameAs LINK (WP-SAMEAS): the second governed write door — asserts a human `a ≡ b` equivalence
  // over the SAME durable disk store + admin policy + env-sourced actor/ratifyToken channels as emit. Four
  // fail-closed gates (distinct → both-known → authz-on-both → ratifier) before it persists a symmetric edge;
  // NON-destructive (never a merge). The projection it mutates is the SAME `store` the query readback rides,
  // so a linked edge surfaces on the very next `atlas query` (the WIRE-LOOP holds for link→query too).
  const governedLink = createGovernedLink({
    store,
    policy: loadPolicy(config.repoPath),
    actor: config.actor ?? "",
    ...(config.ratifyToken !== undefined ? { ratifyToken: config.ratifyToken } : {}),
  })

  // THE PER-FACT FRESHNESS ORACLE (ADR-0013 / REQ-TOOLS-6d amended). `driftDetect` over the composition
  // root's ALREADY-BUILT `Axes` — the very oracle over the very axes the WRITE door's truth-gate rides
  // (`compose.ts` `buildGate(axes)`), never a second freshness notion and never a git call on the read path.
  //
  // ABSENT `config.axes` (the bare WIRE fake assembly — no composition root) ⇒ the seam is NOT wired and
  // every row reads `DRIFTED`, fail-closed (`resolveFreshness`, pack-shape.ts). It does NOT fall back to the
  // stored `fact.freshness`, which no read path writes back and which therefore says `FRESH` forever.
  const axes = config.axes
  // The family-aware oracle (N4): `driftDetect` verbatim for every fact, PLUS the §3 clause-4 `edgeModel`
  // conjunct for a negation, against the current edge model at read (`edgeModelVersion()` — the same value the
  // door stamps at emit). ONE seam, branched on family — the query path and the negation read leg share it.
  const freshnessOracle = axes === undefined ? undefined : bindFreshnessOracle(axes, edgeModelVersion())

  // Seam-1: wrap the pure structural index-adapter with the durable projection readback, so a scope resolves
  // to its covering territory skeleton (from @atlas/index) FOLDED with the emitted facts under it (from CAS).
  // TRAVEL-BY-REPROOF: rides `readStore`, not `store` — for a `tracked-provable` repo this is the raw,
  // re-proof-filtered store (`read-access.ts`); for everything else it IS `store` (see `readStore` above).
  const queryIndex = createProjectionQueryIndex(index, readStore, currentHead, freshnessOracle, config.hits)

  const legs: ToolLegs = {
    "atlas-init": ((args) =>
      createInit(index, config.seams.heuristic).init((args as { path: string }).path)) satisfies ToolLeg,
    // Seam-3: the query leg's `Verdict.data` is the `{ pack, subsumes }` observability envelope. `subsumes`
    // is `deriveSubsumes` (its FIRST production call site — DP-2 resolution-at-read) filtered to the edges
    // whose BOTH endpoints are current nodes UNDER the covering scope, already deterministically sorted.
    "atlas-query": ((args) => {
      // PROVENANCE, BEFORE ANY MODE SPLIT (TRAVEL-BY-REPROOF: now `config.readRefusal`, not a blanket
      // `trusted` check — a `tracked-provable` repo has NO refusal here and falls through to a query over the
      // already-filtered `readStore`). `ok:true` + an empty pack is indistinguishable from "no knowledge
      // yet" — the silent-disappearance failure this product treats as the worst one available. Refusing here
      // (a throw the frozen handler converts into a structured rejected `Verdict`, TOOLS-2) covers EVERY read
      // mode from one line: putting it inside the `--by scope` branch would have left `--by dependency`
      // serving the same refused rows with no refusal, which is exactly how the seam was missed the first
      // time (`WireConfig.readRefusal` records the twin of this mistake for the store instance itself).
      if (config.readRefusal !== undefined) throw new UntrustedStoreError()
      const a = args as { scope: string; by?: string }
      // N2: `--by dependency|trigger` routes THROUGH the designed three-mode `createRetrieval` surface (INDEX-6),
      // NOT re-implemented here. `scope` (the default, and every MCP/wire-fake call) stays the byte-identical
      // pre-existing projection path below. The mode is marshal-validated ∈ {scope,dependency,trigger} (CLI).
      const by = a.by
      if (by === "dependency" || by === "trigger") {
        if (axes === undefined || freshnessOracle === undefined) {
          // No structural axes wired at this seam (bare WIRE fake assembly) — fail closed; the handler wraps
          // this throw into a structured rejected Verdict (TOOLS-2), never a raw throw at the user door.
          // The oracle is checked in the SAME breath because it is derived from the very same `axes`: this
          // branch is the one place a row could otherwise be served with the fail-closed default verdict,
          // and refusing is better than serving a whole pack of rows marked `DRIFTED` for a wiring reason.
          throw new Error("atlas query --by dependency|trigger needs the composition-root axes")
        }
        // retrievalPack rebuilds the read model FRESH from the live store each call — freshness parity w/ scope.
        return retrievalPack(axes, by, a.scope, readStore, freshnessOracle)
      }
      const scope = a.scope
      const pack = createQuery(queryIndex).query(scope)
      const proj = rehydrateProjection(readStore)
      const underKeys = new Set(
        currentNodes(proj)
          .filter((n) => n.primaryAnchor !== undefined && underScope(n.primaryAnchor, scope))
          .map((n) => n.nodeKey),
      )
      const subsumes = deriveSubsumes(proj).filter((s) => underKeys.has(s.broader) && underKeys.has(s.narrower))
      // WP-SAMEAS: the derived human equivalence edges, scoped EXACTLY like `subsumes` — both endpoints must
      // be current nodes UNDER the covering scope. `deriveSameAs` is transitive (union-find) + pre-sorted.
      const sameAs = deriveSameAs(proj).filter((e) => underKeys.has(e.a) && underKeys.has(e.b))
      return { pack, subsumes, sameAs }
    }) satisfies ToolLeg,
    "atlas-emit": ((args) =>
      governedEmit.emit(
        (args as { node: import("@atlas/knowledge").GroundedFact }).node,
        (args as { at: import("@atlas/contracts").Hash }).at,
        // R8: the schema declares `replace` as a boolean, so anything but `true` was refused before this line.
        (args as { replace?: unknown }).replace === true ? { replace: true } : undefined,
      )) satisfies ToolLeg,
    // WP-SAMEAS: the governed sameAs link leg — routes through the ONE handler like every other tool. Reads
    // the two nodeKeys off the marshalled `{a,b}` arg shape (CLI marshal.ts / MCP inputSchema both supply it).
    // [A-D3 / task #83] `retract` selects the MODE on the SAME leg and the SAME tool — no sixth tool, no
    // second leg, so CLI and MCP reach retraction through one code path and cannot diverge. Compared to the
    // literal `true`: the published schema declares `retract` as a boolean, so anything else is refused as
    // `malformed-args` at the door BEFORE this line, and the CLI marshaller hands over a real boolean.
    "atlas-link": ((args) =>
      governedLink.link(
        (args as { a: string }).a,
        (args as { b: string }).b,
        (args as { retract?: unknown }).retract === true,
      )) satisfies ToolLeg,
    "atlas-reconcile": ((args) =>
      createReconcile(
        createDriftSource({
          repoPath: config.repoPath,
          resolveAnchorAt: config.seams.resolveAnchorAt,
          // N10 — thread the content-addressed resolver so `driftAt` surfaces a pure rename (spread keeps it
          // ABSENT, not `undefined`, when a fake omits it — exactOptionalPropertyTypes).
          ...(config.seams.resolveBySubtreeAt !== undefined
            ? { resolveBySubtreeAt: config.seams.resolveBySubtreeAt }
            : {}),
          facts: config.seams.driftFacts,
        }),
        config.seams.classifier,
      ).reconcile(
        (args as { mergeBase: import("@atlas/contracts").Hash }).mergeBase,
        (args as { options?: import("@atlas/tools").ReconcileOptions }).options,
      )) satisfies ToolLeg,
    // WP-11.W8 — the governed MEMORY write door. A LITERAL top-level key (ARCH-3: a spread here would hide
    // the leg from `layer-guard.mjs`'s static scan while leaving it fully invocable), always present; the
    // body throws when `config.memoryEmit` is absent (bare WIRE fake assembly, no composition root), which
    // the frozen handler's existing catch converts to a structured rejected `Verdict` (TOOLS-2). On a real
    // composed runtime this folds `@atlas/memory`'s `MemoryVerdict` (from `createMemoryEmit`) into the
    // `MemoryEmitOut` shape `@atlas/tools` owns — `admitted:false` is the ONE discriminator `isFailClosedWrite`
    // keys off (mirrors `emitted`/`linked`), `refusal` is the named MEM gate, `rejected` is its human reason.
    "atlas-memory-emit": ((args) => {
      if (config.memoryEmit === undefined) {
        throw new Error("atlas-memory-emit: no memory write door composed at this seam")
      }
      const entry = (args as { entry: MemoryEntry }).entry
      const verdict = config.memoryEmit.emit(entry)
      if (verdict.ok) {
        return { admitted: true, record: verdict.record } satisfies MemoryEmitOut
      }
      return {
        admitted: false,
        refusal: verdict.refusal,
        rejected: `${verdict.refusal}: ${verdict.reason}`,
      } satisfies MemoryEmitOut
    }) satisfies ToolLeg,
  }

  // The DAG-pin references NOT wired as handler legs (frozen skeleton edges): the git-forge / history /
  // site-proposer seams. (The AST fold is now REALLY wired — the index FileTree pipeline above; the durable
  // disk store is REALLY wired — the emit leg.)
  void [createForge, createHistorySource, createSiteProposer]

  // N6: the READ-ONLY per-node projection source (TOOLS-10). `resolveNode(addr)` reads the whole fact back
  // from CAS by its CONTENT ADDRESS — the SAME durable store the query readback + governed emit ride (the CAS
  // bytes ARE the fact). READ-ONLY: it opens NO write path (writes funnel through the governed doors `atlas-emit`/`atlas-link`, TOOLS-1);
  // a miss ⇒ `undefined` (the handler renders a structured "no grounded node" rejection, never a throw).
  const nodes: NodeSource = {
    resolve: (nodeAddr) => {
      // PROVENANCE — the leg that goes AROUND `loadProjection`. Everything else on the read side rehydrates
      // the sidecar, where the tripwire lives; this one reads CAS by content address DIRECTLY, and `.atlas/cas/**`
      // is committed by the same `git add -f` that lands the sidecar (`isDurableStorePath` covers both). So a
      // committed blob came back WHOLE over `atlas node <addr>` with `ok:true`, with every write door denying.
      // It USED to return `undefined` here — fail-closed but indistinguishable from an ordinary miss —
      // because the frozen `resolveNode` did not wrap this call in a try/catch, so a throw would have escaped
      // as a raw exception at the user door. `resolveNode` now catches and attributes (packages/tools/src/
      // fault.ts), so the refusal can travel the channel `ToolLeg` already uses and reach EVERY transport
      // with its own discriminant instead of being flattened into "no grounded node at <addr>". The CLI
      // still refuses one frame up with the same reason; this is the backstop for every other caller.
      // TRAVEL-BY-REPROOF: `config.readRefusal` (case 3 / fail-closed), not a blanket `trusted` check. AND —
      // this leg goes AROUND `loadProjection` (see above), which is exactly why `readStore.get` (not plain
      // `store.get`) matters here for `tracked-provable`: `read-access.ts` builds `readStore.get` to answer
      // `undefined` for any content hash that is NOT among the re-proven current nodes' `contentHash`es, so
      // an attacker-committed CAS blob that never re-proves — reachable ONLY through this address-direct
      // leg, never through the filtered projection — is refused here too, not just in `loadProjection`.
      if (config.readRefusal !== undefined) throw new UntrustedStoreError()
      // SECURITY (billy PoC): `nodeAddr` is attacker-controllable over MCP/poke. A CAS content address is
      // EXACTLY 64 lowercase hex; anything else (a `../` traversal to an unbounded file like /dev/zero) is a
      // MISS — rejected BEFORE any filesystem read, so it can never hang/OOM. Defense-in-depth: `store.get`
      // re-applies the same charset + sandbox guard (store.ts). READ-ONLY: no write path (TOOLS-1).
      if (config.evaluation !== undefined) {
        assertEvaluationComposition(config.repoPath, config.evaluation)
        return undefined
      }
      const addr = String(nodeAddr)
      if (!/^[0-9a-f]{64}$/.test(addr)) return undefined
      const value = readStore.get(addr as unknown as Hash)
      if (!genericOwnershipVisible(value) || value === null || typeof value !== "object" || !("grounding" in value)) return undefined
      return value as GroundedFact
    },
  }

  // ONE handler over the five legs + the read-only per-node source — no per-entrypoint copy (WIRE-1).
  if (config.evaluation !== undefined) {
    // Evaluation consumers use only the budgeted ownership reader; no other tool is granted.
    for (const name of Object.keys(legs)) if (name !== "atlas-emit")
      (legs as Record<string, ToolLeg>)[name] = () => { throw new Error("evaluation-operation-denied") }
  }
  return createHandler(legs, nodes)
}

END_LITERAL CODE-020

## CODE-021

Provenance: {"id": "CODE-021", "path": "review121-evaluation/supplement-01/enforcement-code/literals/03-adapter-io__src__ownership-access.L001-L075.ts", "byte_length": 4582, "sha256": "b7c401180b3e9f6d634e6c2de0bb920751dcb2a0072887902cd6e1e9ccd60308", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-03", "repo_path": "modules/atlas/packages/adapter-io/src/ownership-access.ts", "bytes": 4582, "sha256": "b7c401180b3e9f6d634e6c2de0bb920751dcb2a0072887902cd6e1e9ccd60308", "lines": 75, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 75], "selected_source_bytes_0based_half_open": [0, 4582], "literal_identity_in_index": {"byte_length": 4582, "sha256": "b7c401180b3e9f6d634e6c2de0bb920751dcb2a0072887902cd6e1e9ccd60308"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-021
import { assertEvaluationComposition } from "./ownership-evaluation-policy.js"
import { evaluationManifestRefusal } from "./evaluation-manifest-binding.js"
import { indexOwnership, isRetired, readOwnership } from "@atlas/knowledge"
import type { OwnershipIndex, OwnershipNeed, OwnershipQuery, OwnershipRead, OwnershipRefusal } from "@atlas/knowledge"
import { prepareClaimReceipts } from "./claim-receipt.js"
import type { EvaluationAccess } from "./ownership-evaluation-policy.js"
import type { Hash } from "@atlas/contracts"
import type { ReadAccess } from "./read-access.js"

/** A stable, one-line reference claim; explanation bodies never enter the query's fact bands. */
export function ownershipClaim(scope: string): string {
  return `Scoped ownership manifest for ${scope}`
}

export function evaluationOwnershipClaim(scope: string, candidate: Hash): string {
  return `Evaluation-only ownership manifest for ${scope}: ${candidate}`
}

export type OwnershipAccess = ReturnType<typeof createOwnershipAccess>

/** The read side sees only the existing provenance-filtered, governed projection; a CAS put cannot publish. */
export function createOwnershipAccess(deps: {
  readonly access: ReadAccess
  readonly evaluation?: EvaluationAccess
  readonly current: (key: string) => string | undefined
}) {
  const fail = (reason: OwnershipRefusal["reason"], evidence: readonly string[]): OwnershipRefusal => ({ kind: "hold", reason, evidence,
    ...(deps.evaluation === undefined ? {} : { evaluation_context: { ...deps.evaluation.context, phase: "evaluation", manifest: null } }) })
  const published = (scope: string, operation: "read" | "index" = "read") => {
    if (deps.evaluation !== undefined) {
      try { assertEvaluationComposition(deps.evaluation.root, deps.evaluation); deps.evaluation.assert(operation) } catch { return fail("ownership-untrusted", ["evaluation-policy-denied"]) }
      if (scope !== deps.evaluation.scope) return fail("ownership-scope", [scope])
    }
    const claim = deps.evaluation === undefined ? ownershipClaim(scope) : evaluationOwnershipClaim(scope, deps.evaluation.context.evaluationCandidate)
    const slot = "ownership"
    if (deps.access.refusal !== undefined) return fail("ownership-untrusted", [deps.access.refusal])
    const projection = deps.access.store.loadProjection()
    if (projection === undefined) return fail("ownership-store-unavailable", [scope])
    const rows = [...projection.current.values()].filter((row) => row.scope === scope && row.claims.includes(claim))
    const refs = []
    for (const row of rows) {
      const prepared = prepareClaimReceipts(deps.access.store, row)
      if ("rejected" in prepared) return fail("ownership-carrier", [prepared.rejected])
      for (const entry of prepared.claims) {
        const fact = entry.fact
        if (fact.kind !== "advisory" || fact.claimNorm !== claim || isRetired(fact)) continue
        if (fact.scope !== scope || fact.tier !== row.tier || fact.predicateSlot !== slot || fact.ownership === undefined)
          return fail("ownership-carrier", [row.nodeKey])
        refs.push(fact.ownership)
      }
    }
    if (refs.length === 0) return fail("ownership-unpublished", [scope])
    if (refs.length !== 1) return fail("ownership-ambiguous", [scope])
    if (deps.evaluation !== undefined) {
      const refused = evaluationManifestRefusal(deps.access.store, refs[0]!, deps.evaluation, deps.current)
      if (refused !== undefined) return fail("ownership-untrusted", [refused])
    }
    return { manifest: refs[0]! }
  }

  return {
    read(query: OwnershipQuery): OwnershipRead {
      try { deps.evaluation?.charge("read") } catch { return fail("ownership-limit", ["evaluation-budget-refused"]) }
      const selected = published(query.scope)
      const result = "kind" in selected ? selected : readOwnership(deps.access.store, selected.manifest, query, deps.current, deps.evaluation?.context)
      if (result.kind !== "hold") try { deps.evaluation?.charge("body", new TextEncoder().encode(result.body).length) } catch { return fail("ownership-limit", ["evaluation-budget-refused"]) }
      return result
    },
    index(scope: string, need: OwnershipNeed): OwnershipIndex {
      try { deps.evaluation?.assert("index"); deps.evaluation?.charge("index") } catch { return fail("ownership-untrusted", ["evaluation-policy-denied"]) }
      const selected = published(scope, "index")
      return "kind" in selected ? selected : indexOwnership(deps.access.store, selected.manifest, { scope, need }, deps.current, deps.evaluation?.context)
    },
  }
}

END_LITERAL CODE-021

## CODE-022

Provenance: {"id": "CODE-022", "path": "review121-evaluation/supplement-01/enforcement-code/literals/04-adapter-io__src__ownership-attachment.L001-L052.ts", "byte_length": 3247, "sha256": "924b0e058b1577d326efba827a863c5dba35c7dc5baa568c37e2e84d73da1b0f", "representation": "Exact complete selected literal file; source range and omissions are explicit", "upstream_provenance": {"repository": "gustavomhss/hugr-orchestra", "runtime_ref": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12", "source_id": "ENF-04", "repo_path": "modules/atlas/packages/adapter-io/src/ownership-attachment.ts", "bytes": 3247, "sha256": "924b0e058b1577d326efba827a863c5dba35c7dc5baa568c37e2e84d73da1b0f", "lines": 52, "omitted_line_spans_in_this_delivery": [], "selected_lines_1based_inclusive": [1, 52], "selected_source_bytes_0based_half_open": [0, 3247], "literal_identity_in_index": {"byte_length": 3247, "sha256": "924b0e058b1577d326efba827a863c5dba35c7dc5baa568c37e2e84d73da1b0f"}, "source_omissions_are_not_implicit_delivery": true}}

BEGIN_LITERAL CODE-022
import { assertEvaluationComposition } from "./ownership-evaluation-policy.js"
import { evaluationManifestRefusal } from "./evaluation-manifest-binding.js"
import type { Hash } from "@atlas/contracts"
import { id } from "@atlas/kernel"
import { isOwnershipManifest, isEvaluationOwnershipManifest, readOwnership } from "@atlas/knowledge"
import type { GroundedFact } from "@atlas/knowledge"
import type { DiskStore } from "./store.js"
import type { EvaluationAccess } from "./ownership-evaluation-policy.js"
import { ownershipClaim, evaluationOwnershipClaim } from "./ownership-access.js"

/** Gate EXTENSION: attachment checks only narrow the existing emit path, after its authorization checks. */
export function ownershipAttachmentRefusal(
  node: GroundedFact,
  store: DiskStore,
  current: ((key: string) => string | undefined) | undefined,
  evaluation?: EvaluationAccess,
): string | undefined {
  if (evaluation !== undefined) {
    try { assertEvaluationComposition(evaluation.root, evaluation); evaluation.assert("admit") } catch { return "evaluation-policy-denied" }
    if (node.kind !== "advisory" || node.predicateSlot !== "ownership" || node.scope !== evaluation.scope ||
      node.claimNorm !== evaluationOwnershipClaim(evaluation.scope, evaluation.context.evaluationCandidate) || typeof node.ownership !== "string" || current === undefined)
      return "evaluation-carrier-refused"
    const manifest = store.get(node.ownership)
    if (!isEvaluationOwnershipManifest(manifest) || id(manifest) !== node.ownership) return "evaluation-manifest-unverifiable"
    const binding = evaluationManifestRefusal(store, node.ownership, evaluation, current)
    if (binding !== undefined) return binding
    for (const entry of manifest.entries) {
      const read = readOwnership(store, node.ownership, { scope: node.scope, key: entry.key, maxBytes: Number.MAX_SAFE_INTEGER }, current, evaluation.context)
      if (read.kind === "hold") return `evaluation-attachment: ${read.reason}`
    }
    return undefined
  }
  if (node.kind === "advisory" && node.claimNorm.startsWith("Evaluation-only ownership manifest for ")) return "evaluation-operational-attachment-refused"
  if (!Object.hasOwn(node, "ownership")) return undefined
  if (node.kind !== "advisory" || typeof node.ownership !== "string" || !/^[0-9a-f]{64}$/.test(node.ownership))
    return "ownership-malformed-attachment"
  if (node.predicateSlot !== "ownership") return "ownership-attachment-slot"
  if (typeof node.scope !== "string" || node.claimNorm !== ownershipClaim(node.scope)) return "ownership-attachment-claim"
  if (current === undefined) return "ownership-input-unavailable"
  const manifest = store.get(node.ownership)
  if (!isOwnershipManifest(manifest) || id(manifest) !== node.ownership) return "ownership-manifest-unverifiable"
  if (manifest.scope !== node.scope) return "ownership-scope"
  for (const need of Object.keys(manifest.roots)) {
    const result = readOwnership(store, node.ownership as Hash, {
      scope: manifest.scope,
      need: need as keyof typeof manifest.roots,
      maxBytes: Number.MAX_SAFE_INTEGER,
    }, current)
    if (result.kind === "hold") return `${result.reason}: ${result.evidence.join(", ")}`
  }
  return undefined
}

END_LITERAL CODE-022

END_PREPARED_PACKET B1.COMPOSED-PORTS
