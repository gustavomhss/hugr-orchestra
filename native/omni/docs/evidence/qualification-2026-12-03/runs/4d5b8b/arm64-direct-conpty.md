# Windows ARM64 direct system ConPTY control

The independent Win32 C helper ran the Windows PowerShell opening sequence from Omni source
`4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29` via in-box ConPTY. The hosted workflow ran diagnostic checkout
`82fdd3c3519270587361a908bd5ff206b408f8b3`. Both hosted PE headers identified ARM64 (`0xaa64`), and the receipt
and identity record agree on the SHA-256 of each executable.
[Hosted job 144830260284](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47270078431/job/144830260284)

| Executable | Hosted SHA-256 |
| --- | --- |
| `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe` | `6a5b945e4c27a4eb819988018d219a48ff9bb1bcbdadc56a45539ff26875c617` |
| `omni-win32-direct-conpty.exe` | `f0a9a03272fd078c9f37528abbcc67f713561b7ac11091bd305f25379daa14a8` |

The original startup arguments were `-NoLogo -NoProfile -NoExit -Command "function prompt { 'QA> ' }"`.
The 36 captured input bytes match the original workload exactly. The helper received
`Write-Output ('QA' + (40+2))` plus carriage return at 3,972 ms. The literal `QA42` appeared at 4,590 ms,
**618 ms after send**. A fresh `QA> ` appeared at 4,601 ms before the controller sent `exit 0` plus carriage
return. The shell exited 0. The helper recorded successful Job Object termination, shell reap, console close
and output drain with Win32 status 0. The controller needed no forced cleanup.

The nonqualifying pass covers startup through the first command, fresh prompt and helper cleanup. The direct
transport bypasses Omni. K1 and the remaining QA-C workload were outside its scope. The result leaves the exact
cause of the Omni-path failure open.
[Earlier ARM64 A/B control](../8fad11d/README.md)

The original ZIP has six members and 2,207 bytes. Its SHA-256 is
`09e1de7addaaa8216cef5f03bd2418e6a05d14381e1208a4ce9be34a318a11be`.
[Original ZIP 15810708494](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47270078431/artifacts/15810708494)
