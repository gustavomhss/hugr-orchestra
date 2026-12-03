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
