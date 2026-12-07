# Core Host composition

## Purpose and ownership

Host owns application composition contracts and the concrete process-local Session execution provider. `packages/core/src/host.ts` merges product contributions into the application's graph. `packages/core/src/host/session-execution.ts` implements the host's local choice of the SessionExecution port; the coordinator algorithm, Session store, recovery and ownership fence remain with Session.

## Public entry points and consumers

`@orchestra/core/host` exposes Host.Contribution and its merger. Existing host entries expose AgentExecution annotation, CatalogAvailability references and the PtyEnvironment service. Their sources are `packages/core/src/host/agent-execution.ts`, `packages/core/src/host/catalog-availability.ts` and `packages/core/src/host/pty-environment.ts`.

`@orchestra/core/host/session-execution` exposes the canonical SessionExecutionLocal namespace and node. `packages/server/src/routes.ts` selects that node as the replacement for the unbound SessionExecution port before applying contributed replacements. `packages/core/src/session/execution/local.ts` forwards the same bindings for compatibility. Neither the SessionExecution port nor the Session facade reexports the concrete provider.

## Dependencies and boundaries

The provider uses Effect, LocationServiceMap, the global node primitive, SessionRunCoordinator, SessionRunner, SessionSchema, SessionStore, SessionExecution, Database, SessionExecutionFence and SessionRecovery. It does not import the Host merger or return through its old compatibility path. The port forbids both concrete provider paths; the old compatibility file may forward only to the canonical provider. Exact R18 rules retain those directions.

Host.merge keeps its existing reserved root services, contribution order and duplicate checks. Product contributions cannot acquire ownership of the process coordinator or Location map. Host reference overrides remain separate from the concrete Session execution implementation.

## Assets, schemas and generated files

The host contracts and provider add no generated client, schema, migration or runtime asset. Session IDs, typed execution errors, service tags and the existing references retain their original owners and identities.

## Persistence, identity and lifetime

The provider is a global node with dependencies SessionStore, LocationServiceMap, Database and SessionExecutionFence. It acquires the ownership fence before recovery and creates one coordinator within its global layer. Session IDs key wake, resume, interrupt, exclusive access and runner use; they are not node-construction parameters.

Each drain reads the Session's current placement from SessionStore and acquires its Location through LocationServiceMap. Runner, model, tool, permission and filesystem services remain Location-scoped. Missing or staged-revert Sessions retain their existing forced and advisory behavior. Recovery, lock identity and database locations are unchanged. Local execution does not implement clustering or remote placement.

## Commands

Run `bun typecheck` from `packages/core` and `packages/server` in Linux Actions. Run focused tests through `bun run test:ci` from the repository root: Core host, Location composition, Session stop/removal, coordinator and recovery-crash files; Server http-extensions and tool-task-http files. Preserve each package's existing preloads, the request-derived Omni control and the recovery test's real Linux process controls.

Run the canonical repository boundary and module README checks after composing registry changes. Run the repository skill catalogue check when updating the Session maintenance locator.

## Contracts and verification limits

Qualification compares the canonical and compatibility namespace/node bindings and exercises actual Host/Server composition. The generic coordinator tests alone do not establish the Local adapter's placement behavior, and noop or controlled execution layers do not replace real provider coverage. Keep static dependency proofs separate from dynamic loader limits and actual Actions results. This source ownership change preserves the execution contract; it does not claim new distributed execution behavior.
