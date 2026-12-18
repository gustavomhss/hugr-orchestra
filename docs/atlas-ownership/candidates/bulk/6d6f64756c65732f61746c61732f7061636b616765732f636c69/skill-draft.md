# modules/atlas/packages/cli

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The `atlas` command line: a total argv parser that never throws, a dispatch to the wired handler, and a rendered verdict. It also holds the CLI-only drivers (mine, promote, review, ratify, ops and OKF export and import).
  Source: git "modules/atlas/packages/cli/README.md" @ 23292013d378a9dbe9fb4a6ece7a90f2da71cc90 L3–3

- The package-local 'typecheck' script maps to 'tsc -b'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/packages/cli/package.json" @ a7fe61cdbb50429cd107b55c6f2458013fae0902 L34–34

- `src/bin.ts` is the executable; `package.json` maps `bin.atlas` to `dist/src/bin.js`.
  Source: git "modules/atlas/packages/cli/README.md" @ 23292013d378a9dbe9fb4a6ece7a90f2da71cc90 L7–7

- `src/cli.ts` exports `main`; `src/map.ts` holds `COMMANDS` and the exit codes; `src/parse.ts`, `src/help.ts` and `src/render.ts` handle input and output.
  Source: git "modules/atlas/packages/cli/README.md" @ 23292013d378a9dbe9fb4a6ece7a90f2da71cc90 L8–8

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
