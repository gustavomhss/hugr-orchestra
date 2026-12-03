# Linux contracts and full-workload qualification — 2026-12-03

Status: **IN PROGRESS; K4 RUST AND POWERSHELL INTERACTIVE BLOCK QUALIFICATION**. This round starts from canonical Orchestra
`38ea5b85143e318f1a8009f2d178190070989a00`, after PR #1840. Version remains `0.1.0`, with the main npm
package and all eight native optional packages. The previous [release evidence](../release-2026-12-03/README.md)
retains its own source identities and results.

The implementation is reviewed in [PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843).
Both failed runs are retained below. Passing lanes retain their limited results; the candidate has no global PASS.

## Finite acceptance boundary

The existing `omni-release-linux` workflow adds the following qualification to its Linux package lanes.
These are required executions, not results; no row is green until its complete receipt has been checked.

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
canonical merge and exact mirror verification. Runtime results, run/job IDs, artifact identities and any failed
attempts will be recorded here once observed; this preparation is not a passing receipt.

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
