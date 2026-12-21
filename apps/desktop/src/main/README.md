# Desktop main process domain map

## Purpose and ownership

- **MCP Dock** in the main process: `app-dock*`, `ipc-app-dock*` and `linux-workspace*` here. The agent-side hooks are in `modules/app-dock/src`, and the Linux display glue is in `packages/app-shell/src/app-dock-linux.ts`.
- Also here: WSL (`wsl/`), Omni (`omni-*`), windows and menu, updater, stores and the draft store, the background CLI, and the janitor binding (`janitor.ts`, `janitor-ipc.ts`).

## Public entry points and consumers

- Entry `apps/desktop/src/main/index.ts` loads `desktop-main.ts`. On packaged macOS, the entry gives the verified owned child a bounded chance to spawn before native startup. Its handoff never grants renderer readiness. Preload `apps/desktop/src/preload` and renderer `apps/desktop/src/renderer`.

## Dependencies and boundaries

- The main process may import core (a Node app); the renderer uses `@orchestra/app`.
- `deep-links.ts` queues bounded admitted links until a trusted registered renderer is ready. Main retains one in-flight batch with a process-lifetime delivery ID; successful IPC submission alone does not clear it. Only an acknowledgement of the exact delivery ID by its owning trusted renderer clears the batch. An unavailable target, renderer death or cross-document navigation clears readiness and retains work for redelivery. Delivery is at-least-once after renderer failure within the main process lifetime, not cross-process exactly-once. Log arrival counts, not URL payloads.

## Assets, schemas and generated files

- Linux runtime resources live in `apps/desktop/resources`.

## Persistence, identity and lifetime

- `drafts.sqlite`, the profile and window stores, and app IDs are user data.

## Commands

- `bun run test:ci desktop <files>` from the repository root.
- Proofs in `apps/desktop/scripts` (`*-proof.ts`) run outside Bun test discovery.

## Contracts and verification limits

- `apps/desktop/src/main/app-dock-rpc.ts` and `apps/desktop/src/main/linux-workspace-rpc.ts` have different authorities: never unify them.
- `apps/desktop/src/main/app-dock-runtime.ts`, `apps/desktop/src/main/app-dock-runtime-docker.ts`, `apps/desktop/src/main/linux-workspace-access.ts`, `apps/desktop/src/main/linux-workspace-omni.ts`, `apps/desktop/src/main/background-cli.ts` and `apps/desktop/src/main/shell-env.ts` are listed in `script/spawn-allowlist.json`.
- `.github/workflows/native.yml` names MCP Dock paths, so do not move them.
- Desktop tests mock Electron only through `apps/desktop/src/main/electron-mock.fixture.ts`.
