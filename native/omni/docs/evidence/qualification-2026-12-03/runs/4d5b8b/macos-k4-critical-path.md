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

### Rust request order

The original phase trace alternates `Omni, stdlib` and `stdlib, Omni`. From the last 40 pairs, the
20 even Omni requests immediately follow another Omni request. The 20 odd Omni requests follow a
stdlib request. The preceding Omni child's immediate cleanup can overlap the even request.
An overlap below refers to a full inventory between send start and PID receipt. The median below
is send start to supervisor dispatch, in microseconds.

| Host | After Omni median | After Omni overlaps | After stdlib median | After stdlib overlaps |
| --- | ---: | ---: | ---: | ---: |
| ARM64 Rust | 324.917 | 19/20 | 117.146 | 0/20 |
| Intel Rust | 810.890 | 20/20 | 158.243 | 0/20 |
| ARM64 Node | 52.875 | 0/20 | 87.959 | 3/20 |
| Intel Node | 138.365 | 0/20 | 154.718 | 0/20 |

The median Rust inventory duration was 219.355 µs on ARM64 and 458.802 µs on Intel. The earlier
diagnostic produced this pattern with the small fixture-only build and no installed-platform K9
checks beforehand. The timing associates active cleanup with Rust's delay. It cannot predict the
effect of a specific inventory change or explain the Node ARM64 deficit on its own.
[ARM64 trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47239245437/artifacts/15791465480)
· [Intel trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47239245437/artifacts/15790352796)

### Measured startup-process exclusions

