# modules/atlas/packages/e2e-blackbox

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The black-box suite. It drives the built `atlas` binary as a subprocess and the `atlas-mcp` server over real MCP stdio against temporary git repositories, with no in-process shortcut, so it needs the packages built first. Tests only.
  Source: git "modules/atlas/packages/e2e-blackbox/README.md" @ 80048be9c7470d4e19c6dd17617b3abfc6866c24 L3–3

- The package-local 'typecheck' script maps to 'tsc -b'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/packages/e2e-blackbox/package.json" @ 5e7425adbb29116606daf98a79f7b678567ef3a3 L9–9

- `src/harness.ts` holds the subprocess, SCIP fixture and MCP client plumbing.
  Source: git "modules/atlas/packages/e2e-blackbox/README.md" @ 80048be9c7470d4e19c6dd17617b3abfc6866c24 L7–7

- `test/*.blackbox.test.ts` are the stories; it runs under its own vitest config (see the note in `modules/atlas/vitest.config.ts`).
  Source: git "modules/atlas/packages/e2e-blackbox/README.md" @ 80048be9c7470d4e19c6dd17617b3abfc6866c24 L8–8

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
