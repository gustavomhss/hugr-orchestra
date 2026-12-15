# Use HuGR - Fabric standalone

Fabric now has a standalone service entry point, automatic Linux work sessions and its process SDK. Run
`hugr-fabric install` and `hugr-fabric sessions enable --shell bash` once, then open a new interactive Bash terminal.
Programs and agents started in that terminal inherit its managed session. `hugr-fabric ps` discovers accessible
processes and distinguishes `managed` members from external `observed` processes. No agent adapter or
per-command prefix is required.

The service is a pre-release implementation, not a published release. Follow the
[native service guide](../../native/omni/docs/guide/service.md) for candidate/source installation and removal.
Automatic sessions require Linux, cgroup v2, a working systemd user manager version 254 or newer and the
supported Bash startup files. The session root is the Bash process: its exit or crash triggers cleanup of the
remaining session members. Exiting one child agent while Bash remains open does not end the session.
Observer restart preserves running sessions. External processes remain `observed`, with no managed tree
cleanup or captured output. Existing processes and launches outside that terminal boundary do not become
managed; another shell started inside a managed session inherits its membership. Automatic onboarding itself
supports Bash. macOS service support is experimental; Windows service activation is unavailable.

The following receipts cover the earlier Omni packages. Fabric requires fresh qualification.
The [Linux service receipt](../../native/omni/docs/evidence/service-2026-12-02/README.md) identifies the tested
candidate, tarballs and real systemd acceptance. The separate
[automatic-session evidence](../../native/omni/docs/evidence/session-2026-12-02/README.md) records the ownership
mechanism and installed-product qualification status. The SDK examples below retain their separate execution status.

The SDK examples below use the installed package in a separate consumer project. They are for applications
that need to create and own process trees explicitly; ordinary commands in an enabled Bash session do not need
these imports.

## The process SDK

Fabric is a library for starting, observing and stopping operating-system processes. Your program calls it when it
needs to run Git, a test runner, a language server or a development server. It supplies the process lifecycle;
your application still decides what to run and what the result means.

For example, a test runner can start a server, which starts more processes. Waiting for the first process to exit
does not tell you that its descendants have stopped. Fabric gives that work an owner and a `stop()` operation for
the supervised tree, with the platform-specific limits in [GUARANTEES.md](../../native/omni/GUARANTEES.md).

## If you already use Orchestra

Orchestra calls Fabric through its process services and terminal backend. In a build that includes Fabric, the
default is on; ordinary use does not require importing the library or starting its supervisor yourself.
The environment variable `ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER` controls the integration:

| Value | Integration behavior |
| --- | --- |
| Unset or `1` | Use Fabric; delegate unsupported process options to the legacy spawner. |
| `strict` | Use Fabric and refuse those unsupported options. |
| `0` or an empty value | Use the legacy spawner. |
| Any other value | Use the legacy spawner and warn. |

Builds that explicitly exclude Fabric use the legacy spawner. The current unsupported options include piped
commands (`pipeTo`), inherited stdio, extra file descriptors and kill signals other than SIGTERM/SIGKILL.
There are also explicit exceptions in [the spawn allowlist](../../script/spawn-allowlist.json), so the switch does
not mean every process in every subsystem uses Fabric. The separate `ORCHESTRA_AGENT_TERMINAL` flag controls the
agent's visible terminal mode; it is not the switch that enables Fabric.

## Try the installed candidate

The current source version is `0.1.0`, a pre-release candidate. Use the main tarball and the native tarball from
one identified qualification run; do not assume that a registry package with the same name is this candidate.
The [release runbook](../../native/omni/RELEASING.md) identifies the required source, package and runtime receipts.
A Linux qualification does not establish macOS or Windows support for that candidate.

Create a separate directory with Node.js 22 or later, Git and npm. Run `npm init -y` and install the two downloaded
tarballs. For Linux x64 with glibc, replacing the absolute paths with your downloaded artifacts:

```sh
npm install --ignore-scripts --offline /absolute/path/hugr-fabric-linux-x64-gnu-0.1.0.tgz /absolute/path/hugr-fabric-0.1.0.tgz
```

Use the native package matching your CPU and libc; the [packaging guide](../../native/omni/bindings/node/npm/README.md)
lists the eight targets. The main package carries the JavaScript SDK and CLI, while the native package carries
its addon, supervisor and observer executable. Installation does not activate the observer or sessions.
For those features, follow the service guide above after making the installed `hugr-fabric` executable available.

Run `git init` in this consumer project, then save the two files below there. Both examples import `hugr-fabric`
from the installed package, without a source-checkout fallback. They use `.mjs` so Node runs top-level `await`
without a TypeScript compiler. Do not set `HUGR_FABRIC_ADDON` or `HUGR_FABRIC_SUPERVISOR` for this installed trial.

### 1. Run a command and collect its result

Save this as `run-git.mjs`:

