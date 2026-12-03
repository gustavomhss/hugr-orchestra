# Standalone release candidate qualification — 2026-12-03

Status: **IN_PROGRESS**. This directory will retain the observed receipts for the candidate; adding a workflow
or test is not a PASS. Preparation starts from canonical `0802dd57fc8fa8d1cb087591f833c24be07bc5e9` (PR #1837).
Version remains `0.1.0`; all eight native optional packages remain in the main manifest.

## Qualification boundary

Execution is limited to Linux GitHub Actions. The dedicated workflow runs the canonical release gate,
existing real K4 benchmarks and clean installed SDK consumers on Linux x64/arm64 with glibc/musl. Node 22 and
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

## Observed blocker: first complete K4 measurement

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
measurement. The Rust result blocks qualification; successful transport latency tests do not override it.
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
| H1 worker teardown, H4 configure/environment, H7 backpressure | 11/11 Node and 11/11 Bun hardening at `8b3093646cc0ca95f3b2bb3168d063bf4eda2f2b`, native job `143998343179` | Candidate gate must rerun; other OS receipts remain separate |
| H2 trusted supervisor discovery; H3 canonical executable fallback | Linux Rust lookup tests at the same native job | Windows previously accepted any module directory; the candidate drops that implicit candidate while resolving the installed native package explicitly. Native Windows proof remains open |
| H5 Windows static CRT | Config and PE import checks, with KERNEL32 positive control, exist | No current Windows binary/import receipt recovered |
| H6 Node 24/Bun/Deno contract and idioms | Current fast gate proves Node 22 and Bun subsets | Release source-runtime checks and installed per-runtime receipts pending |
| H8 Windows environment case folding | Linux PATH regression runs | Native Windows behavior remains unqualified for this candidate |

Historical mirror CI `37509111310` and package run `37509139962` at `fd82058` preceded WP-H binding commit
`2943e7a` and merge `cd4f959`; their green five-package receipts cannot close post-WP-H or eight-target
acceptance. The full WP-H acceptance still requires its applicable native OS and release gates.

## Remaining publication decisions

- Preserve SDK, observer and automatic-session evidence separately; existing session receipts are linked in the
  [session report](../session-2026-12-02/README.md).
- Record public metadata for all nine npm names and candidate versions. A 404 is only public absence at that
  time, not name ownership, reservation or authority to publish. Publisher identity remains separately required.
- Retain all candidate tarballs and hashes; recover or later qualify the four non-Linux native targets under
  authorization. Linux proof alone does not fulfill the unchanged distribution contract.
- Close product K4, applicable WP-H/full KPI requirements and mirror identity before the final publication step.
- Present the exact version, nine packages and receipts for owner authorization. No registry upload or release
  tag is part of this preparation.
