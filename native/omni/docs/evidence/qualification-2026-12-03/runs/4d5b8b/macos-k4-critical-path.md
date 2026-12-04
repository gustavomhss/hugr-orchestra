# macOS K4 critical-path review at 4d5b8b

**K4 remains open on both native macOS architectures.** The Rust host and macOS supervisor sources relevant
to pipe spawn and cleanup are identical between `4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29` and
`d2ba7be2a7022038f112aa99ae3d1a701f1a7c5e`. The historical original K4 at `d2ba7be` missed
Rust PID by 110.542 µs on arm64 and 157.208 µs on x64. Node PID missed by 148.292 µs on arm64.
The review ran no original K4 and supplies no K4 verdict for `4d5b8b`.
[Historical original K4](../d2ba7be/README.md#original-k4)

## Comparison with the earlier passing run

The two macOS architectures passed at `2343d319`. On each architecture, that run and `d2ba7be`
used identical supervisor, fixture and service bytes, verified by SHA-256. The runner image,
OS build and Rust version also matched. The Rust QA host and the Node addon had different hashes.
Intel used Node 22.23.5 in the passing run and 22.23.2 in the failing run. ARM64 used the same
Node binary in both runs. The `4d5b8b` installed package retained the `d2ba7be` supervisor bytes.
[Passing receipts](../2343d319/README.md) · [Failing receipts](../d2ba7be/README.md) · [Installed packages](package-matrix.md)

| Rust PID median | `2343d319` Omni | `d2ba7be` Omni | `2343d319` stdlib | `d2ba7be` stdlib |
| --- | ---: | ---: | ---: | ---: |
| ARM64 | 398.625 µs | 730.750 µs | 149.209 µs | 320.208 µs |
| Intel | 2,449.206 µs | 3,321.769 µs | 1,976.666 µs | 2,531.649 µs |

The passing run measured K4 after building the staged binaries, the QA host and the fixture. The
failing run also ran installed Node, Bun and Deno verification and prepared the QA workspace before
K4. Both arms became slower and the Omni overhead rose. The ARM64 one-minute load average was
35.61 before Rust in the passing run and 16.38 in the failing run. The recorded load average alone
cannot explain the increase, and the different preparation and client binaries prevent attribution
to any one change. The passing verdict stays with `2343d319`.

## Retained trace bounds

The phase diagnostic used instrumented checkout `379d9ea8be40c760697b6422043106cf757a3554`.
The table uses the last 40 of its 48 archived Rust pairs on each architecture. All times are in
microseconds. Ingress covers host send start to supervisor spawn dispatch. The adjusted ingress
subtracts the union of overlapping full-inventory spans before taking the median. The reply covers
supervisor enqueue to the caller receiving the reply.
[Hosted phase diagnostic](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47239245437)

| Timing | arm64 | x64 |
| --- | ---: | ---: |
| Ingress p50 | 148.021 | 436.824 |
| Ingress p50 after removing overlapping inventory | 98.541 | 147.406 |
| Supervisor receive p50 | 18.312 | 32.602 |
| Supervisor post-receive dispatch p50 | 13.146 | 26.854 |
| Supervisor wake to sweep entry p50 | 0.625 | 1.485 |
| Reply enqueue to flush begin p50 | 1.167 | 2.106 |
| Reply enqueue to flush begin p95 | 3.417 | 4.476 |
| Full reply p50 | 67.709 | 189.971 |
| Residual above the diagnostic comparison limit after subtracting each row's full reply | 51.001 | 193.892 |

The comparison limit uses the larger of 1.25× the paired stdlib median and that median plus 300 µs.
Subtracting the full reply is an optimistic bound that includes required IPC and caller wakeup.
The enqueue-to-flush measurements bound what earlier emission could save on these samples. The
remaining ingress includes cross-process wake and scheduling time. These wall-clock markers cannot
attribute it to CPU time or a particular scheduler event.
[arm64 raw trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47239245437/artifacts/15791465480)
· [x64 raw trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47239245437/artifacts/15790352796)

The table below subtracts the union of full-inventory spans overlapping the entire observed host
PID window from each total latency, then recomputes the median of the same 40 pairs. Negative
residual means below the same trace's comparison limit. No inventory overlapped the post-dispatch
part of the window. Some overlapped host preparation before send, so the arithmetic removes elapsed
time that also contains host work and represents an optimistic bound.

| Target and host | Median before subtraction | Median after subtraction | Comparison limit | Residual |
| --- | ---: | ---: | ---: | ---: |
| ARM64 Rust | 896.126 µs | 697.334 µs | 732.604 µs | −35.271 µs |
| Intel Rust | 3,909.451 µs | 3,449.284 µs | 3,564.648 µs | −115.364 µs |
| ARM64 Node | 1,112.938 µs | 1,091.480 µs | 1,087.687 µs | +3.793 µs |
| Intel Node | 3,995.777 µs | 3,995.777 µs | 4,160.521 µs | −164.745 µs |

The same-host paired comparison reduced the number of inventory calls with passive coalescing but
left roughly half of the steady Rust ingress spans overlapping inventory. The separate native action
diagnostic found no semantics-preserving launch action that recovers the historical deficits.
[Paired inventory and Node environment diagnostic](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47241169128)
· [Darwin action results](macos-darwin-actions.md)

## Active cleanup and process identity

Rust `wait()` reports root exit. Dropping the child still sends a detached zero-grace Stop while
the supervisor has yet to confirm the tree is gone. The tree handle then sends Release. A naturally
exited root can therefore leave active descendant cleanup on the ingress path of the next spawn.
ADR-0005 requires the supervisor to process hard deadlines and host death before new requests.
It keeps the root PID pinned until the whole session is confirmed empty. Release preserves the
cleanup duty and incomplete inventory cannot establish that a tree is gone.
[Supervisor ADR](../../../../adr/0005-supervisor.md#implementation-requirements-binding-on-w04w05w06w12w12w-from-the-s5-review)
· [Rust stop and release at 4d5b8b](https://github.com/gustavomhss/hugr-orchestra/blob/4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29/native/omni/crates/hugr-omni/src/client/mod.rs#L259-L272)

A verified process outside a particular still-pinned session cannot join that session later.
Caching that fact requires a reliable process-generation identity and the target session identity.
`proc_listallpids` returns PID numbers. The aggregate `KERN_PROC_ALL` record carries a wall-clock
birth timeval. XNU also tracks absolute start time separately. The pinned Rust `libc` lacks a typed
`kinfo_proc`, and Omni's existing raw decoder uses selected fields for one `KERN_PROC_PID` lookup.
The public `proc_pid_rusage` absolute start time and the private `proc_pidinfo` unique identifiers
are both per-PID. None supplies the typed aggregate generation needed to omit those lookups safely.
[XNU record](https://github.com/apple-oss-distributions/xnu/blob/xnu-11417.140.69/bsd/kern/kern_sysctl.c#L1119-L1125)
· [XNU process birth clocks](https://github.com/apple-oss-distributions/xnu/blob/xnu-11417.140.69/bsd/kern/kern_fork.c#L1066-L1074)
· [Per-PID absolute time API](https://github.com/apple-oss-distributions/xnu/blob/xnu-11417.140.69/libsyscall/wrappers/libproc/libproc.h#L99-L104)
· [Private identity flavors](https://github.com/apple-oss-distributions/xnu/blob/xnu-11417.140.69/bsd/sys/proc_info_private.h#L138-L144)

The SDK names `KERN_PROC_SESSION`. The reviewed XNU release does not register that selector. The
registered process-group selector covers only one group and cannot establish membership of the whole
session for Stop or reaping.
[XNU selector definitions](https://github.com/apple-oss-distributions/xnu/blob/xnu-11417.140.69/bsd/sys/sysctl.h#L875-L884)
· [XNU selector registrations](https://github.com/apple-oss-distributions/xnu/blob/xnu-11417.140.69/bsd/kern/kern_sysctl.c#L908-L949)

`POSIX_SPAWN_START_SUSPENDED` alone also cannot establish a fork-free lifetime for a pipe root.
XNU stops the new task before it runs, but an outside `SIGCONT` can resume it before the supervisor
attaches the process knote. The watcher is edge-triggered after attachment, so neither a later stop
state nor a later exit event can account for a fork in that interval. The pinned root PID still
protects the existing inventory path. It does not certify the earlier execution history.
[Spawn stop](https://github.com/apple-oss-distributions/xnu/blob/xnu-11417.140.69/bsd/kern/kern_exec.c#L1995-L2007)
· [Resume on SIGCONT](https://github.com/apple-oss-distributions/xnu/blob/xnu-11417.140.69/bsd/kern/kern_sig.c#L2159-L2177)
· [Process event attachment](https://github.com/apple-oss-distributions/xnu/blob/xnu-11417.140.69/bsd/kern/kern_event.c#L1067-L1083)

The existing trace brackets the native spawn call within the real request and reply path. A proposed
pre-spawn sentinel would exercise request transport and validation, then return a failure without
registering a PID, publishing a natural exit or starting the following Stop and Release path. Its
timing could calibrate the transport residual under a different cleanup load. The review identified
no product decision that depends on that calibration.

No implementation is recommended from the retained evidence. A change needs to preserve active Stop
deadlines, two complete empty observations and process identity, with a measured latency gain that
addresses the deficit. The exact installed K9 receipts and diagnostic runs have separate scope from
original K4. [Exact package evidence](package-matrix.md#installed-k9-receipts)
