# `@orchestra/cli`

The `orchestra` executable. It composes Core, the server, the TUI and the engine adapters into one command: it
launches the terminal UI, runs one-off prompts, manages the background server, and hosts the API server that the
desktop app and the web interface connect to. It is published to npm as a thin shim (`bin/orchestra.cjs`) that
launches the native executable built from this package.

## Who uses it

- People, through the `orchestra` command and the npm package.
- `apps/desktop`, which stages the compiled binary under `resources/cli` and runs it as its server (see
  [desktop startup](../../docs/guides/desktop-startup.md)). By default it is the app's own `orchestra serve` child;
  with `ORCHESTRA_SIDECAR=shared` it is the shared background service, managed through `orchestra service` commands.
- Scripts, through `orchestra serve` and `orchestra run`.

For user-facing usage see [getting started](../../docs/guides/getting-started.md).

## Entry points

- `src/index.ts` assembles the Effect CLI runtime, command handlers, Node services, installation version and the
  `Daemon` service layer.
- `src/commands/commands.ts` is the canonical command and option definition; read it for the exact flags.
- `src/framework/runtime.ts` connects command specs to handler loaders in `src/commands/handlers`. Handlers are
  imported only when their command is selected.
- `src/services/daemon.ts` owns the background server: start, status, stop, health and version checks, registration
  and the server password. State lives in `server.json` and `password` under Core's XDG state path for `orchestra`;
  the password survives restarts.
- `src/omni-entry.ts` is the compiled executable's preflight. It loads the Omni addon and supervisor, then imports
  `src/index.ts`.
- `bin/orchestra.cjs` resolves the installed native executable (or `ORCHESTRA_BIN_PATH`), forwards arguments and
  signals, and returns the child exit status.

Without a subcommand the CLI gets a Daemon transport, starts the background server if needed, and launches the TUI.

Top-level commands: `run`, `attach`, `web`, `serve`, `service` (`start`, `restart`, `status`, `stop`, `password`),
`session`, `models`, `providers`, `mcp`, `agent`, `stats`, `plugin`, `pr`, `db`, `export`, `import`, `upgrade` and
`uninstall`. `web` starts the server and opens the browser for people; `serve` is the headless server for scripts
(default host `127.0.0.1`, first free port from 4096, `--register` publishes it to the service registration file);
`attach <url>` connects to a running server. `api`, `debug`, `toolkit` and `acp` are hidden from `--help` but run
by name. `run` shows only its common flags in `--help`; the rest are hidden.

`web` and `serve` serve the built web UI from `ORCHESTRA_WEB_UI_DIR`, a `web` folder next to the executable, or
`apps/web/dist`.

## Commands

From this directory:

```sh
bun run dev              # run src/index.ts
bun run build --single   # build for the host OS and architecture
bun typecheck
```

Tests run on CI from the repository root: `bun run test:ci cli [test files]`.

`build` runs `script/build.ts`. Without `--single` it builds the closed target matrix in `script/targets.ts`;
`--target <name>` selects one entry from it.

## Packaging

The build stages beside the executable, so a packaged CLI fetches nothing at run time: the Omni addon
(`hugr_fabric.node`) and supervisor when enabled, tree-sitter native files under `bin/tree-sitter`, and the pinned
ripgrep and its license under `bin/ripgrep`. Release Omni inputs come from `OMNI_ARTIFACTS`; `--single` can use this
checkout's Omni build. Source runs find ripgrep on `PATH`, in a previous download, or through the pinned download
that Core provides.

### Native Bash capture and Lean

The installed CLI runs the native `bash` tool through the project's `shell` setting and captures its
output through the process service. The bundled Lean engine applies the project's `tool_output.lean`
preferences to the captured result. The Lean dashboard reports the savings from that projection.

On macOS and Linux with Node.js 22.15 or newer, standalone HuGR Lean 0.6.0 can filter foreground native
`bash` calls when Orchestra resolves the default `sh` through `PATH`. Install `hugr-lean@0.6.0`, run `hugr-lean on`
once, and start Orchestra Desktop normally or start the CLI from a fresh Bash or Zsh login shell. The
Desktop loads the login shell environment before starting its local server. Explicit shell settings and
sandboxed calls use their configured or system shell. To use the standalone filter on its own, turn the
bundled filter off in the project's Lean dashboard.

## Limits

- Omni is disabled for Linux musl and Windows ARM64; tree-sitter is not shipped for musl; no pinned ripgrep bundle
  exists for Linux ARM64 musl. The target list does not imply universal CPU, OS or libc support.
- With `RIPGREP_BUNDLED=false`, the packager (for example Nix) must put `rg` on `PATH`.
- Tree-sitter bindings must exist for the selected target or the build fails with a target-specific error.

<!-- module-contract:start (generated by script/module-readme.ts from script/module-architecture.json; do not edit) -->
## Module contract
- Package: `@orchestra/cli` at `apps/cli` (alias `cli`)
- Summary: The executable and composition package for the Orchestra 2.0 CLI.
- Layer: `app`; may depend on: `foundation`, `native`, `contract`, `client`, `extension-api`, `library`, `tooling`, `module`, `platform`, `product`, `composition`, `ui`, `terminal-ui`
- Status: `canonical`
- Owner: CLI maintainer
- Public entry: application entrypoint, no library exports
- Legacy and compatibility: none
- Enforced by `bun run check:boundaries`; exceptions in `script/boundary-ledger.json`.
<!-- module-contract:end -->
