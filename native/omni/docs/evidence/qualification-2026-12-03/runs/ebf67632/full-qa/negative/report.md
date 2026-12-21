# hugr-omni QA: linux x86_64, quick

**FAIL** · commit `ebf67632` · rustc 1.98.0 (88d9e12ae 2026-08-18); node v22.23.5 · 163 s · load average 2.07 2.55 1.72 at the start, 3.05 2.73 1.92 at the end · **an orphan was injected on purpose (`--inject-orphan`)** · **K4 not run (`--no-k4`)**

K1 oracle: `/proc` after each task returns: the task's marker in `environ`, the group of a marked process, and their children; the group of a root with no proven member is counted as incomplete and never killed  
Controls: PASS (counted the 2 descendants a killed std root left ([44444, 44445]) and killed those its evidence allows (left running, link unconfirmable: []); neither counted nor killed the sentinel (44442), a stranger whose parent had exited (44449), nor a decoy with the marker only in argv and under another name (44446) and its unmarked group-mate (44447))

| KPI | target | rust omni | rust std | ts omni | ts std | omni |
|---|---|---|---|---|---|---|
| K1 orphan processes after a task | 0 | 5 (5 tasks) | 12 (6 tasks) | 5 (5 tasks) | 6 (5 tasks) | FAIL |
| K2 hangs (no return within timeout + grace) | 0 | 0 | 2 | 0 | 1 | PASS |
| K3 stop latency p95, over graceMs | ≤ 500 ms | 17 ms; tree outlived the stop 1/4 | tree outlived the stop 4/4 | 17 ms; tree outlived the stop 1/4 | tree outlived the stop 4/4 | FAIL |
| K4 spawn p50: to the pid / round trip | ≤ 1.25× std or ≤ +0.3 ms | – / – ms | – / – ms | – / – ms | – / – ms | not run (`--no-k4`) |
| K5 output bytes lost or wrong | 0 | 0 | 0 | 0 | 0 | PASS |
| K6 1000-task soak: fds/handles back, RSS growth | Δ ≤ 0; ≤ 10 MB | fds Δ host 0, supervisor 0; RSS +0.2 MB | not measured (a library KPI) | fds Δ host 0, supervisor 0; RSS +2.6 MB | not measured (a library KPI) | PASS |
| K7 host crashes | 0 | 0 | 0 | 0 | 0 | PASS |
| K8 Windows parity (K1–K7 on Windows) | same targets | | | | | measured on Windows only |

## Runners

| lang | workload | arm | tasks | orphans | hung | failed | left after | s |
|---|---|---|---|---|---|---|---|---|
| rust | QA-A | omni | 4 | 1 | 0 | 0 | 0 | 17 |
| rust | QA-A | std | 2 | 4 | 1 | 1 | 0 | 13 |
| rust | QA-B | omni | 2 | 1 | 0 | 0 | 0 | 1 |
| rust | QA-B | std | 2 | 4 | 0 | 0 | 0 | 1 |
| rust | QA-C | omni | 5 | 1 | 0 | 0 | 0 | 1 |
| rust | QA-D | omni | 8 | 1 | 0 | 0 | 0 | 5 |
| rust | QA-D | std | 8 | 4 | 1 | 1 | 0 | 18 |
| rust | QA-E | omni | 200 | 1 | 0 | 0 | 0 | 6 |
| rust | QA-E | std | 200 | 0 | 0 | 0 | 0 | 6 |
| rust | K6 | omni | 0 | 0 | 0 | 0 | 0 | 6 |
| ts | QA-A | omni | 4 | 1 | 0 | 0 | 0 | 17 |
| ts | QA-A | std | 2 | 0 | 0 | 0 | 0 | 8 |
| ts | QA-B | omni | 2 | 1 | 0 | 0 | 0 | 1 |
| ts | QA-B | std | 2 | 2 | 0 | 0 | 0 | 1 |
| ts | QA-C | omni | 5 | 1 | 0 | 0 | 0 | 1 |
| ts | QA-D | omni | 8 | 1 | 0 | 0 | 0 | 6 |
| ts | QA-D | std | 8 | 4 | 1 | 1 | 0 | 22 |
| ts | QA-E | omni | 200 | 1 | 0 | 0 | 0 | 7 |
| ts | QA-E | std | 200 | 0 | 0 | 0 | 0 | 6 |
| ts | K6 | omni | 0 | 0 | 0 | 0 | 0 | 6 |

### rust std: failed checks (the baseline; not judged)

- QA-A/npm-test-cut: no return within 13s
- QA-D/daemon: no return within 13.5s

### ts std: failed checks (the baseline; not judged)

- QA-D/daemon: no return within 13500 ms
