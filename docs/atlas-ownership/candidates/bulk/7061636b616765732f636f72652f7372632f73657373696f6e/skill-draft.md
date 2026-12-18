# packages/core/src/session

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Orientation only; the rules are in AGENTS.md and the `session-core-maintenance` and `session-store-maintenance` skills. Re-list the directory before relying on this.
  Source: git "packages/core/src/session/README.md" @ 4e24b3ce891ac4a31c860a1923a31b7b2917753a L9–9

- V2 Session core: the `packages/core/src/session.ts` facade, `packages/core/src/session/input.ts` (admission and retry identity), the projector, `packages/core/src/session/execution.ts` (process-global execution port; concrete provider in `packages/core/src/host/session-execution.ts`) and `packages/core/src/session/runner` (the Location-scoped runner, exported as `@orchestra/core/session/runner`).
  Source: git "packages/core/src/session/README.md" @ 4e24b3ce891ac4a31c860a1923a31b7b2917753a L5–5

- `input.ts`: `session_input` admission, retry identity, lifecycle conflicts.
  Source: git "packages/core/src/session/README.md" @ 4e24b3ce891ac4a31c860a1923a31b7b2917753a L13–13

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
