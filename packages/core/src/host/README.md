# Core Host composition domain

## Purpose and ownership

Host owns the process composition contract, contributed service references, and the concrete current-process Session execution provider. The Session domain owns the abstract execution service and the per-key coordinator algorithm.

## Public entry points and consumers

- `packages/core/src/host.ts` describes contributions and reserves root-owned nodes.
- `packages/core/src/host/session-execution.ts` provides the local implementation selected by Server routes. The former Session execution/local entry forwards the identical node and namespace.
- Other Host entries provide composition-time references for agent execution, catalogue availability and PTY environment.

## Dependencies and boundaries

The provider depends on the execution port, recovery, ownership fence, Session store, database, Location map, generic coordinator and runner. The port must not load its provider. The concrete provider must not load the compatibility entry or own another copy of the generic coordinator.

## Assets, schemas and generated files

No new generated files or schema contracts; Session schemas and existing service tags retain their owners.

## Persistence, identity and lifetime

The root acquires one process-global execution node. The ownership fence precedes recovery; each drain resolves the Session's recorded Location and acquires its runner from that Location map. No runner is cached by Session ID; stored placement and durable input semantics remain unchanged.

## Commands

- From the repository root: `bun run test:ci core test/host.test.ts test/location-startup-globals.test.ts test/location-hoisted-map.test.ts test/location-layer.test.ts`.
- `bun run test:ci server test/http-extensions.test.ts test/tool-task-http.test.ts`.
- `bun typecheck` in Core and Server.

## Contracts and verification limits

The existing Local entry is retained for compatibility. This is process-local execution, not a remote placement or clustering implementation. Static value checks do not prove dynamic acyclicity. Tests of the generic coordinator do not alone prove root composition.
