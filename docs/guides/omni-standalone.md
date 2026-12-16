# Use Omni standalone

[Fabric](https://github.com/gustavomhss/hugr-fabric) owns the product, roadmap, CI and releases.
The [installed SDK examples](../../native/omni/docs/guides/omni-standalone.md) travel with the
[revision consumed by Orchestra](../../native/omni-source.json).

Use the [process SDK](#install-omni-010) directly from your project. For automatic Linux work sessions,
make the installed `omni` executable available on your PATH, run `omni install` and
`omni sessions enable --shell bash` once, then open a new interactive Bash terminal.
Programs and agents started in that terminal inherit its managed session. `omni ps` discovers accessible
processes and distinguishes `managed` members from external `observed` processes. No agent adapter or
per-command prefix is required.

The [published npm package](https://www.npmjs.com/package/hugr-omni/v/0.1.0) includes the preview service.
Follow the [native service guide](../../native/omni/docs/guide/service.md) for activation and removal.
Automatic sessions require Linux, cgroup v2, a working systemd user manager version 254 or newer and the
supported Bash startup files. The session root is the Bash process: its exit or crash triggers cleanup of the
remaining session members. Exiting one child agent while Bash remains open does not end the session.
Observer restart preserves running sessions. External processes remain `observed`, with no managed tree
cleanup or captured output. Existing processes and launches outside that terminal boundary do not become
managed; another shell started inside a managed session inherits its membership. Automatic onboarding itself
supports Bash. macOS service support is experimental; Windows service activation is unavailable.

The [Linux service receipt](../../native/omni/docs/evidence/service-2026-12-02/README.md) identifies the tested
candidate, tarballs and real systemd acceptance. The separate
[automatic-session evidence](../../native/omni/docs/evidence/session-2026-12-02/README.md) records the ownership
mechanism and installed-product qualification status. The SDK examples below retain their separate execution status.

The SDK examples below use the installed package in a separate consumer project. They are for applications
that need to create and own process trees explicitly; ordinary commands in an enabled Bash session do not need
these imports.

## The process SDK

Omni is a library for starting, observing and stopping operating-system processes. Your program calls it when it
needs to run Git, a test runner, a language server or a development server. It supplies the process lifecycle;
your application still decides what to run and what the result means.

For example, a test runner can start a server, which starts more processes. Waiting for the first process to exit
does not tell you that its descendants have stopped. Omni gives that work an owner and a `stop()` operation for
the supervised tree, with the platform-specific limits in [GUARANTEES.md](../../native/omni/GUARANTEES.md).

## If you already use Orchestra

Orchestra calls Omni through its process services and terminal backend. In a build that includes Omni, the
default is on; ordinary use does not require importing the library or starting its supervisor yourself.
The environment variable `ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER` controls the integration:

| Value | Integration behavior |
| --- | --- |
| Unset or `1` | Use Omni; delegate unsupported process options to the legacy spawner. |
| `strict` | Use Omni and refuse those unsupported options. |
| `0` or an empty value | Use the legacy spawner. |
| Any other value | Use the legacy spawner and warn. |

Builds that explicitly exclude Omni use the legacy spawner. The current unsupported options include piped
commands (`pipeTo`), inherited stdio, extra file descriptors and kill signals other than SIGTERM/SIGKILL.
There are also explicit exceptions in [the spawn allowlist](../../script/spawn-allowlist.json), so the switch does
not mean every process in every subsystem uses Omni. The separate `ORCHESTRA_AGENT_TERMINAL` flag controls the
agent's visible terminal mode; it is not the switch that enables Omni.

## Install Omni 0.1.0

Start in an empty directory with Node.js 22 or later, Git and npm available.

```sh
npm init -y
npm install --save-exact hugr-omni@0.1.0
```

The package manager selects the native package for your OS, CPU and libc. The
[packaging guide](../../native/omni/bindings/node/npm/README.md) lists the eight targets.
The main package carries the JavaScript SDK and CLI, while the native package carries
its addon, supervisor and observer executable. Installation does not activate the observer or sessions.
For those features, use the local CLI at `./node_modules/.bin/omni` and follow the service guide above.

Run `git init` in this consumer project, then save the two files below there. Both examples import `hugr-omni`
from the installed package, without a source-checkout fallback. They use `.mjs` so Node runs top-level `await`
without a TypeScript compiler. Do not set `HUGR_OMNI_ADDON` or `HUGR_OMNI_SUPERVISOR` for this installed trial.

### 1. Run a command and collect its result

Save this as `run-git.mjs`:

<!-- omni-installed-example: run-git.mjs -->
```js
import omni from "hugr-omni";

const result = await omni.run("git", ["status", "--short"], {
  timeoutMs: 10_000,
});

console.log({ success: result.success, reason: result.reason, exitCode: result.exitCode });
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
```

Run `node run-git.mjs` from the consumer project. `run()` waits for completion and returns stdout, stderr and status.
A command that exits unsuccessfully returns `success: false`; inspect `reason` and `exitCode`. Failure to start,
such as Git not being found, rejects with an `OmniError`. A timeout returns `reason: "timeout"`.

### 2. Own a running process and stop it explicitly

Save this as `own-process.mjs`. It starts a small Node process that announces readiness and stays running:

<!-- omni-installed-example: own-process.mjs -->
```js
import omni from "hugr-omni";

const child = omni.spawn(process.execPath, [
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

Pass the command and each argument separately. Omni does not interpret your arguments as a shell expression.
It is a process-management library, not a security sandbox: on Unix, a descendant can deliberately leave the
tracked session, and killing the supervisor has different consequences across platforms.

## Build packages in CI

The [Fabric Linux qualification workflow](https://github.com/gustavomhss/hugr-fabric/blob/main/.github/workflows/qualification.yml) uses
`scripts/build-artifacts.mjs`, `bindings/node/npm/pack.mjs` and `verify.mjs`. It retains source identity,
binary and tarball hashes, ABI checks and installation receipts. Its SDK proof runs finite output and nonzero
exit, typed startup errors, timeout cleanup, streaming tree stop and a real PTY through the installed package.
Node runs the two marked blocks above verbatim and records their hashes. Bun and Deno use the common SDK
scenarios; these Node examples are explicitly not their guide qualification. Deno is not a musl target.

Selecting one target for a qualification run preserves all eight native optional dependencies in the main
manifest. The [release runbook](../../native/omni/RELEASING.md) describes how to verify each package.

## Historical source-only trial

The original guide was inspected against Orchestra `fc8ae331eb481432f70208beb061bcbb63d1776c` and the equivalent
mirror `f5c8a8fbace3937e06d35236ba0cd36acf54e859` on 2026-12-02. That route used a clean checkout, Rust through
rustup, native build tools and `cargo build --locked --release -p hugr-omni-node -p omni-supervisor`, then imported
`./bindings/node/index.js` from examples saved in the Omni root. It predates the service and is historical SDK
source guidance. Those original source commands were
`NOT_RUN` when that guide was prepared.

## Verification status

The [registry smoke test](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47450615176)
installed `hugr-omni@0.1.0` from npm in a clean Linux x64 glibc project. Node 22 launched a supervised
process and verified its output. The [content lock](../../native/omni/docs/evidence/releases/0.1.0/scoped-release-lock.json)
lists the main package and all eight native archives. K4 performance qualification remained inconclusive.

An earlier installed SDK candidate passed on all four Linux package variants at source
`dae640394db3a2b23fecaa3878b0d30c79687e2f`, version `0.1.0`. The
[original receipts and manifest](../../native/omni/docs/evidence/release-2026-12-03/qualified/dae64039/sdk/manifest.json)
identify Node 22 and Bun on x64/arm64 glibc and musl, plus Deno on glibc. Each of those ten consumers passed
the five common SDK cases. Each Node consumer also passed both Worker policy controls and both marked
examples above, executed verbatim. The Node 24 contract/idiom checks used the source build; they are separate
from the installed Node 22 proof. Deno on musl and Bun/Deno executions of the Node-only examples remain N/A.

The [earlier release evidence](../../native/omni/docs/evidence/release-2026-12-03/README.md) records
source suites and service/session receipts for the specific builds tested. The
[API contract](../../native/omni/docs/api-contract.md) defines behavior, and
[GUARANTEES.md](../../native/omni/GUARANTEES.md) states the evidence scope per platform.

## Updating the Orchestra copy

Propose source changes in Fabric. Orchestra's [daily sync](../../.github/workflows/fabric-sync.yml)
compares the recorded revision with Fabric main. When an update is available, open the compare link
in the run summary to review the generated branch against dev. The sync job only writes review
branches here. A manual dispatch verifies the current pin without proposing an update.

Check the upstream diff and the consumer integration in the PR. Complete the required Genesis
documentation review for affected inputs and retain those updates outside `native/omni`.
The source check compares the Git tree including file modes, validates the pinned commit against
Fabric main and rejects backwards updates. Keep adapters and Orchestra-specific changes outside
that copy. Fabric publication proceeds independently.
