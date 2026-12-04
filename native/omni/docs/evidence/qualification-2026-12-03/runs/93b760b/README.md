# Linux qualification at 93b760b

All six Linux jobs passed on attempt 1. The checkout was `93b760b3b73e66ac74a2c175c1ff921b090a6628`,
repository tree `bae3bbf7421d489c31a336a5da101ce07cca26f6`, Omni tree `67041b131d451cc89bdead822c9d9ce5618b0280`.
The pull-request event SHA `c9ef30d2992306c2d467b1b15f09fdda0821db62` has that checkout as its second parent.
The original ZIPs contain 280 members. Their digests and member groups are in the receipt manifest.
[Linux run 47234939161](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161) · [Receipt manifest](receipt-manifest.json)

| Gate | Job | Original ZIP |
| --- | --- | --- |
| Linux x64 glibc release, 51 stages including original K4, K9, installed SDK and literal docs | `144711606310` | [15787583480](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15787583480) |
| Linux arm64 glibc source contracts, K9 and installed SDK | `144711606645` | [15787538283](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15787538283) |
| Linux x64 musl source contracts, K9 and installed SDK | `144711606545` | [15788981431](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15788981431) |
| Linux arm64 musl source contracts, K9 and installed SDK | `144711606701` | [15788432217](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15788432217) |
| Full QA and real orphan injection, Linux x64 glibc | `144711605918` | [15789231835](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15789231835) |
| Public npm observation | `144711606493` | [15788523059](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15788523059) |

## Original K4

Rust and Node used the original sequential workload with 1,000 samples and 30 warmups per arm, zero retries
and no tracer. Limits are the larger of 1.25× the stdlib value and the stdlib value plus 300 µs. Both raw
JSONL streams match the K4 receipt. The same ZIP also retains a separate traced diagnostic.
[Release ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15787583480)

| Median in µs | Omni | stdlib | Limit |
| --- | ---: | ---: | ---: |
| Rust time to PID | 304.941 | 101.857 | 401.857 |
| Rust round trip | 709.606 | 481.925 | 781.925 |
| Node time to PID | 691.117 | 1,085.772 | 1,385.772 |
| Node round trip | 1,127.240 | 1,440.148 | 1,800.185 |

## Installed Linux packages

The four platform tarballs share one byte-identical main package. The archived native binary bytes match the
staged build and installed SDK hashes. Ten K9 receipts match their SDK receipt hashes and exact tarball bytes.
Node 22.23.5 and Bun 1.4.5 passed on all four targets, and Deno 2.9.6 passed on both glibc targets. Together
these consumers passed 50 common SDK cases and cleanup. Node passed the Worker controls and literal standalone
guide examples. Node 24 evidence in the source-contract jobs covers source execution.

The x64 glibc installed service receipt records the observer and systemd phases. The joined docs receipt records
four executed blocks and successful cleanup. The automatic-session scenarios use a separate gate.
[Release ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15787583480)

## Full QA and negative control

Both phases completed all 20 invocations and retained the same 90 input identities. The audit recomputed 89
from the ZIP or the Git checkout and matched the preinstalled Node executable hash across both jobs. All 48
phase output hashes and the seven common QA/K4 binary and stage identities match the receipts.

- Full QA returned 0 in 448.852 s. It ran 1,302 Omni and 1,292 stdlib tasks plus two 1,000-task Omni soaks.
  Omni recorded zero orphans, hangs, lost bytes, crashes or leftovers. The host and supervisor fd deltas were
  zero for both languages. Host RSS grew 192 KiB for Rust and 2,396 KiB for TypeScript. Supervisor RSS grew
  16 KiB and 8 KiB, respectively.
- The quick negative run returned the expected exit 1 in 144.522 s. It ran 438 Omni and 424 stdlib tasks plus
  two 1,000-task Omni soaks. The logs record ten distinct injected PIDs. The report counts one orphan per
  QA-A–E workload in each language, zero in K6, and zero Omni leftovers. The separate oracle cleanup control passed.

[QA ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15789231835)

The public observation recorded HTTP 404 for all nine package names at the time of the run. Publisher authority
and name ownership are `NOT_VERIFIED`. This Linux result belongs to the stated checkout. Native macOS/Windows
qualification, canonical merge, mirror comparison and publication use their own evidence.
[Registry observation ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234939161/artifacts/15788523059)
