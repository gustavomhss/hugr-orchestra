# Backend toolkit domain

## Purpose and ownership

- Engine (core-owned): `index.ts` (`@orchestra/core/backend-toolkit`), `hosted.ts`, `launcher.ts`, `manifest.ts` and `target.ts`.
- The real source owner for the Backend catalog, seventeen exclusive packs, Java/Python/Rust descriptors, Cassandra compatibility data, producers and skill assets is `modules/backend-toolkit`.
- The Backend facade (`packs/index.ts`, `manifest.ts`, `entry-skills.gen.ts`) consumes generated data in `packages/core/generated/backend-toolkit/`, retaining all 22 defaults and their order. Five shared descriptors and Node/Go runtimes are imported by identity from the canonical Core toolkit leaves.
- Nineteen shared native descriptors and their three notice JSON files live in `../toolkit/packs/`, under the Core toolkit capability domain. Their generic engine and pack types live in `../toolkit/manifest.ts`; the Backend manifest keeps the closed Backend entry-skill type.

## Public entry points and consumers

- Consumers include `apps/cli/src/commands/handlers/toolkit/` and `modules/maestro/coordination/src/v2/tools/atlas-memory.ts`.
- Shell consumers are `packages/core/src/tool/bash.ts` and `packages/core/src/session/runner/hosted-call.ts`. The former owns V2 bash execution; the latter prepares authorized provider-hosted Bash calls, including Claude Code's built-in Bash.

## Dependencies and boundaries

- The engine must not import product code, including through type or development dependencies. The private product workspace depends on public Core toolkit contracts and canonical shared leaves; its deterministic producer writes data-only compatibility files for Core.
- Generated data has a closed dependency rule: only generic toolkit types and the five shared packs plus Node/Go may be imported. It cannot return to the engine or its facade.

## Assets, schemas and generated files

- `modules/backend-toolkit/script/generate.ts` owns the four projection outputs: defaults, Cassandra compatibility, provenance, and the compatibility entry-skills reexport. Run it only on GitHub Actions; never edit the outputs by hand.
- `modules/backend-toolkit/script/toolkit-pack.ts` owns add/bump/skills. Its catalog and four npm lockfiles live beside the exclusive packs; shared bumps resolve the canonical Core owner. Source-changing commands generate in a fresh Bun process.
- Entry skills come from the single physical tree at `modules/backend-toolkit/skills`. Provenance records actual input-byte SHA-256 and Git blob hashes, including the lock, source closure and skill files. Check mode fails on missing, stale or extra output and does not repair it.

## Persistence, identity and lifetime

- Acquired engines live in a cache root that defaults to `BACKEND_TOOLKIT_ROOT` or `backend-toolkit` under the global cache directory.
- The Core engine, Context References, Root, errors, caller override precedence and Location/background/global lifetimes are unchanged. Core alone still supplies the complete catalog; there is no additional provider or registration step.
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
