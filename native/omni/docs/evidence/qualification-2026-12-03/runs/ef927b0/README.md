# ef927b0 Linux and native qualification

Production source `ef927b0d4455219a1495f7df6720a9c0c1f4ea5f`; Omni subtree
`c9280e7fb68ca3a364f8f52dcbb95497ec79df4f`. Version 0.1.0.
[Linux run 47209323982](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209323982) passed all six jobs, including the 51-stage canonical gate,
four target/runtime SDK lanes and full QA with the original negative control. [Service run 47209324406](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209324406) passed both jobs, including fresh
installed coverage for all 14 Bash-session cases on Linux x64.

Linux full QA passed in 577.043 s, with 20 invocations, 1,302 Omni tasks, 1,292 stdlib tasks,
zero Omni defects and two 1,000-task soaks. The negative control completed in 174.579 s, recorded exactly
ten deliberate orphans with no unrelated failure, and passed cleanup.
The [independent Linux ZIP manifest](linux-archive-manifest.json) maps all 280 original members.

## Linux original K4

| Median, microseconds | Omni | stdlib | Original limit | Verdict |
| --- | ---: | ---: | ---: | --- |
| Rust time to PID | 298.561 | 99.719 | 399.719 | PASS |
| Rust round trip | 699.010 | 472.538 | 772.538 | PASS |
| Node time to PID | 723.402 | 1,103.747 | 1,403.747 | PASS |
| Node round trip | 1,153.811 | 1,449.242 | 1,811.553 | PASS |

The [original release ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209323982/artifacts/15777705140) has SHA-256
`89f7857127518d10072501856f34b76d03456651a2a059b378ca0b96dacc405d`. Original K4 kept
1,000 samples, 30 warmups per arm, zero retries and the independent 1.25× stdlib OR +300 µs criterion.
`136b9ba` and `04da8f5` were stopped before original K4 for an unpinned CI action and a rustfmt hunk.

The client transfers already owned spawn buffers, avoids display formatting on successful spawn, and allocates
the pipe-reader readiness channel only for PTY. The Unix supervisor assembles each env block once per spawn.
The separate nonqualifying traces record 1,340 supervisor mmap calls in r23 and 1,107 in this run, for 230
spawns with the same clone and signal-action counts. The runner CPUs differed. The trace corroborates less
mapping work without isolating a causal latency delta across machines.

## Native qualification and integration status

The [native run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209319607) verified K9 on all four runners using the same canonical POSIX main tarball.
The [combined K9 manifest](nine-tarballs-k9.json) includes all nine tarballs and 22 runtime installs across
Linux and the four authorized native targets. This is the clean-install scope.

Windows arm64's [qualification ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209319607/artifacts/15774654647) records independent failures in
original K4 and the Rust `C-ENV-01.windows` contract. Full QA stopped before the first workload because the
sentinel's `powershell.exe` snapshot exceeded its fixed 30 s deadline. Negative QA was NOT_RUN.
The [ARM64 control](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47213090388) used native `std::process` with environment inheritance disabled, the same
fixture source, and the same runner image and Windows build. It also observed `PROCESSOR_ARCHITECTURE=ARM64`.
The [control receipt](windows-arm64-env-control.json) is diagnostic. The original frozen contract verdict
remains FAIL.

Windows x64's [qualification ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209319607/artifacts/15779110233) records independent K4 and QA failures.
The full report records six Rust Omni orphans, three hangs, 103,929,981 lost bytes and +333 supervisor handles.
Its TypeScript Omni hosts recorded six crashes and zero tasks. The wrapper also failed to move its runner
logs and could not run negative QA. The native source gate failed direct Bun tree identity tests on supervisor
discovery.

Both macOS architectures failed Rust and Node time-to-PID K4. Both round-trip metrics passed.
Full and negative QA failed on Python REPL abnormal exits in both languages, even though the negative reports
contained the intended ten orphans. The native service framing test returned IO instead of BAD_REQUEST on
both architectures. The [native runtime audit](native-runtime-audit.json) records these independent failures.

| macOS target | Rust PID / original limit (µs) | Node PID / original limit (µs) | Original archive |
| --- | ---: | ---: | --- |
| arm64 | 738.083 / 624.333 | 1,318.334 / 1,139.583 | [15778810878](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209319607/artifacts/15778810878) |
| x64 | 1,730.463 / 1,611.134 | 2,216.809 / 1,942.054 | [15778906735](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209319607/artifacts/15778906735) |

[PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843) tracks the canonical integration.
The last verified mirror remains #1840. The package registry remains untouched.
The [campaign handoff](https://github.com/gustavomhss/hugr-orchestra/issues/1828#issuecomment-7393910730)
binds this source, the run IDs and the native blockers.
