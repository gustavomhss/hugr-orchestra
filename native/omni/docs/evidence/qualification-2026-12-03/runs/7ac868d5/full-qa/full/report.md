# hugr-omni QA: linux x86_64, full

**PASS** · commit `7ac868d5` · rustc 1.98.0 (88d9e12ae 2026-08-18); node v22.23.5 · 579 s · load average 3.87 1.56 0.59 at the start, 1.79 2.37 1.60 at the end · **K4 not run (`--no-k4`)**

K1 oracle: `/proc` after each task returns: the task's marker in `environ`, the group of a marked process, and their children; the group of a root with no proven member is counted as incomplete and never killed  
Controls: PASS (counted the 2 descendants a killed std root left ([7031, 7032]) and killed those its evidence allows (left running, link unconfirmable: []); neither counted nor killed the sentinel (7029), a stranger whose parent had exited (7036), nor a decoy with the marker only in argv and under another name (7033) and its unmarked group-mate (7034))

| KPI | target | rust omni | rust std | ts omni | ts std | omni |
|---|---|---|---|---|---|---|
| K1 orphan processes after a task | 0 | 0 (0 tasks) | 44 (22 tasks) | 0 (0 tasks) | 22 (19 tasks) | PASS |
| K2 hangs (no return within timeout + grace) | 0 | 0 | 6 | 0 | 3 | PASS |
| K3 stop latency p95, over graceMs | ≤ 500 ms | 20 ms (n=16) | tree outlived the stop 16/16 | 16 ms (n=16) | tree outlived the stop 16/16 | PASS |
| K4 spawn p50: to the pid / round trip | ≤ 1.25× std or ≤ +0.3 ms | – / – ms | – / – ms | – / – ms | – / – ms | not run (`--no-k4`) |
| K5 output bytes lost or wrong | 0 | 0 | 0 | 0 | 0 | PASS |
| K6 1000-task soak: fds/handles back, RSS growth | Δ ≤ 0; ≤ 10 MB | fds Δ host 0, supervisor 0; RSS +0.2 MB | not measured (a library KPI) | fds Δ host 0, supervisor 0; RSS +2.6 MB | not measured (a library KPI) | PASS |
| K7 host crashes | 0 | 0 | 0 | 0 | 0 | PASS |
| K8 Windows parity (K1–K7 on Windows) | same targets | | | | | measured on Windows only |

## Runners

| lang | workload | arm | tasks | orphans | hung | failed | left after | s |
|---|---|---|---|---|---|---|---|---|
| rust | QA-A | omni | 12 | 0 | 0 | 0 | 0 | 59 |
| rust | QA-A | std | 12 | 12 | 3 | 3 | 0 | 87 |
| rust | QA-B | omni | 10 | 0 | 0 | 0 | 0 | 4 |
| rust | QA-B | std | 10 | 20 | 0 | 0 | 0 | 4 |
| rust | QA-C | omni | 5 | 0 | 0 | 0 | 0 | 5 |
| rust | QA-D | omni | 24 | 0 | 0 | 0 | 0 | 16 |
| rust | QA-D | std | 24 | 12 | 3 | 3 | 0 | 53 |
| rust | QA-E | omni | 600 | 0 | 0 | 0 | 0 | 23 |
| rust | QA-E | std | 600 | 0 | 0 | 0 | 0 | 23 |
| rust | K6 | omni | 0 | 0 | 0 | 0 | 0 | 6 |
| ts | QA-A | omni | 12 | 0 | 0 | 0 | 0 | 57 |
| ts | QA-A | std | 12 | 0 | 0 | 0 | 0 | 75 |
| ts | QA-B | omni | 10 | 0 | 0 | 0 | 0 | 4 |
| ts | QA-B | std | 10 | 10 | 0 | 0 | 0 | 4 |
| ts | QA-C | omni | 5 | 0 | 0 | 0 | 0 | 1 |
| ts | QA-D | omni | 24 | 0 | 0 | 0 | 0 | 16 |
| ts | QA-D | std | 24 | 12 | 3 | 3 | 0 | 64 |
| ts | QA-E | omni | 600 | 0 | 0 | 0 | 0 | 23 |
| ts | QA-E | std | 600 | 0 | 0 | 0 | 0 | 23 |
| ts | K6 | omni | 0 | 0 | 0 | 0 | 0 | 7 |

### rust std: failed checks (the baseline; not judged)

- QA-A/npm-test-cut: no return within 13s
- QA-A/npm-test-cut: no return within 13s
- QA-A/npm-test-cut: no return within 13s
- QA-D/daemon: no return within 13.5s
- QA-D/daemon: no return within 13.5s
- QA-D/daemon: no return within 13.5s

### ts std: failed checks (the baseline; not judged)

- QA-D/daemon: no return within 13500 ms
- QA-D/daemon: no return within 13500 ms
- QA-D/daemon: no return within 13500 ms
