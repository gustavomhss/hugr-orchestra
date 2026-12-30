# HuGR Fabric runtime

A command can finish while a descendant is still running. Fabric tracks the
command's exit, output and tree cleanup separately. A managed job keeps its
slot until the owner has evidence that the whole tree stopped or never started.

This directory contains the unpublished C1 workspace. Install the candidate
`fabric` binary and `hugr-fabric-supervisor` together in a private directory.
Use the matching binaries from a single CI build. On Windows both end in
`.exe`. No daemon or project configuration is required for a private command.

## Run a program

```sh
fabric run -- git status --short
fabric pipe -- git ls-files :: node count-files.mjs
```

The second example assumes a program that reads filenames from stdin.
The first `--` ends Fabric options. Each subsequent standalone `::` starts
a pipeline stage. Inside a pipeline `--literal` quotes exactly one argument,
so `--literal ::` passes the separator through. Each stage receives its own
argument vector. A failure upstream remains a failure even if the last
program succeeds. The final stdout goes to stdout and stage diagnostics
go to stderr. A timeout covers the entire request.

## Work across sessions

The following example uses a private local directory controlled by the
operator. The shell variables just capture IDs printed by the CLI.
On Windows, use a fixed local volume with a private directory and the same
user account. On macOS the host needs a signed application identifier and
matching Keychain access group. An unsigned debug CLI cannot create a managed
origin there. Private runs and pipelines work without an origin.

```sh
export HUGR_FABRIC_ORIGIN="$HOME/.fabric-checkout"
export HUGR_FABRIC_SLOTS=4
mission=$(fabric mission new "Check checkout" --concurrency 3 --reserve-interactive 1)
build=$(fabric session new "Build" --mission "$mission")
review=$(fabric session new "Review" --mission "$mission")
fabric run --name B3 --session "$build" -- git status --short
fabric status B3
fabric resources
fabric session close "$build"
fabric session list
```

The destination limit defaults to the parallelism available to the host.
Mission budgets apply in addition to that limit. The reservation in this
example keeps one of the three mission slots available for interactive
requests. Named commands and pipelines use ordinary capacity by default.
The local operator can use `--interactive` before `--` for a named request
that needs the reserved capacity. Closing the build
session leaves the review session and the mission intact.

Keep the origin and request key before submitting work. A repeated key with
the same intent retrieves the existing record. A changed intent conflicts.
A missing record, disconnected observer or lost reply cannot prove that a
command never started. Inspect the original key before deciding what to do.
The journal does not store the command line, stdin, stdout or stderr.
Final result metadata is retained for at least 24 hours. Pruning leaves
the request identity and outstanding obligations intact.

## Start a local service

```sh
fabric up api --session "$review" --ready /health -- bun run api
```

This assumes the application listens on the supplied `PORT` and responds
to an HTTP GET on `/health` with status 200. The foreground host waits up to
30 seconds by default. Use `--timeout-ms` to choose a different deadline.
Omit `--ready` to track startup without asserting readiness. Enter `status`,
`logs` or `stop` on the host's stdin. The CLI targets the displayed attempt
when stopping. Service definitions, dependencies, reuse and recovery live
in the [service owner](services/host.rs).

## Host and client boundaries

- Private commands and pipelines use the [Core](execution/private/mod.rs)
  directly. [Pipelines](execution/pipeline/mod.rs) connect stages with native
  pipes. The supervisor owns creation and tree control on every platform.
- A [managed host](owner/managed/mod.rs) holds an exclusive local writer
  lock. The [admission queue](admission/queue/mod.rs) checks budgets and
  the current session binding. The [journal](storage/journal/mod.rs)
  persists obligations before dispatch. Work keeps running when an observer
  leaves the host. [B3](tests/b3.rs) exercises the last-slot boundary.
- The standalone named CLI is itself a foreground host. An unrelated CLI
  cannot attach to a busy origin by naming the directory. For concurrent
  participants, the trusted host grants access over a
  [private connection](transport/link/mod.rs). A child CLI uses private
  stdin and stdout for this protocol and stderr for the operator.
  [The observer test](tests/host_link.rs) also exercises Node and Python.
- Keyboard grants bind a participant, connection and control version to
  an attempt. A transfer requires the currently valid version. A notice
  requests attention. It does not establish control or prove an application
  decision. The host retains the [keyboard](transport/terminal/mod.rs).
- [The ABI](abi/lib.rs) negotiates a versioned function table before use.
  The [Rust](sdk/rust/lib.rs), [TypeScript](sdk/typescript/README.md) and
  [Python](sdk/python/README.md) candidates consume that interface.
  A standalone SDK cannot grant itself permissions. The
  [agent adapter](sdk/agent/index.mjs) summarizes authorized results and
  separates first submission from observation by the original key.

## Qualification boundaries

The [native gate](../scripts/ci.mjs) builds the candidate and checks real
consumers, output, process custody and recovery. The [musl matrix](qa/consumers/musl.mjs)
uses the native Alpine contract jobs. Inspect each target independently.

The [D05 process test](tests/recovery_cut.rs) interrupts a process after
an observed effect. A host failure, system interruption and physical loss of
power require distinct evidence. The [evaluator controls](qa/evidence/controls.test.mjs)
are synthetic. They do not establish system or power-loss durability.
Boot-based settlement requires an independent host attestation of the same
destination. Windows boot evidence remains unqualified. The
[experimental independent link](transport/link/qualification/README.md)
has its own dependency graph and tests and is unavailable to production clients.

### Reading candidate evidence

A full manual native run exercises debug and release builds from the same
revision. For each platform, check the installed receipt, both package
versions, offline consumer logs and artifact hashes. The Rust local registry
and npm and wheel candidates are disposable. Two versions containing the
same native bytes test packaging and relocation. Cross-version migration
requires a preserved earlier build. The [continuity probe](qa/qualification/continuity.mjs)
accepts baseline and candidate binary directories in that order. Hosted
Linux and Windows use debug and release by default. The unsigned macOS
gate checks refusal. A signed host with its real Keychain group must also
demonstrate lock, failed access, unlock and lookup of the original key.

The [process collector](qa/evidence/process-cut.mjs) binds D01–D08 to
one CI attempt and checks separate observations for activation, admission,
dispatch, result, WAL and settlement. D05 holds the writer between the
fixture effect and its attempt record. The control waits for that record.
These are instrumented tests with a disposable private store. Keep separate
receipts for the unmodified package, dedicated system reset and physical
power loss. An observer outside the target must survive the latter two.
A passing process suite alone does not certify either fault class.

Import times, latency samples, memory, event-loop progress and agent response
bytes are diagnostics. Human first-use decisions, README task completion,
model-specific token counts and comparative performance need their own
observations. A missing measurement remains unqualified.
