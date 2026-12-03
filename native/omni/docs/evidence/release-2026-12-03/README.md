# Standalone release candidate qualification — 2026-12-03

Status: **LINUX CANDIDATE QUALIFIED; FULL RELEASE PARTIAL**. The observed passing source is canonical
`dae640394db3a2b23fecaa3878b0d30c79687e2f`, repository tree `0d8973c7329434111dd90792e671291e6c3d6c46`,
Omni subtree `a7bc7f4cb9aa00c72d7ef8b746d1cc28100f58e8`. The preparation began at
`0802dd57fc8fa8d1cb087591f833c24be07bc5e9` (PR #1837). Version remains `0.1.0`; all eight native optional
packages remain in the main manifest. The [qualified receipts](qualified/dae64039/) identify this source;
later documentation and evidence commits do not relabel those receipts as measurements of another head.

Integration and the exact mirror comparison are tracked in
[PR #1840](https://github.com/gustavomhss/hugr-orchestra/pull/1840). Registry publication and release tags are
separate owner-authorized actions. No native macOS or Windows execution is included in this campaign.

## Passing Linux qualification

All applicable workflows at the qualified head completed successfully. The multi-OS `omni` workflow was
intentionally skipped; its absence is not native macOS or Windows evidence.

| Gate | Observed result and scope | Actions evidence |
| --- | --- | --- |
| Full release, Linux x64 glibc | Native gate, static musl supervisor and its tests, source Node 24/Bun/Deno contracts and idioms, real Rust/Node K4, artifact mutation controls, K9/SDK on Node/Bun/Deno, literal docs and skill examples | [run 47049325812 / job 144056946243](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325812/job/144056946243) |
| Installed SDK, Linux arm64 glibc | Node 22, Bun, Deno on native arm64 | [job 144056946111](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325812/job/144056946111) |
| Installed SDK, Linux x64 musl | Node 22 and Bun in native Alpine | [job 144056946228](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325812/job/144056946228) |
| Installed SDK, Linux arm64 musl | Node 22 and Bun in native Alpine | [job 144056946342](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325812/job/144056946342) |
| Native fast gate | Six reader-cache controls; 157 core unit tests passed, one ignored; Rust workspace/contracts; 38 Node and 38 Bun contract scenarios; 19 Node idioms; 11 Node and 11 Bun hardening cases; 55 CLI tests | [run 47049325700 / job 144056945547](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325700/job/144056945547), [log review](qualified/dae64039/gates/native-log-review.json) |
| Installed service and sessions | Both observer/service phases and all 14 session scenarios passed; same binaries and two tarballs as the full x64 glibc release job | [job 144056945343](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325700/job/144056945343), [receipts](qualified/dae64039/service/) |
| Session mechanism, CLI, repository guards | All completed successfully | [session](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325733), [CLI](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325822), [guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325706), [Atlas](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325740) |

### Installed packages and runtimes

The four native targets produced five distinct tarballs: the common `hugr-omni` package and
`hugr-omni-linux-{x64,arm64}-{gnu,musl}`. Their version is `0.1.0`; this Linux candidate set does not reduce the
nine-package distribution contract. [The SDK manifest](qualified/dae64039/sdk/manifest.json) records all
package hashes, official artifact IDs/digests and links to the original build, K9 and SDK receipts.

| Native target | Node 22.23.5 | Bun 1.4.5 | Deno 2.9.6 | Node Workers / literal guide blocks |
| --- | --- | --- | --- | --- |
| linux-x64-gnu | PASS | PASS | PASS | 2 / 2 PASS |
| linux-arm64-gnu | PASS | PASS | PASS | 2 / 2 PASS |
| linux-x64-musl | PASS | PASS | N/A | 2 / 2 PASS |
| linux-arm64-musl | PASS | PASS | N/A | 2 / 2 PASS |

Each of the ten installed runtime/target combinations passed five common scenarios: finite stdout/stderr
and exits 0/7, typed synchronous/asynchronous startup errors, timeout of a resistant tree, streaming with
tree stop, and a real PTY with input, initial geometry, a confirmed resize event and stop. That is **50 common
scenario executions, eight real Node Worker controls and eight literal Node guide executions**. Source
Node 24 contracts are additional evidence, not an installed Node 24 claim.

The SDK receipts record 86 workload-identity absence observations before harness cleanup, with pidfds pinned
while those processes were alive and the outside sentinel preserved. All 130 identities registered for final
SDK cleanup were already absent; the SDK harness sent zero corrective signals. These counts belong to the
SDK proof, not the separate session harness. The glibc consumers ran as UID 1001; musl consumers ran as UID 0
inside Alpine. Python belongs to the fixture/oracle, not the distributed product.

### Official K4: PASS at the qualified source

The [original receipt](qualified/dae64039/k4/receipt.json) preserves the untraced measurements and original
QA JSONL aggregate records; individual sample durations are not emitted by the existing harness. Each host
ran once with 30 warmups and 1000 measured samples per arm. Both metrics satisfy
the unchanged maximum of `1.25 × stdlib` or `stdlib + 300 µs`, whichever allows more overhead.

| Host | Metric, p50 | Omni, µs | Standard library, µs | Allowed maximum, µs | Result |
| --- | --- | ---: | ---: | ---: | --- |
| Rust | Spawn to PID | 371.342 | 99.176 | 399.176 | PASS |
| Rust | Spawn to observed exit | 750.016 | 473.630 | 773.630 | PASS |
| Node | Spawn to PID | 816.851 | 1083.754 | 1383.754 | PASS |
| Node | Spawn to observed exit | 1222.302 | 1430.393 | 1787.991 | PASS |

Rust passes through the absolute-overhead alternative, at +272.166 µs and +276.386 µs. This run used four
available vCPUs on Intel Xeon 6975P-C, Linux `7.0.0-1018-aws`, Rust 1.98.0 and Node 22.23.5. The earlier failed
attempts used different runners; comparing their wall-clock medians does not isolate the cache's speedup.
The separate trace confirms reader reuse and is never judged against K4. No threshold, sample count,
benchmark workload or cleanup predicate was relaxed.

The Rust QA executable statically links the core and uses the staged npm supervisor. The Node benchmark uses
the staged addon/supervisor through the checkout JS binding. Clean-installed SDK qualification is the
separate matrix above; this benchmark is not described as an installed-consumer benchmark.

### Service, automatic sessions and executable documentation

The installed service proof passed discovery of external processes, pinned identity checks, individual
signals, restart independence, repeated installation/uninstallation and preservation of existing data. Its
14 session scenarios include normal/crashed roots, explicit stop, bridge death, Bash login/nonlogin and
fallbacks, job control, disabling integration with a live session, and an unadapted mini-swe-agent fixture.
The observed root remains Bash; bridge death alone is not root death, and outside processes remain observed.
Service-manager and linger state were restored. This is the existing managed-session boundary, not universal
process interception or containment of every process on the machine.

The full release gate also executed four service-documentation blocks as eleven literal commands: eight
through the installed CLI and three through the source CLI. Its strong receipt/envelope bind the source,
commands, executables and cleanup; Bash startup-file contents and metadata were restored. The source recipe
builds release, but the source locator selected the existing debug service in this runner; the receipt
identifies that executable explicitly. The installed phase uses the qualified release package.

The [full gate log review](qualified/dae64039/gates/release-log-review.json) records 16 TypeScript, one Rust
and five shell blocks executed, plus six TypeScript skill examples. Six public-registry installation lines
remain explicitly NOT_RUN before publication. They are not substituted for the clean tarball installations.

## Qualification boundary

Execution is limited to Linux GitHub Actions. Linux x64 glibc runs the canonical release gate and existing
real K4 benchmarks. All four Linux x64/arm64 glibc/musl targets run clean installed SDK consumers. Node 22 and
Bun apply to all four; Deno applies to glibc. Node 24 source contracts are distinct from installed Node 22 proof.
The literal guide examples apply to Node only. This is not native macOS or Windows qualification.

The SDK scenarios require finite stdout/stderr and nonzero exit, typed synchronous/asynchronous startup errors,
timeout cleanup, streaming and tree stop, and a real PTY with initial/changed geometry and input response.
Linux OS identities and descendant absence are checked independently of the SDK. Source, installed files,
runtime executables, tarballs, guide blocks and assertion receipts identify the actual tested consumer.

K4 uses `qa/src/rust/perf.rs` and `qa/node/perf.mjs`: 30 warmups and 1000 measured samples per arm, interleaved
Omni and standard library. Both p50 time-to-PID and exit observed must satisfy at most 1.25× the standard
library OR at most +300 microseconds. The wrapper records CPU/load and raw protocol output. It runs the two
measurements sequentially, once each, without parallel builds or retries in that job. Transport echo latency
is a separate regression test and cannot satisfy this requirement.

## Earlier K4 failures and diagnostic evidence

The first complete measurement at `7e90f8440a7b9e09e452fa8d2916165a3a78d8d8` is **FAIL**. The
[original receipt and protocol records](attempts/7e90f844-k4/) are preserved without relabeling, along with
the [artifact provenance](attempts/7e90f844-k4/provenance.json). Linux Actions
[run 47042727766, job 144034859214](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47042727766/job/144034859214)
completed the source suites and built the shipped x64 glibc artifact before reaching this gate.

| Host | Metric, p50 | Omni, µs | Standard library, µs | Allowed maximum, µs | Result |
| --- | --- | ---: | ---: | ---: | --- |
| Rust | Spawn to PID | 563.680 | 152.830 | 452.830 | FAIL |
| Rust | Spawn to observed exit | 1104.866 | 701.878 | 1001.878 | FAIL |
| Node | Spawn to PID | 982.621 | 1200.439 | 1500.549 | PASS |
| Node | Spawn to observed exit | 1455.984 | 1655.215 | 2069.019 | PASS |

Both runners completed 1000 samples per arm after 30 warmups, with no failed fixture exit or incomplete
measurement. The Rust result blocked that candidate; successful transport latency tests did not override it.
The receipt identifies the staged binaries, source, runtime, AMD EPYC runner, kernel and CPU/load snapshots.
Any subsequent traced execution is diagnostic only and cannot qualify K4. The original predicate and sample
counts remain unchanged.

### Subsequent qualification and separate diagnostic: `bdadcdcf`

The next complete qualification at `bdadcdcf82b004fe5e7c70632da3453107a7e2b1` also remains **FAIL**.
[Run 47045662609, job 144044678911](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47045662609/job/144044678911)
retained the [original qualification receipt and stdout](attempts/bdadcdcf-k4/) byte-for-byte. The
[provenance](attempts/bdadcdcf-k4/provenance.json) records artifact `15689134669`, ZIP, trace and log hashes.
Both official runners again used **1000 measured samples plus 30 warmups per arm**; the Rust metrics block
the combined verdict under the unchanged predicate.

| Host and metric, p50 | Omni, µs | Standard library, µs | Allowed maximum, µs | Result |
| --- | ---: | ---: | ---: | --- |
| Rust spawn to PID | 639.654 | 165.789 | 465.789 | FAIL |
| Rust spawn to observed exit | 1189.388 | 788.280 | 1088.280 | FAIL |
| Node spawn to PID | 1169.230 | 1394.121 | 1742.651 | PASS |
| Node spawn to observed exit | 1743.391 | 1956.850 | 2446.062 | PASS |

A subsequent Rust invocation under `strace 6.8` completed as **diagnostic-only**, with **200 measured samples
plus 30 warmups per arm**. Its [receipt](attempts/bdadcdcf-k4/diagnostic/receipt.json) and
[stdout](attempts/bdadcdcf-k4/diagnostic/rust.stdout.jsonl) are retained separately; no traced timing is judged
against K4. Source and input/output hashes matched before and after diagnosis. Read/write/IPC payloads
remained raw, and the compressed trace stays in the Actions artifact rather than this repository.

The 230 Omni spawns created 460 `CLONE_THREAD` readers named `hugr-omni-out`: exactly two per spawn,
both created after the host received the `Spawned` IPC reply. In all 229 transitions, both readers of the
previous pair had reached their `exit` syscall before the first clone of the next pair. The
[reader decision record](attempts/bdadcdcf-k4/reader-cache-decision.json) retains counts, source and trace
hashes, method and limits. This repeated creation motivates the single proposed experiment: a private
cache of at most two idle readers, preserving active concurrency and existing I/O semantics. Arrival at
`exit` is an observed ordering fact, not an additional post-exit absence proof or a performance result.

The trace records 230 Omni spawns, 460 complete `/proc` inventories and 77,977 `getsid` calls, with 167–172
calls per inventory. Each root's `Exited` reply preceded its first inventory. All 229 subsequent Spawn
requests were sent while the supervisor was still inventorying the previous root: 114 during the first
scan and 115 during the second. In 173 transitions both scans preceded the next request read; in 56 the
second scan followed the next `Spawned` reply. The host's 25-byte and 21-byte cleanup messages and next
7519-byte Spawn were coalesced into 229 supervisor reads of 7565 bytes. Message roles are inferred from
the fixed encoder lengths and this K4 call path; message contents were not decoded.

This establishes the observed request/inventory ordering under instrumentation. It does not quantify native
latency savings: tracing can change whether a scan crosses the supervisor's 10 ms sweep interval. The
original uninstrumented qualification remains the performance evidence, and no proposed optimization is
qualified by this diagnostic.

## WP-H reconciliation

| Requirement | Evidence before this candidate | Current gap |
| --- | --- | --- |
| H1 worker teardown, H4 configure/environment, H7 backpressure | 11/11 Node and 11/11 Bun hardening at the qualified source, native job `144056945547`; installed Node Worker controls on all four Linux targets | Native macOS/Windows receipts remain separate requirements |
| H2 trusted supervisor discovery; H3 canonical executable fallback | Linux Rust lookup tests, 15 simulated-platform loader controls and installed Node Worker/configuration checks passed | The source removes Windows's untrusted implicit module-directory candidate and resolves the installed native package explicitly. Linux simulation and cross-compilation do not close native Windows proof |
| H5 Windows static CRT | Config and PE import checks, with KERNEL32 positive control, exist | No current Windows binary/import receipt recovered |
| H6 Node 24/Bun/Deno contract and idioms | Full Linux x64 release gate passed source contracts and idioms; ten installed runtime/target pairs passed K9/SDK | Other native OS requirements remain; installed Node 24 is not claimed |
| H8 Windows environment case folding | Linux PATH regression runs | Native Windows behavior remains unqualified for this candidate |

Historical mirror CI `37509111310` and package run `37509139962` at `fd82058` preceded WP-H binding commit
`2943e7a` and merge `cd4f959`; their green five-package receipts cannot close post-WP-H or eight-target
acceptance. The full WP-H acceptance still requires its applicable native OS and release gates.

## Remaining publication decisions

- Preserve SDK, observer and automatic-session evidence separately; existing session receipts are linked in the
  [session report](../session-2026-12-02/README.md).
- The [registry receipt](qualified/dae64039/registry/receipt.json) records unauthenticated HTTP 404 for all nine
  names at `2026-12-03T06:21:12Z`. That establishes public metadata absence at that time, not name ownership,
  reservation or authority to publish. Publisher identity and trusted publishing remain separately required.
- Retain all candidate tarballs and hashes; recover or later qualify the four non-Linux native targets under
  authorization. Linux proof alone does not fulfill the unchanged distribution contract.
- Linux x64 product K4 is closed for the identified candidate. Applicable native-platform WP-H, remaining full
  workload KPI requirements and the integration/mirror identity still govern the complete release.
- Present the exact version, nine packages and receipts for owner authorization. No registry upload or release
  tag is part of this preparation.
