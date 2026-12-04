# Windows x64 full workload verdict

Candidate `4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29` is **FAIL** for the full Windows x64 workload. The
negative control is **NOT_RUN** and Windows K8 remains unqualified. The original K4 was measured in the
previous linked job; this workflow used `--no-k4`. [Full QA job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247384892/job/144754009024) ·
[Original K4 receipt](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15794388323)

The job verified the retained K4 stage, installed Node receipt and exact Node binary before full QA. Source
identity, the signed packaged binaries and the Node binary stayed stable. The QA executable and fixture were
built from the exact source for this job. The full phase completed 20 invocations in 893.493 seconds and
exited 1. The reported results below retain their scope because the wrapper rejected the phase on fixture
identity as well as its workload exit status. [Original QA archive](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247384892/artifacts/15797786239)

| Observation | Result |
| --- | --- |
| Rust Omni | 249 tasks without a reported defect. K6 recorded 1,000 tasks, zero host and supervisor handle growth and +136/+88 KiB RSS. |
| TypeScript Omni | QA-B through QA-E recorded 237 tasks and no observed task orphan, hang, output defect or crash. |
| TypeScript QA-A and K6 | Both stopped during setup with exit 3. The oracle could not identify the held pipe fixture and its supervisor console. Two final K1 observations failed and the TypeScript K6 soak was not measured. |
| Negative orphan control | The wrapper stopped before launching it. The cold job had built a package-only fixture before taking its first hash, then the QA harness rebuilt it with the workspace-wide feature graph. |

The handoff preserves the [ZIP and member hashes](windows-x64-qa-manifest.json). The
[manual scratch workflow correction](https://github.com/gustavomhss/hugr-orchestra/commit/56205c69)
prebuilds the workspace bins and Node addon in the same target directory before taking the QA input hashes.
The original fixture identity assertion remains in force. The console-handshake failure is independent of
that build setup defect.

## Console handshake mechanism

A fixed eight-sample diagnostic used fresh Node processes and the recorded x64 K4 stage. Four passed. In each
other sample the oracle found the correct live fixture PID and its creation time exceeded the upper bound
sent by Node. The failure happened before the console image verification. [Hosted diagnostic](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47250971888) ·
[Original logs and result](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47250971888/artifacts/15801880789)

| Sample | Fixture PID | Node upper bound (FILETIME) | Observed creation (FILETIME) | Excess |
| --- | ---: | ---: | ---: | ---: |
| 03 | 6264 | 134408247210940000 | 134408247210960640 | 2.064 ms |
| 04 | 7416 | 134408247221350000 | 134408247221355970 | 0.597 ms |
| 06 | 2484 | 134408247244730000 | 134408247244749320 | 1.932 ms |
| 08 | 2964 | 134408247268090000 | 134408247268109820 | 1.982 ms |

The diagnostic ZIP `15801880789` has SHA-256
`56cc2d4031f78f619dc5c7e7018afa10ceb9aa487487cc648f427b917c520c7f` and nine members.
The QA-A and K6 TypeScript runners send the same held-fixture `PinConsole` message. The scoped correction
uses the native time when that message reaches the orchestrator, before CIM sampling. PID, lower bound,
ancestry, conhost identity and the original deadlines still apply.

