# Omni standalone release preparation

Status: Linux source gate, product K4 and all four installed SDK/package variants **PASS** at
`dae640394db3a2b23fecaa3878b0d30c79687e2f`, candidate `0.1.0`, in [run 47049325812][R1].
The [release report][R2] and [original SDK receipts][R3] define the tested scope. Full W14/W21 and the
unchanged eight-native-package release remain **PARTIAL**; non-Linux qualification, npm publisher authority
and the owner publication step are open.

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
| Guarantees retain historical OS rows and distinguish the current x64 glibc source suite from four-target installed SDK coverage | [current GUARANTEES](../../../native/omni/GUARANTEES.md), [SDK receipts][R3] | Linux scope qualified at `dae64039`; other native targets remain open |
| README labels the TypeScript distribution pre-release and not yet published | [README][O8], [release report][R2] | Public registry observation is retained separately; npm publisher is NOT_VERIFIED |
| Existing packaging/build/verify scripts produce the candidate's main package and four Linux native packages | [packaging guide][O2], [Linux release run][R1], [SDK receipts][R3] | Build, pack, K9 and installed SDK PASS for four Linux variants; full release remains open |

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

The current release skill, mirror reference, packaging guide, HANDOFF and W14/W21 cards now use `native/omni`,
eight platform packages and TypeScript-first v0.1. Historical five-target receipts and ADRs remain history.
The [release runbook](../../../native/omni/RELEASING.md) and [qualification report][R2] identify the qualified
Linux source `dae640394db3a2b23fecaa3878b0d30c79687e2f`. The [SDK manifest][R3] links 24 original build/K9/SDK
receipts, official artifact digests, five candidate tarball hashes and runtime identities. Node 22 and Bun
passed on all four variants; Deno passed on glibc and remains N/A on musl. Each of ten installed consumers
passed five common cases. Each Node consumer also passed two Worker controls and two verbatim guide blocks.

The complete source contract suite ran on x64 glibc with Node 22, Bun, Node 24 and Deno. Its Node 24 result is
separate from the installed Node 22 receipts; the other Linux variants have the five installed SDK cases,
not a newly qualified full contract suite. Windows H2's implicit-module-directory correction is implemented
in the source. Linux compilation/simulated controls do not qualify native Windows behavior; applicable
H2/H5/H8, other native WP-H requirements and the four non-Linux packages remain open.

Product K4 passed on the shipped x64 glibc artifacts for Rust and Node: 1000 measured samples after 30 warmups,
with both time to PID and observed exit satisfying at most 1.25 times the standard library OR at most
0.3 ms additional latency. Earlier failures and instrumented diagnostics retain their own verdicts in the
[release report][R2]. No waiver was granted. W14/W21 remain partial until their complete native-platform, KPI
and publication prerequisites are resolved. Integration and exact mirror comparison for this Linux preparation
are recorded in PR #1840; OMN-06 retains the final mirror identity for the full release. A public registry 404
does not establish npm authority or reserve the names.

## Finite worklist

| ID | Work and acceptance | State |
| --- | --- | --- |
| OMN-01 | Reconcile canonical path, eight-package inventory, release version/registry ownership, WP-H status and named maintainer. Preserve mirror ownership and local licenses. Resolve the specific stale documentation above. | PARTIAL: canonical path, eight-package inventory, candidate 0.1.0 and Linux WP-H results reconciled; npm authority and full native WP-H remain open |
| OMN-02 | Build an evidence matrix from existing receipts: exact source SHA, artifact hash/version, OS/CPU/libc, runtime and tested promises. Keep unavailable receipts and planned rows open; retain the K4 question explicitly. | PARTIAL: four Linux artifacts/runtimes and product K4 qualified at dae64039; non-Linux matrix remains open |
| OMN-03 | Build and pack the Linux candidate in Linux GitHub Actions with the existing scripts. Retain main/native tarballs, executable modes, hashes and file manifests. Keep Cargo, binding, optional packages and plugin versions consistent if a version change is needed. | PASS for all four Linux variants at dae64039; main plus four native tarballs and original receipts identified in the [SDK manifest][R3] |
| OMN-04 | Install the identified pair in an external Linux consumer with no Orchestra checkout. Exercise a finite command, output, typed spawn failure, timeout, streaming/tree stop and the documented PTY case. Run the existing applicable contract/release checks; retain logs and artifact identity. Execute the new guide's examples against the same source or packed entry. | PASS for the declared Linux installed SDK scope: 50 common cases, eight Node Worker controls and eight literal Node guide executions; full source suite qualified only on x64 glibc |
| OMN-05 | Complete the current release support matrix using applicable existing receipts or later authorized jobs. Musl, macOS and Windows claims need their own artifacts and evidence. Record Node/Bun/Deno support separately; Deno has no musl build in the existing matrix. No new Windows/macOS jobs are authorized by this plan. | PARTIAL: four Linux K9/SDK variants qualified; full contract coverage on other Linux variants and four non-Linux targets remain open |
| OMN-06 | Reconcile README, package descriptions, installation instructions and guarantees with the qualified artifact. Resolve the declared K4/WP-H requirements and prove the mirror matches the canonical candidate source. Freeze the release receipt and exact tarball list. | PARTIAL: Linux K4 and SDK evidence reconciled, with integration/comparison recorded in PR #1840; full WP-H/KPI and eight-target requirements, final mirror identity for the full release and publication prerequisites remain open |
| OMN-07 | Present the concrete version, package names, tarballs and CI receipts for the existing owner publication step. After approval, publish platform packages before the main package and use the canonical Orchestra tag route. This step is not executed by preparing or merging this document. | NOT_RUN: no registry upload or release tag |

OMN-01 and OMN-02 precede a frozen candidate. OMN-03/OMN-04 qualify the permitted Linux work; OMN-05 closes the
remaining current-contract evidence; OMN-06 produces the reviewable release candidate. OMN-07 is the separate
publication action. A candidate is complete at OMN-06; a published release is complete only after OMN-07.

The service's finite SERVICE work package has a narrower acceptance boundary than OMN-01 through OMN-07.
The subsequent SESSION package adds automatic Bash onboarding and a separately evidenced ownership boundary;
it does not close the broader release matrix or authorize registry publication.
SDK, SERVICE and SESSION receipts do not supply the product K4 measurement. The separate real K4 receipt
at dae64039 supplies that Linux result; the fast gate's client/echo-supervisor roundtrip remains a transport
regression. WP-H's full native-platform and release requirements remain separate from the Linux results.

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
