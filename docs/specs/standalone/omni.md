# Omni standalone release preparation

**Published on 2026-12-04.** The [0.1.0 release record](../../../native/omni/docs/evidence/releases/0.1.0/current.md)
supersedes earlier candidate status for that version. K4 remains inconclusive and is advisory
only for the nine published 0.1.0 tarballs. All other evidence requirements remain in force.

## Historical qualification checkpoints

**r23 Rust PID K4 FAIL.** The [original run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615) on `27685c8ac3e9cc22296782bc61f603cfb3f410e3`
recorded 492.515 µs against the 467.452 µs limit. This result blocked that revision.

Status: **r22 Linux qualification PASS** at `eaef44988c90092278da85c0a33ea86c9eb4946c`, candidate `0.1.0`, in
[run 47162167799][Q4]. The [qualification report][Q2] identifies source suites and installed SDK for all four
Linux targets, plus full QA and original K4 on x64 glibc. r19 PASS, r20 Rust PID K4 FAIL, r21 rustfmt FAIL
with K4 NOT_RUN and the earlier `dae64039` [release evidence][R2] retain their original scopes.

At that point W14/W21 and eight-target qualification were partial. [PR #1843][Q3] records final head,
canonical integration and exact mirror verification.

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
| Source lives in Orchestra `native/omni`; `gustavomhss/hugr-fabric` is its read-only mirror | [mirror workflow][O3] | SOURCE_VERIFIED |
| Mirror `main` at `f5c8a8fbace3937e06d35236ba0cd36acf54e859` and the source subtree share tree `45807f26ee19e7b3e61dcc5053fb4b3c3b1af89b` | [mirror commit][O4], [source subtree][O5] | SOURCE_VERIFIED at inspection; recheck for the candidate |
| `pending.txt` contains comments and no pending contract entries | [pending list][O6] | SOURCE_VERIFIED; does not itself prove a green run |
| Guarantees distinguish four-target Linux source contracts and installed SDK evidence while retaining historical OS rows | [current GUARANTEES](../../../native/omni/GUARANTEES.md), [qualification report][Q2] | PASS at `eaef4498` for the recorded Linux scope; non-Linux remains open |
| README installs the published 0.1.0 with npm, Bun or Deno | [README](../../../native/omni/README.md), [release record](../../../native/omni/docs/evidence/releases/0.1.0/current.md) | Nine registry hashes match the lock |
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

Windows H2's source correction does not establish native Windows H2/H5/H8 behavior. Other native WP-H
requirements and all four non-Linux packages remain open. W14/W21, nine qualified release tarballs, npm
publisher authority and publication remain partial or unverified. The documentation/evidence head requires
its own applicable checks; [PR #1843][Q3] records canonical integration and the exact mirror comparison.
An older mirror identity or pre-merge preview does not establish that post-merge proof.

### Native evidence still required

| Requirement | Remaining evidence |
| --- | --- |
| W14 and native matrix | Exact release tarballs and clean Node, Bun and Deno installs on darwin-x64, darwin-arm64, win32-x64-msvc and win32-arm64-msvc. The complete matrix has 22 applicable target/runtime combinations, including the ten already qualified on Linux. |
| WP-H | Native host/runtime hardening on macOS and Windows. Windows H2 needs native lookup behavior, H5 needs the packaged PE imports, and H8 needs native environment-variable case folding. Linux cross-checks record source coverage. |
| Workload and KPI matrix | Native applicable K1–K7 and Windows K8 parity, including original Rust/Node K4 on the release artifacts and complete QA workloads. |
| W21 prerequisites | Historical Q2/K10 already has owner sign-off. Record REL-02/K11 design-partner evidence for at least two languages, confirm the native gates, and verify the npm account and the per-name trusted publisher. |

The [historical package matrix](https://github.com/gustavomhss/hugr-orchestra/actions/runs/37799127882)
qualified native installation on its October source. The
[recent selective Stop proof](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47018188627)
covers its own filtered scenario. The changed shared codec and package inputs require candidate-specific
receipts for the four remaining targets.

## Finite worklist

The qualification rows retain their original scope. OMN-06 and OMN-07 also record the published release.

| ID | Work and acceptance | State |
| --- | --- | --- |
| OMN-01 | Reconcile canonical path, eight-package inventory, release version/registry ownership, WP-H status and named maintainer. Preserve mirror ownership and local licenses. Resolve the specific stale documentation above. | PARTIAL: canonical path, eight-package inventory, candidate 0.1.0 and Linux WP-H results reconciled; npm authority and full native WP-H remain open |
| OMN-02 | Build an evidence matrix from existing receipts: exact source SHA, artifact hash/version, OS/CPU/libc, runtime and tested promises. Keep unavailable receipts and planned rows open; retain the K4 question explicitly. | PARTIAL: four-target Linux contracts/SDK and x64 glibc full QA/K4 qualified at `eaef4498`; exact receipts retained; non-Linux matrix remains open |
| OMN-03 | Build and pack the Linux candidate in Linux GitHub Actions with the existing scripts. Retain main/native tarballs, executable modes, hashes and file manifests. Keep Cargo, binding, optional packages and plugin versions consistent if a version change is needed. | PASS for all four permitted Linux variants at `eaef4498`; exact main plus four native artifacts and original receipts identified in the [qualification report][Q2] |
| OMN-04 | Install the identified pair in an external Linux consumer with no Orchestra checkout. Exercise a finite command, output, typed spawn failure, timeout, streaming/tree stop and the documented PTY case. Run the existing applicable contract/release checks; retain logs and artifact identity. Execute the new guide's examples against the same source or packed entry. | PASS for four-target applicable source suites and installed SDK: 50 common cases, eight Node Worker controls and eight literal Node guide executions; full workloads are scoped to x64 glibc |
| OMN-05 | Complete the current release support matrix using applicable existing receipts or later authorized jobs. Musl, macOS and Windows claims need their own artifacts and evidence. Record Node/Bun/Deno support separately; Deno has no musl build in the existing matrix. The owner authorized the four native macOS/Windows runners on 2026-12-03. | PARTIAL: four Linux contract/K9/SDK variants qualified; four non-Linux targets and remaining applicable native requirements remain open |
| OMN-06 | Reconcile README, package descriptions, installation instructions and guarantees with the qualified artifact. Resolve the declared K4/WP-H requirements and prove the mirror matches the canonical candidate source. Freeze the release receipt and exact tarball list. | PARTIAL: bounded Linux evidence reconciled; support documentation and applicable WP-H and platform evidence still require reconciliation. Tag tree equality verified for 0.1.0 |
| OMN-07 | Present the concrete version, package names, tarballs and CI receipts for the existing owner publication step. After approval, publish platform packages before the main package and use the canonical Orchestra tag route. This step is not executed by preparing or merging this document. | 0.1.0 published and tagged. Tag CI incomplete. Preserve post-release follow-up. |

OMN-01 and OMN-02 precede a frozen candidate. OMN-03/OMN-04 qualify the permitted Linux work; OMN-05 closes the
remaining current-contract evidence; OMN-06 produces the reviewable release candidate. OMN-07 is the separate
publication action. A candidate is complete at OMN-06; a published release is complete only after OMN-07.

The service's finite SERVICE work package has a narrower acceptance boundary than OMN-01 through OMN-07.
The subsequent SESSION package adds automatic Bash onboarding and a separately evidenced ownership boundary;
it does not close the broader release matrix or authorize registry publication.
SDK, SERVICE and SESSION receipts do not supply the product K4 measurement. The measurements in
[the qualification report][Q2] belong to their original candidates.
The fast gate's client/echo-supervisor roundtrip is a transport regression. Full native-platform WP-H and
release requirements remain separate from the Linux results.

Read instructions scoped to `native/omni` before implementation. This campaign qualifies the declared Linux
candidate scope, preserves version 0.1.0 and all eight native optionals, and does not authorize registry
publication, release tags or a multi-OS workflow dispatch.

## Small public demonstration

The observer demonstration is:

1. Install the published 0.1.0 package and run `omni install` once.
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
