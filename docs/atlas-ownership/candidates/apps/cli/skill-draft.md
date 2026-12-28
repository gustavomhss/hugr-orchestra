# CLI operation and recovery

Scope: apps/cli at dev 0bd38d75de14573af074d1fa05457e7341f1c5ea. Use this runbook when reviewing Genesis refresh, daemon observation or native-build admission. Other CLI command families are outside the evidenced contract. This is a human review candidate, not an installed skill.

## Unit orientation and applicable relations

**Role:** `apps/cli` is the command-line entry surface. A review must keep the CLI command contract, a calling host's recovery policy, packaging helpers, and Atlas publication decisions separate.

| Work area | Start the review here | Decision boundary |
|---|---|---|
| Command specification and routing | Command definitions, framework runtime and CLI entry | Do not infer that a command is callable from a declaration alone. Confirm route association and handler registration separately. |
| Reading sessions | Session-list command definition and owning handler | Recheck default/limit and pagination in the exact handler before documenting any advertised behavior. |
| Runtime service | Status handler and daemon service | Keep observation, launch, readiness and external recovery as distinct events. |
| Genesis maintenance | Refresh command handler | Keep preparation, reads and active publication separate; return the exact observed receipt class. |
| Native builds | Target declaration, build entry and companion preflight | Check argument admission and per-target staging. Preserve the boundary between CLI caller ordering and shared helper guarantees. |

**Relations to review, not ratified:** Desktop is an external service caller; do not import Desktop-specific no-start recovery as a CLI-wide guarantee. Shared build scripting supplies target/companion validation; do not assume the helper controls install order. Atlas receives or governs candidate state through its own boundary; a CLI preparation receipt is never proof of ownership, active publication or delivery to Maestro.

**Pitfalls:** pairing a declaration with the wrong handler; counting advisory text as a governing fact; interpreting stderr or an existing file alone as proof that a stage ran; assuming a failed valid build rolled back earlier cleanup; repeating an operation that mutates state to confirm its outcome.

**Open evidence:** the orientation rows for command/routing/session are navigation aids rather than new behavior claims. Recheck exact handler evidence before issuing guidance beyond the refresh/status/build contracts documented below. A complete inventory-wide proof and live execution are separate from the documentation review.

**Owner and tier:** unratified. Do not assign either from a path, documentary review, or ability to run a command.

## Operation

- For Genesis refresh, use the CLI refresh handler as the entry point and distinguish it from a read-only status check. Do not infer permission to run it merely from the documentary review.
- When reviewing a daemon issue, distinguish a status observation from launching a process. The status handler and detached spawn implementation are separate sources; a detached launch is not proof that a daemon is healthy.
- For a native build, validate the requested target first. The CLI build entry rejects repeated or unknown target arguments before output cleanup. With valid arguments, the CLI caller resolves Omni prerequisites before optional dependency installation. It resolves Tree-sitter bindings after that optional install block and before the per-target build loop. This ordering belongs to the CLI build caller, not to every consumer of either helper.

## Recovery and escalation

- On a missing or incompatible daemon observation, capture the exact status and state scope; do not reinterpret it as a successful launch or claim automated recovery. Stop and ask for review if the recovery decision would restart or replace a process.
- On invalid target or companion refusal, capture the stage and error; do not bypass guards or infer output was produced. Treat dependency installation and artifact creation as separate events.
- The Desktop-specific recovery path is outside this unit. No claim is made that CLI recovery never starts a process.

## Evidence and limits

- Genesis refresh, detached daemon spawn and build target guards have prior documentary records with current sources re-bound by blob. The targeted recheck anchored exact inputs; scope-specific review is still required where candidate text joins multiple records.
- No default Maestro consumption, publication, owner, tier or governing authority has been proven.
- Minimum evidence to close recovery: one isolated positive status observation and one wrong-state or missing-daemon negative, proving no launch from that observation; capture CLI argv and effects. Minimum evidence to close build rejection: invalid or repeated target control with no cleanup/artifact write, plus a missing Omni input control that stops before optional install and per-target build, and an unsupported Tree-sitter binding control that stops before per-target build. Do not require that a valid-argument failure preserved cleanup or dependencies: those may already have run. No test executed here.

## Procedure and decision record

1. Pin the checkout and identify the action before doing anything: refresh can write a new prepared candidate/receipt; it is not status or active-state publication, a status read observes daemon state, and a build prepares artifacts. If the intended action or authorized target is unclear, stop before mutation.
2. For refresh, verify the requested project and checkout. Review the handler, record the requested action and result, and never use the result as a daemon-health signal.
3. For observation, record the state scope and exact returned status. If status does not identify the expected daemon, record “not confirmed”; do not retry by starting or replacing a process under this runbook.
4. For build, identify the intended target and then classify refusal by phase: argument validation, Omni selection/admission, optional install, Tree-sitter resolution, or per-target compilation. Preserve the exact first diagnostic and do not relax the failed check. Only the observed stage determines which side effects can be ruled out.
5. Record source revision, action, observed output, expected invariant, and next owner action. Git-source evidence may establish static behavior; an execution claim needs a separate event or test receipt.

Status: complete documentary runbook for its evidenced scope; not full-unit ratification or live proof. Publication HOLD.

## Existing tests and missing receipts

Read-only check at exact dev. Build source, CLI build-runtime tests, script preflight tests and distribution workflow all match the pinned Git blobs. Actions queries for push, pull_request, workflow_dispatch and merge_group at this exact SHA returned only push worklist/freshness/cache runs; no distribution test receipt was found. Existing test source is not a pass.

| Gate | Existing regression design | Remaining observation |
|---|---|---|
| Invalid/repeated target | CLI build-runtime test 80–96 checks nonzero exit, target diagnostic and a preserved dist sentinel; script preflight test 7–21 checks precedence over invalid version input. | Exact-SHA execution receipt, and if zero writes are claimed, full output-tree digest before/after instead of a single sentinel. |
| Missing Omni before install/build | CLI build-runtime test 402–413 removes the handed addon, checks expected refusal and a preserved stale file. It uses skip-install. | Run the smallest isolated fixture with install enabled and a recording stub: record rejection and assert zero install / target-build events. Do not assert rollback of earlier cleanup. |
| Missing or incompatible Tree-sitter | CLI build-runtime test 390–399 expects named rejection and no foreign target binary; 414–426 checks wrong libc and stale sentinel preservation. These use skip-install. | Record Tree-sitter refusal and zero target-build events; do not infer whether install ran or cleanup was undone. |
| Valid target stage order | Static control flow and successful-build paths exist; no exact-SHA order receipt was identified. | In one disposable fixture, record ordered events: Omni resolution, optional install, Tree-sitter resolution, target build. Repeat once with skip-install and assert omission of only the install event. |

Fixture baseline: one known Linux target, fixed bytes, temporary output tree, no network or live store. Record argv, a bounded event sequence, exit class, and output-tree digest. No fixture was executed for this review.
