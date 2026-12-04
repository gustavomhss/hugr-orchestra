# Windows ARM64 stock ConPTY K1 observer control

One native Windows ARM64 runner compared the stock Omni TypeScript opening sequence with its K1 QA-C
observer detached and attached. Diagnostic checkout `cb5df051a52fb23caef34538c25774748c140dcb` is based on
`4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29` and changes only the QA harness. The hosted run built the
stock supervisor without vendor ConPTY sidecars. [Hosted job 144835858957](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47271777292/job/144835858957)

All four cells used bare `powershell.exe` as `argv[0]` and resolved the same absolute Windows PowerShell image.
They used the source workload arguments `-NoLogo -NoProfile -NoExit -Command "function prompt { 'QA> ' }"`.
Each retained the exact 36 input bytes of `Write-Output ('QA' + (40+2))` and `exit 0`, each terminated by
carriage return. The table follows launch order and uses elapsed time from each cell's own clock.

| Cell | K1 attached | Console handshake complete | Initial prompt | Send to `QA42` | Send to fresh prompt |
| --- | --- | ---: | ---: | ---: | ---: |
| A Omni | No | — | 4,964 ms | 758 ms | 776 ms |
| A K1 | Yes | 1,403 ms | 2,003 ms | 183 ms | 186 ms |
| B K1 | Yes | 1,422 ms | 1,843 ms | 160 ms | 172 ms |
| B Omni | No | — | 892 ms | 145 ms | 165 ms |

Both attached cells verified the QA console handshake before the task began. The original QA-C observer
recorded the PowerShell task and the final observation in each cell. The K1 task records lasted 828 and
628 ms, with zero orphans, incomplete observations, lost bytes, hangs or final leftovers. Both runner stderr
captures are empty. All four cells exited 0, with successful owned cleanup, no remaining Job members, no
dropped stdout or stderr and no forced controller cleanup.

The cell receipts agree with the hosted ARM64 PE identities (`0xaa64`) for the binaries used by Omni.

| Executable | Hosted SHA-256 |
| --- | --- |
| Windows PowerShell | `6a5b945e4c27a4eb819988018d219a48ff9bb1bcbdadc56a45539ff26875c617` |
| Stock Omni supervisor | `58129c82ac40e7cefd8eadb68827bd6bf311d6d129484d89983711f64859f1eb` |
| Omni Node addon | `3c8035d4fcca2bca5ef7ca976d47db5ad0ac99535354b42076db28a4c7a29782` |

This nonqualifying control covers the first PowerShell command, fresh prompt and cleanup on stock ConPTY.
The signed package, remaining QA-C steps and broader qualification were outside its scope. The comparison
does not establish the cause of the earlier failure.

The original ZIP has 22 members and 9,562 bytes. Its SHA-256 is
`0ded8c8df3870010c4b70a087ad7f311d0b19b3cc7917cd4829526d75d23f723`.
[Original ZIP 15810883384](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47271777292/artifacts/15810883384)
