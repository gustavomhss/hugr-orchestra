# ProjectCopy

## Purpose and ownership

ProjectCopy owns the Location-scoped workflow for creating, removing and refreshing project copies. Its canonical implementation is `packages/core/src/project-copy/service.ts`; the error constructor and Git worktree strategy live beside it. Project identity and the persisted directory catalogue remain with Project and ProjectDirectories.

## Public entry points and consumers

Use `@orchestra/core/project-copy`, implemented by `packages/core/src/project-copy.ts`. The entry exposes the existing ProjectCopy namespace, schemas, errors, Service, locationLayer, node and refreshNode from one canonical implementation. It does not allocate another service or strategy registry.

`packages/server/src/handlers/project-copy.ts` uses this entry. `packages/core/src/location-services.ts` composes its node and refreshNode in the Location graph. The old `packages/core/src/project/copy.ts`, `packages/core/src/project/copy-error.ts` and `packages/core/src/project/copy-strategies.ts` paths are compatibility forwarders. Existing tests can continue to exercise those bindings. The three implementation leaves have no new public package exports.

## Dependencies and boundaries

The workflow uses Project, ProjectDirectories, Git, FSUtil, Database, EventV2, Location and the existing Effect node primitives. Public input and copy schemas remain owned by `@orchestra/schema/project-copy`; directory events remain owned by `@orchestra/schema/project-directories`.

The error leaf depends only on Effect and the shared Core schema. Strategies may import service types, but must not load its value facade. Canonical code must not return through the old compatibility paths. The cohesive module entry and these directions are enforced by the existing boundary checker and exact R18 rules. Project does not reexport ProjectCopy.

## Assets, schemas and generated files

This module introduces no generated asset or schema copy. Schema identifiers, strategy IDs, error tags, naming prompts and directory event contracts remain those of the canonical implementations and their Schema owners.

## Persistence, identity and lifetime

The strategy Map is allocated inside the Location service layer; the default Git worktree strategy is registered during that acquisition. ProjectDirectories and existing database ownership remain global. Directory registration, source lookup, dirty removal refusal and refresh transactions retain their existing storage contracts.

The service node retains dependencies FSUtil, Git, ProjectDirectories, EventV2 and Database. The scoped project-copy-refresh node depends on that service node and Location. Its boot refresh, scoped fork and failure logging retain the same lifetime. Moving source ownership does not migrate user data or change worktree paths.

## Commands

Run `bun typecheck` from `packages/core` in Linux Actions. From the repository root, use `bun run test:ci core test/project-copy.test.ts test/location-layer.test.ts test/location-startup-globals.test.ts --os linux`. Server composition is covered separately by `bun run test:ci server test/http-extensions.test.ts --os linux` and its canonical package typecheck.

## Contracts and verification limits

The worktree suite exercises the real implementation and its strategy, directory and refresh behavior. Location suites cover the composed service graph; the Server suite exercises the handler aggregate, not every ProjectCopy HTTP operation. Old/new entry qualification must compare exported bindings and node identity, and policy controls must reject deep cross-package access and value returns from leaves. Source relocation alone is not a runtime qualification result.
