# Guarantees

What hugr-fabric promises on each OS, and the evidence for it. A row is **planned** until its scenario or KPI is green
on that OS in CI; then it links the run. Historical `run 37509111310` refers to the hugr-fabric mirror.
The previous [Linux release run][r9] and the current [r22 qualification run][qualified-run] retain separate source
identities. A promise without evidence on an OS is not made on that OS (INV-09).
The promises themselves are `docs/api-contract.md`; the items are `docs/acceptance.md`.

## Current candidate evidence

**Final-head r23 integration blocked.** [Run 47202778615](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615) on `27685c8ac3e9cc22296782bc61f603cfb3f410e3`
failed original Rust time-to-PID K4 at 492.515 µs against 467.452 µs. Rust round trip and both Node metrics
passed. The subsequent x64 glibc installed package and executed documentation steps were NOT_RUN.
The r22 results below retain their own source scope.

**Linux candidate r22 PASS.** Source `eaef44988c90092278da85c0a33ea86c9eb4946c`, platform packages at `0.1.0`,
passed all six jobs of [run 47162167799][qualified-run]. The [qualification report][qualify] retains the original
51-stage release log, codec and signal controls, four-target package and runtime receipts, original K4 and full QA.

Historical r19 PASS (`30b009ca` / `47144708713`), r20 Rust PID K4 FAIL (`d9df4447` / `47150206972`,
505.642 µs against the 470.969 µs limit) and r21 rustfmt FAIL (`ebf67632` / `47155910657`, with K4 NOT_RUN)
retain their original verdicts and receipts in that report.

Applicable source suites passed on x64/arm64 glibc and x64/arm64 musl. The three additional target lanes contain
38 suites and 491 contract-scenario executions; x64 glibc retains its separate canonical release-gate results.
Node 22/24 and Bun have their applicable contract, idiom and hardening coverage; Deno applies to glibc and is
N/A on musl. Rust source tests link their recorded core build. The three additional target lanes use staged
release addon/supervisor binaries for JavaScript source runners; the x64 glibc source gate retains its own
recorded build identities.

Clean installed K9/SDK proofs passed for ten consumers: Node 22 and Bun on all four targets, Deno on glibc.
They cover 50 common SDK cases, eight Node Worker controls and eight literal Node guide executions.
Installed Node 22 evidence remains distinct from Node 24 source-suite coverage.

Full QA-A..E/K6 passed in Rust and TypeScript on Linux x64 glibc: 20 invocations, 1,302 Fabric tasks, 1,292 stdlib
tasks and two 1,000-task soaks. The separate negative control detected exactly ten injected Fabric orphans.
Product K4 passed both original metrics in Rust and Node. C-TMO-01/02 scenario results remain distinct from
the full-workload K2 measurement; these workload/KPI receipts do not qualify another CPU/libc or OS.

The earlier `dae640394db3a2b23fecaa3878b0d30c79687e2f` source gate and installed SDK results remain in the
[release report][release] and [original SDK receipts][sdk]. Historical macOS/Windows rows keep their original
evidence and do not qualify this post-WP-H candidate.

These product receipts belong to `eaef4498`. A documentation/evidence head requires its own applicable Linux
checks; the canonical integration and exact mirror comparison are recorded in
[PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843). A passing product run alone does not establish
the post-merge mirror identity.

H2's Windows implicit-module-directory correction and explicit installed-package supervisor lookup are in the
source. Linux compilation and simulated controls do not replace native Windows H2/H5/H8 evidence. Full WP-H,
W14/W21 and the unchanged eight-native-package release matrix remain partial; npm publisher authority and
publication remain separate gates. See [the qualification report][qualify].

## Containment tiers (ADR-0005)

