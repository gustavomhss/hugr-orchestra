# modules/atlas/packages/persist

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Also `scrub.ts` (secret scrub), `provenance.ts`, `metering.ts`, `transcript-store.ts`, `host-adapter.ts` and `diff.ts`.
  Source: git "modules/atlas/packages/persist/README.md" @ 13e7969c2842bd2499e4c4fb8f37627be819b5b9 L8–8

- The durable side of Atlas, layer 2: git-native durability, provenance and re-spawn. It assembles the portable store source, rebuilds state from git history, scrubs secrets before anything is written, meters usage and shows read-only version diffs.
  Source: git "modules/atlas/packages/persist/README.md" @ 13e7969c2842bd2499e4c4fb8f37627be819b5b9 L3–3

- The package-local 'typecheck' script maps to 'tsc -b'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/packages/persist/package.json" @ 9c4c657b599d6e067247e63259230033e9354100 L20–20

- `src/index.ts` exports the portable source (`clone`, `exportStore`, `importStore`, `src/source.ts`) and reconstruction and rewind (`reconstruct`, `replayEvents`, `rewind`, `archive`, `src/reconstruct.ts`).
  Source: git "modules/atlas/packages/persist/README.md" @ 13e7969c2842bd2499e4c4fb8f37627be819b5b9 L7–7

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
