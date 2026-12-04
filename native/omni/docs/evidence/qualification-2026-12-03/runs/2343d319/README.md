# Original native K4 and Linux gate at 2343d319

Measured checkout `2343d319927cfc3f1ab6a00ef71d476e338f0736`, checkout tree
`47c2649dbde778b7bba2854ed526d5a124f318c1`, Omni subtree `9b99ae6bef89adc609067cbae946ca40d9b30b47`.
The standalone K4 workflow dispatch executed from `bb220089924e17399cc90e442016684eb88e85d8` and checked out the
measured source explicitly. Each artifact's GitHub metadata identifies that workflow revision. Its embedded
checkout and build proofs identify the measured source. [Native run 47230431805](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230431805)

## Original native K4

Each lane measured 1,000 samples per arm after 30 warmups, sequentially, with zero retries.
The independent limit for each median is 1.25 times stdlib or 300 µs additional latency.
All 16 metric verdicts were recalculated from the original Rust and Node output and matched the receipts.

| Target | Metric | Omni µs | stdlib µs | Limit µs | Verdict |
| --- | --- | ---: | ---: | ---: | --- |
| macOS x64 | Rust PID | 2,449.206 | 1,976.666 | 2,470.8325 | PASS |
| macOS x64 | Rust round trip | 5,757.453 | 5,172.533 | 6,465.66625 | PASS |
| macOS x64 | Node PID | 2,972.012 | 2,527.985 | 3,159.98125 | PASS |
| macOS x64 | Node round trip | 6,256.610 | 5,861.503 | 7,326.87875 | PASS |
| macOS arm64 | Rust PID | 398.625 | 149.209 | 449.209 | PASS |
| macOS arm64 | Rust round trip | 2,125.000 | 1,874.125 | 2,342.65625 | PASS |
| macOS arm64 | Node PID | 719.250 | 520.542 | 820.542 | PASS |
| macOS arm64 | Node round trip | 2,765.334 | 2,552.875 | 3,191.09375 | PASS |
| Windows x64 | Rust PID | 1,161.900 | 680.700 | 980.700 | FAIL |
| Windows x64 | Rust round trip | 3,197.200 | 2,667.900 | 3,334.875 | PASS |
| Windows x64 | Node PID | 2,011.700 | 1,613.600 | 2,017.000 | PASS |
| Windows x64 | Node round trip | 4,092.400 | 3,678.600 | 4,598.250 | PASS |
| Windows arm64 | Rust PID | 1,870.900 | 1,487.300 | 1,859.125 | FAIL |
| Windows arm64 | Rust round trip | 4,608.600 | 4,218.200 | 5,272.750 | PASS |
| Windows arm64 | Node PID | 2,420.700 | 2,179.100 | 2,723.875 | PASS |
| Windows arm64 | Node round trip | 5,195.600 | 4,949.400 | 6,186.750 | PASS |

The table rounds source medians to 0.001 µs. The raw receipts preserve the original precision. The Windows Rust PID overruns were 181.200 µs on x64
and 11.775 µs on arm64. Both macOS targets passed all four measurements. Both Windows targets passed the other
three metrics. The native run overall failed. K4 qualifies only the measured checkout on the recorded runners.

| Target | Original job | Original ZIP | Retained receipt |
| --- | --- | --- | --- |
| macOS x64 | [144695762324](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230431805/job/144695762324) | [15785188310](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230431805/artifacts/15785188310) | [K4](native/darwin-x64/receipt.json) |
| macOS arm64 | [144695762729](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230431805/job/144695762729) | [15786621343](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230431805/artifacts/15786621343) | [K4](native/darwin-arm64/receipt.json) |
| Windows x64 | [144695762993](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230431805/job/144695762993) | [15786881445](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230431805/artifacts/15786881445) | [K4](native/win32-x64-msvc/receipt.json) |
| Windows arm64 | [144695762776](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230431805/job/144695762776) | [15786053048](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230431805/artifacts/15786053048) | [K4](native/win32-arm64-msvc/receipt.json) |

The [retention manifest](retained-files.json) records all 24 original ZIP members and four original job logs.
The ZIPs carry the build proof, raw runner output and receipt, including staged executable identities and before/after
hashes. The workflow did not upload the executable bytes. Source input hashes were checked against the measured Git
checkout, allowing the Windows checkout's CRLF bytes where recorded. Both Windows verdicts are measurements, with
all four runners producing complete samples and end markers. Full QA, installed K9 and source contracts are outside
this standalone run.

## Linux at the measured checkout

