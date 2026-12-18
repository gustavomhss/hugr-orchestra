# packages/core

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Dependencies run Schema -> Core and Protocol -> Server. Core never imports Client or Server.
  Source: git "packages/core/README.md" @ 1a6e172a496160d180ff50e81177e7d6750ae837 L5–5

- Platform and domain services for Orchestra: v2 Session admission, storage and local execution; Location-scoped capabilities; provider, tool, configuration and plugin services; and the SQLite database with its migrations. Server exposes these services over HTTP, and the CLI, desktop app and product modules compose them. See architecture for the product-level picture.
  Source: git "packages/core/README.md" @ 1a6e172a496160d180ff50e81177e7d6750ae837 L3–3

- The package-local 'test' script maps to 'bun test --timeout 30000 --only-failures'. This is the declared recipe, not a recorded pass.
  Source: git "packages/core/package.json" @ f0c735d90694189958acb6c20927285c4fcd65b0 L12–12

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/core/package.json" @ f0c735d90694189958acb6c20927285c4fcd65b0 L13–13

- `packages/server` (handlers), `packages/app-shell`, `apps/cli`, `apps/desktop`, `packages/tui`, `packages/session-ui`, `packages/sdk-next`, and the `modules/maestro`, `modules/continuity` and `modules/engine-adapters` packages.
  Source: git "packages/core/README.md" @ 1a6e172a496160d180ff50e81177e7d6750ae837 L9–9

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
