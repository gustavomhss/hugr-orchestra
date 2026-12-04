# Native QA recovery on 2026-12-04

PR #1843 retains the two approved merge exceptions for spawn-to-PID on macOS and for Rust on
Windows x64. The original thresholds and raw K4 verdicts are still recorded. Publication is
outside the campaign.
[Original candidate matrix](README.md) · [PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843)

## macOS ARM64 runner and first K4

The GitHub-hosted standard `xcode-27` image assigned a native ARM64 runner after `macos-15` and
`macos-26` expired in the queue. Run `47384051954` used workflow commit
`951af020abbfd19eb0408365b038740ef59e903a` and candidate `721b8df9660734ec2e1cf05439acc939053d3389`.
The first and only original K4 execution for this Mac produced both 1,000-sample records, each
after 30 warmups. Input identities matched before and after the original measurement. Rust RTT
was 2,993.542 µs against 3,226.094 µs. Node RTT was 4,864.542 µs against 5,681.146 µs.
Both PID results exceeded their limits. The raw K4 receipt retains FAIL and separately records
application of the Mac PID exception.
[Native run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47384051954) ·
[K4 archive](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47384051954/artifacts/15865254202) ·
[Hosted image](https://blog.github.com/changelog/2026-10-15-xcode-27-runner-image-generally-available/)

The native job passed K9 on Node, Bun and Deno, full and negative QA, and the source contract
and hardening gate. The receipt and all report outputs were verified against the archived SHA-256.
The full control recorded zero Omni orphans and the negative control matched ten injections.
[Native QA archive](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47384051954/artifacts/15866629821)

## Mac Intel negative QA

The original negative phase reached Node K6 after at least 299.530 s. The outer 35-second and
Node 30-second reserves made its effective measurement window empty. QA-only candidate
`c842cff525a05426d6a938fa86fb4d5065f1b110` swaps the independent Node K6 and stdlib Vite
invocations in this one native Intel negative phase. The validator requires the precise new
order in this phase and the original order elsewhere. The overall and per-case limits, task counts,
orphan expectations and K4 path are preserved. Applied to the original elapsed times, this gives
K6 its 90-second outer cap and leaves about 10.6 s for the last stdlib Vite invocation, which
took 2.268 s.

The first hosted attempt stopped while downloading the common tarball. It performed no QA or K4.
The recovery reads the already measured main package from its retained archive and checks the
ZIP, both tarballs, fixture, Node, addon, supervisor and service hashes before running QA. The
original Intel K4 result belongs to `721b8df` and remains the single official K4 observation.
[QA repair candidate](https://github.com/gustavomhss/hugr-orchestra/commit/c842cff525a05426d6a938fa86fb4d5065f1b110) ·
[Transfer failure](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47385116383) ·
[QA recovery](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47387055585)

The recovery passed both phases and the source gate. Full QA lasted 791 s. Negative QA lasted
230 s, placed Node K6 at invocation 14, completed all 1,000 K6 samples and observed the ten
injections. The stdlib Vite invocation completed last. The audited receipt binds the measured
package and runtime bytes to the original K4 inputs.
[Intel QA archive](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47387055585/artifacts/15870926214)

## Windows ARM64 causal observations

The two isolated controls used the exact archived signed package, fixture and Node bytes.
The focused K6 completed 1,000 tasks and reported zero incomplete ownership observations.
The focused Rust negative Node REPL received Ctrl-C and printed a fresh prompt about 3 ms
after the input write was accepted. Both are diagnostic runs. The originally failed Windows
full and negative QA remain failed.
[Ownership trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47385116402/artifacts/15869335152) ·
[Ctrl-C trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47385116242/artifacts/15869215239)

The deterministic ownership control covers a distinct failure mechanism in the same oracle.
The original missing-link branch could treat a reused PPID as a possible parent even when the
child existed before every matching root's earliest admissible birth. The proposed repair excludes
only those impossible links and preserves the 20 ms tolerance and every plausible earlier root.
The original failed K6 report retained a count without the two process identities, so it cannot
establish that this mechanism caused those observations.

Diagnostic source `64c7660a941b0274239db854a2f5cdfb17b71c58` records the missing information in
the original context. It runs the full QA workload first and then the chronological negative
prefix through Rust QA-C on the same Windows ARM64 runner. It traces the existing K6 ownership
classification and the original Node REPL VT sequence. The prefix and diagnostic traces are
outside qualification and no K4 runs in this diagnostic.
[Context observation](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47387128266)

The contextual run reproduced two incomplete K6 observations. The `conhost.exe` and `wsl.exe`
chains shared an unresolved edge from `wsl.exe` to PPID 8252. The child at that edge was created
3.637364 seconds before the only matching root could have been born, even after the existing
20 ms slack. The corrected oracle excludes both impossible links. The hosted regression found
three incomplete rows with the original oracle and one plausible row with the repair. All 18
oracle tests passed on corrected source `5a0f8ce820c5285b20402b84c262c1fdc8ed66fc`.

The contextual Rust negative Node REPL restored a fresh prompt 3.8 ms after Ctrl-C. The earlier
REPL failure remains unreproduced. The context variant's default cache used an extended Windows
path and caused independent npm and Vite setup failures. The official QA wrapper supplies a
drive-form cache path. The context capture establishes the K1 error mechanism, while the new
official QA must still prove both Windows phases.
[Context archive](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47387128266/artifacts/15870785828) ·
[Hosted chronology comparison](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47389048064/artifacts/15869178192)

## Integrated candidate

Source `e281b41242a3ee2fa2d6617b0534ae4795e21e8a` contains the Intel phase ordering and the
Windows K1 classification correction. The staged source diff is limited to the QA harness,
its validator and their focused tests. The two Mac K4 observations remain on the original
source and no new Windows K4 was dispatched for the QA-only changes.

The new Linux job passed all six gates, including the original K4. The Windows distribution
archives passed installed K9 with Node, Bun and Deno on both targets. Relative to the staged
Windows K4 executables, each rebuilt addon, supervisor and service differs only in 24 bytes of
PE linker/debug metadata. The signed ConPTY payload and the other package members are byte
identical. All eleven recorded K4 source files per native lane match the integrated source,
including the original CRLF checkout representation on Windows.

[Integrated Windows QA](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47392221602) ·
[Integrated Linux CI](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47391829931)

The integrated Windows run passed source checks, K9, full QA and the negative orphan control
on both architectures in attempt 1. ARM64 Node K6 completed 1,000 tasks with zero incomplete
observations in each QA phase. Rust QA-C restored the Node REPL prompt after Ctrl-C in the
173 ms negative task. The earlier REPL failure was not reproduced by the isolated or
contextual diagnostics, so the results establish the candidate verdict rather than a cause
for that historical failure. Both Windows fixtures match their previous binaries except for
24 bytes of linker/debug metadata. The original K4 results remain separate records.
[Windows x64 receipt](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47392221602/artifacts/15875863177) ·
[Windows ARM64 receipt](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47392221602/artifacts/15876728542)

PR #1843 was squash-merged to `dev` as `ba79d1dd7c6e0c1679305a336c81eeb6a0f4803a`. Its
`native/omni` tree matches the qualified tree `272d85fd77225bb2c231a1bbf944a0dc906afbc6`.
The successful canonical mirror job advanced to `233f0622089b87a4aeb744db6b96a9bb9dfdd9f4`.
The mirror root tree is identical and its `Orchestra-Commit` trailer matches the merge SHA.
Package publication remains outside this campaign.
[Merge](https://github.com/gustavomhss/hugr-orchestra/commit/ba79d1dd7c6e0c1679305a336c81eeb6a0f4803a) ·
[Canonical mirror job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47401433333) ·
[Mirror commit](https://github.com/gustavomhss/hugr-omni/commit/233f0622089b87a4aeb744db6b96a9bb9dfdd9f4)
