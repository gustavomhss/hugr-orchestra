# modules/atlas/packages/e2e

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Tests run on GitHub Actions, not locally. From the repository root: `bun run test:ci atlas [files]`.
  Source: git "modules/atlas/packages/e2e/README.md" @ 59888538fdc126b9cb00123c863ffed0e0597c72 L15–15

- The package-local 'typecheck' script maps to 'tsc -b'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/packages/e2e/package.json" @ e192f8bffb060e9584b680da0d60a74ead303c57 L9–9

- The story-driven, in-process end-to-end suite. It has no `src/`: each test composes the real wired packages across their seams and asserts a user-level story (move-in, genesis mining, the truth gate, drift, write governance, retrieval budget, memory scoping, transport parity). Tests only.
  Source: git "modules/atlas/packages/e2e/README.md" @ 59888538fdc126b9cb00123c863ffed0e0597c72 L3–3

- `test/s01-move-in.e2e.test.ts` through the other `test/s*.e2e.test.ts` stories.
  Source: git "modules/atlas/packages/e2e/README.md" @ 59888538fdc126b9cb00123c863ffed0e0597c72 L7–7

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
