# hugr-omni

Run processes and terminals from TypeScript (Node, Bun, Deno), with a native supervisor that owns their
lifecycle. Enable automatic Linux Bash work sessions for ordinary commands and agents. The standalone service
requires no Orchestra installation. Platform and runtime qualification follows the identified artifact receipts
in [RELEASING.md](RELEASING.md).

The TypeScript package [hugr-omni 0.1.0](https://www.npmjs.com/package/hugr-omni/v/0.1.0) is available on npm.
The Rust core is available from this repository. Python and crates.io packages are planned for v0.2.

- `run` / `spawn` resolve `npm` the same way everywhere, never use a shell, and stop the **whole process tree** on
  stop, timeout, cancel or scope exit.
- Pseudo-terminals (openpty / ConPTY) that never hang on exit.
- One native Rust core, thin packages per language, one shared conformance suite.

## Standalone service and work sessions (preview)

The [installation](#install) includes the `omni` CLI. For optional Linux Bash sessions, make sure the
installed CLI is on your PATH. A local npm install puts it in `node_modules/.bin`. Run these commands once.

```sh
omni install
omni sessions enable --shell bash
```

Open a new interactive Bash terminal, then run your programs and agents as usual. The session starts in a
systemd user service, and its descendants inherit the same cgroup. When the root shell exits or crashes,
systemd stops the remaining session processes. No per-command prefix, agent adapter or SDK import is required.
`omni ps` distinguishes verified **managed** session members from other **observed** processes;
`omni sessions list` lists the sessions, and `omni sessions stop <id>` stops one explicitly.

The first managed boundary is a new interactive Bash work session on Linux with systemd >=254 and cgroup v2.
A child agent exiting while its parent shell stays alive does not end that session. Existing processes and work
launched outside it remain observed. Restarting the observer preserves running sessions; a terminal bridge
disconnect is distinct from root exit and does not guarantee cleanup by itself.

The existing SDK below retains its own managed-child guarantees. macOS discovery and LaunchAgent installation
are experimental. Managed sessions currently require Linux; Windows service activation is unavailable. See the
[service guide](docs/guide/service.md) for installation, disable, privacy, platform evidence and precise limits.

## Install

Choose the command for your runtime from your project directory.

```sh
npm install --save-exact hugr-omni@0.1.0  # Node
bun add --exact hugr-omni@0.1.0           # Bun
deno add npm:hugr-omni@0.1.0              # Deno
```

The distribution declares Node 22+, Bun and Deno on Windows (x64, arm64), macOS (arm64, x64) and Linux
(x64 and arm64 with glibc, plus musl for Node and Bun on Alpine). Keep optional dependencies enabled so
the package manager can install the native package for your platform. Installing the package leaves
the observer and automatic sessions disabled. K4 performance qualification remains inconclusive for 0.1.0.

## Quickstart

In a project that has an `npm run dev`:

```ts quickstart
import { run, spawn } from "hugr-omni";

const r = await run("git", ["status", "--short"], { timeoutMs: 10_000 });
console.log(r.success, r.stdout);

await using server = spawn("npm", ["run", "dev"]);
for await (const line of server.lines()) if (line.text.includes("ready")) break;
console.log(await server.processes()); // every process the server started, with parent links
// leaving the scope stops the server and everything it started
```

`run` finishes and returns everything (`stdout` and `stderr` are strings; `text: false` gives bytes); `spawn` streams,
writes, waits and stops. A non-zero exit is a result, not an exception; every failure to start is an `OmniError` with a
`code`.

CommonJS works too: `const { run, spawn } = require("hugr-omni")`. `await using` needs Node 24+, Bun, Deno, or TypeScript
5.2+ compiling for Node 22; elsewhere write `try { ... } finally { await server.stop(); }`.

The [recipes for agents](docs/guide/recipes.md) are runnable code for a dev server, tests with a timeout, an interactive
terminal and cleanup, and for the options you look for next: `env`, `inheritEnv`, `cwd`, `stdin`, `mergeStderr`,
reading a result, a shell in a terminal.

## From Rust

The core is a Rust crate with the same options (`timeout`, `grace`, `cancel_on`, `pty`, ...). Depend on this repository
with git, plus `tokio` with the features `#[tokio::main]` needs:

```toml
[dependencies]
hugr-omni = { git = "https://github.com/gustavomhss/hugr-omni" }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

Cargo does not build another crate's binary, and the supervisor creates every child, so build it in a checkout:

```sh
cargo build --release -p omni-supervisor
```

Then put `target/release/hugr-omni-supervisor` next to your executable, or point `HUGR_OMNI_SUPERVISOR` at it.

```rust quickstart
use hugr_omni::Command;

#[tokio::main]
async fn main() -> Result<(), hugr_omni::Error> {
    let out = Command::new("git").args(["status", "--short"]).run().await?;
    println!("{} {}", out.exit.success(), out.stdout);
    Ok(())
}
```

## How it compares with the standard library

`qa/run` runs the same real workloads through hugr-omni and through each language's standard library (test suites of
real projects, a Vite dev server, misbehaving programs, a 200-command agent loop) and reports processes left running,
hangs, stop latency and lost output. See [qa/README.md](qa/README.md) for how to run it and
[docs/acceptance.md](docs/acceptance.md) for the KPIs the first release is judged on. Numbers are per OS and come from
CI, not from this file.

## Working on it

The gate is `node scripts/ci.mjs`; it drives `cargo` itself. The `omni` workflow (`.github/workflows/omni.yml`
in the Orchestra repository) runs it on Linux, Windows and macOS when dispatched manually or for epic-labeled
pull requests that touch `native/omni`. The separate `omni-release-linux` workflow prepares candidate packages
and installed-consumer evidence on Linux. The [release report](docs/evidence/release-2026-12-03/README.md)
identifies the specific source and artifacts tested. Start from
[AGENTS.md](AGENTS.md) and [PLAN.md](PLAN.md). `scripts/readme-check` runs every quickstart in this file, so keep
exactly one `ts quickstart` and one `rust quickstart` block.

## In Orchestra

Orchestra starts child processes through `packages/core/src/omni.ts`, the only file that imports `hugr-omni`; it is
behind the `ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER` flag (`0`, `1` or `strict`). The desktop app ships the addon and the
supervisor as resources, and `script/omni-mirror.sh` publishes this folder to a read-only mirror. The user guide is
[docs/guides/omni.md](../../docs/guides/omni.md); the integration notes are in
[docs/orchestra-integration.md](docs/orchestra-integration.md).

## Read on

- [Recipes for agents](docs/guide/recipes.md): dev server, tests, terminal, cleanup, options, results, a shell.
- [API contract](docs/api-contract.md): every function, option and result field, and what each promises.
- [GUARANTEES.md](GUARANTEES.md): what holds on each OS, and the test or measurement that proves it.
- [docs/acceptance.md](docs/acceptance.md): the contract items and the KPIs that decide the first release.

## License

Licensed under either of [Apache License, Version 2.0](LICENSE-APACHE) or [MIT license](LICENSE-MIT)
at your option.
