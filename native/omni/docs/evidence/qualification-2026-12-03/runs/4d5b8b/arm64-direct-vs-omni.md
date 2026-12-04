# Windows ARM64 direct versus stock Omni ConPTY control

One native Windows ARM64 runner compared the independent Win32 helper and the stock Omni Node transport in
opposite orders. Diagnostic checkout `2e1f042f1284c87496d0d724dfd12180ae252eb7` is based on
`4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29` and changes only the QA harness. Both transports used in-box ConPTY.
The stock supervisor was built with `--no-default-features`, and the hosted step verified the absence of
`conpty.dll` and `OpenConsole.exe` beside it.
[Hosted job 144832770917](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47270842357/job/144832770917)

Each cell used the same absolute `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe` image and
`argv[0]`, with the original arguments `-NoLogo -NoProfile -NoExit -Command "function prompt { 'QA> ' }"`.
The four input captures match the original 36 bytes, `Write-Output ('QA' + (40+2))` and `exit 0`, each followed
by carriage return. The table follows launch order. Send-to-marker times are relative to the first command write.

| Cell | Initial prompt after launch clock starts | Send to `QA42` | Send to fresh prompt | Shell exit |
| --- | ---: | ---: | ---: | ---: |
| A direct | 4,252 ms | 625 ms | 638 ms | 0 |
| A Omni | 397 ms | 115 ms | 127 ms | 0 |
| B Omni | 364 ms | 118 ms | 130 ms | 0 |
| B direct | 316 ms | 119 ms | 132 ms | 0 |

Both direct helpers recorded Job Object termination, shell reap, console close and output drain with Win32 status
0. Both Omni cells reported successful stop after normal exit, zero remaining owned Job members and zero
dropped stdout or stderr bytes. All four diagnostic exits were 0, and none required forced controller cleanup.

The hosted identity and cell receipts agree on the hashes below. All four PE headers recorded ARM64 (`0xaa64`).

| Executable | Hosted SHA-256 |
| --- | --- |
| Windows PowerShell | `6a5b945e4c27a4eb819988018d219a48ff9bb1bcbdadc56a45539ff26875c617` |
| Direct helper | `31966a49d16dbcef0bbe4adf61f3d6b91953fccce966c6f35537e7c443d6ce71` |
| Stock Omni supervisor | `cf1ff82cd2653fa7538b2be4cedd4c5112bd3e49704067b68d781eb252b16a24` |
| Omni Node addon | `405972fe9e0e260f902794cc1c50772c193d576948098e93197934b93682ee6a` |

This nonqualifying comparison covers startup, first command, returned prompt and owned cleanup on one hosted
runner. K1, the packaged signed backend and the rest of QA-C were outside scope. The prior A/B failure stands
and the product cause remains open. [Earlier ARM64 A/B evidence](../8fad11d/README.md)

The original ZIP has 20 members and 8,211 bytes. Its SHA-256 is
`f788c838addf36ab0c704f250a85063c20b0906e489387692def0a0eab804f02`.
[Original ZIP 15811800427](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47270842357/artifacts/15811800427)