| | Linux | macOS | Windows |
|---|---|---|---|
| Kill unit | the root's session | the root's session | the Job (no breakaway) |
| A descendant that leaves on purpose | `setsid` (a new session) **escapes** (declared); changing process group inside the session stays contained. A deliberate "relay" — processes that fork and exit faster than the supervisor's scans, every time — can likewise evade confirmation; ordinary programs never do this, and containing hostile code is the sandbox's job | same as Linux | cannot leave: breakaway is refused |
| What an escapee costs the host | while an escaped process keeps the child's output or stdin pipe open, the host keeps one blocked I/O thread and that pipe end; the output still ends at most 1 s after `stop()`, and what the escapee writes later is dropped and counted | same as Linux | – (nothing outside the Job can hold the pipes) |
| Graceful stop | SIGTERM (+SIGHUP for a PTY) + SIGCONT to the session | same as Linux | CTRL_BREAK to console processes (best effort); `ClosePseudoConsole` for a PTY |
| Forced stop after `graceMs` | SIGKILL until the session is empty: guaranteed | same as Linux; `stop()` waits until every known member is a zombie or gone. One residue: a descendant that had left the root's process group, was orphaned before the supervisor's first scan and is already in kernel teardown can still be finishing that teardown (running no user code) when `stop()` resolves | `TerminateJobObject`, repeated until the Job is empty: guaranteed; `stop()` resolves when the Job is empty and every member's handle is signalled, or at most 1 s after the Job is empty when a member cannot be inspected (a process that denies SYNCHRONIZE, or a lost Job notification). The OS tears the processes down after the forced step: measured 840 ms for 875 processes still starting up on a 2-vCPU Server 2022 runner (W06b), so `stop()` can resolve that long after `graceMs` for a tree that spawns without pause |
| Host process dies (any way, incl. SIGKILL) | the supervisor stops every tree within its grace; if its descriptor limit is forced below its 3 reserved descriptors, members outside the root's process group can be unreachable, and it then exits 1 with a stderr report (never 0) | same as Linux | same, and the Jobs close if the supervisor dies too |
| Supervisor process dies | trees keep running, **unprotected** (declared); the next spawn starts a new supervisor | same as Linux | trees die with their Jobs |
| A stuck supervisor (no replies within its bound) | the host ends it after a cooperative window, through a pidfd checked to be its own child; without a pidfd it is never signalled, only abandoned | ended only if its start time still matches and its exit was not observed; a microsecond check-to-signal window remains (a PID would have to be reused inside it) | ended through its process handle |
| PID reuse | a gone tree is never signalled again (root pinned until the session is empty) | same as Linux | the root handle is held until the tree is gone and released |
| Host state | no signal handler, no exit hook, no fork in the host; the host must ignore SIGPIPE (Rust, Node, Python, Bun and Deno do by default), or a write to a closed stdin kills it instead of returning `CLOSED` | same as Linux, plus a declared window: an fd received from the supervisor gets CLOEXEC a moment after creation, so a concurrent `fork` in the host can inherit it | the host's console state never changes |

## Promises

