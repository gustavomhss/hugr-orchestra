# Linux and Windows K4 receipts at 4d5b8b

The measured checkout was `4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29`, repository tree
`7505f8581087f707d691ae76d67b7f2f9f0187f4`, Omni tree `3e7e0648073e2c1b367ea954ef410ae4736e9dc4`.
The manifest identifies the jobs, original ZIPs, SHA-256 digests and receipt paths.
[Receipt manifest](receipt-manifest.json)

## Linux qualification

All six jobs passed in the official Linux workflow. The x64 glibc release and QA ZIPs agree on seven
K4 and QA binary or stage identities. The four Linux artifact lanes carry ten passing installed SDK receipts.
[Linux run 47246081541](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541)

Full QA returned 0 in 454.679 s. It completed all 20 invocations, 1,302 Omni tasks, 1,292 stdlib tasks and two
1,000-task soaks. Omni recorded zero defects or leftovers. Both K6 host and supervisor fd deltas were zero.
Rust and TypeScript host RSS grew 196 and 8,856 KiB, and supervisor RSS grew 12 and 16 KiB.

The negative control returned the expected exit 1 in 145.046 s. It completed all 20 invocations, 438 Omni tasks,
424 stdlib tasks and two 1,000-task soaks. Its ten distinct injected PIDs each correspond to one counted orphan
per QA-A–E workload in each language. The cleanup control passed and Omni reported zero leftovers. All 48 phase
output hashes and 90 before/after input identities agree with the receipt.
[Original QA ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15792863524)

## Original K4

Both Rust and Node completed 1,000 samples and 30 warmups per arm with zero retries. The raw JSONL records and
receipts agree. Each threshold is the larger of 1.25× the stdlib median and its median plus 300 µs.

| Target | Rust PID / limit | Rust round trip / limit | Node PID / limit | Node round trip / limit | Original ZIP |
| --- | ---: | ---: | ---: | ---: | --- |
| Linux x64 glibc | 296.732 / 400.343 | 693.527 / 770.855 | 673.564 / 1,383.588 | 1,099.506 / 1,783.771 | [15793994543](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793994543) |
| Windows x64 | 784.100 / 809.000 | 2,299.500 / 2,471.625 | 1,306.600 / 1,439.300 | 2,825.900 / 3,284.750 | [15794388323](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15794388323) |
| Windows ARM64 | 2,646.000 / 2,745.875 | 6,590.600 / 7,590.375 | 3,380.700 / 3,912.625 | 7,369.900 / 8,862.500 | [15792568022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792568022) |

All medians are in microseconds. The Windows receipts bind the staged signed Microsoft ConPTY `1.25.261109001`
files and the exact checkout. The audit matched both complete receipts to the job logs and each staged file hash.

In the Windows workflow, each K4 measurement passed and its first artifact upload finalized. A later upload reused
the same artifact name and returned HTTP 409, so the workflow and both jobs concluded `failure`. The original K4
receipts remain available. This Windows record covers K4, with native source contracts and full QA recorded separately.
[Windows run 47245750688](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688)
