# Windows ARM64 legacy PowerShell hook isolation

The same Windows ARM64 runner tested lookup-only and breakpoint-only instrumentation once per language.
Diagnostic checkout `7302e0e6e4e5b515b5577d0fb1ebe99b1585584d` used the signed ConPTY package from Omni source
`8fad11df476d42afad403528f7d6404b833b0dd9`. The diagnostic identity matched the signed input archive
SHA-256, source and tree identities in the stage proof, all six staged file hashes and both npm tarball hashes.
Native legacy PowerShell calibration recorded lookup and dispatch and completed combined setup in 547 ms.
The hosted job successfully collected the nonqualifying diagnostic. Both mode runners exited 1.
[Hosted job 144824780833](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47268432137/job/144824780833) · [Signed package input 15789578793](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47232227159/artifacts/15789578793)

| Mode | Language | Shell trace | `QA42` | Task orphans | Final leftovers |
| --- | --- | --- | --- | ---: | ---: |
| Lookup only | Rust | Setup completed in 9 ms, one `lookup` | Timed out | 0 | 0 |
| Lookup only | TypeScript | Setup completed in 10 ms, one `lookup` | Timed out | 2 | 0 |
| Breakpoint only | Rust | `armed`, setup started, no completion or `dispatch` recorded | Timed out | 0 | 0 |
| Breakpoint only | TypeScript | `armed`, setup started, no completion or `dispatch` recorded | Timed out | 2 | 0 |

All four traces show one original `Write-Output ('QA' + (40+2))` submission with carriage return and an exact
28-character PSReadLine return. Each shows the initial prompt, no subsequent prompt or `QA42`, and zero
dropped bytes or truncation. All four task receipts record `accepted: false`.

The lookup observation places that failure after command lookup began. The breakpoint-only trace ends during
instrumentation setup, leaving dispatch and the product cause open. The earlier combined-hook recovery remains
diagnostic evidence, and the original signed versus in-box A/B failure stands.
[Combined-hook control](arm64-command-boundary.md) · [Earlier A/B control](README.md)

The original diagnostic ZIP contains 28 members and 10,097 bytes. Its SHA-256 is
`1a8b1279370e417a5da51bda15bb473b81c3bb7c72fee1a0c9702327748c05fd`.
[Original ZIP 15810625562](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47268432137/artifacts/15810625562)
