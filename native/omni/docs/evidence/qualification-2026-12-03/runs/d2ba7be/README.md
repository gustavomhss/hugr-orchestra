# macOS and Windows qualification at d2ba7be

Run 47234640653 measured checkout `d2ba7be2a7022038f112aa99ae3d1a701f1a7c5e`. The repository
tree was `d378d763f5fdedc980a3d0cb9a3623dd2ae3d13b` and the Omni tree was
`03370ca74e3e0e88bab865ceef96fd6d44822110`. Overall native qualification failed. The receipt manifest
preserves the official ZIP digests, member paths and hashes, binary and package identities, and measured values.
[Native run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234640653) · [Receipt manifest](receipt-manifest.json)

| Target | Job | Original K4 | Full QA | Negative control | K9 | Native QA ZIP |
| --- | --- | --- | --- | --- | --- | --- |
| macOS ARM64 | 144710656986 | FAIL, Rust and Node PID | PASS | PASS | PASS | [15789850675](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234640653/artifacts/15789850675) |
| macOS x64 | 144710656951 | FAIL, Rust PID | PASS | PASS | PASS | [15789662055](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234640653/artifacts/15789662055) |
| Windows ARM64 | 144710657016 | PASS | FAIL | FAIL | PASS | [15791401673](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234640653/artifacts/15791401673) |
| Windows x64 | 144710656865 | FAIL, Rust PID | FAIL | FAIL | PASS | [15790985535](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234640653/artifacts/15790985535) |

## Original K4

The sequential Rust and Node runs used the staged release supervisor and, for Node, the staged addon through the
checkout binding. Each arm measured 1,000 samples after 30 warmups with zero retries. The raw streams match
the receipts. Each limit is the larger of 1.25× stdlib and stdlib plus 300 µs. Each cell lists
Omni / stdlib / limit in µs. Bold marks a failure.

| Target | Rust PID | Rust round trip | Node PID | Node round trip |
| --- | ---: | ---: | ---: | ---: |
| macOS ARM64 | **730.750 / 320.208 / 620.208** | 3588.959 / 3114.791 / 3893.489 | **1136.792 / 688.500 / 988.500** | 4378.958 / 4062.334 / 5077.918 |
| macOS x64 | **3321.769 / 2531.649 / 3164.561** | 8453.911 / 7577.916 / 9472.395 | 3757.027 / 3134.183 / 3917.729 | 8364.487 / 7856.095 / 9820.119 |
| Windows ARM64 | 2872.300 / 2417.400 / 3021.750 | 7043.400 / 6544.100 / 8180.125 | 3660.300 / 3347.800 / 4184.750 | 7855.200 / 7494.600 / 9368.250 |
| Windows x64 | **868.000 / 553.400 / 853.400** | 2466.000 / 2110.900 / 2638.625 | 1553.500 / 1334.300 / 1667.875 | 3265.600 / 2999.900 / 3749.875 |

## Full QA and control

The audit checked the phase output hashes and matched staged, packed and fixture identities across the phases.
Each raw report contains 20 invocations. K6 is the 50-warmup, 1,000-task soak.

- Both Macs completed full QA with 1,302 Omni tasks and zero Omni defects. The negative control found exactly
  ten injected orphans, one per QA-A–E workload in each language. The control reported zero additional
  orphans or leftovers. K6 passed in both languages and phases.
- Windows ARM64 full QA reproduced the PowerShell rendered-output timeout, the Node REPL unsupported CSI and
  three Rust editor timeouts. TypeScript reported four survivors across PowerShell and the Node REPL.
  In the negative run Rust found all five intended orphans. TypeScript found the five intended orphans and
  four additional survivors. K6 passed in both languages and phases with zero handle growth. Full host RSS
  changed by −112 KiB in Rust and +3,600 KiB in TypeScript.
- Windows x64 full QA reported the Rust Node REPL unsupported CSI and three Rust editor timeouts, plus
  TypeScript Node REPL failure and a QA-D fixture/supervisor console identification error. The negative run
  found all five intended orphans in Rust. TypeScript found the intended B/C/E orphans and two additional
  Node REPL survivors. A/D and the TypeScript negative K6 observation were incomplete. Full K6 passed
  in both languages with zero handle growth. Full host RSS grew 112 KiB in Rust and 752 KiB in TypeScript.

