# Candidate qualification on 2026-12-04

The candidate is `721b8df9660734ec2e1cf05439acc939053d3389`. Its Omni tree is
`35b8bea10104add8c03033eb9429057778d94176`. The matrix workflow used driver
`c7705b070fdbd96bdfa68a5434f7c0e0359407a5`.
[PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843) ·
[Linux run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371333043) ·
[Native matrix](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371946118)

The owner approved two merge exceptions limited to this PR. The first covers K4 spawn-to-PID
latency on both macOS architectures. The second covers that metric only for Rust on Windows x64.
The original measurements, sample counts and verdicts are retained. Round trip, Windows ARM64 K4
and all remaining gates are required. Publication remains outside the campaign.

| Target | Original K4 | Installed package | Full and negative QA | Source checks |
| --- | --- | --- | --- | --- |
| Linux | PASS, x64 glibc | PASS, 10 runtime checks across four targets | PASS, zero unexpected orphans and ten injected orphans detected | PASS |
| Windows x64 | FAIL, Rust PID only, authorized exception | PASS, Node, Bun and Deno | PASS, zero unexpected orphans and ten injected orphans detected | PASS |
| Windows ARM64 | PASS, all four metrics | PASS, Node, Bun and Deno | Full FAIL with two incomplete Node K6 ownership observations. Negative FAIL on Rust QA-C Node REPL Ctrl-C | PASS |
| macOS Intel | FAIL, Rust PID only, authorized exception | PASS, Node, Bun and Deno | Full PASS. Negative FAIL at the initial Node K6 sample | PASS |
| macOS ARM64 | NOT RUN | NOT RUN | NOT RUN | NOT RUN |

The preserved K4 archive records the Windows x64 Rust PID p50 at 955.5 µs with a limit of 903.6 µs.
The Rust RTT and both Node metrics passed. The independent audit checked the QA report and output file
hashes and matched the exact K4, K9 and QA binaries. This archive contains two passing 1,000-task
soaks per language across the full and negative phases.
[K4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371946118/artifacts/15858699054) ·
[QA and installed package](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371946118/artifacts/15862382104)

On Intel macOS, the negative QA runner reported a Node K6 `soak-task-0` timeout and recorded no
complete K6 measurement. The invocation lasted 0.353 s, although the generic error message gives
the 10-second per-task ceiling. The preceding invocations had consumed 284.530 s, on top of at
least 15 s for the oracle's positive control. The 360-second quick plan reserves 35 s outside the
per-runner bound, leaving at most 25.470 s for the Node K6 runner. Its existing reserves total
30 s, so its effective measurement window was already exhausted. Full QA completed the Rust
and Node K6 soaks.
[K4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371946118/artifacts/15861350009) ·
[QA and installed package](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371946118/artifacts/15863728200)

On Windows ARM64, full QA reported two incomplete process ownership observations in the TypeScript
K6 soak. It recorded zero proven Omni orphans and zero processes left after the invocations.
Negative QA observed the ten deliberately injected orphans and completed both K6 soaks.
Rust QA-C failed to observe the next rendered Node REPL prompt after Ctrl-C. It captured only
`\r\n`. The exact staged package, fixture, QA executable and Node runtime matched between K4
and QA, and all retained QA output hashes matched the receipt.
[K4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371946118/artifacts/15860027115) ·
[QA and installed package](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371946118/artifacts/15863978786)

GitHub Actions cancelled both macOS ARM64 jobs after about 15 minutes in the hosted runner queue.
Neither job acquired a runner or started a step. The second job isolated the unavailable lane on
the supported `macos-26` image and kept the original candidate, tests and cutoffs.
The available data provide zero official K4 samples for this candidate on this architecture.
[macos-15 job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371946118/job/145177283557) ·
[macos-26 job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47375952594/job/145191211727)

PR #1843 remains in draft. The missing macOS ARM64 lane and the macOS Intel and Windows ARM64 QA
results are outside the approved PID exceptions and block the merge.
