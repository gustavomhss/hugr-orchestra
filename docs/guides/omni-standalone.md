# Use Omni standalone

Omni now has a standalone service entry point, automatic Linux work sessions and its process SDK. Run
`omni install` and `omni sessions enable --shell bash` once, then open a new interactive Bash terminal.
Programs and agents started in that terminal inherit its managed session. `omni ps` discovers accessible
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

The [Linux service receipt](../../native/omni/docs/evidence/service-2026-12-02/README.md) identifies the tested
candidate, tarballs and real systemd acceptance. The separate
[automatic-session evidence](../../native/omni/docs/evidence/session-2026-12-02/README.md) records the ownership
mechanism and installed-product qualification status. The SDK examples below retain their separate execution status.

The source-based SDK examples below are a separate path for applications that need to create and own managed
process trees. Their pinned baseline predates the service and demonstrates only the SDK.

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

## Try the standalone library from source

The [Omni README](../../native/omni/README.md) currently marks TypeScript v0.1 as **pre-release and not yet
published**. Public npm availability has not been verified for this guide. The steps below use a checkout and
do not depend on a published npm package.

You need Node.js 22 or later, Git, Rust through rustup, and your platform's native build tools. Rustup reads
the version in [rust-toolchain.toml](../../native/omni/rust-toolchain.toml).
Use a fresh checkout with no `HUGR_OMNI_ADDON`, `HUGR_OMNI_SUPERVISOR` or `CARGO_TARGET_DIR` override:

```sh
git clone https://github.com/gustavomhss/hugr-omni.git
cd hugr-omni
git checkout --detach f5c8a8fbace3937e06d35236ba0cd36acf54e859
cargo build --locked --release -p hugr-omni-node -p omni-supervisor
```

Alternatively, use a separate, clean Orchestra checkout at `fc8ae331eb481432f70208beb061bcbb63d1776c`
and run the commands from `native/omni`. Avoid reusing an older build directory: the loader checks debug
artifacts before release artifacts. The pinned mirror above has the same source tree as this Orchestra revision.
The build creates the native addon and supervisor in `target/release`. The JavaScript binding can load that
checkout build directly; the examples use `.mjs` files so Node can run top-level `await` without a TypeScript
compiler. Save both example files in the Omni root, alongside `Cargo.toml`.

### 1. Run a command and collect its result

Save this as `run-git.mjs`:

```js
import omni from "./bindings/node/index.js";

const result = await omni.run("git", ["status", "--short"], {
  timeoutMs: 10_000,
});

console.log({ success: result.success, reason: result.reason, exitCode: result.exitCode });
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
```

Run `node run-git.mjs` from the Omni root. `run()` waits for completion and returns stdout, stderr and status.
A command that exits unsuccessfully returns `success: false`; inspect `reason` and `exitCode`. Failure to start,
such as Git not being found, rejects with an `OmniError`. A timeout returns `reason: "timeout"`.

### 2. Own a running process and stop it explicitly

Save this as `own-process.mjs`. It starts a small Node process that announces readiness and stays running:

```js
import omni from "./bindings/node/index.js";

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

## Prepare a package for another project

The direct source build above is for a local trial. Distributable packages use an explicit platform build and
the existing packaging script. For example, on an Intel Mac, from the Omni root:

```sh
node scripts/build-artifacts.mjs darwin-x64
node bindings/node/npm/pack.mjs dist darwin-x64
```

This writes the main package and the selected native platform package to `dist/tarballs`. It does not publish
either package. Other platform IDs and required build tools are documented in the
[packaging guide](../../native/omni/bindings/node/npm/README.md). A release must prove clean installation of the
paired packages in CI; the main JavaScript tarball alone does not contain the native addon or supervisor.

## Verification status

This guide was checked against source at Orchestra `fc8ae331eb481432f70208beb061bcbb63d1776c`, including the
[binding](../../native/omni/bindings/node/index.js), [TypeScript surface](../../native/omni/bindings/node/index.d.ts),
[flag parser](../../packages/core/src/flag/flag.ts) and [spawner adapter](../../packages/core/src/omni-spawner.ts).
The examples and build commands have **not been executed as part of preparing this guide** (`NOT_RUN`).
The [API contract](../../native/omni/docs/api-contract.md) defines behavior; platform claims require the evidence
listed in [GUARANTEES.md](../../native/omni/GUARANTEES.md).
