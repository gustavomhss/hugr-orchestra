# Backend toolkit domain

## Purpose and ownership

- Engine (core-owned): `index.ts` (`@orchestra/core/backend-toolkit`), `hosted.ts`, `launcher.ts`, `manifest.ts`, `target.ts`, `runtimes/`.
- The Backend catalog (`packs/index.ts`, `entry-skills.gen.ts`) keeps its 22 defaults in the same order. Seventeen Backend-exclusive descriptors remain in `packs/`; the catalog imports its five shared descriptors from `../toolkit/packs/`.
- Nineteen shared native descriptors and their three notice JSON files live in `../toolkit/packs/`, under the Core toolkit capability domain. Their generic engine and pack types live in `../toolkit/manifest.ts`; the Backend manifest keeps the closed Backend entry-skill type.

## Public entry points and consumers

- Consumers include `apps/cli/src/commands/handlers/toolkit/` and `modules/maestro/coordination/src/v2/tools/atlas-memory.ts`.
- Shell consumers are `packages/core/src/tool/bash.ts` and `packages/core/src/session/runner/hosted-call.ts`. The former owns V2 bash execution; the latter prepares authorized provider-hosted Bash calls, including Claude Code's built-in Bash.

## Dependencies and boundaries

- The engine must not import product code.

## Assets, schemas and generated files

- `packages/core/src/backend-toolkit/entry-skills.gen.ts` is generated from `modules/specialists/backend/skills` by `packages/core/script/toolkit-pack.ts`; never edit it by hand. The `*.package-lock.json` files under `packs/` are pinned inputs.
- `toolkit-pack.ts add` creates Backend packs and recipes. `bump` updates a shared descriptor in `../toolkit/packs/` when that owner exists; otherwise it updates the Backend descriptor. Shared descriptors are native, so the four npm lockfiles remain beside their Backend packs.

## Persistence, identity and lifetime

- Acquired engines live in a cache root that defaults to `BACKEND_TOOLKIT_ROOT` or `backend-toolkit` under the global cache directory.
- Review `pin.source` values remain stable catalog identifiers. They are not physical file lookups: moving a descriptor changes its imports while preserving the identifier, `catalogDigest`, `ReviewLedger.generation` and the existing precision history. The physical shared owner is `packages/core/src/toolkit/packs/`.

## Shell preparation

- The host selects toolkit use from the agent's `toolkit: "backend"` configuration, never from tool arguments. Shell authorization and preflight checks precede `prepare`.
- `prepare` supplies `BACKEND_TOOLKIT_BIN` for the backend seat. A known literal launcher reference (`$BACKEND_TOOLKIT_BIN/<id>`, `${BACKEND_TOOLKIT_BIN}/<id>`, `"$BACKEND_TOOLKIT_BIN"/<id>` or `$env:BACKEND_TOOLKIT_BIN\<id>.cmd`) acquires that engine and its owned dependencies. Commands naming none fetch nothing and leave `PATH` unchanged; commands naming an engine prepend the toolkit's bin directory to the caller's `PATH`.
- Preparation returns an environment for that command. V2 bash and confined provider-hosted Bash pass it to `ToolSafetySandbox.wrap` as `commandEnvironment`, preserving the current profile and sandbox restrictions.
- An unconfined provider-hosted Bash call receives validated, shell-quoted `export` assignments followed by the original command. This preserves the SDK's Bash interpreter, working directory and inherited environment. Preparation does not mutate the server or provider-query environment, add credential filtering to this open branch, or grant the shell network or write access.
- A blocker prevents shell execution and retains the toolkit's failure or unsupported-target detail. A cold acquisition exceeding the bounded shell wait returns a fetching blocker while acquisition continues; `ensure` and `prefetch` await the install budget.
- Claude Code continues to own its built-in Bash execution. The authorized, prepared command reaches the SDK through the existing hosted authorization result; it does not create an Orchestra agent terminal.

## Commands

- `bun run test:ci core test/backend-toolkit` from the repository root runs the toolkit tests.
- `bun typecheck` in `packages/core`.
- `.github/workflows/toolkit-arm.yml` is a manual workflow that runs the toolkit on Arm hosts.

## Contracts and verification limits

- `packages/core/src/backend-toolkit/target.ts` is listed in `script/spawn-allowlist.json` and is path-pinned.
