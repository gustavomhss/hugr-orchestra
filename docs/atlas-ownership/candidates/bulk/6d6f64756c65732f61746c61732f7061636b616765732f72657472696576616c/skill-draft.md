# modules/atlas/packages/retrieval

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Bounded context assembly, layer 5. Relevance comes from the hashed structural index, never from embeddings: a deterministic `relate()`, a capped pack (T0 first, then T1 by rank), the per-unit Own pack, the injection-ceiling drop order and the off-atlas miss oracle.
  Source: git "modules/atlas/packages/retrieval/README.md" @ 6763f50301432dae47543a5867ba7211bd890a42 L3–3

- The package-local 'typecheck' script maps to 'tsc -b'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/packages/retrieval/package.json" @ f59d414ae65ceec9b744d84b487aad260a08c7fa L22–22

- `src/host-context.ts` is also bundled into the Orchestra boundary (`modules/atlas/boundary`).
  Source: git "modules/atlas/packages/retrieval/README.md" @ 6763f50301432dae47543a5867ba7211bd890a42 L8–8

- `src/index.ts` exports `relate`, the pack (`pack.ts`), `OwnPack` (`own.ts`), the Own artifact, coverage and snapshot modules, `poke`, `drop`, the hits ledger (`ledger.ts`) and `offatlas`.
  Source: git "modules/atlas/packages/retrieval/README.md" @ 6763f50301432dae47543a5867ba7211bd890a42 L7–7

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