<!-- fabric-installed-example: run-git.mjs -->
```js
import fabric from "hugr-fabric";

const result = await fabric.run("git", ["status", "--short"], {
  timeoutMs: 10_000,
});

console.log({ success: result.success, reason: result.reason, exitCode: result.exitCode });
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
```

Run `node run-git.mjs` from the consumer project. `run()` waits for completion and returns stdout, stderr and status.
A command that exits unsuccessfully returns `success: false`; inspect `reason` and `exitCode`. Failure to start,
such as Git not being found, rejects with a `FabricError`. A timeout returns `reason: "timeout"`.

### 2. Own a running process and stop it explicitly

Save this as `own-process.mjs`. It starts a small Node process that announces readiness and stays running:

<!-- fabric-installed-example: own-process.mjs -->
```js
import fabric from "hugr-fabric";

const child = fabric.spawn(process.execPath, [
  "-e",
  "console.log('READY'); setInterval(() => {}, 1000);",
], { timeoutMs: 10_000, graceMs: 500 });

try {
  for await (const line of child.lines()) {
    console.log(line.stream, line.text);
    if (line.text === "READY") break;
  }
  console.log("Supervised processes:", await child.processes());
  // Do the work that needs this process here.
} finally {
  const exit = await child.stop();
  console.log("Stopped:", exit.reason);
}
```

Run `node own-process.mjs`. `spawn()` returns a handle immediately. The `finally` block owns cleanup even if
the work throws; the timeout provides another bound. For a real development server, replace `process.execPath`
and the arguments with your server's command and keep the same ownership pattern.

`wait()` observes the root process's exit. `stop()` also ends remaining members of its supervised tree.
Read `child.lines()` or `child.output` through one consumer: leaving that loop detaches it permanently.

## How it works underneath

The JavaScript binding loads a Rust addon. On first use, it starts a separate supervisor that creates the child
processes, records their membership and performs cleanup. You do not run that supervisor manually.
`run()` suits finite commands; `spawn()` suits streaming output, interactive programs and long-lived services.
For a pseudo-terminal, `spawn()` accepts `pty: { cols: 80, rows: 24 }`; its handle also exposes `write()` and
`resize()`. See the [terminal recipes](../../native/omni/docs/guide/recipes.md).

Pass the command and each argument separately. Fabric does not interpret your arguments as a shell expression.
It is a process-management library, not a security sandbox: on Unix, a descendant can deliberately leave the
tracked session, and killing the supervisor has different consequences across platforms.

## Build packages in CI

The canonical [Linux preparation workflow](../../.github/workflows/omni-release-linux.yml) uses
`scripts/build-artifacts.mjs`, `bindings/node/npm/pack.mjs` and `verify.mjs`. It retains source identity,
binary and tarball hashes, ABI checks and installation receipts. Its SDK proof runs finite output and nonzero
exit, typed startup errors, timeout cleanup, streaming tree stop and a real PTY through the installed package.
Node runs the two marked blocks above verbatim and records their hashes. Bun and Deno use the common SDK
scenarios; these Node examples are explicitly not their guide qualification. Deno is not a musl target.

Selecting one target for a qualification run preserves all eight native optional dependencies in the main
manifest. It does not publish anything or reduce the distribution contract. See the release runbook for the
remaining platform and publisher prerequisites.

## Historical source-only trial

The original guide was inspected against Orchestra `fc8ae331eb481432f70208beb061bcbb63d1776c` and the equivalent
mirror `f5c8a8fbace3937e06d35236ba0cd36acf54e859` on 2026-12-02. That route used a clean checkout, Rust through
rustup, native build tools and `cargo build --locked --release -p hugr-omni-node -p omni-supervisor`, then imported
`./bindings/node/index.js` from examples saved in the Omni root. It predates the service and is historical SDK
source guidance, not installation evidence for the current candidate. Those original source commands were
`NOT_RUN` when that guide was prepared.

## Historical Omni verification

The installed SDK candidate passed on all four Linux package variants at source
`dae640394db3a2b23fecaa3878b0d30c79687e2f`, version `0.1.0`. The
[original receipts and manifest](../../native/omni/docs/evidence/release-2026-12-03/qualified/dae64039/sdk/manifest.json)
identify Node 22 and Bun on x64/arm64 glibc and musl, plus Deno on glibc. Each of those ten consumers passed
the five common SDK cases. Each Node consumer also passed both Worker policy controls and both marked
examples as they appeared in that revision, executed verbatim. The Node 24 contract/idiom checks used the source build; they are separate
from the installed Node 22 proof. Deno on musl and Bun/Deno executions of the Node-only examples remain N/A.

The [release evidence](../../native/omni/docs/evidence/release-2026-12-03/README.md) records product K4,
source suites, service/session receipts and the remaining release gates. Earlier observer and session receipts
retain their own source and binary identities. Fabric has new package names and requires its own artifacts, platform qualification, npm authority and publication approval. The
[API contract](../../native/omni/docs/api-contract.md) defines behavior, and
[GUARANTEES.md](../../native/omni/GUARANTEES.md) states the evidence scope per platform.
