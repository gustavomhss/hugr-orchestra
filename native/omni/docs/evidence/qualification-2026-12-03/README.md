# Linux contracts and full-workload qualification — 2026-12-03

The current draft candidate `4d5b8b0` passed six Linux qualification jobs, the original Windows K4 on both
architectures, all 22 applicable installed K9 SDK/runtime combinations and the four macOS/Windows source
contract and hardening jobs. Original macOS K4 failures remain recorded under `d2ba7be`. The
Windows ARM64 PowerShell control remains red with both backends. [Candidate receipts](runs/4d5b8b/README.md) ·
[Tarballs and runtime matrix](runs/4d5b8b/package-matrix.md) · [Original macOS K4](runs/d2ba7be/README.md#original-k4) ·
[Windows ARM64 PowerShell](runs/8fad11d/README.md)

[Measured checkout `2343d319`](runs/2343d319/README.md) passed original K4 on both macOS targets.
Both Windows targets failed Rust time to PID and passed the other three metrics. The Linux workflow on that checkout
passed four jobs and stopped its x64 release and full-QA lanes at rustfmt before K4 and workloads. The
[earlier Linux baseline `ef927b0`](runs/ef927b0/README.md) retains its six-job PASS. The
[follow-up controls](runs/ef927b0/native-recovery.md) preserve the separate native diagnoses.
The original measurements and the two owner decisions are recorded with their own source and scope.

Historical status: **r23 Rust PID K4 FAIL.** The [original run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615) on `27685c8ac3e9cc22296782bc61f603cfb3f410e3`
recorded 492.515 µs against the 467.452 µs limit. Merge and post-merge mirror verification remain blocked.

Status: **r22 PASS for the original Linux qualification run** at `eaef44988c90092278da85c0a33ea86c9eb4946c`.
Version `0.1.0` retains the main npm package and all eight native optional packages. The qualification round
started after [PR #1840](https://github.com/gustavomhss/hugr-orchestra/pull/1840), whose
[release evidence](../release-2026-12-03/README.md) retains its original source identities.

All six jobs passed in [run 47162167799](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47162167799). The
[r22 receipt and audit](#twelfth-run-original-linux-qualification-passed) record its exact scope.
[PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843) tracks final-head CI, integration and post-merge mirror verification.
The first eight failed runs, r19 PASS, r20 Rust PID K4 FAIL, and r21 rustfmt FAIL with K4 NOT_RUN retain their
original receipts and verdicts below.

## Finite acceptance boundary

The existing `omni-release-linux` workflow adds the following qualification to its Linux package lanes.
The table defines the acceptance boundary. All applicable rows completed and their original receipts were
checked for source `30b009ca` in run `47144708713`.

| Target | Required source suites against the staged distribution |
| --- | --- |
| Linux arm64 glibc | Rust core/contract/runner controls; Node 22 teeth/contract/idioms/hardening; Node 24 contract/idioms; Bun contract/idioms/hardening; Deno contract/idioms |
| Linux x64 musl | Same Rust, Node 22/24 and Bun coverage in native Alpine guests; Deno N/A |
| Linux arm64 musl | Same Rust, Node 22/24 and Bun coverage in native arm64 Alpine guests; Deno N/A |
| Linux x64 glibc | Existing release gate, plus full QA-A..E and K6 in Rust and TypeScript on a separate runner |

The new contract wrappers retain every executed scenario/case, reject pending or missing results, and bind the
source, shipped binaries, fixture and runtimes. Rust tests link the debug core; JavaScript source runners use
the release addon/supervisor. These are distinct from the workflow's clean installed-package SDK proofs.

Full workload qualification requires all 20 invocations: QA-A/D at three repetitions, QA-B at ten rounds,
QA-E at 600 commands per arm/language, all five applicable interactive Linux programs, and K6 at 1,000 measured
tasks after 50 warmups. The original judge and KPI thresholds apply. A separate quick negative control must
observe the injected orphan in each Omni QA-A..E invocation for both languages. Setup errors, crashes and
timeouts cannot satisfy that control. Original full and negative outputs are retained separately.

K4 remains in its existing independent release job, with its original two metrics and thresholds. Linux full
QA does not establish K8 Windows parity or qualify workloads on the other CPU/libc variants. The internal
measurement budgets remain 30 minutes for full and six minutes for quick; external bounds cover setup failures.

## Publication and completion

This round requires applicable Linux CI, retained original evidence, independent review without P0/P1 blockers,
canonical merge and exact mirror verification. The source-pinned runtime results, run/job IDs, artifact identities,
original receipts and earlier failures are retained below. A later documentation/evidence head must pass its own
applicable checks before merge; it does not change the source identity of these receipts. The final head, canonical
merge and exact mirror comparison are recorded in [PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843)
and [campaign #1828](https://github.com/gustavomhss/hugr-orchestra/issues/1828).

The [publisher procedure](../../release-publisher.md) identifies the future standalone publishing route.
Publisher authority/configuration remain **NOT_VERIFIED**. Native macOS/Windows, full cross-platform WP-H,
W14/W21, nine qualified tarballs, registry publication and release tags remain separate requirements.
The signed historical Q2 acceptance is not a measurement of this candidate and is not reopened by this round.

## First attempt and concrete corrections

Source `32895b6ea4884316d8d775bd92c951f7c7d2a0e8` ran once in
[run 47104680562](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47104680562). Its overall verdict
is **FAIL**. The [attempt record](attempts/32895b6/attempt.json) contains job IDs, archive digests and outcomes;
the [retention manifest](attempts/32895b6/retained-files.json) maps the original failed receipts and logs to
their byte-preserving copies. Raw `.log` files gain a `.txt` suffix for archival, without content changes.

| Job | Observed result | Diagnosis and correction |
| --- | --- | --- |
| Full QA preparation | 21 harness Rust tests passed, five failed; full/negative workloads NOT_RUN | The tests require `target/debug/omni-fixture`; only the release fixture had been built. Build the existing debug fixture before those unchanged tests. |
| x64 and arm64 musl contracts | Each: 153 core tests passed, four failed, one isolated helper ignored; later suites/SDK NOT_RUN | The external `kill` rejected `-s SIGNAL -- TARGET`. Provision Bash's signal operation through the documented private command in the Rust guest, with identity and signal-0 preflight. |
| arm64 glibc contracts and installed SDK | PASS | Full new runtime/suite matrix completed for this source. It does not make the failing overall candidate qualified. |
| x64 glibc release gate and installed SDK | PASS | Existing source gate, K4 and installed SDK completed for this source. |

Both preparation corrections received independent static review without P0/P1 blockers and are committed in
`24dfdefa91f34fe6889528223e737f17adfad9c0`. They change no product code, test assertions, scenarios, internal
budgets or KPI thresholds. The first attempt remains a failure; a new source run must provide the missing proof.

## Second run: contracts pass, two measured blockers

Source `24dfdefa91f34fe6889528223e737f17adfad9c0`, tree `b2ed61c09f983c48d38048d18b717e1a39363ed4`,
Omni tree `177d4ebf4295717c2c002594fd5794c76cb62e77` ran once in
[run 47106137112](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106137112). Overall **FAIL**.
The [run record](runs/24dfdefa/run.json) preserves the jobs and their actual verdicts.
The [retention manifest](runs/24dfdefa/retained-files.json) binds all six official archives and maps each
retained receipt/output to its original bytes. `.log` and archived probe `.cjs` files gain `.txt` without changing
content; runner logs use the archival `runner-output` directory. Binaries, tarballs and the compressed syscall trace remain in the identified Actions archives;
their retained metadata does not claim permanent archival of those bytes.

| Lane | Result and audited scope |
| --- | --- |
| ARM64 glibc, x64 musl, ARM64 musl | PASS: 13 runtime receipts and three aggregates; 38 suites, including 491 contract-scenario executions. Rust core: 157 passed plus one helper intentionally ignored in each target; its parent control passed. |
| Installed SDK in those three lanes | PASS: seven installed consumers, 35 shared cases, six Node Worker cases, six literal guide blocks and seven independent cleanup checks. |
| x64 glibc release | Source gate completed; K4 Rust FAIL in both metrics. Node K4 PASS. Packing and installed SDK were not reached in this lane. |
| Full workload QA and real negative control | Both phases completed their 20 invocations. Each failed only on `QA-C/pwsh`, in Rust and TS. The negative phase detected all ten injected orphans but cannot qualify while an unrelated task fails. |
| Public registry observation | Nine names returned public 404. Publisher authority/configuration remain NOT_VERIFIED. |

The three new contract lanes ran Rust 1.98.0, Node 22.23.5, Node 24.23.0 and Bun 1.4.5; ARM64 glibc also
ran Deno 2.9.6. Deno musl remains N/A. The audit matched all 368 source inputs, 138 raw suite-output hashes,
runtime/aggregate references, staged binaries and installed-package references. Temporary runtime/debug-test
executables and compatibility aliases have CI before/after identities, not independently archived executable bytes.

### K4: same bytes, different hosts, retained PASS and FAIL

The [r11 receipt](attempts/32895b6/k4/receipt.json) and [r12 receipt](runs/24dfdefa/k4/receipt.json)
record identical QA, fixture, supervisor, addon and Node hashes, as well as identical measured K4 inputs.
The source diff only provisioned the debug fixture and Alpine signal command. Each run used 30 warmups and
1,000 samples per arm. The original rule still applies independently to both metrics: at most 1.25 times
stdlib or at most 300 microseconds additional latency.

| Rust median, microseconds | r11: Intel Xeon 6975P-C / AWS kernel | r12: AMD EPYC 7763 / Azure kernel |
| --- | ---: | ---: |
| Omni until PID | 382.239 | 618.224 |
| stdlib until PID | 100.826 | 171.950 |
| Additional until PID | 281.413 — PASS | 446.274 — FAIL |
| Omni round trip | 765.361 | 1,176.250 |
| stdlib round trip | 482.470 | 801.331 |
| Additional round trip | 282.891 — PASS | 374.919 — FAIL |

The aggregate CPU snapshots do not show saturation or prove complete absence of external interference.
Neither result is discarded, and the FAIL is not waived as noise. Diagnostic traces (200 samples plus warmups,
not qualifying) show two process inventories per trivial child and an allocation of 64 KiB per channel read.
The bounded correction under review reuses that receive buffer; it preserves framing, descriptor ownership,
signals and containment. Its effect must be established by a new original K4 measurement, without a tracer.

### Full workloads: complete coverage, one functional failure

The [full report](runs/24dfdefa/full-qa/full/report.json) contains 12 QA-A tasks, ten QA-B rounds, five
QA-C programs, 24 QA-D tasks and 600 QA-E commands per applicable arm/language, plus 1,000 K6 tasks after
50 warmups. No runner was skipped or truncated. The full run took 494.472 seconds; the separate
[negative report](runs/24dfdefa/full-qa/negative/report.json) took 189.387 seconds. Both oracle controls passed.

Full Omni metrics: zero orphans, hangs, crashes and final leftovers; the K5 lost-byte counter is zero,
which does not establish correct output for the failing PowerShell task. K3 p95 additional stop time is
16 ms Rust / 18 ms TS. K6 host and supervisor descriptor deltas are zero; host RSS growth is 260 KiB
Rust / 2,440 KiB TS, and supervisor RSS growth is 8 KiB / 12 KiB respectively. Those results do not
override the PowerShell task failure.

In all four phase/language combinations, `pwsh` failed while waiting for the computed `QA42` result and
reported corrupted terminal characters. Bash, zsh, Node and Python interactive tasks passed. The investigation
compares direct OS PTY bytes with Omni PTY bytes, retaining shell/runtime identities and terminal requests.
Any syscall trace or terminal-response intervention is diagnostic only. The shell workload, assertions,
internal budgets and acceptance thresholds remain unchanged.

## Third run: repeatable terminal diagnosis; K4 not reached

Source `93e4c37fc05ca8456621738da76099919b83ebd5`, tree `7efd3ed98bd124d21ef17c3e973ae0a7b2fedc06`,
Omni tree `d0fdc1fb172de0582c5a7d49daef23bcc6a876c5` ran once in
[run 47113788879](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47113788879). Overall **FAIL**.
The [run record](runs/93e4c37/run.json) and [retention manifest](runs/93e4c37/retained-files.json) preserve
the source, jobs, original receipts and outputs, and the five official artifact identities.

The three ARM64 glibc / x64 musl / ARM64 musl contract lanes and their installed SDK consumers passed again:
13 runtime receipts, 38 suites, 491 contract-scenario executions, seven installed consumers, 35 shared cases,
six Node Worker cases and six literal guide blocks. All 369 source identities and 138 suite-output hashes matched.
The changed supervisor buffer was used in these lanes. Its new unit control and K4 are **NOT_RUN**: the x64
release gate stopped at rustfmt on one multiline assertion in `chan/receive_tests.rs`. The exact formatting
correction from CI is required before the next run; these passing contract lanes do not substitute for that control.

The original full and negative QA phases completed all 20 invocations again. Both still failed only on
`QA-C/pwsh`, in Rust and TS; the ten intended negative-control orphans were observed. Full Omni results retain
zero orphans, hangs, crashes, final leftovers and K5 lost-byte counter, without claiming correct output for the
failing shell. K3 p95 additional stop time was 13 ms Rust / 15 ms TS; K6 host and supervisor descriptor deltas
were zero, and host RSS growth was 224 KiB / 2,648 KiB. No workload, timeout or acceptance threshold was relaxed.

### Direct PTY comparison and cursor-response intervention

The separate [diagnostic receipt](runs/93e4c37/pty-diagnostic/receipt.json) records **`qualifying:false`**.
It compared the frozen PowerShell commands in 100×30 terminals, using direct OS PTY and staged Omni PTY.
Both used the same generated environment allowlist and a fresh empty HOME for each probe. This controlled
comparison is not a reproduction of the full inherited QA environment.

| Transport | No response to cursor query | Cursor-response intervention |
| --- | --- | --- |
| Direct OS PTY | Failed before computed `QA42`; 12 unanswered CSI 6 n requests | Completed say → long command → Ctrl-C → exit 0; six requests answered |
| Omni PTY | Failed before computed `QA42`; 12 unanswered CSI 6 n requests | Completed the same sequence; six requests answered |

Both successful probes produced the **same 3,210 output bytes**, SHA-256
`ebc6aa1308edd9073603fb11cadd6eb215cf35c669732f23cfb4ebfa642490c5`, and the same 118 input bytes.
Their cursor responses were `1;1`, `1;5`, `5;1`, `5;5`, `10;1`, `10;5`. The last query arrived after the exit
command had been written, so the harness must keep servicing terminal output while waiting for exit.
All four captures were complete, no output loss was reported, and all observed process roots exited during cleanup.

The actual process metadata identifies PowerShell 7.6.10, .NET 10.0.15 and PSReadLine 2.4.5. The raw trace
reconstruction found only the intended 29 input bytes in each failing shell, followed by cursor-read timeouts;
corrupted output was already present in the direct PTY capture. This supports a failure triggered by missing
terminal responses, rather than attributing those bytes to Omni's output decoder. The public
[.NET 10.0.15 source](https://github.com/dotnet/runtime/blob/v10.0.15/src/libraries/System.Console/src/System/ConsolePal.Unix.cs)
has a suspicious failed-cursor-read transfer, but the exact assembly commit was unavailable through the
public GitHub lookup. The comparison does not prove an exclusive internal runtime cause.

The authorized correction is a private, bounded cursor model in both QA drivers, selected by PTY transport.
It answers only when the cursor position is known, preserves the existing output markers and commands, and
services queries during expect, write and wait under the existing deadlines. It changes no product terminal,
API, protocol, workload or KPI. The next original full workload and negative control must qualify it.
The [independent static review](reviews/terminal-driver.json) accepted the nine QA source/control files for CI,
without P0/P1 blockers. Its 15 Rust and 21 JavaScript controls still require execution on the new candidate.
The [derived analysis](runs/93e4c37/pty-analysis.json) identifies the raw captures and limits. Input/output
binary captures are retained unchanged; the four syscall logs remain in the identified Actions artifact,
with their byte counts and SHA-256 hashes retained in the manifest.

## Fourth run: build succeeds, preparation gates stop measurement

Source `504b59493798e0a21a0db0dcf74e3949967a58d8`, tree `4cac9513eb9a03bd8d07d9f4b03c245e7466e36b`,
Omni tree `7676bb379653750a061d5d5d0742e55c169d1097` ran once in
[run 47122885534](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47122885534). Overall **FAIL**.
The [run record](runs/504b5949/run.json), [original-output manifest](runs/504b5949/retained-files.json) and
decoded job logs retain the failures and the five archive identities.

The release job stopped at the file-size guard: the eight raw `.bin` captures and four empty `.stderr` files
had unclassified data extensions. No source file exceeded 400 lines. The correction explicitly classifies
these two data formats; the 400-line limit, code extensions, line-count algorithm, unknown-extension failure
and existing guard controls remain unchanged. Independent review confirmed all 12 files are nonexecutable
evidence data with the retained hashes.

The full-QA job compiled the release QA host and fixture successfully, then stopped at `cargo fmt --check`.
Exactly the 21 formatting hunks from that CI log were applied to the five new Rust driver/control files,
without a local formatter or semantic change. The resulting files have 391, 288, 140, 160 and 242 lines.
The 15 Rust controls, 21 JS controls, full workload, negative control and diagnostic were **NOT_RUN** on r14;
its QA artifact contains only the compiled host and fixture. K4 and the new channel unit control were also
**NOT_RUN** because the release job stopped earlier.

The three contract/installed-SDK lanes passed for this source. The audit again confirmed 38 suites, 491 contract
scenarios and seven installed consumers; all nine staged binaries were identical to r13. Their receipts preserve that limited result;
they do not replace the missing x64 release and full-workload measurements. The public registry observation
again establishes no publishing authority. The [preparation review](reviews/preflight-corrections.json)
records the bounded corrections; the next candidate must pass the original gates.

## Fifth run: Rust K4 fails; QA test-target preparation fails

Source `fd3daddc1cefd18674fba88500eea1b75322db5c`, tree `62c8aecd0bed8925b4f6942b52de7f0fa09c600e`,
Omni tree `40d008804889db94fc1a18e09d263f2778d96e3d` ran once in
[run 47125009274](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47125009274). Overall **FAIL**.
The [run record](runs/fd3daddc/run.json) preserves all six artifact identities and job outcomes. The
[retention manifest](runs/fd3daddc/retained-files.json) maps 196 original archive entries and both failed-job
logs to their retained bytes. Twenty-one binary, tarball and compressed-trace entries remain in the
identified Actions archives, whose expiry dates are recorded; they are not claimed as permanently retained.

The three additional Linux contract and installed-SDK lanes passed: 38 suites, 491 contract-scenario executions,
seven installed consumers, 35 common cases, six Node Worker controls and six literal Node guide examples.
An independent audit matched the 369 source inputs, 138 raw suite-output references and all build/SDK identities.
The x64 release gate reached the original
K4 with 30 warmups and 1,000 samples per arm. Both Rust metrics failed; both Node metrics passed.

| Median, microseconds | Omni | stdlib | Original limit | Result |
| --- | ---: | ---: | ---: | --- |
| Rust until PID | 578.077 | 148.169 | 448.169 | FAIL |
| Rust round trip | 1,062.138 | 663.590 | 963.590 | FAIL |
| Node until PID | 1,184.835 | 1,397.299 | 1,746.624 | PASS |
| Node round trip | 1,694.610 | 1,852.401 | 2,315.501 | PASS |

The [K4 receipt](runs/fd3daddc/k4/receipt.json) and original raw records retain this failure. The separate
[diagnostic](runs/fd3daddc/k4/diagnostic/receipt.json) remains `qualifying:false`; its traced timings cannot
replace either failed metric. The reader pool and private channel buffer are present in this source, so the
older formatting-only explanation no longer describes the K4 blocker.

The [full-QA job](runs/fd3daddc/full-qa-job.txt) built the release QA host and fixture, then failed its Clippy
test-target check. A control constructed the public `#[non_exhaustive] Chunk` as a struct literal (E0639).
The private terminal state also enlarged `Proc::Omni` enough to trigger `large_enum_variant` under
`-D warnings`. No full workload or negative-orphan measurement ran on this source. The full-QA artifact
contains only the two compiled executables; there is no successful workload report to infer from it.

### Recovery corrections pending qualification

The [independent preparation review](reviews/resume-qa-preflight.json) accepts the three-file harness
correction for CI. Only the PTY terminal state is boxed, leaving the pipe/K4 path without a new allocation.
The output adapter converts public chunks into a private text/loss payload; controls exercise the same
pump without constructing a public extensible struct. No assertion, deadline, output-loss check or lint is
removed. Static review is not a compiler or runtime result.

The lead also authorized a bounded allocation correction after inspecting the r15 trace: reserve decoded
argument/environment vectors from already-validated counts, and transfer owned request bytes into the
supervisor's prepared C strings. This removes repeated growth and temporary copies; it adds no environment
cache and changes no wire message, public API, signals or containment scans. The mechanism must receive
independent review and the original untraced K4 gate. The [derived trace analysis](runs/fd3daddc/k4-allocation-analysis.json)
records the evidence and its limits; the [independent source review](reviews/resume-spawn-allocation.json)
accepts the five files and six private controls for CI without P0/P1 findings. Its measured benefit remains unknown.

## Sixth run: full workloads and negative control pass; release formatting stops K4

Source `7ac868d5776c4549370bf59c36fb153fd05125c6`, tree `3853225b27d7ebf406787c13371eaf4b07bd01bd`,
Omni tree `06811afbc6dc74bcb5c91c18ee14a455f953bb1c` ran once in
[run 47130821987](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47130821987). The workflow remains
**FAIL**, with its successful full-QA and contract lanes retained separately in the [run record](runs/7ac868d5/run.json).
The [manifest](runs/7ac868d5/retained-files.json) preserves 235 original archive entries, both job logs,
the five official archive digests and 20 archive-only binary/tarball identities.

The full-QA preparation passed build, formatting, Clippy all-targets, Rust/JavaScript harness controls and
receipt controls. The [original full receipt](runs/7ac868d5/full-qa/receipt.json) then completed both phases
with unchanged source/binary identities before and after. The full phase exited zero and its original judge
returned PASS: 20 invocations, 1,302 Omni tasks, 1,292 stdlib tasks and two 1,000-task soaks. Each language
completed 651 Omni tasks. Omni had zero failed/skipped tasks, orphans, hangs, output loss, crashes or incomplete
observations. The historical PowerShell failure is resolved in this execution: Bash, zsh, PowerShell,
Node REPL and Python REPL all passed in Rust and TypeScript. PowerShell took 5,097 ms and 807 ms respectively.

Full K3 p95 stop overhead beyond grace was 20 ms Rust / 16 ms TypeScript, under the existing 500 ms limit.
K6 descriptor deltas were zero for both host and supervisor; host RSS grew 240 KiB Rust / 2,616 KiB TypeScript.
The full phase took 579.220 seconds. These are Linux results for the identified source, not new evidence for
native macOS/Windows.

The negative phase exited one and its judge returned FAIL for exactly the intended ten injected orphans:
one in the first QA-A..E task of each language. The two surviving-tree K3 observations come from those same
injected QA-B/vite-0 orphans. There were no other Omni task failures, hangs, skips, lost bytes or incomplete
observations; the independent cleanup oracle completed. The wrapper accepted this negative control, which
took 175.541 seconds. The additional PowerShell diagnostic was correctly not run because full QA succeeded.

The three additional contract/installed-SDK lanes also passed. The separate x64 release lane stopped at
one rustfmt hunk in `unix/spawn.rs` before K4. Its [original log](runs/7ac868d5/release-job.txt) and
[independent correction review](reviews/resume-r16-format.json) identify the exact five-line iterator-chain
layout. Only that requested layout changed; the allocation correction, controls and benchmark remain identical.
Both Rust and Node K4 are **NOT_RUN on r16**. The next original release gate must supply those measurements
and the installed x64 glibc proof; passing full QA does not substitute for either.

## Seventh run: full QA passes again; only Rust time to PID exceeds K4

Source `f02d66896ac33437aa0c2eb58e259c975c14a0e4`, tree `8b0613c1ceb6b7d06abdf989d90c1ef395bf2579`,
Omni tree `60b3603d8fec0c9f8d0777e9417fd58c9a1ad55f` ran once in
[run 47134843235](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47134843235). Overall **FAIL**.
The [run record](runs/f02d6689/run.json) identifies the six official archives and every job result. The
[retention manifest](runs/f02d6689/retained-files.json) preserves 246 original archive entries, both decoded
job logs and three explicitly derived audits. Twenty-four binary, tarball and compressed-trace entries
remain in the identified Actions archives, with their original expiry dates and hashes.

The full workload and negative-control job passed again. The
[full-QA audit](runs/f02d6689/analysis/full-qa-audit.json) checked all 79 source inputs against the exact
commit, 48 retained outputs and unchanged source/binary/runtime identities before and after. Full mode
completed 20 invocations, 1,302 Omni tasks, 1,292 stdlib tasks and two 1,000-task soaks. Omni had zero
failed/skipped tasks, orphans, hangs, lost bytes, crashes, incomplete observations or final leftovers.
All five interactive programs passed in Rust and TypeScript; PowerShell took 4,637 ms and 638 ms.
K3 p95 overhead beyond grace was 20 ms Rust / 13 ms TypeScript. K6 host/supervisor descriptor deltas were
zero; host RSS grew 268 KiB / 2,728 KiB. Full mode took 451.991 seconds. The separate negative phase
completed in 143.592 seconds and failed for exactly the intended ten injected orphans, without another
Omni task failure. Its two surviving-tree K3 observations are those same injected QA-B orphans.

The three additional contract/installed-SDK lanes also passed. Their
[audit](runs/f02d6689/analysis/contract-sdk-audit.json) confirmed 38 suites, 491 contract-scenario executions,
seven installed consumers, 35 common SDK cases, six Node Worker controls and six literal Node guide blocks.
All 371 source inputs per variant, 138 unique retained logs and all staged/installed identities matched.
Deno musl remains explicitly N/A. These results do not establish installed x64 glibc behavior for this source.

### Original K4 result and bounded next correction

The release lane passed the 43 canonical stages preceding K4, including formatting, Clippy, tests and the
musl supervisor suite. It then ran the unchanged original benchmark with 30 warmups and 1,000 measured
samples per arm. The rule remains at most 1.25 times stdlib OR at most 300 microseconds additional latency,
independently for time to PID and round trip.

| Median, microseconds | Omni | stdlib | Original limit | Result |
| --- | ---: | ---: | ---: | --- |
| Rust until PID | 455.935 | 139.384 | 439.384 | FAIL by 16.551 |
| Rust round trip | 904.427 | 610.961 | 910.961 | PASS |
| Node until PID | 1,052.853 | 1,300.709 | 1,625.886 | PASS |
| Node round trip | 1,525.242 | 1,719.936 | 2,149.920 | PASS |

The [original receipt](runs/f02d6689/k4/receipt.json) and raw records preserve this result. K9 mutation
controls, packing, clean installed Node/Bun/Deno proofs and executed documentation occur after K4 in the
canonical script, so they were **NOT_RUN** in this lane. Neither full QA nor the other three installed-SDK
lanes substitute for them. No repeated run or host selection was used to obtain a different K4 result.

The separate trace remains `qualifying:false`. The [release audit](runs/f02d6689/analysis/release-audit.json)
verified its identity and compared it with r15: each has 230 Omni and 230 stdlib spawns. Supervisor `mmap`
calls fell from 3,082 to 1,411 and `munmap` from 3,077 to 1,405; the repeated 16 KiB mapping fell from 204
occurrences to one. The reader pool and receive buffer retain their expected behavior. Process-inventory
`getdents64` counts remain 1,840 in both traces. This proves less allocation work, not a precise latency
improvement across different CI hosts.

Every traced Omni child still makes 66 `rt_sigaction` calls, compared with six in stdlib. The lead has
authorized the next bounded correction in the QUALIFY card: reserve the pointer-list terminator up front,
and capture the supervisor's nondefault application-signal dispositions once per Linux supervisor after
signal setup. The selected reset set comes from the libc's own valid signal set; any query failure rejects
the entire snapshot. No supervisor disposition, child signal guarantee, empty child mask, session boundary,
PTY/isolated path or containment scan is relaxed. macOS keeps the existing full set. Independent source
review, hostile-inheritance controls and the original GNU/musl gates are required before a new original
K4 measurement can qualify this change. No performance PASS is claimed here.

The [independent source review](reviews/resume-spawn-signals.json) now accepts the five-file correction
for CI with no active P0/P1 findings. A private test initially expected the wrong reply variant for Observe;
it was corrected to require Processes with the matching request, tree and live root. The final controls
cover real inherited realtime ignores, an empty child mask, repeated children after an observation worker,
unchanged supervisor dispositions and separate supervisors under different inherited states. Compilation,
formatting, runtime controls and K4 remain pending the new original Actions execution. The separate
[r17 retention review](reviews/resume-r17-retention.json) verifies the preceding original results and their
byte-preserving archive mappings; it does not qualify this later implementation.

## Eighth run: workloads pass; a PID type mismatch prevents the new signal controls and K4

Source `fccaa83c516526669962e574e12685ad684574e6`, tree `8475ff26250466907465672280c70d5e620231bd`,
Omni tree `cd04dd243ffd74e6cbf03cad8596b48513b69e94` ran once in
[run 47140961132](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47140961132). Overall **FAIL**.
The [run record](runs/fccaa83c/run.json) identifies all five official archives and every job result. The
[retention manifest](runs/fccaa83c/retained-files.json) preserves 235 original archive entries, both decoded
job logs and three derived audits; 20 binary/tarball entries remain in the identified Actions archives.
There is no release-lane archive: that lane stopped before producing any of its expected artifact paths.

The release lane passed 19 canonical preparation stages, including formatting, then Clippy's test-target
compilation found E0308 in the new `unix_spawn_signals` control. `ProcEntry.pid` is `u32`, while the
existing helper's `Tree.pid` is `i32`; their direct equality did not compile. The
[original release log](runs/fccaa83c/release-job.txt) and [audit](runs/fccaa83c/analysis/release-audit.json)
retain this error. The new GNU/musl runtime controls, original Rust/Node K4, mutation controls and installed
x64 glibc SDK proofs are **NOT_RUN on r18**. This failure does not measure the new signal preparation's latency.

The bounded correction changes only that private test: convert the helper PID once with
`u32::try_from(held.pid).unwrap()` before matching the reply, then compare the two `u32` identities.
A negative helper value fails the test; no lossy cast, assertion or error branch is removed. The four
production files are unchanged. The [independent correction review](reviews/resume-r18-pid.json) checked
the complete test against the protocol/helper types and records that the earlier static review missed
this mismatch and did not substitute for compilation. The corrected test hash is
`17becaa5aac420b42a51619ed629deb55e90b9e2f5fa2a6e8ace1c06123b65bc`; runtime validation remains pending.

The other lanes ran to completion before this correction was submitted. The
[full-QA audit](runs/fccaa83c/analysis/full-qa-audit.json) confirms 20 invocations, 1,302 Omni tasks,
1,292 stdlib tasks and two 1,000-task soaks. Omni had zero failed/skipped tasks, orphans, hangs, lost bytes,
crashes, incomplete observations or final leftovers. The five terminals passed in both languages;
PowerShell took 7,090 ms Rust / 802 ms TypeScript. K3 p95 overhead beyond grace was 20 ms / 14 ms,
K6 host/supervisor descriptor deltas were zero, and host RSS grew 228 KiB / 2,712 KiB. Full mode took
573.633 seconds. The negative phase took 174.098 seconds and failed for exactly the ten intended injected
orphans, without another Omni defect. All 79 source inputs, 48 outputs and before/after identities matched.

The [contract/SDK audit](runs/fccaa83c/analysis/contract-sdk-audit.json) confirms all three additional lanes:
38 suites, 491 contract-scenario executions, seven installed consumers, 35 common cases, six Node Worker
controls and six literal Node guide blocks. It verified 373 source inputs per variant, 138 unique logs,
staged and installed binaries and runtime identities against the original commit. These passing results
exercise the new production source but do not qualify the signal controls that failed compilation in the
separate release gate, or replace its missing K4 and installed x64 glibc proof.


## Ninth run: original Linux qualification passes

Source `30b009cae572990ed495694f2a442b30eadec45e`, tree `6b74dbf82aaa095038bb9196f30a1f4da11f1af8`,
Omni tree `484eac05dd99036bcf30f7b26de493dc50624b94` ran once in
[run 47144708713](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144708713). All six jobs
completed successfully. The [run record](runs/30b009ca/run.json) preserves their exact identities and the
other applicable checks: guards, atlas-guard and omni-cli-smoke passed; the label-gated native omni workflow
was skipped. No native macOS/Windows execution is inferred from that skipped workflow.

The [retention manifest](runs/30b009ca/retained-files.json) maps 254 original archive entries to their
byte-preserving copies, along with both decoded job logs and three explicitly derived audits. All six
archive digests were verified. Twenty-six binary, tarball and compressed diagnostic entries remain in
the identified Actions archives, with byte counts, SHA-256 hashes and expiry dates; those bytes are not
claimed as permanently archived in Git. Duplicate copies of the same build proof share one retained path.

### Release gate, signals and original K4

The [release audit](runs/30b009ca/analysis/release-audit.json) checked 107 conditions and all 51 canonical
stages, including formatting, Clippy, source suites, static musl supervisor tests, artifact mutation
controls, packing, clean installed consumers and executable documentation. Both new signal controls
passed in GNU and musl, alongside the existing hostile-host/default-signal control. They verify inherited
realtime ignores, the empty child mask, repeated children after an observation worker, unchanged supervisor
dispositions and separate supervisor instances. The r18 compiler failure remains recorded separately.

The [original K4 receipt](runs/30b009ca/k4/receipt.json) retains 30 warmups, 1,000 measured samples per arm
and zero retries. Both metrics use the unchanged rule: at most 1.25 times stdlib OR at most 300 microseconds
additional latency. The eight measured source inputs match r17; no benchmark, sample count, workload,
internal timeout or KPI threshold was changed to obtain this result.

| Median, microseconds | Omni | stdlib | Original limit | Result |
| --- | ---: | ---: | ---: | --- |
| Rust until PID | 331.028 | 98.998 | 398.998 | PASS |
| Rust round trip | 718.797 | 477.937 | 777.937 | PASS |
| Node until PID | 772.647 | 1,099.913 | 1,399.913 | PASS |
| Node round trip | 1,182.483 | 1,444.186 | 1,805.2325 | PASS |

The existing post-measurement [diagnostic](runs/30b009ca/k4/diagnostic/receipt.json) remains
`qualifying:false`. Its 230 Omni children each made 12 `rt_sigaction` calls, compared with 66 in r17;
the 230 stdlib children still made six each. This confirms the reduction in repeated reset work.
Its traced timings do not qualify K4, and different CI hosts prevent an exact causal latency-speedup claim.

### Four installed Linux packages and additional source contracts

All four Linux CPU/libc variants passed their clean installed-package proofs: ten runtime/target consumers,
50 common SDK cases, eight Node Worker-policy controls and eight literal Node guide blocks, with independent
cleanup checks. The x64 glibc consumers use Node 22.23.5, Bun 1.4.5 and Deno 2.9.6. Deno runs on both glibc
variants and remains N/A on musl; Node 24 source-contract execution is not an installed Node 24 proof.

The [additional-lane audit](runs/30b009ca/analysis/contract-sdk-audit.json) checked 373 source inputs per
variant, 138 unique retained log files, 13 runtime identities and 16 receipts. ARM64 glibc, x64 musl and
ARM64 musl completed 38 suites and 491 contract-scenario executions, plus their seven installed consumers.
Rust source tests link the debug core; applicable source suites use the staged supervisor/addon. The x64
glibc source gate has its own build and must not be relabeled as an installed distribution test. Every
installed SDK proof separately binds staged, packed and installed binary identities and its exact tarballs.

The [x64 glibc build receipt](runs/30b009ca/build/linux-x64-gnu.json) identifies the shipped addon,
static musl supervisor and static musl service. GNU symbol checks record the addon floor GLIBC_2.17;
they do not establish a newly tested operating-system support floor. All 12 production binaries across
the four variants are byte-identical to r18, whose test-only PID mismatch prevented its release gate.
The main package is identical in all four lane archives; the package contract keeps eight native optional
dependencies, all at `0.1.0`. Four qualified Linux native packages do not qualify the other four targets.

The installed observer/service proof passed daemon and systemd phases. Independent processes survived,
existing data was preserved, and the user manager and linger state were restored. Four literal service
documentation receipts cover 11 commands, with successful cleanup, exact startup restoration and no
remaining service unit. The documentation runner also executed 16 TypeScript, one Rust and five shell
blocks; skills executed six TypeScript blocks. These results are recorded in the release audit and original
log. The separate 14-case installed-session harness was not enabled in this workflow; its historical
qualification remains tied to `1a0139b` in the [session report](../session-2026-12-02/README.md).

### Full workloads and real negative control

The [full-QA audit](runs/30b009ca/analysis/full-qa-audit.json) matched all 79 source inputs, 48 retained
outputs and source/binary/runtime identities before and after. The original full phase completed all
20 invocations in 500.217 seconds: 1,302 Omni tasks, 1,292 stdlib tasks and two 1,000-task soaks.
Omni recorded zero failed/skipped tasks, orphans, hangs, lost bytes, crashes, incomplete observations or
final leftovers. Bash, zsh, PowerShell, Node REPL and Python REPL passed in Rust and TypeScript;
PowerShell took 2,176 ms and 699 ms respectively.

| Full-workload metric | Rust | TypeScript | Existing gate |
| --- | ---: | ---: | --- |
| K3 p95 additional stop time beyond grace | 21 ms | 17 ms | At most 500 ms |
| K6 host descriptor delta | 0 | 0 | Original judge passed |
| K6 supervisor descriptor delta | 0 | 0 | Original judge passed |
| K6 host RSS growth | 220 KiB | 2,688 KiB | Original judge passed |

The separate negative phase completed all 20 invocations in 156.571 seconds. It exited one and its judge
returned FAIL for exactly the ten intended injected orphans: one in the first QA-A..E task of each language.
The two K3 surviving-tree observations are those same injected QA-B/vite-0 orphans. There was no other
Omni task failure, hang, skip, lost byte or incomplete observation; the independent cleanup oracle passed.
The wrapper correctly accepted that detection. The additional PowerShell diagnosis was not run after the
successful full workload. Full workload qualification is Linux x64 glibc only; these measurements do not
establish full-workload parity on ARM64, musl, native macOS or Windows.

### Delivery and remaining release boundary

Independent implementation and evidence reviews found no active P0/P1 blockers in this finite Linux scope.
All builds, runtime controls, formatting and product tests ran in GitHub Actions Linux. Local work was limited
to source edits, read-only Git inspection and deterministic receipt/archive analysis. Historical failures
remain failures, including the r17 Rust PID result; this later success does not rewrite their receipts.

The closing documentation/evidence commit changes no product, harness, benchmark or threshold. Its own
applicable checks must pass before canonical integration. [PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843)
and [issue #1828](https://github.com/gustavomhss/hugr-orchestra/issues/1828) record the final head, merge,
mirror workflow and the comparison of the mirror root tree with the canonical `native/omni` subtree.

The public registry observation still proves neither package ownership nor publishing configuration.
Publisher authority is **NOT_VERIFIED** and its workflow is **NOT_IMPLEMENTED**. The eight-native-target
release, native macOS/Windows evidence, complete WP-H/W14/W21, registry publication and release tags remain
separate. This increment does not close OMN-06 or promote Relay/Arsenal; the wider campaign stays open.


## Tenth run: unchanged binaries fail Rust PID K4 on the final documentation head

Source `d9df4447a6d07c7193a946df435b7216928590e0`, tree `639e4dd21d2c9c5ac0a9a7e8b99035beed58eee3`,
Omni tree `486a8123f7b95f39258c607f062d127a62409ec3` ran once in
[run 47150206972](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47150206972). Overall **FAIL**.
This head added only seven documentation changes and the r19 evidence/review. All 12 staged production
binaries across the four Linux variants remain byte-identical to r19. The r19 PASS is not discarded,
but it cannot override the later original failure or authorize integration of this head.

The [run record](runs/d9df4447/run.json), [retention manifest](runs/d9df4447/retained-files.json) and
[release audit](runs/d9df4447/analysis/release-audit.json) preserve the six archive identities, original
receipts, raw outputs and decoded logs: 246 original archive mappings, two logs and four derived analyses.
Twenty-four binary/tarball/compressed-trace entries retain their archive hashes and expiry dates rather
than a claim of permanent binary retention. Guards, atlas-guard and omni-cli-smoke passed; omni was skipped
under the existing label gate. Five jobs in the release workflow passed; the x64 glibc release job failed.

### Original K4: one metric fails, the others retain their actual margins

The [original receipt](runs/d9df4447/k4/receipt.json) uses the same benchmark inputs, QA/fixture binaries,
staged supervisor/addon and Node runtime as r19. It keeps 1,000 measured samples per arm, 30 warmups and
zero retries. Its host is AMD EPYC 7763 with kernel `7.0.0-1020-azure`. Aggregate load/CPU records do not
establish a complete explanation of scheduling or performance differences, and no host is selected or rejected.

| Median, microseconds | Omni | stdlib | Original limit | Result |
| --- | ---: | ---: | ---: | --- |
| Rust until PID | 505.642 | 170.969 | 470.969 | FAIL by 34.673 |
| Rust round trip | 1,089.017 | 791.435 | 1,091.435 | PASS by 2.418 |
| Node until PID | 999.936 | 1,400.520 | 1,750.650 | PASS |
| Node round trip | 1,613.838 | 1,957.217 | 2,446.52125 | PASS |

The new signal controls and preceding source gates passed. The later mutation, pack, installed x64 glibc
SDK and executed-documentation stages were **NOT_RUN** after the K4 failure. The earlier installed receipts
keep source `30b009ca`; they are not relabeled as executions on this head.

The [trace comparison](runs/d9df4447/analysis/trace-comparison.json) is diagnostic only. It confirms 230
Omni and 230 stdlib fixtures per trace, with 12 signal-action calls per Omni child and six per stdlib child
in both r19 and r20. The supervisor made 1,358 mmap / 1,352 munmap calls in r20, compared with 1,363 / 1,357
in r19. After warmup, most spawns have four or five supervisor mappings between request receipt and clone;
one six-mapping sample is not a universal cost. These traced timings do not qualify latency or identify a
particular userspace allocator callsite by themselves.

### Independent successful scopes

The [three-variant audit](runs/d9df4447/analysis/contract-sdk-audit.json) confirms 373 source inputs per
variant, 138 unique logs, 38 suites, 491 contract-scenario executions and seven installed consumers.
Their 35 common SDK cases, six Node Worker controls and six literal Node guide blocks passed; Deno musl
remains N/A. Their nine staged binaries match r19.

The [full-QA audit](runs/d9df4447/analysis/full-qa-audit.json) checked 79 source inputs, 48 outputs,
all before/after identities and the three staged x64 glibc binaries, which also match r19. Full mode
completed all 20 invocations in 449.709 seconds: 1,302 Omni tasks, 1,292 stdlib tasks and two 1,000-task
soaks. Omni had zero failed/skipped tasks, orphans, hangs, lost bytes, crashes, incomplete observations or
final leftovers. All five interactive programs passed in Rust and TypeScript; PowerShell took 9,258 ms
and 632 ms. K3 p95 beyond grace was 17 ms / 20 ms; host RSS growth was 244 KiB / 2,980 KiB and both host
and supervisor descriptor deltas were zero.

The separate negative phase completed in 143.034 seconds and failed for exactly ten injected orphans,
with no unrelated Omni defect. Its two K3 surviving-tree observations are those same injected QA-B orphans.
The wrapper and independent cleanup oracle passed. This full-workload PASS does not settle K4.

### Bounded next correction

The lead authorized a private encoder correction in QUALIFY after identifying repeated buffer growth and
a full-frame copy on the synchronous request/Spawned path. Construct the unchanged four-byte prefix and
body in one buffer, reserve a bounded initial capacity, and transfer the buffer when the destination is
empty. A nonempty destination still receives an append; every error must leave its original bytes untouched.
The Spawn capacity hint uses saturating length arithmetic and is not validation. `MAX_FRAME` continues to
bound the body, excluding the prefix; decoder, API signatures and wire bytes remain unchanged.

Independent literal-byte, append, error-atomicity and exact-boundary controls precede a new original Linux
measurement. No scan, signal rule, reader scheduling, deadline, sample count, benchmark or acceptance threshold
changes. The expected mechanism is fewer allocations/copies; its sufficiency for K4 is not established.
No rerun, waiver, merge or direct mirror write is used to bypass this failure.

## Eleventh run: frame encoder candidate stopped at formatting

Head `ebf67632c99c3ff8280c5ddafd603f0065138230`, root tree
`56fb06f6837778af172495621d094fafcadc3efe`, Omni tree
`9f1cee7747b6af99b9628dcf1bb460835f803756` ran in
[original r21 / 47155910657](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47155910657).
The [run record](runs/ebf67632/run.json) and [retention manifest](runs/ebf67632/retained-files.json)
preserve 235 original archive mappings (235 distinct files), two decoded job logs, five derived audit/metadata files,
two original failure-support files and 20 archive-only entries. All five official ZIP digests were verified. Archive-only binary/tarball entries
retain their original hashes, Actions identities and expiry dates; those bytes are not claimed as permanent
Git archival.

### Release failure and exact scope

The [release audit](runs/ebf67632/analysis/release-audit.json) reconciles the original decoded job log and
the unchanged canonical ordering. The release passed its first three stages and stopped at stage four of
51, `rustfmt`. The only emitted hunk changes the layout of the multiline literal passed to `hex` in
`codec/frame_tests.rs`'s append golden. The string's bytes and expected frames remain identical.

The 47 later stages were NOT_RUN in this release job: Clippy, workspace unit controls, existing signal
controls, staged release build, original Rust/Node K4, x64 glibc pack/installed SDK and executed documentation
were not reached. The five new codec unit controls executed zero times here. The workflow uploaded no
release-lane artifact because none of its configured output paths existed. The separately compiled full-QA
binaries and three additional package lanes have their own receipts; they do not change this verdict.

This is a formatting failure, not a new performance measurement. The r20 Rust PID K4 failure and the r19
PASS remain attached to their original sources. No speedup or current K4 PASS is inferred.

### Completed independent lanes

The [three-variant audit](runs/ebf67632/analysis/contract-sdk-audit.json) checked 374 source inputs per
variant, 16 receipts, 13 runtime identities and 138 unique logs. All 38 suites passed; their summaries report 1,206 suite cases. The contract runners separately record
491 scenario executions. These counts use different levels: each Rust contract summary counts one wrapper,
while its receipt lists 37 scenarios. Seven installed consumers passed 35 common SDK cases, six Node Worker controls and
six literal Node guide blocks; Deno musl remains N/A. These additional contract lanes do not execute the
five new `omni-proto` unit tests. Their supervisor/addon binaries changed from r20, while their three service
binaries remain byte-identical; neither observation qualifies latency.

The [full-QA audit](runs/ebf67632/analysis/full-qa-audit.json) checked 79 source inputs, 48 outputs and
all before/after identities. Full mode completed all 20 invocations in 531.940 seconds: 1,302 Omni tasks,
1,292 stdlib tasks and two 1,000-task soaks. Omni had zero failed/skipped tasks, orphans, hangs, lost bytes,
crashes, incomplete observations or final leftovers. All five interactive programs passed in both languages;
PowerShell took 5,884 ms / 764 ms. Rust/TypeScript K3 p95 beyond grace was 15 ms / 19 ms; host RSS growth
was 204 KiB / 2,616 KiB and both host and supervisor descriptor deltas were zero.

The separate negative phase completed in 163.687 seconds and failed for exactly ten deliberately injected
orphans, with no unrelated Omni defect. Its two K3 surviving-tree observations are the same injected QA-B
orphans. The wrapper and independent cleanup oracle passed. Across the four separately built Linux variants,
the eight supervisor/addon binaries changed from r20 and all four service binaries remained byte-identical.
No full-workload result substitutes for the original K4, which did not run in r21.

The [registry audit](runs/ebf67632/analysis/registry-audit.json) records nine exact candidate names at
version `0.1.0`, each with HTTP 404 public metadata. Publisher authority and name ownership remain
NOT_VERIFIED. The [auxiliary snapshot](runs/ebf67632/analysis/auxiliary-integration.json) records successful
guards, CLI smoke and Atlas checks, the expected skipped native matrix, and a source-exact pre-merge
preview. It is not a canonical merge or mirror proof.

### Bounded next correction

The lead recorded the exact visual correction in QUALIFY before implementation. Apply only the hunk
emitted by this original CI run, without changing the literal bytes, production code, workloads, scenarios,
sample counts, budgets or thresholds. The [independent format review](reviews/resume-r21-format.json)
checks that exact delta; compilation, the five new unit controls and original K4 remain required on the
next head. Product and formatter execution remain restricted to GitHub Actions Linux.

At the r21 checkpoint, integration remained blocked until the corrected source passed its original gates.
The r20 and r21 failures retain their verdicts.

## Twelfth run: original Linux qualification passed

[Original r22 / 47162167799](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47162167799) checked out `eaef44988c90092278da85c0a33ea86c9eb4946c`.
The [run record](runs/eaef4498/run.json) binds all six jobs and official archives to root tree
`f1531fb225484dc52434ac6f37554075615a5e8e` and Omni subtree `0e2a5b0242c23e84725838a663503176a93fce81`.
The [retention manifest](runs/eaef4498/retained-files.json) verifies all 280 original ZIP members. It maps 254
members and five original job logs to byte-preserving copies. The remaining 26 binary, tarball and compressed
trace entries carry their Actions archive identity, size, SHA-256 and January 2, 2027 expiry in the run record.
The [tarball manifest](runs/eaef4498/tarballs.json) identifies five distinct 0.1.0 tarballs and each packaged
file's mode, size and SHA-256. All four package jobs produced an identical main tarball.

| Lane | Audited result |
| --- | --- |
| x64 glibc release | All 51 canonical stages passed. The [original job log](runs/eaef4498/release-job.txt) shows all five codec controls and inherited realtime-signal controls under GNU and the musl supervisor. It also shows packaging, Node/Bun/Deno K9 and the documentation/skill execution stages. |
| Additional source contracts | arm64 glibc and x64/arm64 musl passed 38 suites and 491 contract-scenario executions. Audited 374 source inputs per target, 16 receipts and before/after identities for 13 runtime runs. The musl receipts and original logs show the Rust, Node 24 and installed Alpine stages ran on both architectures. |
| Clean installed SDK | Ten target/runtime combinations passed 50 common cases, eight Node Worker controls and eight literal Node guide blocks. The audit checked 12 staged and packed binary identities, 20 tarball references and 60 installed-file references. Node 22 installed, Node 24 source and glibc-only Deno retain separate scope. |
| Full workload | Linux x64 glibc completed 20 invocations in 447.997 s, with 1,302 Omni tasks, 1,292 stdlib tasks and two 1,000-task soaks. All five interactive programs passed in Rust and TypeScript. Omni reported zero failures, hangs, orphans, lost bytes, incomplete observations and final leftovers. K3 p95 beyond grace was 18 ms / 16 ms, host RSS grew 220 KiB / 2,644 KiB, and host/supervisor descriptor deltas were zero. |
| Real negative control | The second phase completed 20 invocations in 146.102 s and exited 1 as designed. It detected exactly one deliberate orphan in each Rust/TS QA-A–E invocation and zero elsewhere. Its two K3 surviving-tree observations refer to the same two QA-B orphans. The cleanup oracle passed and no unrelated Omni failure was seen. |
| Installed service and docs | The two daemon/systemd phases and four literal service-documentation blocks passed, with original state restored and independent processes preserved. The 14 installed Bash-session scenarios retain their earlier source and run. |
| Registry | Nine public HTTP 404 observations. Per-name ownership, npm account authority and trusted publisher configuration remain NOT_VERIFIED. |

The [full-QA wrapper receipt](runs/eaef4498/full-qa/receipt.json) binds 79 source inputs and 48 retained outputs,
including the separate full and negative reports. Guards, CLI smoke and Atlas guard passed. The full native
`omni` workflow skipped under its existing `epic` label gate and supplies no qualification result here.

### Original K4

The [K4 receipt](runs/eaef4498/k4/receipt.json) and both raw outputs record 1,000 measured samples per arm after
30 warmups, sequentially with zero retries. Each median independently uses the original limit of 1.25× stdlib
or 300 µs additional latency. The separate diagnostic trace has `qualifying:false`.

| Median, microseconds | Omni | stdlib | Original limit | Result |
| --- | ---: | ---: | ---: | --- |
| Rust until PID | 321.965 | 105.649 | 405.649 | PASS |
| Rust round trip | 786.003 | 594.685 | 894.685 | PASS |
| Node until PID | 637.230 | 1,030.102 | 1,330.102 | PASS |
| Node round trip | 1,105.766 | 1,459.449 | 1,824.311 | PASS |

All 12 production binaries match r21 byte for byte. Compared with r19 and r20, the eight supervisor/addon
hashes changed and the four service hashes remained identical. All 11 recorded K4 inputs match r20. The r22
measurement qualifies its own source and runner. Historical failures and the source-only r21 formatting stop
remain part of the record.

### Reviews and delivery

Independent static review found zero P0/P1 in the changed crate and harness code. The encoder review covered
wire bytes, append, error atomicity and the exact body limit. The Unix review covered descriptor custody,
signal disposition, masks and session boundaries. The QA review covered one-reader PTY behavior and preserved
deadlines. The largest changed code file has 391 lines.

The review found that the negative wrapper accepts more than one orphan per injection and does not apply K5/K6
thresholds in that phase. Independent inspection of the raw report checked the exact ten-orphan distribution,
K5/K6, and the absence of other Omni defects for this run. Final-head evidence requires the same checks.
The Linux delivery ends when the final candidate head passes its applicable gates and [PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843)
records the actual canonical merge, mirror workflow, matching Git tree and `Orchestra-Commit` trailer.

## Thirteenth run: final-head Rust PID K4 failed

[Original r23 / 47202778615](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615) checked out `27685c8ac3e9cc22296782bc61f603cfb3f410e3`.
The first 43 release stages passed. Stage 44 was the original K4 with 1,000 samples and 30 warmups per arm,
zero retries. The final seven stages were NOT_RUN, including x64 glibc pack, K9, installed SDK and executed
documentation. [The original release ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615/artifacts/15773962057) has SHA-256
`a41f5c4b47152cefab5111282df3d2e0302988579e9d92a1e0ae408f8db931b6`.

| Metric, microseconds | Omni | stdlib | Original limit | Verdict |
| --- | ---: | ---: | ---: | --- |
| Rust time to PID | 492.515 | 167.452 | 467.452 | FAIL by 25.063 |
| Rust round trip | 1,077.012 | 787.368 | 1,087.368 | PASS |
| Node time to PID | 974.373 | 1,377.889 | 1,722.361 | PASS |
| Node round trip | 1,595.462 | 1,931.081 | 2,413.851 | PASS |

The 12 production binary hashes, five measured executable/runtime hashes and 11 K4 input hashes match r22.
r23 used AMD EPYC 7763, while r22 used AMD EPYC 9V45. Original K4 ran without a tracer. The separate diagnostic
shows similar per-request syscall counts across both runs. Traced intervals increased before and after clone
on r23. That evidence does not isolate a code defect or justify changing the product or thresholds.
Both source-pinned outcomes retain their original verdicts.

The three additional contract/SDK lanes, public registry observation, Guards, CLI smoke and Atlas guard passed.
The full native `omni` workflow was skipped under the scope of this PR.

The [r23 run record](runs/27685c8a/run.json) records all six official artifact identities and job outcomes.
The [retention manifest](runs/27685c8a/retained-files.json) maps 246 original members and six original logs to
byte-preserving copies. It lists 24 archive-only members and their SHA-256 values. The three additional lane
tarball pairs match the corresponding r22 bytes.

The [full and negative QA phase receipt](runs/27685c8a/full-qa/receipt.json) matches 79 source inputs and all
48 outputs. Full QA completed 20 invocations in 445.061 s, 1,302 Omni tasks, 1,292 stdlib tasks and two
1,000-task soaks with zero Omni defects. The negative phase completed all 20 invocations in 142.905 s, with
exactly ten injected orphans and no independent failure. The cleanup oracle passed. These results retain
their Linux x64 glibc scope. Integration remains blocked on the original K4 result.

The [PR](https://github.com/gustavomhss/hugr-orchestra/pull/1843) and
[campaign issue update](https://github.com/gustavomhss/hugr-orchestra/issues/1828#issuecomment-7392651461)
record the shared handoff. The current post-merge proof remains the earlier #1840 mirror delivery.

### Baseline package matrix after native runner authorization

The owner authorized macOS arm64/x64 and Windows arm64/x64 on December 3. The separately dispatched
[package matrix 47206154107](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47206154107) at
`27685c8ac3e9cc22296782bc61f603cfb3f410e3` passed all eight build and clean-install rows. Both Windows
rows ran native Node, Bun and Deno and passed installed PE import checks. The Windows main tarball used
CRLF sources and CLI mode 0644, giving SHA-256
`495ccf53` (prefix), while the POSIX main tarball used LF and CLI mode 0755, giving SHA-256
`340373cba6828b569ab1394d83908ab77be2dfb6504c9d59f58a4496a9ba378f`. These are distinct install inputs.
The next native qualification uses one POSIX main tarball across the four rows. The baseline workflow
ran K9 but supplied no original K4, full QA, complete native source-gate or expanded installed-SDK results.

## Correction candidate ef927b0

[The current Linux and native report](runs/ef927b0/README.md) identifies the first original K4 PASS of the corrected source and the independent non-Linux blockers.
