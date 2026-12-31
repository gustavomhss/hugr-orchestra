# Rivet scoped owner approval V2 — limited assisted pilot

The migration is reviewed and admitted by the **existing V1** judge and
ordinary guards. It adds a base-owned V2 route to the existing required
workflow, but the route refuses until both the exact strict/protected-PR
ruleset and an immutable, historically V1-authorized activation record
are present and verified. Strict alone cannot activate the route. The initial
migration (#2165) supplied neither. The separate V1 activation PR (#2176)
proposes the record for the limited pilot; it has no effect in a draft or
on a candidate branch. Eligibility requires verified history on the trusted base.
The standalone R3 preview still exits nonzero. No automated merge,
external authorization of a final request, or reuse of native proof is implemented.

## Three different claims

- **Owner approval:** the exact scoped technical change, not an unrelated
  repository-wide revision. The canonical version-2 record is immutable,
  content-addressed, scoped to the repository/owner numeric identities
  and PR number/ID, one original anchor, complete Git-derived pre/post
  path/mode/blob map, policy and ruleset digests, invariant rationale and
  evidence, and exact Genesis intent. Its label is
  `wm2-approved:<first 32 hex of full record SHA256>`. The full digest
  is checked against the record path. Existing historical records and
  the V1 decision are not overwritten.
- **Current integration integrity:** an actual virtual merge with exact
  parents (live base, PR head). Derive the whole technical map again
  from the original immutable single-parent approval head/anchor, reached
  through the bounded first-parent carrier chain. The entire current base
  is preserved except the explicitly approved payload, derived Genesis
  disposition and one new immutable record. Verify that complete combination
  at every carrier, not just the final virtual. Preserve unrelated peer
  ledger bytes/stamps/notes, require the full predecessor row digest and
  exact Git source images, refuse conflicts and unsupported shapes.
- **Qualification:** actual product, ordinary guard, Genesis freshness,
  both judge versions/hosts and all frozen pins under existing V1.
  V2 never authorizes reuse of native product proof; unknown dependency
  closure means full necessary qualification. Scope integrity is not
  proof of any product behavior.

Canonical text is strict UTF-8 with explicit BOM refusal and byte
round-trip, never silently normalized. Changed paths must be portable ASCII
components (no trailing dot, device/stream/short-name aliases); compare
peer tree path components conservatively, refusing normalized case-fold and
file/directory aliases; unrelated non-ASCII names are not themselves proof
of a collision. No full-volume Windows portability claim.

The base policy fingerprint covers the deterministic admission code,
ordinary guard rules, workflows/actions, Git-managed controls,
root/package/toolchain dependencies, native sources, AGENTS and CODEOWNERS,
known permission/authority inputs, Genesis scripts and pinned
maintenance/watch/index/records. Excluded mutable historical approval
records and the typed ledger are checked separately. This is the
conservative admission-policy closure, **not** a certified transitive
product dependency/read-set. Peer runtime changes still require current
product qualification; no selective cache is implemented.

The initial supported ledger transition is narrowly limited to 1–128
existing sources moved to new single-source appended dispositions with a
changed stamp, without erasing predecessor groups. The predecessor
fingerprint includes its decision, document IDs, exact note and source
pairs. The splicer preserves byte-level peer trivia, detects duplicates
(including escaped JSON aliases), and fails closed on unsupported
deletion/in-place/new-source cases. The actual base-owned Genesis gate
continues to validate the route/document/coverage/freshness contract.

## Authentication boundary

The hosted preview accepts only a PR event from the actual GitHub
repository, monorepo checkout, and exact server-generated virtual merge.
It does not take caller-supplied base/head/PR/owner. It reads live refs,
repository/PR identities and the active ruleset via explicitly GET-only
GitHub APIs, checks the original single-parent approval head, each carrier
and exact virtual parents,
verifies the extracted base-owned judge bytes outside candidate checkout,
recomputes raw commit object SHA1/tree and parents, traverses raw ancestry
within a 256-object bound, refuses graft files,
and authenticates the current scoped owner label against a completed,
ordered, duplicate-free paginated issue-event transcript and immutable
owner ID. Later force-push/ABA or PR lifecycle events invalidate that
approval observed in that transcript. The owner event authenticates the
scope digest, not a historical head SHA at label time (a label event need
not expose that SHA). The structural receipt identifies the actual original
head by its verified raw ancestry. The preview ran with strict=false and no
bypass. Pilot admission requires strict=true, no bypass and the exact
protected PR rule as returned by GitHub. A second
observation compares identity/ruleset and active approval/event transcript
after structural verification. This catches observable changes during
the preview but cannot guarantee changes after that observation.

The private unit tests use synthetic transcripts, and the real Git
history replay exercises structural verification only. Neither creates
or claims an actual V2 owner approval. The hosted adapter cannot
authenticate the platform itself from a forged local environment; genuine
check provenance requires the actual trusted base-owned workflow and
server-enforced required App identity.

## Fast-forward carriers (private R3)

A carrier is a real merge commit on the isolated PR branch, with exactly
two ordered raw parents: the prior approved head/carrier, then a strictly
newer live base. The original one-parent scope head is preserved, and its
canonical record, full digest and label never change. Follow first parents
back to that origin (at most 16 carriers). Validate each newer base's raw
first-parent progression from the previous base, and every newly reachable
side parent, within a total 256-object budget. Side histories must close at
the original anchor or an already proven ancestor of the preceding base;
a history that forks earlier than the proven boundary is unsupported and
fails closed. No arbitrary rebase, one-parent extension, reordered parent,
octopus, rollback or previously approved head inside the independent base
ancestry is accepted.

Reconstruct the full tree and exact Genesis intent on **every** carrier
base and compare all paths/modes/blob IDs. A conflicting policy, protected
preimage, ledger predecessor or extra blob at an intermediate carrier
boundary is not laundered by a clean later tree. This proves exact boundary
state and raw ancestry, not that an unrelated base history never changed
and restored a file between boundaries; native product proof is still fresh. The final virtual must independently
equal the combination on the actual live base and have exact ordered
parents (base, current head). Receipt `carrierState=CURRENT` means that
the head structurally incorporates that precise base; `NEEDS_CARRIER`
means the preview may still show the valid combination, but the base has
advanced. Neither is actual server admission or qualification.

In a separate temporary public synthetic repository, normal GitHub
strict required checks with no bypass rejected an old still-green PR
after an independent base merge (HTTP 405). A non-force carrier preserving
the original approval record/event obtained a fresh check on the exact
new virtual combination and merged through the normal protection.
This experiment did not deploy V2 or validate native Orchestra tests.
The actual original three synthetic PRs and eight runs are archived;
the sandbox was deleted. The production V1 rules and workflows are intact.
A personal-account public repository cannot be assumed to have a merge
queue; strict protection is the demonstrated server mechanism.

**Bounded assisted final-request cutoff for the limited pilot.**
The synthetic owner label removal caused the next merge request, issued
approximately 2 seconds after the authenticated event, to be refused
(HTTP 405; required check queued), followed by the intended red check.
That observation does not establish atomic label revocation. The owner
accepted the bounded interval for an assisted pilot. Accepting that
limit alone does not authorize a live rule change, an activation record,
a particular merge, or unconditional standing merge authority.

The policy eligible for a separately V1-authorized historical activation
record is `OWNER_AUTHORIZED_FINAL_REQUEST_AFTER_FRESH_OBSERVATION`.
A final request needs genuine external owner authority for this exact
request (or an explicitly authorized conditional standing policy). The
operator verifies the actual Git-derived scope, latest owner event and
transcript, activation provenance, ordinary approval, exact live
base/head/virtual and required checks under the agreed strict ruleset.
Use the frozen request descriptor and its SHA256 to bind the external
decision; the digest is not an authorization token. Re-observe immediately
before dispatch, refuse every observed revocation, drift, incomplete or
ambiguous receipt, and submit only the identical normal protected merge
with the expected head. Confirm the actual resulting tree and parents.

The strict server gate checks current integration eligibility; it does
not transactionally bind a label event to that request. Label-only
revocation between the last fresh observation and server processing can
race the request. If a revocation is observed before dispatch, refuse;
if it arrives in that non-atomic interval or after dispatch, do not
promise that a submitted merge can be canceled or undone. Report the
actual outcome. The owner accepted this specific residual interval, not
a weakening of the authority check, nor any guarantee of atomic label
revocation. Anyone requiring instantaneous revocation must keep this
assisted route OFF until a stronger trusted server transaction exists.
The descriptor does not execute or authorize a merge.

## Actual transition inside the existing guard

- The old V1 route is unchanged for ordinary changes and deliberately
  authorizes the migration itself using the exact V1 companion decision.
  Every subsequent selector protects the scoped decision namespace:
  modifying, deleting, aliasing or appending multiple records is refused,
  including on a V1 PR. Exactly one new regular canonical record selects
  V2; invalid V2 never falls back to V1.
- Self-amendments of the admission mechanism, workflows, ordinary guard
  controls, frozen mutation pins, package/tool/native policy and shared
  judge premises (including the normative specification and shared CLI
  fixtures) require V1. Only enumerated native evidence files are exempt
  from the policy closure. Arbitrary contract.test.ts changes require V1.
  The one narrow exception for the existing
  mixed contract file only allows literal new anchors within previously
  enumerated test groups, with all older bytes intact. It accommodates
  deliberate product-evidence additions such as directed retirement,
  not selection-policy rewrites. Both exact judges still execute.
- The selector uses its actual event, server run, workflow ID/path and
  immutable base-owned workflow/judge bytes, read-only token, live
  ruleset/refs and ordered latest owner event. V2 must report CURRENT.
  A canonical receipt binds that exact run, PR, virtual, full scoped
  digest, owner event, ruleset, historical V1 activation proof and current
  ordinary protected-path rule receipt. Native work recomputes the Git
  combination on both hosts without receiving the owner-lookup token;
  it still runs all required groups and 12 frozen mutations for the base
  and supplemental replacement judge. Candidate replacement does not
  confer authority. Native work is fanned out on fresh standard hosted
  runners: each qualified host executes base-run/base-mutations; an
  owner decision also requires replacement-contract/replacement-run/
  replacement-mutations on both hosts. Independent execution changes
  scheduling only. Replacement may finish before a base phase, but
  can never substitute for the verified base proof or permit aggregate
  success on failure, cancellation, missing, duplicate or skipped
  applicable phase. Each driver invocation checks its exact virtual
  and judge tree. All original 48 actual mutation triplets remain
  required for a deliberate judge change; there is no reuse of native
  product results or cache-based substitute. Standard runner capacity
  and setup time affect the critical path; no elapsed-time guarantee.
- The stable App15368 rivet-working-memory-conformance aggregate now
  requires ordinary guards as well as actual selected native results.
  An independent authenticated REST census requires the exact Cartesian
  job set and checks every native phase against its original driver
  terminal plus exact phase marker and, for mutation phases, all twelve
  canonical ordered hosted baseline/altered/restored JSON receipts with
  the frozen names and SHA256 pins, with a credential-free topology
  parser on the archived base. The first deliberately V1-approved
  fan-out bootstrap can use its explicitly qualified supplemental parser
  only after all actual base and replacement phases succeeded; it has
  no authority to bypass them. Partial retries, foreign or duplicate
  jobs and missing logs do not qualify. For V2 it freshly re-observes
  the same owner/refs/rule/workflow receipt
  after those jobs, with only a read-only token, and emits the exact final
  marker. Atlas Genesis freshness remains a separate mandatory check.
  Any applicable failure, cancellation or intervening owner/ref/rule/run
  drift refuses; there is no cached owner or native success substitute.
- The assisted operator verifier rederives the same structural scope and
  independent immutable workflow policy, checks complete authenticated
  before/after REST observations, exact official workflow identities,
  run/job/check-suite IDs and App15368 (all ten native phase jobs for
  scoped V2, ordinary/selection/aggregate plus Atlas), exact native
  phase log receipts and exact job log virtual/final marker. It returns
  a frozen descriptor with `authorized:false`, the cutoff from verified
  historical V1 activation, immutable Git/owner/activation/ordinary/ruleset
  and required run/check identities, explicit non-atomic revocation
  boundary, and a canonical request SHA256. No merge API call. No
  caller-supplied success or authorization flag is accepted; the owner
  must separately authorize the exact request or the conditional policy.

## Explicit prior authority required

The activation path is `docs/specs/rivet/scoped-approval-activation.json`.
Its absence on the trusted base means OFF, even under strict protection
with an otherwise valid scoped approval. A candidate cannot introduce
or change activation using V2. The canonical activation record binds the
repository, owner, activation PR, exact strict rule digest and explicit
final-request cutoff. It requires a genuine historical normal V1 merge,
exact canonical V1 decision and binary nondecision diff, active owner
label prior to the merge event, exact historical/current record blob,
authenticated ancestry and no intervening path rewrite. Unsupported or
unavailable history refuses. The foundation supplied no record; a V1-governed
activation PR must introduce it.

The selected exact base's ordinary protected-path rule is evaluated on
the actual combination. If it requires approval, independently demand
the current named owner's genuine protected-path label and active event,
not a previous green ordinary job. Other waiver namespaces require V1.
The receipt binds the exact rule/blob/path digest and ordinary event ID
as well as the historical activation proof. Native structurally rechecks
the record and rule; the hosted final and assisted operator independently
re-read authority. Observed revocation or changed inputs refuse.

The personal repository's required check identity is an App and context,
not exclusive proof that a hostile writer cannot create a homonymous job.
The assisted operator must verify official workflow identity and immutable
bytes from authenticated live observations, and reject all unknown or
ambiguous receipts. We do not run PR candidate code in privileged
pull_request_target jobs. A universal automatic enforcement boundary
against arbitrary repository writers would require separate trusted
workflow/app authority; this implementation makes no such claim. The owner
authorized the strict rule, a separate V1-governed activation and a limited
pilot, not general rollout. The single operator
must still obtain explicit external authority for that exact request or
the precise conditional standing contract, recheck live state, and use
normal strict protected PR merge with expected head, then verify actual
tree/parents. The non-atomic interval above is an explicit limit, not an
exception to any observed revocation.

The strict rule change affects every PR targeting dev. Do not make it
silently: preserve existing required checks and no bypass, require PR
and strict=true, maintain deletion/non-fast-forward protection. Queue the
final integration slot with one operator, not a global freeze; another
writer advancing dev may still require a new carrier and current product
qualification, but no new scope seal when scope and judge premises match.

## Migration gate before activation

1. Qualify the complete migration under original V1, ordinary guard,
   full required native dual-judge proof and authentic V1 owner decision.
   Preserve old 12 mutation pins and all existing anchors. The V2 route
   remains OFF without both separately authorized strict rule change and
   historically V1-approved activation record. The migration itself merged
   as 3d183a3d24a39e7211a8cc9e9768c13cfc3c7989 after actual corrected
   fan-out run 52913433593 completed 13/13 and all 48 native triplets;
   this does not qualify live strict V2 admission.
2. The separate synthetic experiment established strict server stale-base
   refusal and fast-forward carrier admission for its tiny check. Qualify
   the actual trusted base-owned V2/required App15368 workflow and strict
   production protection (no bypass), with explicit owner approval after
   the V1 migration is qualified and merged.
   No preflight-only or head-only CAS. Actual current Rivet guards do
   not support merge_group; this adapter explicitly refuses it.
3. Before authorizing the activation record through a separate V1 PR,
   bind the owner-ratified bounded assisted cutoff, exact live strict
   ruleset digest and immutable PR identity. Prove every observable
   removal/relabel or revocation before dispatch refuses (including
   after an earlier green check), and exercise the server-enforced
   current integration boundary without bypass. The owner explicitly
   accepted the non-atomic label-only interval from the last observation
   through server processing; it is not a transactional revocation
   claim. The record documents this cutoff policy; real requests still
   need external owner authority. If any stronger guarantee is needed,
   HOLD and use a separately trusted service rather than pretending
   this implementation can supply it.
4. Before enabling any product reuse, independently certify complete
   per-group dependency/toolchain/runner/fixture/authority closure,
   compare genuine hosted receipt provenance, actual digest/virtual/host
   and all required controls; unknown or changed input forces that
   proof. This implementation deliberately has no such cache.
5. Adversarial qualification on two concurrent independent PRs and a
   conflicting PR, actual base/head changes during qualification,
   revoked authority, policy/lock/prompt changes and Genesis conflicts.
   Capture actual production behavior when such changes occur; do not infer
   concurrent qualification from a quiet run. Until historical activation is
   verified, only V1 admits changes. Beyond the authorized pilot, remain on V1.

A temporary final-integration window remains the only safe way to finish
a V1-bound change whose base keeps moving. Do not use V2 preview to merge
that historical PR or to mark any actual status as successful.
