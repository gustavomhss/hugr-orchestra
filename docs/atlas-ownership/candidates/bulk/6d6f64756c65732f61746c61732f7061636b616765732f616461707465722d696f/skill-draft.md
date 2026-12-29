# modules/atlas/packages/adapter-io

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The composition root: the raw adapters (filesystem, SCIP, AST, git, LLM command client and the durable on-disk store) and the governed doors, wired into one runtime. Nothing in the core imports it.
  Source: git "modules/atlas/packages/adapter-io/README.md" @ 99ad64782349771c09b52d169279ba571f6e0beb L3–3

- The package-local 'typecheck' script maps to 'tsc -b'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/packages/adapter-io/package.json" @ a18f668a4aa10741bc8d9244425cf2c210423336 L31–31

- `src/compose.ts` builds the `ComposedRuntime`; `governed-emit*.ts` and `governed-link*.ts` are the write doors.
  Source: git "modules/atlas/packages/adapter-io/README.md" @ 99ad64782349771c09b52d169279ba571f6e0beb L8–8

- `src/index.ts` is a large barrel: `walkFileTree`, `readScip`, `createDiskStore`, the git sources (`git-history.ts`, `git-drift.ts`, `git-forge.ts`), `createCommandClient` and `loadModelConfig` (`llm.ts`, `model-config.ts`).
  Source: git "modules/atlas/packages/adapter-io/README.md" @ 99ad64782349771c09b52d169279ba571f6e0beb L7–7

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
