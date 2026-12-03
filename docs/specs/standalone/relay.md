# HuGR Relay standalone preparation

Status: **preparation specification; release qualification NOT_RUN**. Source baseline: `fc8ae331eb481432f70208beb061bcbb63d1776c` (2026-12-02).

`EVIDENCED` means the cited source or test was inspected at this baseline. It does not mean that test ran or that an external installation passed. `NOT_RUN` means the qualification receipt does not exist for this campaign. This document prepares the release work; it publishes no repository, package or release. Lean remains in the owner's existing preparation stream.

## Product boundary

Relay adds declared acceptance checks, bounded attempts and an inspectable record to an existing agent workflow. The first distribution comprises the Python LangGraph adapter, its integrity CLI, and a separately identified shell gate/audit bundle. The Orchestra TypeScript engine remains an internal consumer and compatibility reference during this wave; a public npm SDK is outside this release.

The standalone contract covers declared checks and recorded outcomes. It does not establish independent execution, semantic truth, rollback, immutable artifacts, complete billing or an unforgeable trace. Each run of the shell gate advances an ordered checklist; this release does not turn that driver into a general DAG scheduler.

| Surface | Current implementation | Distribution decision |
| --- | --- | --- |
| LangGraph gates | `modules/relay/lib/orchestra_relay`: `gated(builder, gates, dev=False)` | Preserve package/import name `orchestra-relay` / `orchestra_relay` during qualification; product name HuGR Relay. No registry-name reservation or rename is claimed. |
| Python integrity CLI | Same package: `python -m orchestra_relay verify` and `demo tamper`; console entry `relay` | Ship with the wheel. Its `verify` checks chain integrity; exit 0 alone does not prove successful completion or accepted checklist controls. |
| Generic shell gate | `bin/relay-gate` and `lib/relay-gate.sh` | Qualify an explicitly enumerated Linux source bundle with `check`/`eval`, documented exit codes and declared prerequisites. |
| Recorded-checklist audit | `bin/relay verify --sprint ... --json` | Include in the shell bundle. Keep its acceptance audit distinct from the Python integrity CLI; document the `relay` executable-name collision and use explicit paths in examples. |
| TypeScript engine | `modules/relay/src`, `@orchestra/relay` | Remains canonical for Orchestra runtime integration. Preserve parity fixtures; do not ship Core, Server, Maestro or all of `@orchestra/schema` to support the Python wheel. |
| Other retained Python tools | Audit, policy/profile, daemon, research and benchmark tools listed in W7 disposition | Remain maintained source with their named owners. Exclusion from this bundle does not retire them or label them dead migration debt. |

The Orchestra repository is the source of truth until a reviewed extraction names a replacement source and immutable import revision. A generated standalone export must carry its source SHA and file manifest; it must not create a second manually maintained implementation. The W7 disposition is authoritative for retained tools and retired authoring launchers [R3].

## Baseline evidence and dependency closure

| Evidence | Baseline observation | Status |
| --- | --- | --- |
| Python manifest and README [R1], [R2] | Version `0.1.0`; Python `>=3.11`; build backend `setuptools>=69`; declared runtime dependency `langgraph>=1.2,<2`; README offers Git/subdirectory installation and says PyPI publication is pending. Registry state was not independently checked. | EVIDENCED |
| Python implementation [R4], [R5] | Uses Python standard library, LangGraph and a direct `langchain_core.runnables` import supplied transitively today. Qualification must declare that direct dependency at a tested compatible range or remove the direct import. Checks use the platform shell through `subprocess.run`, with a 600-second timeout; this is not the Orchestra sandbox. | EVIDENCED |
| Shell gate and shared core [R6], [R7] | Bash, `jq`, `shasum`, standard shell utilities; `openssl` for keyed ledgers, Git for diff controls, Python 3 and the judge script for judge controls. Enumerate the complete invoked-file closure in REL-03; these scripts are not included by the current wheel manifest. | EVIDENCED |
| TS manifest and workspace [R8], [R9] | `@orchestra/relay` is private `0.0.0`, with `@orchestra/schema: workspace:*` and Effect `4.0.0-beta.83` via catalog. Effect also has a workspace patch; an eventual npm package cannot silently depend on it. | EVIDENCED |
| TS contracts and process port [R10], [R11] | `RelayArm` pulls project/session/message/event identities, authoring and Atlas knowledge. `GateShell` is an injected execution/Git port. Preserve only plan/control/ledger data needed by public adapters; keep host identities and authority in the Orchestra adapter. | EVIDENCED |
| Runtime portability source [R12] | Node smoke source bundles TS for Node and compares ledger/store/check/hook behavior with Bun; source requires Node >=22.16. This is test implementation, not a run receipt for this release. | EVIDENCED |
| External package install, built wheel, isolated shell bundle, new compatibility run | No installation or test was executed during preparation. | NOT_RUN |

## Finite worklist

All runtime qualification runs on **Linux/Azure GitHub Actions**. Do not dispatch Windows or macOS jobs. Claims for those platforms require applicable existing evidence or separately authorized work. Scope the tests to the candidate artifacts; do not rerun unrelated Orchestra suites.

