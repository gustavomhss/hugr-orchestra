# native/omni/qa

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Each workload runs in two arms: **omni** (`hugr_omni` in Rust, the `hugr-omni` package in TS) and **std** (`std::process` in Rust; `child_process` in TS), written the way a caller without hugr-omni writes them: collect the output until the pipes close, a timeout or a cancellation kills the root (Rust std's only stop; Node: SIGTERM, then SIGKILL after the grace), Node's stdin left open as its default. The only addition to the std arm: on Unix its root starts its own process group, which changes nothing about what `kill` reaches but lets the oracle find its descendants.
  Source: git "native/omni/qa/README.md" @ aa397779c3bd63e6478e440f965470546dbd323f L25–30

- Needs: the Rust toolchain of the repository, Node 22+ with npm, git, and network on the first run of each OS (to fetch the pinned workloads). The TS arm also builds the Node addon (`cargo build --release -p hugr-omni-node`); a missing addon or Node stops the run (exit 2), it never skips the arm. The report prints the load average at the start and the end: K4 is a latency, decided on quiet CI release builds per OS (Linux the reference), and a loaded machine's figure is reported, not decisive (PLAN, decision log).
  Source: git "native/omni/qa/README.md" @ aa397779c3bd63e6478e440f965470546dbd323f L17–21

- On Windows: `.\qa\run.ps1 --quick`. It writes `qa/out/report.md` (also printed), `qa/out/report.json` and each runner's stderr in `qa/out/logs/`. Exit 0 only when omni meets every target below, the oracle's control passed and no omni check failed; exit 1 otherwise; exit 2 when the harness could not run (build, fetch).
  Source: git "native/omni/qa/README.md" @ aa397779c3bd63e6478e440f965470546dbd323f L13–15

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
