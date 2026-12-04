# Omni standalone release preparation

Current candidate `0.1.0` at `4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29` passed its six-job Linux
qualification, all 22 applicable installed SDK/runtime combinations and the four native macOS/Windows
source contract and hardening jobs. Both Windows architectures passed every original K4 metric and retained
their receipts before a duplicate final upload failed. Both original Windows workload suites and negative
controls passed on `57f94b8` with their own signed packages. The earlier native macOS K4 PID failures and
the final integrated evidence remain open. [Candidate matrix][Q5] · [Windows x64 QA][Q7] · [Windows ARM64 QA][Q8] · [PR #1843][Q3]

Historical r23 recorded a Rust PID K4 failure of 492.515 µs against 467.452 µs on
`27685c8ac3e9cc22296782bc61f603cfb3f410e3`. [Original r23 run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615)

Status: **r22 Linux qualification PASS** at `eaef44988c90092278da85c0a33ea86c9eb4946c`, candidate `0.1.0`, in
[run 47162167799][Q4]. The [qualification report][Q2] identifies source suites and installed SDK for all four
Linux targets, plus full QA and original K4 on x64 glibc. r19 PASS, r20 Rust PID K4 FAIL, r21 rustfmt FAIL
with K4 NOT_RUN and the earlier `dae64039` [release evidence][R2] retain their original scopes.

The W14 installed SDK matrix is green. Full workload qualification, W21, npm publisher authority and
the owner publication step remain open. [PR #1843][Q3] tracks the draft, canonical integration and the
subsequent mirror verification.

Earlier baseline: standalone service and automatic Linux Bash sessions implemented; installed observer and
Node K9 passed, and all 14 installed session scenarios plus native regression passed at
`1a0139b2e87d38dec9f808deb6aa1ea4f3f38510`. The initial source inspection was Orchestra
`fc8ae331eb481432f70208beb061bcbb63d1776c` on 2026-12-02.

The new [Linux service receipt](../../../native/omni/docs/evidence/service-2026-12-02/README.md) records source
`654b7da4206fd9fbb5e1ef6bd11defec353ec0f3`, exact artifact hashes, file manifests and the real systemd proof.
It supplements the original baseline inspection; it does not requalify the entire distribution matrix.
The [automatic-session receipt](../../../native/omni/docs/evidence/session-2026-12-02/README.md) separately
identifies the Linux ownership proof and installed-session qualification status.

## Product and entry point

Omni supplies process ownership for programs that run other programs. Its Node binding exposes `run()` for a
finite command and `spawn()` for streaming output, terminals and long-lived work. A handle owns a supervised
tree and exposes `stop()`. The approved standalone direction adds a local service activated once with `omni install`,
which discovers the current user's processes regardless of launcher or agent. No Orchestra service, model account
or graphical application is required.

Use [the standalone guide](../../guides/omni-standalone.md) and the
[native service guide](../../../native/omni/docs/guide/service.md) for the entry points and coverage.
The SDK and its private supervisor keep their existing guarantees. After `omni sessions enable --shell bash`,
new supported interactive Bash terminals enter a systemd user service before user startup commands run.
Ordinary descendants inherit the cgroup without agent cooperation. The daemon labels verified members
`managed` and external processes `observed`; it does not infer ownership from ancestry or collect stdio.
Existing processes and launches outside the enabled Bash boundary retain observed-only coverage.

This supersedes the initial SDK-only preparation scope. The service adds daemon discovery, private IPC, Linux
identity-safe individual signalling, reversible systemd/launchd installation and a CLI. It does not add Python
bindings, a crates.io promise, a universal exec interceptor, or a security sandbox. macOS service support is
experimental; Windows service activation is unavailable. Linux CI cannot qualify either platform.

The implementation plan and technical decisions live in
[ADR-0006](../../../native/omni/docs/adr/0006-standalone-service.md),
[ADR-0007](../../../native/omni/docs/adr/0007-managed-session.md) and the SERVICE/SESSION cards in the native PLAN.
The session root is Bash, not each child agent. Root exit or crash cleans its remaining cgroup members;
observer exit does not. This first ownership boundary requires Linux cgroup v2 and systemd >=254 and is not
a machine-wide exec interceptor. Terminal disconnect is distinct from root death, and deliberate same-user
cgroup escape or recreation is outside the containment guarantee.

## Existing implementation and distribution

| Observation | Evidence | Status |
| --- | --- | --- |
| Main npm package is `hugr-omni`, version `0.1.0`, CommonJS with TypeScript declarations; Node `>=22` | [Node manifest][O1] | SOURCE_VERIFIED |
| Main manifest pins eight native optional packages to the same version | [Node manifest][O1], [packaging guide][O2] | SOURCE_VERIFIED |
| Source lives in Orchestra `native/omni`; `gustavomhss/hugr-omni` is its existing read-only mirror | [mirror workflow][O3] | SOURCE_VERIFIED |
| Mirror `main` at `f5c8a8fbace3937e06d35236ba0cd36acf54e859` and the source subtree share tree `45807f26ee19e7b3e61dcc5053fb4b3c3b1af89b` | [mirror commit][O4], [source subtree][O5] | SOURCE_VERIFIED at inspection; recheck for the candidate |
| `pending.txt` contains comments and no pending contract entries | [pending list][O6] | SOURCE_VERIFIED; does not itself prove a green run |
| Guarantees distinguish four-target Linux source contracts and installed SDK evidence while retaining historical OS rows | [current GUARANTEES](../../../native/omni/GUARANTEES.md), [qualification report][Q2] | PASS at `eaef4498` for the recorded Linux scope; non-Linux remains open |
| README labels the TypeScript distribution pre-release and not yet published | [README][O8], [release report][R2] | Public registry observation is retained separately; npm publisher is NOT_VERIFIED |
| Existing packaging/build/verify scripts produce the main package and four Linux native packages | [packaging guide][O2], [r22 run][Q4], [qualification report][Q2] | Build, pack, K9 and installed SDK PASS at `eaef4498` for four Linux variants; full release open |

### Artifact inventory

All artifacts for a release must use one version. `0.1.0` is the inspected source version, not a reservation or
an authorization to overwrite any registry version. Check registry ownership and version availability before
selecting the release version.

| Package | Target |
| --- | --- |
| `hugr-omni` | JavaScript SDK, declarations and `omni` CLI; native packages remain separate |
| `hugr-omni-linux-x64-gnu` | Linux x64, glibc |
| `hugr-omni-linux-arm64-gnu` | Linux arm64, glibc |
| `hugr-omni-linux-x64-musl` | Linux x64, musl |
| `hugr-omni-linux-arm64-musl` | Linux arm64, musl |
| `hugr-omni-darwin-arm64` | macOS arm64 |
| `hugr-omni-darwin-x64` | macOS x64 |
| `hugr-omni-win32-x64-msvc` | Windows x64 |
| `hugr-omni-win32-arm64-msvc` | Windows arm64 |

Do not publish the main package alone. Its current optional-dependency contract lists all eight packages.
A Linux-only release would require an explicit, reviewed distribution-contract change; it is not a shortcut
that this preparation authorizes.

## Concrete reconciliation items

The current release skill, mirror reference, packaging guide, HANDOFF and W14/W21 cards use `native/omni`,
eight platform packages and TypeScript-first v0.1. Historical five-target receipts and ADRs remain history.
The [release runbook](../../../native/omni/RELEASING.md) and [current qualification report][Q2] identify
source `eaef44988c90092278da85c0a33ea86c9eb4946c` and the six successful jobs of run `47162167799`.

Applicable source suites passed on all four Linux targets. The three additional lanes contain 38 suites
and 491 contract-scenario executions; x64 glibc retains its own canonical release-gate results.
Node 22/24 and Bun have their applicable suites; Deno passed on glibc and remains N/A on musl. Rust tests
link the recorded core build. The three additional lanes use staged release binaries for JavaScript source
runners; the x64 glibc source gate retains its own build identities.

Clean installed K9/SDK proofs passed for ten consumers: 50 common cases, eight Node Worker controls and eight
literal Node guide executions. Installed Node 22 evidence remains distinct from Node 24 source-suite coverage.
The report preserves exact tarball, runtime and binary identities and the independent cleanup observations.

Full QA-A..E/K6 passed in Rust and TypeScript on Linux x64 glibc: 20 invocations, 1,302 Omni tasks, 1,292 stdlib
tasks and two 1,000-task soaks. There were no Omni defects; all five interactive programs passed in both
languages. The separate negative control detected exactly ten injected Omni orphans without an unrelated
failure. The independent audit matched 79 source inputs, 48 outputs and before/after identities.

Original product K4 passed both Rust/Node metrics with 1,000 samples after 30 warmups, preserving the
1.25× OR +0.3 ms limits for time to PID and observed exit. The GNU/musl signal controls passed as well.
Earlier failures and diagnostic-only measurements retain their verdicts; no waiver was granted.
Full workloads and K4 qualify only their recorded Linux x64 glibc artifacts.

The earlier `dae64039` [release report][R2] and [SDK manifest][R3] retain their 24 original receipts, five
Linux-candidate tarball hashes and ten consumers. The historical 14-session receipt keeps source
`1a0139b2e87d38dec9f808deb6aa1ea4f3f38510`; the current SDK/release lane does not rerun it.

### Native evidence at the current candidate

| Requirement | Evidence |
| --- | --- |
| W14 and native matrix | All nine `0.1.0` tarballs are identified. Clean Node, Bun and Deno installed checks passed across the supported glibc, Darwin and Windows targets. Node and Bun passed on both musl targets. [Candidate matrix][Q5] |
| WP-H | The native source contract and hardening workflow passed on both macOS and both Windows architectures. Candidate build proofs cover Windows PE validation, and contract scenarios cover native command lookup and environment case. [Candidate matrix][Q5] |
| Workloads and KPIs | Linux x64 glibc full QA and original K4 passed. Both Windows original K4 lanes passed on `4d5b8b0`. The full and negative QA passed for Windows x64 and ARM64 on `57f94b8`. The Windows QA receipts leave K8 pending separate exact-package K4 evidence. The original macOS time-to-PID failures remain open. [Candidate evidence][Q6] · [Windows x64 QA][Q7] · [Windows ARM64 QA][Q8] |
| W21 prerequisites | Historical Q2/K10 has owner sign-off. REL-02/K11 design-partner evidence across at least two languages, full native gate results, npm publisher authority and per-name trusted publisher verification remain open. |

A post-merge mirror proof requires the canonical merge commit, the matching root tree and the corresponding
mirror workflow run. [PR #1843][Q3] remains draft.

## Finite worklist

| ID | Work and acceptance | State |
| --- | --- | --- |
| OMN-01 | Reconcile canonical path, eight-package inventory, release version/registry ownership, WP-H status and named maintainer. Preserve mirror ownership and local licenses. Resolve the specific stale documentation above. | PARTIAL: canonical path, eight-package inventory, candidate 0.1.0 and native source hardening reconciled; npm authority remains open |
| OMN-02 | Build an evidence matrix from existing receipts: exact source SHA, artifact hash/version, OS/CPU/libc, runtime and tested promises. Keep unavailable receipts and planned rows open; retain the K4 question explicitly. | PARTIAL: tarballs, source suites, K9, original measured failures and later controls reconciled at their recorded sources; full native workload matrix remains open |
| OMN-03 | Build and pack the Linux candidate in Linux GitHub Actions with the existing scripts. Retain main/native tarballs, executable modes, hashes and file manifests. Keep Cargo, binding, optional packages and plugin versions consistent if a version change is needed. | PASS for all four Linux variants at `4d5b8b0`; exact main plus four native artifacts and receipts identified in the [candidate matrix][Q5] |
| OMN-04 | Install the identified pair in an external Linux consumer with no Orchestra checkout. Exercise a finite command, output, typed spawn failure, timeout, streaming/tree stop and the documented PTY case. Run the existing applicable contract/release checks; retain logs and artifact identity. Execute the new guide's examples against the same source or packed entry. | PASS for four-target applicable source suites and installed SDK: 50 common cases, eight Node Worker controls and eight literal Node guide executions; full workloads are scoped to x64 glibc |
| OMN-05 | Complete the current release support matrix using applicable existing receipts or later authorized jobs. Musl, macOS and Windows claims need their own artifacts and evidence. Record Node/Bun/Deno support separately; Deno has no musl build in the existing matrix. The owner authorized the four native macOS/Windows runners on 2026-12-03. | PARTIAL: 22 applicable K9 combinations, four macOS/Windows source lanes and both Windows workload suites passed on their recorded inputs. macOS K4 and final package evidence remain open. |
| OMN-06 | Reconcile README, package descriptions, installation instructions and guarantees with the qualified artifact. Resolve the declared K4/WP-H requirements and prove the mirror matches the canonical candidate source. Freeze the release receipt and exact tarball list. | PARTIAL: exact tarball inventory reconciled; full native KPIs, post-merge mirror identity and publication prerequisites remain open |
| OMN-07 | Present the concrete version, package names, tarballs and CI receipts for the existing owner publication step. After approval, publish platform packages before the main package and use the canonical Orchestra tag route. This step is not executed by preparing or merging this document. | NOT_RUN: no registry upload or release tag |

OMN-01 and OMN-02 precede a frozen candidate. OMN-03/OMN-04 qualify the permitted Linux work; OMN-05 closes the
remaining current-contract evidence; OMN-06 produces the reviewable release candidate. OMN-07 is the separate
publication action. A candidate is complete at OMN-06; a published release is complete only after OMN-07.

The service's finite SERVICE work package has a narrower acceptance boundary than OMN-01 through OMN-07.
The subsequent SESSION package adds automatic Bash onboarding and a separately evidenced ownership boundary;
it does not close the broader release matrix or authorize registry publication.
SDK, SERVICE and SESSION receipts do not supply the product K4 measurement. Its current result belongs to
the independent receipt in [the qualification report][Q2]; the earlier dae64039 result remains historical.
The fast gate's client/echo-supervisor roundtrip is a transport regression. Full native-platform WP-H and
release requirements remain separate from the Linux results.

Read instructions scoped to `native/omni` before implementation. This campaign qualifies the declared Linux
candidate scope, preserves version 0.1.0 and all eight native optionals, and does not authorize registry
publication, release tags or a multi-OS workflow dispatch.

## Small public demonstration

The observer demonstration is:

1. Install the identified candidate package and run `omni install` once.
2. Start a process normally from an unrelated terminal, without an Omni prefix or SDK import.
3. Run `omni ps` and see its `observed` status and native identity; inspect `omni doctor` coverage.
4. Uninstall the observer and confirm the independent process remains running.

The automatic-session demonstration is separate:

1. Enable Bash sessions once with `omni sessions enable --shell bash` and open a new supported terminal.
2. Run ordinary commands or an unchanged agent; inspect `omni sessions list` and the managed rows in `omni ps`.
3. Exit the session's Bash root and confirm its remaining descendants disappear while a process started outside stays alive.
4. Disable onboarding with `omni sessions disable`; current sessions continue and new terminals no longer create sessions automatically. Processes launched inside a current session still inherit its membership.

The separate SDK demonstration shows a useful managed lifecycle:

1. Install the declared candidate artifacts, or use the explicitly labeled source-build route before registry availability.
2. Call `run("git", ["status", "--short"])` and inspect success, exit reason and captured output.
3. Start a small long-lived process with `spawn()`, observe readiness, and call `stop()` in `finally`.
4. Show one process-tree cleanup case with source and receipts for the platform being demonstrated.

Keep the SDK and automatic-session contracts separate. The SDK's Unix session/escape limits remain in its
existing guarantees [O7]. The Linux session cgroup contains ordinary `setsid`, double-fork and reparented
descendants; it is not security isolation against deliberate migration or delegation to an independent daemon.
Neither path promises ownership of every process already on a user's computer.

## Sources

[O1]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/native/omni/bindings/node/package.json
[O2]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/native/omni/bindings/node/npm/README.md
[O3]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/.github/workflows/omni-mirror.yml
[O4]: https://github.com/gustavomhss/hugr-omni/commit/f5c8a8fbace3937e06d35236ba0cd36acf54e859
[O5]: https://github.com/gustavomhss/hugr-orchestra/tree/fc8ae331eb481432f70208beb061bcbb63d1776c/native/omni
[O6]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/native/omni/conformance/pending.txt
[O7]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/native/omni/GUARANTEES.md
[O8]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/native/omni/README.md
[O9]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/native/omni/.github/workflows/release.yml
[O10]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/native/omni/skills/omni-release/SKILL.md
[O11]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/native/omni/HANDOFF.md
[R1]: https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325812
[R2]: ../../../native/omni/docs/evidence/release-2026-12-03/README.md
[R3]: ../../../native/omni/docs/evidence/release-2026-12-03/qualified/dae64039/sdk/manifest.json
[Q1]: https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144708713
[Q2]: ../../../native/omni/docs/evidence/qualification-2026-12-03/README.md
[Q3]: https://github.com/gustavomhss/hugr-orchestra/pull/1843
[Q4]: https://github.com/gustavomhss/hugr-orchestra/actions/runs/47162167799
[Q5]: ../../../native/omni/docs/evidence/qualification-2026-12-03/runs/4d5b8b/package-matrix.md
[Q6]: ../../../native/omni/docs/evidence/qualification-2026-12-03/runs/4d5b8b/README.md
[Q7]: ../../../native/omni/docs/evidence/qualification-2026-12-03/runs/57f94b8/windows-x64-qa.md
[Q8]: ../../../native/omni/docs/evidence/qualification-2026-12-03/runs/57f94b8/windows-arm64-qa.md
