# packages/core/src/session

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Orientation only; the rules are in AGENTS.md and the `session-core-maintenance` and `session-store-maintenance` skills. Re-list the directory before relying on this.
  Source: git "packages/core/src/session/README.md" @ 49195a1160a226eeee3835810c40494e9e4cc601 L9–9

- V2 Session core: the `packages/core/src/session.ts` facade, `packages/core/src/session/input.ts` (admission and retry identity), the projector, `packages/core/src/session/execution.ts` (process-global execution port; concrete provider in `packages/core/src/host/session-execution.ts`) and `packages/core/src/session/runner` (the Location-scoped runner, exported as `@orchestra/core/session/runner`).
  Source: git "packages/core/src/session/README.md" @ 49195a1160a226eeee3835810c40494e9e4cc601 L5–5

- `input.ts`: `session_input` admission, retry identity, lifecycle conflicts.
  Source: git "packages/core/src/session/README.md" @ 49195a1160a226eeee3835810c40494e9e4cc601 L13–13

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
