# Core ProjectCopy domain

## Purpose and ownership

ProjectCopy owns the copy workflow, its strategy registry, worktree creation/removal and discovery/refresh. Project retains catalogue and identity; ProjectDirectories retains persistent directory registration.

## Public entry points and consumers

- `packages/core/src/project-copy.ts` exports the canonical service and namespace. Server's project-copy handler and Core's Location service composition consume it.
- `service.ts` owns the service, schemas and nodes; `error.ts` owns the directory error; `strategies.ts` owns the default Git worktree strategy.
- The existing `@orchestra/core/project/copy` entry and internal compatibility paths forward to these same bindings.

## Dependencies and boundaries

ProjectCopy depends on Project, ProjectDirectories, Location and the existing infrastructure. Project and Location do not import the copy workflow. The error leaf is independent of the service; strategies may use its types, not load its runtime. Canonical files never load compatibility paths.

## Assets, schemas and generated files

The public input and result schemas remain owned by Schema. No generated assets or client contracts are changed by this ownership boundary.

## Persistence, identity and lifetime

The strategy registry belongs to each Location layer. The copy and boot-refresh nodes retain their dependencies and existing refresh lifecycle. ProjectDirectories remains global; the database, directory transactions and event identities are unchanged.

## Commands

- From the repository root: `bun run test:ci core test/project-copy.test.ts test/location-layer.test.ts test/location-startup-globals.test.ts`.
- `bun typecheck` in Core and Server; `bun run check:boundaries` from the root.

## Contracts and verification limits

The worktree suite exercises real Git behavior; Server route composition checks the actual handler aggregate, not every HTTP operation. The existing compatibility paths are retained for callers and rollback. Static value dependency checks do not establish a dynamic runtime DAG.
