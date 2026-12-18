# modules/atlas/packages/contracts

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Every other Atlas package, always through `import type`, which the compiler erases. That is why `wiring-guard` lists it as unreached by design. Nothing outside Atlas imports it.
  Source: git "modules/atlas/packages/contracts/README.md" @ 43ad6c18303f7435d54b589836c3f406268e4871 L11–11

- Tests run on GitHub Actions, not locally. From the repository root: `bun run test:ci atlas [files]`.
  Source: git "modules/atlas/packages/contracts/README.md" @ 43ad6c18303f7435d54b589836c3f406268e4871 L15–15

- The layer-0 vocabulary of Atlas: the shared types every other package builds on. It holds types only and no runtime logic, so it can be frozen before anything above it is written.
  Source: git "modules/atlas/packages/contracts/README.md" @ 43ad6c18303f7435d54b589836c3f406268e4871 L3–3

- The package-local 'typecheck' script maps to 'tsc -b'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/packages/contracts/package.json" @ 4e89aca093bd8cd739fbd12f107d01fb5220268e L16–16

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
