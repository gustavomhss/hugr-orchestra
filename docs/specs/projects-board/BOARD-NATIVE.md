# Board-native contract v1 — controlled end-to-end checkpoint

Status: local implementation candidate, not release-qualified. Baseline: dev at a1bb13436bfaf9913c05671adfc93d8e9827077a. Guest/owner policies and the existing Board contract remain effective for legacy cards.


## Current checkpoint — G2bd

The native Board implementation is organized from the original development base (`a1bb13436bfaf9913c05671adfc93d8e9827077a`) and carried onto the current `dev` baseline (`3c9584653a6982adf49e76a1a5a45c7232f42c11`). It remains feature-gated and not production-qualified. The original exact G2bd controlled evidence (before the new-base integration) passed 23 coordination tests / 4,272 assertions with no failures; it included the actual CLI host's authenticated intent-to-official-WP-closure flow, retained review and signed grade, and committed-event no-wake successor staging. Those historical results are not a claim that the rebased tree or live sandbox passed the same gate.

The actual production sandbox remains required and held; no real analyzer, package test, model inference, branch publication or live execution was substituted for controlled fixtures. The new Board progression prepares eligible work only after native authority, dependency and resource checks; it neither wakes the seat nor automatically grades or accepts work. Imported historical checkpoints are kept as separate logical source commits. Production activation, migration/rollback qualification and final UI polish remain separate.

## Normative contract

1. Use the existing Board canonical project and issue IDs. One independently deliverable work package per card by default; product tasks belong to work packages. Campaigns are explicit scoped mandates, not copies of work. The authenticated owner delegates authority explicitly to a Maestro.
2. Board governs seat coordination and transitions. Relay is solely the backend linear execution harness; preserve native sessions, governance, and review.
3. EventV2 is the sole authority for opted-in execution state: one aggregate per project, `board-native:${projectId}`, native sequence, card ID in the payload, causal and relevant revision references. Commands, messages, claims, receipts, decisions, and transitions are distinguishable. Admit with atomic preconditions and command deduplication. Replay is pure.
4. The default vertical route is planning, optional discovery back to planning, independent plan review with rework, backend execution, independent code review with rework, integration, and official closure. Rework resumes the existing bound seat/session; review uses a fresh candidate-specific lead. Resolve actual configured model/variant/engine. No model inference for mechanical routing.
5. Host-observed evidence and user-configured acceptance policy govern closure. Agent claims cannot fabricate host receipts or authority; owner hold, pause, and current authorization dominate. Official closure requires relevant obligations and authorized acceptance, not a worker's assertion.
6. G1 is an isolated, non-Git-mirrored, host-only bounded vertical slice. Use pre-existing governed session bindings, real storage, native Relay verification and simulated providers. No production opt-in, CLI, UI or public API exposure. Legacy behavior remains unchanged for legacy cards. Adopted execution refuses incompatible legacy writes. Do not claim all nine design chapters are implemented.

## Completeness Criteria

- One actual canonical card completes the vertical workflow, including decision, rework, a dependency and non-Git work. Explicit evidence boundaries remain visible.

## Success Criteria

- Real Board/Session/Relay records identify the outcome and authorized closure; no mechanical Maestro model call and no paid model inference.

## Invariants

- Duplicate or conflicting commands never repeat effects; stale, forged and unauthorized results cannot advance; ownership and current hold/pause respected.
- Independent execution facts remain distinct from a claim or acceptance; replay never launches work.

## Quality Standards

- Source-backed receipts; no duplicate engine or store; native session, project and card identities. Version the relevant acceptance criteria and preserve legacy behavior.

## Definition of Done

- Scoped tests exercise actual Board runtime, SessionInput, signed Relay verification, replay, owner holds, negative cases and legacy behavior. Record what passed, what did not run, and independent review; no release or production qualification inferred from the prototype.

### Local checkpoint — Board-origin plan provenance