## Installed packages and exact-source contracts

All four K9 jobs verified a byte-identical 15-member canonical main package at
`340373cba6828b569ab1394d83908ab77be2dfb6504c9d59f58a4496a9ba378f`. Installed native bytes
matched the staged and packed hashes. Node 22, Bun 1.4.5 and Deno 2.9.6 each passed the clean-install
quickstart on all four native targets. Node 22.23.2 ran on macOS x64 and 22.23.5 on the other three.
Both Windows candidates use Microsoft ConPTY `1.25.261109001`. The hosted checks record valid NuGet
and Authenticode signatures and pin the signer to
`d33927e4dda9b91def9f8ed282549a49217ed8cacf54577a690963cbc5eff3ed`.
[Canonical main ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234640653/artifacts/15788261341)

A separate native source run measured `93b760b3b73e66ac74a2c175c1ff921b090a6628` in four green
jobs. The exact CPU-specific C-ENV-01 passed on each Windows architecture in Rust, Node 22, Node 24, Bun
and Deno. The ARM64 adendo is scoped to `C-ENV-01.windows-clean-arm64`. The source jobs covered contracts,
runtime idioms and hardening. The manifest maps the four job logs and their hashes.
[Source run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47236369470) · [Linux receipts for 93b760b](../93b760b/README.md)

The independent signed-package run at `8fad11df476d42afad403528f7d6404b833b0dd9` reproduced both Windows
full and negative failures. Original full K6 passed on both architectures with zero handle growth. Host RSS
changed by +32/+700 KiB for Rust/TS on x64 and −144/+3,384 KiB on ARM64. ARM64 negative K6 also passed in
both languages. x64 negative K6 lacks a TypeScript measurement after the fixture/supervisor console
identification error. This run has separate signed package and source-contract evidence for both architectures.
[Signed Windows run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47232227159)

## Scoped diagnostics

The Windows x64 workload control used signed package bytes from `8fad11d` and diagnostic checkout `4d1a51e`.
The original Rust editor task timed out at 13.5 s with inherited scratch-Git stdio in both Omni and stdlib.
With only this setup stdio switched to null, Omni finished in 135 ms and stdlib in 127 ms. The ConPTY Node
REPL task passed the scoped Rust and TypeScript controls after the QA terminal recognized window restore and
answered the primary device attributes query. The tasks took 152 and 79 ms, respectively, with zero leftovers.
These controls preserve the failed full run above.
[Windows workload ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47244192705/artifacts/15792411888)

The macOS traced A/B compared `379d9ea8` with `06aa6623` against base `d2ba7be`. Each language and
arm retained 48 pairs, with 40 used for steady medians. On x64 the variation affected both Omni and stdlib:
Rust PID moved from 3249.992 to 2343.058 µs and stdlib from 2644.684 to 2123.338 µs. Node moved from
3948.188 to 2364.294 µs and stdlib from 3337.917 to 1685.726 µs. The ARM64 Rust median rose from 1640.417
to 1647.334 µs, and Node from 1935.375 to 2089.708 µs. The large changes in `posix_spawn` and stdlib
alongside the variant limit causal attribution.
[Mac phase baseline](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47239245437) · [Mac A/B](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47241169128)

The two earlier Windows A/Bs reduced watcher setup from 38.6 to 14.4 µs on x64 and 43.1 to 8.7 µs on
ARM64, then supervisor environment preparation from 69.3 to 40.0 µs on x64 and 52.8 to 24.2 µs on
ARM64. The x64 wire trace measured 113.3 µs outside the supervisor owner and 36.1 µs for the pipe crossings.
[Watcher A/B](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47232616309) · [Environment A/B](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47233997816) · [x64 wire trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47234768441/artifacts/15788821661)

The Windows EnvMemo A/B compared `199c67e` with `4138f78`. For 47 steady samples per arm, supervisor
environment medians changed from 46.4 to 5.9 µs on x64 and 20.3 to 3.8 µs on ARM64. Total PID moved
from 1407.7 to 1313.1 µs on x64 and from 1801.6 to 1780.3 µs on ARM64. The runs were sequential and
`CreateProcessW` changed too. The phase A/Bs and workload controls are diagnostic only.
[EnvMemo A/B](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47241169326)
