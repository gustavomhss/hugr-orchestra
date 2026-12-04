# Windows x64 workload qualification after the console repair

Source `2594e892d29aaae6db3f91cbd59d8e5da92dc871` changed only the QA orchestrator. The original
Windows x64 full workload **passed** against its own newly built, signed package. The negative control
**failed** and Windows K8 remains unqualified. K4 ran separately on the prior artifact and was not invoked
here. [Hosted job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47252753701/job/144772524006) ·
[Package comparison](windows-x64-packages.md)

| Check | Result |
| --- | --- |
| Full QA | Exit 0 after 1,186.706 s. 20 invocations, 249 Omni tasks in Rust and 249 in TypeScript. No Omni orphans, incomplete observations, hangs, output defects, crashes or survivors. |
| Full K6 | 50 warmups and 1,000 measured tasks per language. Both languages recorded zero host and supervisor handle growth. Host RSS grew by 124 KiB in Rust and 884 KiB in TypeScript. |
| Negative control | Exit 1 after 672.987 s. Rust observed all five injected orphans. TypeScript observed two and missed the expected first-task orphan in QA-B (Vite), QA-C (PowerShell) and QA-D (daemon). Raw logs confirm injections at PIDs 8900, 9144 and 10000 for the three missed tasks. The original assertion requires exactly one per marked task and ten overall. |
| Identity | All 94 input identities stayed byte-identical through both phases. The fixture SHA-256 is `06b63f180af0cb9ee1410f3fbbfcec26b344e7e0ad45b01aefd9d4c15a0cb70b`. All 48 phase output hashes matched their records. |

The archive contains 65 members, 5,994,487 ZIP bytes and SHA-256
`0666339ce4be1f94d13b0d157bf9e1a5376c5ca3ea187842da6c06c49dce2848`.
[Original archive](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47252753701/artifacts/15804156467) ·
[Hash manifest](windows-x64-qa-manifest.json)

The exact source and rebuilt package carry their own identity. The candidate PR remains at `4d5b8b0`.
The unresolved negative control, the Windows ARM64 legacy PowerShell workload and original macOS K4
remain engineering merge blockers.