The host-only plan producer consumes an exact completed Archie Board reply, with a unique `board-plan` JSON block and terminal upstream-result; the original Board dispatch, admitted/promoted prompt, retained logical task and exact response are bound to private PlanRevision v4. The historical reader reconstructs the immutable project journal prefix after card advancement; it grants no new dispatch permission. Persisting a v4 revision rechecks current authority and the exact author proof inside the event transaction. Public V1–V3 schemas remain supported. A v4 plan cannot enter the legacy workflow Task/host admission path; an explicit Board-origin binding and authorization are still required. The integration fixture uses the native admission record producer, real Git and verified Atlas artifacts, actual published Relay workflow and native Board event store with a fixture-scoped acceptance witness. It does not exercise global automatic dispatch, live providers, or the native Omni binary.

### Local checkpoint — Board-origin mandate and native reservation

A Board-authored v4 plan requires an explicit mandate before any backend binding. The same project journal freezes the reviewed plan, validation, exact model and prompt; owner-approved intent is verified against native authorization and a deterministic child reservation. Dispatch.ReservedV3 is durable-only, preserves the native authorization-derived ID and records the exact Board origin. Legacy direct/Task reservation cannot use this V4 chain. The Board mandate authorization verifier rechecks grant and the scoped permission snapshot; presentation must match the frozen intent. HOLD, revocation, supersession and stale report cannot advance the current card; original historical delivery/LogicalTask is preserved. Live delivery intents are host-bound capabilities and cannot be reconstructed from historical or forged inputs.

The fixture uses actual Git, Atlas, native plan validation/review record producers, the visible native approval presentation and a direct owner approval fixture; it verifies native authorization and reservation, then seeds a reserved child and late completed input/reply solely to test HOLD and revoke. Actual WorkflowBoundV2 creation, Relay arm admission, provider ingress, automatic Lucy engagement, arbitrary filesystem writer fencing and global-host production installation remain outstanding. No live provider calls or Omni qualification.

### Local checkpoint — actual reserved Session and native arm admission

Board-origin WorkflowBoundV2 is private durable-only; it records the exact Board bind event, original prompt ID, native grant/reservation and immutable logical task. Native SessionV2.create uses the reserved deterministic child ID, exact model, parent placement and permission snapshot; the Board binds that child. Arm creation uses the same native Relay arm API, signed holder/current-step state and published workflow, with no transferred holder or fabricated Task. The native Session prompt ingress and runner independently refuse missing bindings, unauthorized prompt IDs/body/steers, stale mandate and altered session/model/permission snapshot; the same queued input replays without duplicate admission. An actual fixture creates the Session, creates and reopens the arm, admits/promotes one native input and seeds only the assistant result; HOLD, revocation and replacement preserve historical proof but deny effects. No live model run or native Omni qualification. Global host methods typechecked; fixture directly exercises the same native BoardArmV2 components, not a full production global host deployment. Native Lucy runtime extraction and scoped guards are being qualified next.

### Local checkpoint — independent Lucy plan and code review

BoardNativeReview derives a review from the committed plan-ready/backend-ready event, exact candidate and native validation. Shared Maestro review runtime uses a separately pinned Lucy model/variant, candidate-specific cold lead, real native fanout and scoped finish; only the same tool factory may record. Private Board reviewer reservations and authorized per-turn prompt records fence arbitrary prompts, steers, descendants and bare provider entry; active host lease plus exact promoted finish user input and running assistant/tool call are required. Native ReceivedV2 and private BoardOriginRecorded commit atomically, never upgrade an unrelated historical receipt, and verify exact historical Board dispatch/bind, model and completed tool/terminal response. Replaying a completed review does not rerun fanout. Board-origin native resolution verifies exact held ID, validation/tree/digest, current card/mandate and matching receipt sidecar before same-arm grade. The controlled integration fixture performs real SessionV2 creation, native inputs and promotions, actual native review tools/records, actual Git and signed Relay FIX_FIRST transition, one retry and unchanged cursor on replay, without live provider inference. Analyzer/provider outputs and package verification are controlled fixtures; native Omni and global production deployment remain unqualified. Next: exact Board-authorized rework input and second-attempt terminal approval, standard no-change/partial outcomes, integration/closure and concurrency/recovery.

### Local checkpoint — same-arm rework and terminal approval

