# modules/atlas/packages/mcp-server

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Orchestra consumes Atlas in-process, not through `atlas-mcp`. Its native tools run inside the Orchestra process: `atlas_context` (`catalog` and `unit`) reads through `modules/maestro/coordination/src/v2/tools/atlas.ts`, and `atlas_memory_recall` / `atlas_memory_emit` use the generated `@orchestra/atlas-boundary` bundles (`modules/atlas/boundary`, exports `./native-memory` and `./native-header`). No Orchestra source starts or connects to the `atlas-mcp` bin.
  Source: git "modules/atlas/packages/mcp-server/README.md" @ e6a314a6362010c0ae3f82c1e8a105367308912b L8–12

- The Atlas e2e harness (`modules/atlas/packages/e2e-blackbox`) runs the built `atlas-mcp` bin over real MCP stdio against temporary git repositories.
  Source: git "modules/atlas/packages/mcp-server/README.md" @ e6a314a6362010c0ae3f82c1e8a105367308912b L16–17

- The `atlas-mcp` bin: a standalone MCP server over stdio for the Atlas product surface. It composes the Atlas runtime for the repository at the working directory and serves its tools to any MCP client.
  Source: git "modules/atlas/packages/mcp-server/README.md" @ e6a314a6362010c0ae3f82c1e8a105367308912b L3–4

- The package-local 'typecheck' script maps to 'tsc -b'. This is the declared recipe, not a recorded pass.
  Source: git "modules/atlas/packages/mcp-server/package.json" @ 5a5b4a3cc091992016b1f359e8d62a6c88756add L30–30

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