| ID | Deliverable and acceptance | Status |
| --- | --- | --- |
| REL-01 | Freeze this source baseline, surface matrix and exclusions. Record package identity and the separate semantics of both `verify` commands. | EVIDENCED |
| REL-02 | In a fresh external Linux directory/venv, install from the pinned Git subdirectory, then build and install the resulting wheel in a second clean venv. Run the bundled quickstart and `python -m orchestra_relay verify` without the monorepo on `PYTHONPATH`; save versions, artifact hash, commands and exit codes. Missing install prerequisites are named failures. | NOT_RUN |
| REL-03 | Produce a finite distribution manifest for the wheel and shell bundle: files, licenses/notices, direct dependencies, invoked helpers and supported controls. Include only required public plan/event/ledger contracts and fixtures; no `workspace:`/`catalog:` requirements, Core imports or generated runtime data in shipped artifacts. Freeze the resolved Linux dependency set and record the source of any copied verifier. | NOT_RUN |
| REL-04 | Qualify LangGraph routing and attempts using existing gates/routing/cache tests [R13]. Assert failure-then-pass, terminal escalation, exactly 1 and 3 total attempts for those configured limits, and rejection of invalid limits before graph or project-file mutation. Cover sync/async config/runtime forwarding, `Command`/`Send`, joins, parent commands and shared-cache bypass. Repair only demonstrated failures. | NOT_RUN |
| REL-05 | Qualify approvals before protected effects: reject means zero protected-node calls; retries reuse one recorded approval. Add one real two-process durable-checkpointer example: process A requests approval and exits, process B resumes the same thread. Record the exact checkpoint adapter/version. If durable resume cannot be supported, document and test explicit refusal instead; do not claim process-restart recovery from `dev=True`'s in-memory saver. | NOT_RUN |
| REL-06 | Qualify integrity and acceptance separately [R14], [R15]: intact/modified/malformed/duplicate-key ledgers, terminal failure, valid truncated prefix, changed/added/removed controls and invalid sprint. Assert that Python chain-integrity exit 0 is never reported as checklist acceptance. Preserve golden bytes and the declared SHA/HMAC and tail-truncation limits. | NOT_RUN |
| REL-07 | Install the enumerated shell bundle outside the repository and exercise `check`/`eval`: fail, advance, complete, escalate, busy lock, regression and append failure. Validate both exit code and JSON. Require audit exit 0 plus `oracle_recheck.status == "ok"` when comparing the declared plan [R16]. State unsupported lifecycle fields explicitly. | NOT_RUN |
| REL-08 | Record the three demos below from installed artifacts; reconcile README/CLI help with observed behavior. Freeze artifact hashes, source SHA, compatibility range and Linux receipts; obtain cold review of that exact candidate. A reviewable release candidate ends this preparation wave; registry upload, public release and new-repository publication remain separate actions. | NOT_RUN |

Dependencies: REL-01 -> REL-02/REL-03; REL-03 -> REL-04/REL-05/REL-06/REL-07; all qualification receipts -> REL-08. A failed case stays attached to its ID; it does not create an unbounded new campaign.

## Demo and acceptance contracts

| Demo | Observable sequence | Evidence required |
| --- | --- | --- |
| Gate a small existing graph | Deterministic check fails once; node retries; check passes; downstream node runs only after the passing check. | Installed package hash, code, calls, exit codes and ledger. No provider key or Orchestra service required. |
| Approval survives a process boundary | First process requests approval and exits; second process uses the documented persistent checkpointer to approve/reject the same thread. | Checkpoint adapter/version, both process transcripts, exactly one decision and zero protected effects after rejection; otherwise documented tested refusal. |
| Inspect and alter evidence | Verify the original ledger; change one byte in a copy; detect the change. Separately show that an intact escalated/prefix trace is not successful acceptance. | Original/copy hashes, integrity result, terminal outcome, and shell acceptance-audit result where applicable. |

Examples use temporary projects and synthetic data. `judge` in the Python adapter remains advisory in this version; approvals are self-reported; checks run with the caller's privileges; ledger integrity does not attest to an independent checker. A writer controlling the plain-chain directory can recompute the chain. Tail truncation requires an external head anchor to exclude. None of these limits is removed by packaging [R2], [R14].

## Source references

All links are pinned to the preparation baseline, not moving `dev`.

[R1]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/lib/orchestra_relay/pyproject.toml
[R2]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/lib/orchestra_relay/README.md
[R3]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/docs/python-runtime-disposition.md
[R4]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/lib/orchestra_relay/__init__.py
[R5]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/lib/orchestra_relay/_routing.py
[R6]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/bin/relay-gate
[R7]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/lib/relay-gate.sh
[R8]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/package.json
[R9]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/package.json
[R10]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/packages/schema/src/relay-arm.ts
[R11]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/src/gate/shell.ts
[R12]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/test/node.test.ts
[R13]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/tests/test_relay_routing_compatibility.py
[R14]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/lib/orchestra_relay/verify_ledger.py
[R15]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/tests/test_audit_runtime.py
[R16]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/relay/docs/sdk.md
