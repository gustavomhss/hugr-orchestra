# hugr-omni QA: linux x86_64, full

**FAIL** · commit `24dfdefa` · rustc 1.98.0 (88d9e12ae 2026-08-18); node v22.23.5 · 494 s · load average 2.82 1.24 0.49 at the start, 2.13 1.89 1.19 at the end · **K4 not run (`--no-k4`)**

K1 oracle: `/proc` after each task returns: the task's marker in `environ`, the group of a marked process, and their children; the group of a root with no proven member is counted as incomplete and never killed  
Controls: PASS (counted the 2 descendants a killed std root left ([6757, 6758]) and killed those its evidence allows (left running, link unconfirmable: []); neither counted nor killed the sentinel (6755), a stranger whose parent had exited (6762), nor a decoy with the marker only in argv and under another name (6759) and its unmarked group-mate (6760))

| KPI | target | rust omni | rust std | ts omni | ts std | omni |
|---|---|---|---|---|---|---|
| K1 orphan processes after a task | 0 | 0 (0 tasks) | 32 (19 tasks) | 0 (0 tasks) | 22 (19 tasks) | PASS |
| K2 hangs (no return within timeout + grace) | 0 | 0 | 3 | 0 | 3 | PASS |
| K3 stop latency p95, over graceMs | ≤ 500 ms | 16 ms (n=16) | tree outlived the stop 16/16 | 18 ms (n=16) | tree outlived the stop 16/16 | PASS |
| K4 spawn p50: to the pid / round trip | ≤ 1.25× std or ≤ +0.3 ms | – / – ms | – / – ms | – / – ms | – / – ms | not run (`--no-k4`) |
| K5 output bytes lost or wrong | 0 | 0 | 0 | 0 | 0 | PASS |
| K6 1000-task soak: fds/handles back, RSS growth | Δ ≤ 0; ≤ 10 MB | fds Δ host 0, supervisor 0; RSS +0.3 MB | not measured (a library KPI) | fds Δ host 0, supervisor 0; RSS +2.4 MB | not measured (a library KPI) | PASS |
| K7 host crashes | 0 | 0 | 0 | 0 | 0 | PASS |
| K8 Windows parity (K1–K7 on Windows) | same targets | | | | | measured on Windows only |

## Runners

| lang | workload | arm | tasks | orphans | hung | failed | left after | s |
|---|---|---|---|---|---|---|---|---|
| rust | QA-A | omni | 12 | 0 | 0 | 0 | 0 | 41 |
| rust | QA-A | std | 12 | 0 | 0 | 0 | 0 | 60 |
| rust | QA-B | omni | 10 | 0 | 0 | 0 | 0 | 3 |
| rust | QA-B | std | 10 | 20 | 0 | 0 | 0 | 2 |
| rust | QA-C | omni | 5 | 0 | 0 | 1 | 0 | 33 |
| rust | QA-D | omni | 24 | 0 | 0 | 0 | 0 | 15 |
| rust | QA-D | std | 24 | 12 | 3 | 3 | 0 | 53 |
| rust | QA-E | omni | 600 | 0 | 0 | 0 | 0 | 14 |
| rust | QA-E | std | 600 | 0 | 0 | 0 | 0 | 14 |
| rust | K6 | omni | 0 | 0 | 0 | 0 | 0 | 5 |
| ts | QA-A | omni | 12 | 0 | 0 | 0 | 0 | 41 |
| ts | QA-A | std | 12 | 0 | 0 | 0 | 0 | 48 |
| ts | QA-B | omni | 10 | 0 | 0 | 0 | 0 | 3 |
| ts | QA-B | std | 10 | 10 | 0 | 0 | 0 | 3 |
| ts | QA-C | omni | 5 | 0 | 0 | 1 | 0 | 24 |
| ts | QA-D | omni | 24 | 0 | 0 | 0 | 0 | 16 |
| ts | QA-D | std | 24 | 12 | 3 | 3 | 0 | 64 |
| ts | QA-E | omni | 600 | 0 | 0 | 0 | 0 | 14 |
| ts | QA-E | std | 600 | 0 | 0 | 0 | 0 | 14 |
| ts | K6 | omni | 0 | 0 | 0 | 0 | 0 | 6 |

### rust omni: failed checks

- QA-C/pwsh: timed out waiting for "QA42"; last output "�G�G' is not recognized as a name of a cmdlet, function, script file, or executable program.\r\nCheck the spelling of the name, or if a path was included, verify that the path is correct and try again.\r\n"

### rust std: failed checks (the baseline; not judged)

- QA-D/daemon: no return within 13.5s
- QA-D/daemon: no return within 13.5s
- QA-D/daemon: no return within 13.5s

### ts omni: failed checks

- QA-C/pwsh: Error: the output ended before "QA42": " Kh�>8`�>8�����kN-��0KL`�>8��G�G���𤄻����K6`6��D���'ɅI�i���D���D�@)Ʌ:���^V^CQA> "     at OmniProc.expect (file:///home/runner/work/hugr-orchestra/hugr-orchestra/native/omni/qa/node/arm.mjs:187:24)     at async Object.body (file:///home/runner/work/hugr-orchestra/hugr-orchestra/native/omni/qa/node/workloads.mjs:78:7)     at async file:///home/runner

### ts std: failed checks (the baseline; not judged)

- QA-D/daemon: no return within 13500 ms
- QA-D/daemon: no return within 13500 ms
- QA-D/daemon: no return within 13500 ms