For C-ENV-01, the [API contract](docs/api-contract.md#3-starting-a-process) admits the OS-supplied
`PROCESSOR_ARCHITECTURE=ARM64` entry only on native Windows ARM64. The direct Win32 diagnostic is distinct from
candidate qualification of the amended scenario.

| Item | Linux | macOS | Windows | Evidence |
|---|---|---|---|---|
| C-SPAWN-01 resolution on the child's PATH (+PATHEXT) | green (run 47162167799; four Linux targets, source suites) | planned | planned | scenario + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |
| C-SPAWN-02 args byte-identical, `.cmd`/`.bat` safe or refused | green (run 47162167799; four Linux targets, source suites) | planned | planned | scenario + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |
| C-SPAWN-03 relative program and cwd | green (run 47162167799; four Linux targets, source suites) | planned | planned | scenario + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |
| C-ERR-01 / C-ERR-02 typed errors before anything runs | green (run 47162167799; four Linux targets, source suites) | planned | planned | scenarios + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |
| C-ENV-01 environment | green (run 47162167799; four Linux targets, source suites) | green (run 37509111310) | green (run 37509111310) | scenario + ci.yml run 37509111310 + omni-release-linux.yml run 47162167799 |
| C-IO-01..04 output never blocks the child; loss counted in order; nothing lost at exit | green (run 47162167799; four Linux targets, source suites) | green (run 37509111310) | green (run 37509111310) | scenarios + K5 + ci.yml run 37509111310 + omni-release-linux.yml run 47162167799 |
| C-RUN-01 `run()` complete or `OUTPUT_LIMIT` | green (run 47162167799; four Linux targets, source suites) | planned | planned | scenario + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |
| C-KILL-01 / C-KILL-02 whole tree, one deadline | green (run 47162167799; four Linux targets, source suites) | green (run 37509111310) | green (run 37509111310) | scenarios + K1, K3 + ci.yml run 37509111310 + omni-release-linux.yml run 47162167799 |
| C-KILL-03 deliberate escape behaves per tier | green (run 47162167799; four Linux targets, source suites) | planned | planned | scenario + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |
| C-EXIT-01 exit codes and reason | green (run 47162167799; four Linux targets, source suites) | planned | planned | scenario + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |
| C-PROC-01 `processes()` = what `stop()` reaches | green (run 47162167799; four Linux targets, source suites) | planned | planned | scenario + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |
| C-SCOPE-01 scope exit kills the tree | green (run 47162167799; four Linux targets, source suites) | green (run 37509111310) | green (run 37509111310) | idiom tests + ci.yml run 37509111310 + omni-release-linux.yml run 47162167799 |
| C-TMO-01 / C-TMO-02 timeout and cancellation | green (run 47162167799; four Linux targets, source suites) | planned | planned | scenarios + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |
| C-HOST-01 host exit leaves trees per tier | green (run 47162167799; four Linux targets, source suites) | green (run 37509111310) | green (run 37509111310) | idiom tests + K1 + ci.yml run 37509111310 + omni-release-linux.yml run 47162167799 |
| C-PTY-01..04 terminal size, interaction, no lost output, tree stop | green (run 47162167799; four Linux targets, source suites) | green (run 37509111310) | green (run 37509111310) | scenarios + ci.yml run 37509111310 + omni-release-linux.yml run 47162167799 |
| ConPTY close bound: `stop()` of a terminal ends at its grace although `ClosePseudoConsole` blocks (about 5 s on Server 2022, build 20348) | – | – | green (run 37509111310) | W12w, ci.yml run 37509111310 |
| ConPTY on builds < 26100: per-pseudoconsole handle leak | – | – | declared: 1 handle per terminal session stays in the supervisor on build 20348 (Server 2022); 0 on 26100 and later | W12w, windows.yml run 37067122812 (CONPTY-HANDLES) |
| C-TS-01 / C-TS-02 TS on Node 22 | green (run 47162167799; four Linux targets, source suites) | green (run 37509111310) | green (run 37509111310) | runner + ci.yml run 37509111310 + omni-release-linux.yml run 47162167799 |
| C-TS-02 TS on Bun (fast gate from WP-H on), Node 24 and Deno (release gate) | green (run 47162167799; Bun/Node 24 four Linux targets; Deno glibc only; musl N/A) | planned | planned | runner + omni-release-linux.yml run 47049325812 + omni-release-linux.yml run 47162167799 |

## Platform packages (K9)

An OS column describes the design; its evidence applies only to the recorded CPU/libc/runtime. Clean package
installation and the five installed SDK cases are distinct from the source contract suites. The current
four-target r22 Linux receipts below do not qualify the four non-Linux packages or reduce the eight-package contract.
The full workloads and K4 above remain limited to their recorded Linux x64 glibc artifacts.

| Package | Column it inherits | Clean install + quickstart (K9) | Contract suite |
|---|---|---|---|
| `linux-x64-gnu` | Linux | green [r22][qualified-run], [receipts][qualify]: Node 22, Bun, Deno | Rust and Node 22/24, Bun, Deno source suites passed; [exact scope][qualify] |
| `linux-arm64-gnu` | Linux | green [r22][qualified-run], [receipts][qualify]: Node 22, Bun, Deno | Rust and Node 22/24, Bun, Deno source suites passed; [exact scope][qualify] |
| `linux-x64-musl` | Linux (static musl supervisor; dynamic musl addon) | green [r22][qualified-run], [receipts][qualify]: Node 22, Bun under Alpine; Deno N/A | Rust and Node 22/24, Bun source suites passed; Deno N/A; [exact scope][qualify] |
| `linux-arm64-musl` | Linux (same) | green [r22][qualified-run], [receipts][qualify]: Node 22, Bun under Alpine; Deno N/A | Rust and Node 22/24, Bun source suites passed; Deno N/A; [exact scope][qualify] |
| `darwin-arm64` | macOS | planned for this candidate | planned for this candidate |
| `darwin-x64` | macOS | planned for this candidate | planned for this candidate |
| `win32-x64-msvc` | Windows | planned for this candidate | planned for this candidate |
| `win32-arm64-msvc` | Windows (Job objects, ConPTY; static CRT, H5) | planned (node, bun, deno on `windows-11-arm`) | planned |

[r9]: https://github.com/gustavomhss/hugr-orchestra/actions/runs/47049325812
[release]: docs/evidence/release-2026-12-03/README.md
[sdk]: docs/evidence/release-2026-12-03/qualified/dae64039/sdk/manifest.json
[qualified-run]: https://github.com/gustavomhss/hugr-orchestra/actions/runs/47162167799
[qualify]: docs/evidence/qualification-2026-12-03/README.md