The bounded C probe compares full `getsid` scans with scans that exclude still-watched process
generations present before the target session was created. Both arms took a complete PID snapshot.
The monitored arm drained `NOTE_REAP` notifications before considering exclusions. No PID was
added to the exclusion set after the target session started. The probe did not make any product
stop, signal, or reap decision.
[Probe source](https://github.com/gustavomhss/hugr-orchestra/commit/6333b1251fee6a6eac0afd8d8f526564eb2382b3)
· [Hosted diagnostic](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47310620428)

| Target | Alternating pairs | `getsid` calls, full → monitored | Full p50 | Monitored p50 | Paired median saving | Registration time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ARM64 | 96 | 442 → 187 | 90.938 µs | 83.188 µs | 12.104 µs | 261.292 µs |
| Intel | 96 | 450 → 195 | 191.661 µs | 194.593 µs | 3.979 µs | 388.983 µs |

The median saving is the median of the 96 within-pair differences. The hosted controls recorded
`NOTE_REAP` after a watched child executed a new image and exited, found both live process groups
in a newly created session, and fell back to full inspection after the controller's kqueue closed.
The probe measures steady inventory work for the planted session. It has no spawn-to-PID verdict.
The small saving does not justify introducing deprecated `NOTE_REAP` or starting supervision with
foreign-process watch registrations that can wait during the target's `exec`.
[ARM64 CSV and controls](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47310620428/artifacts/15828611625)
· [Intel CSV and controls](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47310620428/artifacts/15827473919)

### CPU work in the real service loop

The hosted trace used diagnostic commit `14060cf1` on `379d9ea8`, with the original 48 diagnostic
pairs per language on each runner. The additional markers sample the supervisor's thread CPU
clock around the complete scan and count per-PID work without per-PID trace writes. The wall time
outside that thread's CPU clock includes blocking and scheduling delay. The table covers scans
that overlapped the last 40 Rust send-to-dispatch windows. Each metric is a median across the
selected scans, so differences of separately reported medians need not add up.
[Successful phase trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47312080009)

| Rust host | Overlapping scans | Inventory wall p50 | Thread CPU p50 | Wall minus CPU, paired p50 | PID listing p50 | PIDs p50 | Teardown lookups p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ARM64 | 31 | 173.625 µs | 173.042 µs | 0.583 µs | 19.291 µs | 411 | 1 |
| Intel | 40 | 354.039 µs | 349.461 µs | 1.190 µs | 60.898 µs | 446 | 1 |

The counted Rust scans made one inspection pass apiece. The overlapping intervals spent 99.6% of
their total wall time on the supervisor thread's CPU in both lanes. Rust again showed inventory
overlap in 19/20 ARM64 and 20/20 Intel back-to-back Omni requests and in zero requests following
stdlib. In Node, the inventory overlapped two of the 40 ARM64 dispatch windows and none in Intel.
These results attribute the Rust stall to running the inventory on the request owner before
dispatch. They do not identify the cause of the historical Node ARM64 failure. The baseline
diagnostic uses the fixture-only preparation and the original release measurement still stands.

The first hosted attempt stopped before collecting any pairs because the checkout omitted the
diagnostic's required grandparent. The successful attempt changed checkout depth only. It reused
the same diagnostic source. The original release K4 did not run in either attempt.
[Setup error](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47311498357)
· [ARM64 trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47312080009/artifacts/15828982826)
· [Intel trace](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47312080009/artifacts/15828389924)

## Active cleanup and process identity

Rust `wait()` reports root exit. Dropping the child still sends a detached zero-grace Stop while
the supervisor has yet to confirm the tree is gone. The tree handle then sends Release. A naturally
exited root can therefore leave active descendant cleanup on the ingress path of the next spawn.
The loop captures its sweep timestamp before observing exits. Recording the exit can call `scan_now()`
with a later timestamp, so the loop can emit `Exited` before the first passive inventory. In the retained
CPU trace, 12 of the 31 overlapping inventories on ARM64 and 20 of the 40 on Intel began before the
first post-exit channel read. Those were passive. The remaining inventories followed that read, consistent
with the detached Stop path. The read marker alone does not identify the opcode. Reducing the work of
both scans can shorten ingress while preserving the priority of Stop and host-death deadlines.
In the same traces, halving the observed overlap after PID listing would move Rust PID p50 by 69.094 µs
on ARM64 and 186.285 µs on Intel, before any synchronization cost. The actual A/B below measures this
idea with the real worker rather than assuming the counterfactual gain.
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

A change needs to preserve active Stop deadlines, two complete empty observations and process
identity, with a measured latency gain that addresses the deficit. The exact installed K9 receipts and diagnostic runs have separate scope from
original K4. [Exact package evidence](package-matrix.md#installed-k9-receipts)


## Paired product comparisons — 2026-12-04

### Rust inventory

Product candidate `4985846bf10c49cd4b5f2bb5d495541734532605` reuses the allocation for the fresh
Darwin PID list and compares one or two session IDs directly. It retains per-PID inspection, verifies
the scan filled less than the available capacity, and preserves reserve retry and two complete empty
scans. Linux keeps its previous inventory path. Independent source review found no change to these
invariants. [Product commit](https://github.com/gustavomhss/hugr-orchestra/commit/4985846bf10c49cd4b5f2bb5d495541734532605)

The hosted comparison used baseline `1abd2024c9d27f1060c5c887996e29eaf668f8e7`, harness
`5a95513fac92898322ecb7efce23c692dddbe8d9` and workflow SHA
`1dff6e19c170afbc3fa4fbda2b6165c5a97e640f`. The same host binary and fixture were used for both
variants on each runner. Four fresh-process blocks ran in baseline/candidate/candidate/baseline
order. Each block had 8 warmups and 48 measured pairs and alternated which arm started first.
The table pools two blocks per variant and applies the existing K4 formula to the short sample for
reference. The original K4 workload did not run. [Hosted comparison](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47359253196)

| Target | Baseline PID p50 Omni / stdlib (µs) | Candidate PID p50 Omni / stdlib (µs) | Change in p50 difference (µs) | Candidate diagnostic headroom (µs) |
| --- | ---: | ---: | ---: | ---: |
| macOS Intel | 3,120.500 / 2,387.887 | 3,067.776 / 2,418.493 | −83.330 | −44.660 |
| macOS ARM64 | 607.500 / 317.750 | 484.625 / 193.125 | +1.750 | +8.500 |

On Intel both candidate blocks exceeded the reference limit, by 90.514 and 22.743 µs respectively.
On ARM64, the stdlib and Omni absolute medians fell by almost the same amount. The median of
within-pair differences shifted by 3.625 µs, so the control did not establish a material ARM64 gain.
The two candidate round-trip medians fell inside their reference limits. Both original ZIP digests
and the reported immutable inputs were verified.
[ARM64 ZIP, SHA-256 `f26d6dc05b3e068c4647286fad95be69e0e04e49f544b9c0371a6ce68fcf176a`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47359253196/artifacts/15854761588)
· [Intel ZIP, SHA-256 `5eb0d63531d54ec18e10141b44a9c13445443238a2831b294baa5d3bef81969c`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47359253196/artifacts/15853298100)

The passive-inventory worker alternative could preserve two verified post-exit scans with bounded
handoff and generation checks. It would leave the due zero-grace Stop work on the request owner.
The first passive scan already completes before the owner emits `Exited`, which releases the same
benchmark loop to drop the child and request the next PID. Moving that scan alone does not address
the active sweep. A later product change needs a causal reduction in that active work without
changing the deadline, skipping members or reusing confirmation across trees.


### Node ARM64 inherited environment

Candidate `102267a635556dee00766950026d4bdf7ed530bf` sends the ordinary inherited environment
through one private N-API string argument. Each spawn still snapshots `process.env` in the calling
Node thread. Options, argument accessors, ambiguous inherited properties, and edge-case keys use
the legacy path. This product experiment changed the wrapper and addon. The fixture and supervisor
were byte-identical across both Node variants.
[Product commit](https://github.com/gustavomhss/hugr-orchestra/commit/102267a635556dee00766950026d4bdf7ed530bf)

The first diagnostic stopped in its legacy control before collecting timings. The legacy addon
omits numeric JavaScript keys from the child environment, while the scratch test expected them to be
present. Harness `244df62671abc0d68ac1d0b8b0c225925fc55acc` corrected that assertion only. The same
product SHA then passed both controls. They did spawn real children and verified fresh snapshots,
worker-local values, explicit removal, invalid values, and fallback for getters. The main thread
used the packed route for three calls and the Worker for four. The baseline used it zero times.
[First diagnostic](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47361302036/job/145139244395)
· [Successful controls and measurement](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47362041026/job/145141879301)

| Variant, 96 measured pairs each | Omni PID p50 (µs) | stdlib PID p50 (µs) | Difference (µs) | Diagnostic headroom (µs) |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 921.209 | 680.167 | 241.042 | +58.958 |
| Packed inherited environment | 1,063.375 | 749.083 | 314.292 | −14.292 |

The gap between medians grew by 73.250 µs. The median of within-pair differences grew by 37.001 µs.
The additional block named `node-combined.json` also used the same baseline supervisor bytes. Its
standalone result is outside the four balanced blocks and provides no measurement of Rust and Node
changes together. Both pooled round-trip medians fell inside their reference limits. The original
ZIP digest, input SHA-256s, and 48 sample pairs in each block were verified.
[Node ARM64 ZIP, SHA-256 `b16f264a29058fff6a532f7967ddc1b72a60d1ba08af281ffb48cb0d64d8c315`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47362041026/artifacts/15855141770)

The two product experiments remain on scratch branches. The draft candidate did not receive either
change. A measured reduction that covers the existing PID deficits is still required before the
single original K4 dispatch for each Mac. The acceptance criterion and original workload remain in
force. The PR is still a draft and the campaign has no merge or release.
## Parallel inventory and Node ARM64 phase measurements

The macOS supervisor prototype `904bbb0a7961a1f46cd1c33ed4715332d2435fa7` extends `4985846b` with a
bounded read-only worker for part of each fresh PID list. The owner scans the remaining part, completes
the worker's part locally if its result is late, and keeps all stop deadlines, signals, pinning and reaping.
The cold review approved the comparison. Both complete empty confirmations remain required.

The hosted A/B used baseline `1abd2024c9d27f1060c5c887996e29eaf668f8e7`, harness
`5a95513fac92898322ecb7efce23c692dddbe8d9` and workflow `4f0f9bb8657f132e16106e8f95ea1a3eb6d6304f`.
One unchanged fixture and the same host per language measured two blocks of 48 pairs per variant, in
baseline, candidate, candidate, baseline order. Rust and Node both used the same supervisor comparison.
Both ZIP digests matched GitHub and the retained inputs passed the before/after hash check.
[Hosted A/B](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47366384195)

| Target | ZIP | SHA-256 |
| --- | --- | --- |
| ARM64 | [15857786111](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47366384195/artifacts/15857786111) | `3f5a204f7e12e2c542a4991961f89c0058202d80859bce9df5e8dea431ff51b4` |
| Intel | [15858575568](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47366384195/artifacts/15858575568) | `d7b75327fbcfdf1575ac6cccf17455d5093f028e38c87f6da0cc78956ac98d75` |

| Target | Rust PID excess, candidate blocks 1 and 2 | Rust PID excess, all candidate rows | Node PID margin, candidate blocks 1 and 2 |
| --- | ---: | ---: | ---: |
| ARM64 | 59.791 / 63.333 µs | 79.501 µs | 54.707 / 80.875 µs |
| Intel | 552.171 / 373.970 µs | 18.982 µs | 53.421 / 0.327 µs |

The table applies the original formula to the short diagnostic. On Intel the stdlib PID medians ranged
from 1,339.262 to 2,577.618 µs across the two candidate blocks. Pooling masks that shift. The p50 of the
within-pair Rust PID differences increased by 37.091 µs on Intel and 11.167 µs on ARM64. Neither Rust lane
demonstrated the required margin. Worker completion and serial fallback rates were outside the timing
harness, so the results cannot quantify how often a split was used. The candidate remains in its work branch.

The separate Node ARM64 phase diagnostic used unchanged baseline `1abd2024`, instrumented checkout
`af9d9d1c25636342a163b21ebb43c02a1672abb3` and the same workflow SHA. It retained 48 pairs per build after
30 warmups. The ZIP SHA-256 was `abcd3acb41243d40fe111dc7470ee813ac07d81c319356a8ec664166c93dd9a2`.
The audit verified the inputs, request and PID linkage, exact sums of the phases, and clock bounds of ±63 ns.
[Node ARM64 job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47366289627/job/145156855254)
· [Raw Node receipt](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47366289627/artifacts/15858017163)

| Phase | PID-path p50 |
| --- | ---: |
| Omni JavaScript environment | 185.708 µs |
| Omni N-API environment | 75.375 µs |
| Omni Rust request clone | 5.250 µs |
| Omni core preparation | 65.042 µs |
| Omni supervisor `posix_spawn` | 158.250 µs |
| stdlib JavaScript environment and argument normalization | 223.167 µs |
| stdlib native `ProcessWrap::Spawn` including libuv | 214.458 µs |

Uninstrumented Omni and stdlib PID p50s were 709.542 and 473.042 µs, respectively. That control was
63.500 µs below the diagnostic limit. Removing the entire N-API environment and request-clone spans from
each traced row would move the Omni median by 82.500 µs. That optimistic bound is below the 148.292 µs
historical Node deficit. The largest individual Omni phase includes the required fresh environment read.
The stdlib also spends substantial time normalizing its environment and arguments. This breakdown supplies
no evidence that replacing the N-API transfer or eliminating the Rust clone alone would close the gate.

The two comparisons leave original K4 pending on both Macs. No qualifying K4 was dispatched for either
scratch source. The work branches are retained for review and the draft PR has no merge or publication.
