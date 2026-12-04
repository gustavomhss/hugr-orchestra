# Windows ARM64 legacy PowerShell backend control

The control used Omni source `8fad11df476d42afad403528f7d6404b833b0dd9`, repository tree
`e425216f79d3a05d9aac82c3c63f554eadaf5430`, and Omni tree `8429e6401337e48021cbff8b2899f34020440e92`.
The diagnostic workflow checked out `4f14baa84e67e774c7e68048db517d149f6bd835`. It compared the supervisor
from the signed distribution package with a hosted build using Windows in-box ConPTY. The stock executable
is identified by its hosted SHA-256. The original diagnostic ZIP retains 16 members, including the task
records, trace bytes and PSReadLine observations. [Control run 47247955116](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247955116) · [Original ZIP 15794823997](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247955116/artifacts/15794823997) · [Receipt manifest](receipt-manifest.json)

| Backend | Language | Exact PSReadLine return | `QA42` and next prompt | Task orphans | Final leftovers |
| --- | --- | --- | --- | ---: | ---: |
| Signed Microsoft ConPTY | Rust | 28 characters | Timed out | 0 | 0 |
| Signed Microsoft ConPTY | TypeScript | 28 characters | Timed out | 2 | 0 |
| Windows in-box ConPTY | Rust | 28 characters | Timed out | 0 | 0 |
| Windows in-box ConPTY | TypeScript | 28 characters | Timed out | 2 | 0 |

All four traces show the first prompt and one submission of the same 28-character command plus carriage return.
All four PSReadLine observations returned the expected command intact. Output captured before each timeout records
zero dropped bytes and zero truncation. The signed captures contain the primary device attributes query and the
`CSI ?1;0c` response. The in-box captures contain no primary device attributes query. All four tasks timed out
waiting for `QA42`, with no subsequent prompt observed. The job concluded failure. The result reproduces the
failure with both backends and leaves a bounded correction open.
[Signed package input](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47232227159/artifacts/15789578793)