An exact committed Lucy FIX_FIRST result authorizes one new Board input for the existing backend Session and mandate. The admission reader reconstructs the preceding journal state, native held candidate, atomic review origin, and signed-grade findings cursor. The initial and rework inputs have separate deterministic prompt IDs, are queued/promoted once, and can only run on the authorized current arm cursor. The provider gate independently checks the promoted input and refuses a pending native review hold. Historical receipts remain attributable to the original user-message boundary. The shared native observeReviewHold validates the actual original binding, arm, held reply, candidate and live worktree; the second backend-ready adapter uses actual recorded settlement.

The controlled vertical fixture now demonstrates two attempts on one actual signed Relay arm and one backend Session, fresh independent Lucy lead on the corrected Git tree, native APPROVE, read-only verification of the terminal signed ledger anchor, and Board handoff to integration. Wrong anchor and old settlement are refused without changing the ledger; separate tests preserve owner HOLD/revocation and historical proof. Both branches use controlled analyzer/provider and package verification; the Board result boundary still uses a fixture-only acceptance witness. Production installation, standalone signed result verification, no-change and nonterminal outcomes, integration/closure, native Omni and live inference remain unqualified.

### Local checkpoint — product native evidence verifier

The standard path now consumes the real BoardNativeEvidence adapter instead of fixture acceptance witnesses: V4 author and exact current Archie dispatch; native current validation and plan review; exact backend reply and host-observed candidate and hold; independent native Lucy receipt sidecar, actual writer/message/tool and signed Relay grade. The read-only latest-settlement verifier authenticates HMAC ledger chain, holder, pending checkpoint, binding, worktree, cursor and exact latest anchor for terminal completion, advancement and failing gate. Its terminal-only wrapper retains the earlier contract. The Board callback re-derives canonical result fields and rejects missing, stale or fabricated receipts; no model, native grade, findings record or ledger mutation during result verification.

The integration fixture exercises this adapter across actual native plan, initial backend, FIX_FIRST, resumed backend and terminal APPROVE. A missing Lucy receipt is not approval even though the legacy refusal helper has no refusal; no consumer unblocks. Wrong writer message/call, old candidate receipt and altered same-HEAD bytes cannot advance; restoring exact bytes permits a single integration handoff, never official closure or dependency release. Exact command replay remains idempotent. The fixture retains controlled provider/analyzer/package-check output; the adapter is not globally installed. Worktree writer atomicity across external verification and Board journal commit is not yet qualified. No-change, nonterminal approve and non-review gate failures must not masquerade as FIX_FIRST; they remain hold/escalation pending explicit transitions. A private immutable artifact and policy-appropriate integration/official closure remain next.

### Local checkpoint — signed rework carry-forward and official local closure

Before the authorized rework prompt is admitted or promoted, the same original native host authenticates the exact FIX_FIRST HMAC settlement, current cursor, actual Lucy sidecar and held Git candidate. No new durable record or arm. A modified candidate at unchanged HEAD or a corrupt signed tail refuses admission, leaving the inbox empty; exact restore permits normal same-arm continuation.

The separate post-approval native verification mode permits read-only exact signed terminal and candidate proof while the Board is in integration, never provider execution. The general placeholder uses an actual native Session, current Board message, queued/promoted input and exact structured integration report; the report is a claim, not authority. The host requires explicit scoped local artifact policy and freezes the exact native reviewed tree into a deterministic private nonbranch Git reference using CAS, no-deref and a scoped OS lock. It rejects symbolic refs, changed tree/bytes, wrong writer/receipt and missing/changed policy. The immutable receipt binds the actual integration prompt/reply, candidate, mandate, independent Lucy and signed terminal anchor. Subsequent General work invalidates an accepted integration reference. The exact authorized Maestro may officially close under an explicitly Maestro-authorized policy; owner-only policies remain owner-only. Actual fixture closure unlocks its dependent once, with exact replay preserving state and signed ledger, unchanged Git HEAD, no fake commit, no remote merge/push.

This is a host-local vertical work-package proof, not globally installed production behavior. Immutable-tree acceptance is deliberately distinct from a real merge contract. Live providers, native Omni, standard no-change and nonterminal outcomes, concurrent external writer boundary, generic seat prompt fencing and full dispatcher/start/recovery, discovery and non-Git product acceptance, projection/UI/project hierarchy remain unqualified.
