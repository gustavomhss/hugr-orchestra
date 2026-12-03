# Native recovery controls for ef927b0

The production candidate is [PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843)
at `ef927b0d4455219a1495f7df6720a9c0c1f4ea5f`. The
[qualification record](README.md) retains the original Linux, Windows and macOS verdicts.
This document tracks the follow-up controls. They do not qualify a replacement candidate.
None of the follow-up controls measures K4 or changes its acceptance criterion.

| Directed control | Exact scratch head | Evidence |
| --- | --- | --- |
| macOS Unix socket framing, Windows x64 source and QA evidence retention | `44d89fc329dc32d3c8be8e6bfbd5b4ccecf6fac7` | [47218826913](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47218826913) |
| macOS Python REPL over system and Omni PTYs, Windows arm64 CIM startup | `1593adc8bd78a35ade5bbb5f54f1df63f985bb59` | [47219383716](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47219383716) |
| Windows x64 oracle process identities, cleanup and the next command | `23b2cd552121506ebe62be0d8d3af5ac0be025f7` | [47219689673](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47219689673) |
| Windows x64 Node entry path comparison and environment unit tests | `8b3aabedf31a6e16a9381e5c5805d2e7ca558c37` | [47220069847](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47220069847) |
| Windows Server 2022 in-box and signed Microsoft ConPTY, 200 zero-client sessions each | `ed9ee419136c2b93d4d60c873556393764bc2beb` | [47220216768](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47220216768) |
| Native Python workload correction and Arm64 QA oracle preparation | `ffd77d0adf95f80faec3916b2b384a25432846b8` | [47220564664](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47220564664) |
| macOS native spawn phase timing | `c0ff6ca1888afac6acf03239c26585d53c50e7ad` | [47220997024](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47220997024) |

The framing fixture now closes its write side and keeps a recipient for the response. The existing
`BAD_REQUEST` assertion passed on [macOS arm64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47218826913/job/144655348975)
and [macOS x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47218826913/job/144655349210).
XNU rejects a socket option change on the fully disconnected endpoint before the server can read EOF.
The product implementation and its timeout are unchanged by this test-only correction.
[Apple XNU Unix socket close](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/kern/uipc_usrreq.c#L1616-L1629) ·
[Apple XNU socket option check](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/kern/uipc_socket.c#L4491-L4497)

The Windows x64 QA wrapper now gives each phase its own output directory. The existing harness writes
directly to it. The diagnostic run uses the original workloads and budgets. It exercises evidence
collection against staged binaries without the full installed-package and K4 qualification.

The original Windows x64 K6 reported +333 supervisor handles across 333 PTY iterations. The existing
ADR reproduces one leaked handle per stock ConPTY on Windows Server 2022 build 20348 in a
create-and-close loop with no children. The ADR identifies the Microsoft-distributed ConPTY as a
candidate remedy for the same runner and criterion. Package integration still requires host and
artifact evidence. [ADR 0003](../../../../adr/0003-pty.md) ·
[Microsoft NuGet package](https://www.nuget.org/packages/Microsoft.Windows.Console.ConPTY/1.25.261109001)

The local Windows environment optimization `895230edd386efe19d01a54af58e1565749c1a5e` indexes folded
names once per override. It preserves lookup and replacement semantics, including the existing
UTF-16 rules. Its performance impact awaits a qualified measurement after native correctness.

The native Windows x64 [source gate](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47218826913/job/144655349204)
passed with explicit checkout supervisor discovery for the direct Bun suites. Product discovery policy is unchanged.

The Windows x64 [Node path control](native-controls/windows-x64-node-path.json) reproduced exit 1 before
ESM entry on a verbatim drive path. Ordinary absolute and checkout-relative entry paths both loaded and
returned the expected usage exit 3. A separate correction makes the Rust launcher pass a relative Windows
entry and resolves the binding relative to the Node QA modules. The same control job passed the Windows
Rust unit suite for the indexed environment merge. This supplies no new K4 result.

The x64 [oracle diagnostic](native-controls/windows-x64-oracle.json) runs two unmodified Rust QA-E tasks.
The [trace](native-controls/windows-x64-oracle.log.txt) shows the first task's final batch check counted and
killed a system `conhost.exe` whose parent was the live Omni supervisor. The next task immediately returned
`0xC0000142` with no output. An exact infrastructure identity correction is under development. Same-name
processes created by a workload remain subject to the original oracle.

The Windows Arm64 [CIM diagnostic](native-controls/windows-arm64-cim.json) showed that the original
Windows PowerShell command reached module import start and timed out at 30.066 s. Native PowerShell 7.6.10
completed the same query in 0.633 s, verifying the live sentinel's PID, PPID, creation time and name.
The QA-only correction selects native PowerShell 7 on Arm64. The original env contract failure remains open.

On macOS [x64](native-controls/macos-x64-python-pty.json) with Python 3.14.7 and
[arm64](native-controls/macos-arm64-python-pty.json) with Python 3.15.2, the system and Omni PTYs each
captured 401 bytes for the original workload and returned SIGINT. The corrected Python command
handles `KeyboardInterrupt` and emits a computed marker. Rust and TypeScript require the marker and
prompt within the original 20 s, then require the original `SystemExit(0)` to return zero.

The [Windows Server 2022 ConPTY diagnostic](native-controls/windows-x64-conpty.json) recorded a
settled handle delta of +200 with the in-box backend and 0 with the signed Microsoft backend at
`1.25.261109001`. Both arms executed 200 create/close cycles without clients and left no console hosts.
This supports an integration experiment against the same OS and K6, pending authorization for the
additional package payload. It supplies no product K6 verdict.

The [archive manifest](native-controls/archive-manifest.json) records the Actions artifact digest and
original member bytes for these receipts. The PR remains draft at the original source. Merge and publishing
have not occurred.
