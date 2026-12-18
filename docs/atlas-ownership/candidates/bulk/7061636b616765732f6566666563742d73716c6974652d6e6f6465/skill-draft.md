# packages/effect-sqlite-node

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Effect SQLite client for Node runtimes that nothing in the repository imports.
  Source: git "packages/effect-sqlite-node/README.md" @ 5b1aa3d802989d35580a1f9fc970d9a3b3958892 L3–3

- Nothing uses it today. Core opens its database through `packages/core/src/database/sqlite.node.ts`, which carries its own `node:sqlite` client.
  Source: git "packages/effect-sqlite-node/README.md" @ 5b1aa3d802989d35580a1f9fc970d9a3b3958892 L8–8

- One module, `packages/effect-sqlite-node/src/index.ts`, exporting `NodeSqliteClient`: `make`, `layer`, and the `SqliteClient` service and config types. It wraps `node:sqlite` as an Effect `SqlClient`.
  Source: git "packages/effect-sqlite-node/README.md" @ 5b1aa3d802989d35580a1f9fc970d9a3b3958892 L7–7

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/effect-sqlite-node/package.json" @ 9d761d16b59bc62abaad776389c6fa02c18d72f9 L9–9

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
