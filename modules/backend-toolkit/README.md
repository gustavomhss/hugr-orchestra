# Backend toolkit

## Purpose and ownership

This private product workspace owns the Backend catalog, seventeen exclusive engine packs and their locks and wheel
pins, Java/Python/Rust runtime descriptors, Cassandra compatibility data, the skill tree and its producers. The
acquisition and execution engine remains in Core.

Five shared native pack objects (actionlint, ast-grep, gitleaks, kubeconform and squawk) and Node/Go runtime objects
remain canonical Core toolkit data. The catalog imports them by reference. The other shared Review descriptors
remain in the same generic Core domain.

## Public entry points and consumers

The workspace has no public product exports. Core keeps the existing Backend toolkit facade, its complete default
catalog and all existing public entry points. Its generated compatibility data is consumed without a Core dependency
on this workspace. Producer entry points are the scripts documented below.

The native `backend` seat has seven roots: `backend-implement`, `backend-api`, `backend-data`,
`backend-concurrency`, `backend-refactor`, `backend-check` and `backend-codegen`, each a tree of `SKILL.md` nodes.
The language and framework tree remains the shared `team-stack` in `modules/specialists/team`.

- `Seats.skillSource("backend")` in `modules/maestro/coordination/src/seats/seat.ts` resolves this workspace's
  `skills/` directory. The definition in `modules/maestro/coordination/src/seats/backend.ts` keeps the same roots.
- Source runs read the complete physical tree in place. Compiled builds embed it through
  `modules/maestro/coordination/src/seat-skills-module.ts`; `modules/maestro/coordination/src/seat-skill-root.ts`
  extracts it at runtime.
- `modules/backend-toolkit/script/toolkit-pack.ts` reads and writes recipe nodes under
  `modules/backend-toolkit/skills/backend-codegen`. Core retains acquisition, process execution and sandbox behavior.
- The [agents guide](../../docs/guides/agents.md) describes the seat's user-facing behavior.

## Dependencies and boundaries

The product depends on the explicit public Core toolkit type and shared-data entries. Its private manifest derives
the artifact type from the generic native-engine contract; no private Core leaf is imported. Product source data
may depend only on its own data and those generic entries. Core generated data may import only the generic types
and canonical shared objects, never the product or the execution facade.

The original Core tests keep their canonical paths, assertions and runner semantics. The producer tests use
`@orchestra/script/test-guard`, with no extra test scope, override or Omni preload.

## Assets, schemas and generated files

Every file under `skills/` ships. Keep maintenance documentation next to that directory, never inside it. The
relocation preserves all sixty skill nodes plus the continuity reference, their relative names and exact UTF-8 bytes.
Tree rules are in [the skill-tree contract](../../docs/specs/seat-framework/skill-tree.md); the source contract is
[the Backend specialist specification](../../docs/specs/backend-specialist).

`modules/backend-toolkit/script/generate.ts` produces exactly four files:

- `packages/core/generated/backend-toolkit/defaults.ts`: ordered engines, runtimes and one entry-skill tuple.
- `packages/core/generated/backend-toolkit/compatibility.ts`: Cassandra data used by the unchanged Core algorithms.
- `packages/core/generated/backend-toolkit/provenance.json`: hashes of actual input bytes and code outputs.
- `packages/core/src/backend-toolkit/entry-skills.gen.ts`: a compatibility reexport of that same tuple.

Only GitHub Actions runs the producers. Never author these outputs manually. The pinned Bun lock is generated first;
the projection hashes its actual bytes. The separate skill-inventory producer regenerates
`docs/architecture/skills.md` after the registry retarget.

Input discovery reads the owned source, scripts, tests and complete skill tree, named workspace files and the
explicit generic Core/toolchain inputs. It is independent of Git tracking, excludes all projection outputs and
rejects symlink escapes or workspace resolution to another checkout. Provenance contains repository-relative names
and deterministic hashes; Actions identity and timing belong in the separate qualification receipt.

The serializer accepts plain data only, preserves key order and emits computed string keys. It rejects accessors,
unsupported values, hidden or symbol keys, sparse arrays and cycles. Two fresh processes and a separately installed
checkout without outputs qualify deterministic generation and bootstrap. Check mode is read-only and rejects stale,
missing or extra outputs.

## Persistence, identity and lifetime

Core retains the same Context Reference objects, defaults, Root and caller override precedence. Its standalone,
Server, SDK, CLI, Location, background and global contexts require no new provider or registration. All twenty-two
default engine IDs, five runtimes and seven entry skills retain their order at this cut. The five shared packs and
Node/Go retain object identity with their canonical Core leaves.

Backend skill extraction still uses one physical source root and the same relative bytes, tree digest, realpath
checks, recovery and grants. The aggregate seat bundle changes only for the separately authorized Maestro guide
locator update. Do not normalize or trim skill files. Review pin source identifiers, catalog digests and precision
history remain stable.

## Commands

These commands run on GitHub Actions under the repository's canonical tooling:

```sh
bun run --cwd modules/backend-toolkit generate
bun run --cwd modules/backend-toolkit check:generated
bun run --cwd modules/backend-toolkit typecheck
bun run test:ci backend-toolkit test/projection.test.ts test/generation.test.ts
bun run test:ci core test/skill/backend-families.test.ts test/backend-toolkit-packs.test.ts
bun run test:ci maestro test/seat-framework.test.ts test/seat-skills-build.test.ts
```

The moved `toolkit-pack.ts` preserves add/bump/skills command grammar. Add writes an exclusive pack, recipe and catalog
entry; bump updates the exclusive or shared canonical owner as appropriate. Source-changing commands invoke the
projection in a fresh Bun process. The moved `toolkit-floors.ts` retains its existing host-floor measurement and
`--check` behavior.

## Contracts and verification limits

The frozen `docs/architecture/modularity-contracts.md` and its Toolkit product companion define the closed write set,
source identity, qualification and generated-file admission. Source review alone does not prove generation, runtime,
type checks, graph controls, installed packaging or the final full cold Linux gate. Those require their recorded
Actions results; a failed or partial producer cannot supply an admitted projection.

<!-- module-contract:start (generated by script/module-readme.ts from script/module-architecture.json; do not edit) -->
## Module contract
- Package: `@orchestra/backend-toolkit` at `modules/backend-toolkit` (alias `backend-toolkit`)
- Summary: Backend engine descriptors, compatibility data, skill assets and deterministic Core compatibility producers.
- Layer: `product`; may depend on: `foundation`, `native`, `library`, `contract`, `extension-api`, `module`, `platform`, `product`
- Status: `canonical`
- Owner: Backend toolkit maintainer
- Public entry: explicit `exports` in package.json
- Legacy and compatibility: none
- Enforced by `bun run check:boundaries`; exceptions in `script/boundary-ledger.json`.
<!-- module-contract:end -->
