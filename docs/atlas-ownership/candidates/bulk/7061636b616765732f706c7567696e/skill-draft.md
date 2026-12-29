# packages/plugin

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Exports are explicit; unlisted deep paths are not public.
  Source: git "packages/plugin/README.md" @ 9ad221cdb96752e2fdcdfd08f13828eb74f599dc L11–11

- Public authoring contracts and helpers for Orchestra plugins: the `tool()` helper, TUI plugins and V2 server plugins. Hosts own plugin loading and runtime authority; this package only defines what an author imports. It is not the server client (see `client`).
  Source: git "packages/plugin/README.md" @ 9ad221cdb96752e2fdcdfd08f13828eb74f599dc L3–3

- The package-local 'test' script maps to 'bun test ./test --preload ../../script/test-guard.ts --timeout 30000 --only-failures'. This is the declared recipe, not a recorded pass.
  Source: git "packages/plugin/package.json" @ 3f696f1b3b6543ba659ca95b6c4880eccf04a3dc L11–11

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/plugin/package.json" @ 3f696f1b3b6543ba659ca95b6c4880eccf04a3dc L9–9

- `packages/tui` (TUI plugin host), `packages/core` (V2 plugin loader and `Hooks`), `modules/app-dock` (`src/application-tools.ts` registers MCP Dock tools through `tool()`), and `apps/desktop`. For the user side see the hooks guide.
  Source: git "packages/plugin/README.md" @ 9ad221cdb96752e2fdcdfd08f13828eb74f599dc L7–7

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
