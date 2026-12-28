# modules/atlas

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Atlas is a shared, grounded knowledge layer for a codebase. It lets an AI coding agent or a person ask _what is true about this code, and is it still true?_ and get a deterministic, drift-checked answer. It is content-addressed and git-native: a hashed structural index (BLAKE3 Merkle CAS) is read by scope, dependency blast radius and trigger. There are no embeddings and no RAG. The user guide is docs/guides/atlas.md; this page is for people who change the code.
  Source: git "modules/atlas/README.md" @ 9852e48a76c541cf4c530e6262fef1d3160edf2e L3–7

- Atlas keeps its own npm workspace (Node 20+, `package-lock.json`) inside the Orchestra repository and never depends on Orchestra code.
  Source: git "modules/atlas/README.md" @ 9852e48a76c541cf4c530e6262fef1d3160edf2e L9–10

- The package-local 'test' script maps to 'vitest run'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/package.json" @ 49cf8584beca5e4c4a4a79e7f5e5468c506817d4 L13–13

- The package-local 'typecheck' script maps to 'tsc -b'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/package.json" @ 49cf8584beca5e4c4a4a79e7f5e5468c506817d4 L12–12

- `modules/maestro/coordination` consumes Atlas through `@orchestra/atlas-boundary` (modules/atlas/boundary), the generated bundles that expose `.`, `./materialize`, `./native-header` and `./native-memory`. The Maestro context tool, the running-turn header and the memory tools are built on it (`src/v2/atlas-source.ts`, `src/v2/atlas-header-source.ts`, `src/v2/tools/atlas-memory.ts`).
  Source: git "modules/atlas/README.md" @ 9852e48a76c541cf4c530e6262fef1d3160edf2e L14–17

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