[Linux run 47230294043](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47230294043) ran on
`2343d319927cfc3f1ab6a00ef71d476e338f0736`. Four of six jobs passed. The three additional source-contract and SDK
lanes passed on ARM64 glibc, x64 musl and ARM64 musl. The read-only registry observation also passed.

The x64 glibc canonical gate passed its first three stages and failed at stage four, `rustfmt`, on
`crates/hugr-omni/src/spawn/env.rs` and `crates/hugr-omni/src/spawn/tests.rs`. K4, packaging, installed SDK and
executed release documentation remained NOT_RUN in that lane. [Original release job log](linux/release-job.txt)

The separate full-workload job failed QA-harness formatting before running the assertion/control tests. Full QA and
its negative orphan phase remained NOT_RUN. [Original full-QA job log](linux/full-qa-job.txt)

The [run records](runs.json) hold both workflows' identities, individual jobs, steps and original artifact digests.
The five available Linux ZIPs match the official SHA-256 values. [Earlier Linux baseline ef927b0](../ef927b0/README.md)
remains a separately verified six-job PASS, including original K4 and full and negative QA.

## Windows PID phase diagnostics

Two instrumented A/B controls ran separately from original K4. Each arm recorded 48 samples. The summaries discard
the first eight, join the remaining host and supervisor observations by request and child PID, and compare the p50s
of the same phase. All 48 joins per arm and the phase and end-to-end p50s were independently checked against the original
TSV files. The [derived receipt](windows-pid-controls.json) records both source commits, executable hashes, job IDs,
ZIP digests and member hashes. Its retained fields contain timings and file identities.

| Control | Host | Phase A → B, µs | End to end A → B, µs | Original ZIP |
| --- | --- | ---: | ---: | --- |
| Watcher setup | Windows x64 | 38.6 → 14.4 | 1,481.8 → 1,416.8 | [15786424049](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47232616309/artifacts/15786424049) |
| Watcher setup | Windows arm64 | 43.1 → 8.7 | 2,958.3 → 2,825.1 | [15788020141](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47232616309/artifacts/15788020141) |
| Supervisor environment | Windows x64 | 69.3 → 40.0 | 1,076.2 → 1,041.4 | [15787651767](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47233997816/artifacts/15787651767) |
| Supervisor environment | Windows arm64 | 52.8 → 24.2 | 2,475.1 → 2,473.0 | [15787686875](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47233997816/artifacts/15787686875) |

The environment control used the watcher variant as its control source. Each row measures its own hosts and
instrumented build pair. The phase deltas are nonqualifying and the original Windows K4 results retain their verdicts.
[Watcher run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47232616309) ·
[Environment run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47233997816)

The separate x64 transport diagnostic validated 48 requests against their child PIDs, with 40 included in the
summary after excluding eight warmups. Median time to PID was 948.4 µs. The wire interval outside supervisor
request handling was 113.3 µs, with 36.1 µs attributed to the two crossings measured together. The remainder
included queue waits, write and receive work, and caller wake-up. The instrumented result supported retaining
the existing wire path for this candidate. The derived receipt holds the measured source, executable and member
hashes. [Transport run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234768441) ·
[Original ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234768441/artifacts/15788821661)

## Owner decisions

- The approved C-ENV-01 amendment allows the OS to supply the single optional
  `PROCESSOR_ARCHITECTURE=ARM64` entry for a clean environment on **native Windows ARM64 only**.
  It preserves the existing Windows `SystemRoot` rule and exact-key checks, including the strict x64 branch.
  The direct Win32 control observed the additional entry before application initialization. The proposed
  contract and architecture-specific conformance follow-up is `c6069c8e2f647ba03455d9152034c5d112d987a7`,
  separate from the measured K4 checkout. [Direct Win32 control](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47224414629/artifacts/15781004666)
- The owner approved including Microsoft's signed ConPTY `1.25.261109001` as part of the Windows x64 and ARM64
  distribution candidate. The candidate change `f80bf3dae0413afa2db0f6b7812dd34351299fa3` pins the signed
  package, signer, architecture-specific `conpty.dll` and `OpenConsole.exe`, and the license. Candidate
  qualification still requires exact artifact and runtime proof. The earlier test-package K6 result,
  including the Windows ARM64 TypeScript failure, retains its scope. The authorization ends at preparing
  and qualifying the candidate. npm staging, publication, and release tags require separate approval.
  [Microsoft NuGet package](https://www.nuget.org/packages/Microsoft.Windows.Console.ConPTY/1.25.261109001) ·
  [Original test-package outcomes](../ef927b0/native-recovery.md#windows-test-package-result)
