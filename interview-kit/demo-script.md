# 3-minute demo script

Goal: show, live, (1) Lean shrinking real output, (2) Orchestra's review gate, (3) Fabric killing a process tree. Prereqs: `hugr-lean` installed, Orchestra repo checked out, example log ready.

## 0:00–1:00 — HuGR Lean (the money number)

1. `hugr-lean filter <github-actions.log> --receipt` — show the receipt id.
2. Point at the summary: counts and durations only, **3,291 tokens from 2.03M (99.8% fewer)** on the recorded log; Node example: 3,406 → 54 tokens, all 62 test outcomes.
3. `hugr-lean recall "$id" --test "legacy bookmarks" --context 0` — pull one failure out of the saved original, byte-for-byte. No model was called; the original never left the machine.

Say: “Mechanical reduction is measured here. The causal study is separate and honest — some tasks save less, a few cost more when the model reopens the original. The benchmark doc shows both.”

## 1:00–2:00 — Orchestra gate

1. Describe a task to Maestro; show the plan split into scoped work packages.
2. Show a diff landing in the reviewer seat (no shell/edit powers) and the relay ledger entry for each control.
3. Show merge blocked until human approval; approve once, live.

Say: “The agent that wrote the code cannot approve it. The ledger is append-only and verifiable offline.”

## 2:00–3:00 — Fabric process tree

1. Spawn a shell command that itself spawns a child that ignores SIGTERM and writes heartbeats to a file.
2. Cancel/timeout from TypeScript; show the whole tree gone, heartbeat stopped, no orphans.
3. Mention the same conformance scenario runs on Linux/macOS/Windows.

Close: “Lean cuts cost, Orchestra cuts risk, Fabric makes both safe to run unattended. All three are open source; the benchmarks are in-tree and rerunnable — evidence.md indexes them.”
