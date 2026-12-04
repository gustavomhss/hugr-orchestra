# Windows ARM64 legacy PowerShell command boundary

The nonqualifying Windows ARM64 control ran once per language with the signed ConPTY package from Omni source
`8fad11df476d42afad403528f7d6404b833b0dd9`. Diagnostic checkout
`2bee78e55840903d0d68e46f07ca7aa689d248bc` instrumented command lookup and dispatch inside legacy Windows
PowerShell. The hosted calibration returned `QA42` and recorded `armed`, `lookup` and `dispatch` before
the workload runs. The in-box backend comparison was skipped in this run.
[Hosted run 47262419792](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262419792/job/144804843364) · [Signed package input](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47232227159/artifacts/15789578793)

| Language | Exact PSReadLine return | Send to first `QA42` | Task orphans | Final leftovers |
| --- | --- | ---: | ---: | ---: |
| Rust | 28 characters | 18.956 s | 0 | 0 |
| TypeScript | 28 characters | 18.510 s | 0 | 0 |

Both PTY tasks submitted the original `Write-Output ('QA' + (40+2))` followed by carriage return.
Each sidecar recorded `armed` and two lookup/dispatch pairs. Each task was accepted inside the diagnostic,
with zero dropped bytes, truncation, hangs or incomplete observations. Timings are the first captured marker
minus the command-send timestamp from each raw trace.

The result records recovery in the instrumented shell and leaves the product cause open. The prior signed versus
in-box control at the same package source still records four timeouts and remains the applicable A/B failure.
[Earlier A/B evidence](README.md)

The original diagnostic ZIP contains 12 members and 5,610 bytes. Its SHA-256 is
`e3a8422785a3e6fca8243d55110d1f1c8a5f469d96f4c8f2ead09eed94cb4e8a`.
[Original ZIP 15806713130](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262419792/artifacts/15806713130)
