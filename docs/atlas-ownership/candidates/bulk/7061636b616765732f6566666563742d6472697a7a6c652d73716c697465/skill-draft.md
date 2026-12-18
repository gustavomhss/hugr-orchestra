# packages/effect-drizzle-sqlite

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Adapter that lets Drizzle's SQLite query builders run as Effects: yieldable selects, inserts, updates, deletes, raw queries and transactions, with Drizzle's schema and query APIs unchanged. Core uses it for the Orchestra database.
  Source: git "packages/effect-drizzle-sqlite/README.md" @ ba4516baec21d94e1fb3d63d3738a1d31bff0f2c L3–3

- It builds on the generic `effect/unstable/sql/SqlClient` service. It does not open a database or pick a native driver; the host provides a SQLite `SqlClient` (Core picks the Bun or Node one per runtime).
  Source: git "packages/effect-drizzle-sqlite/README.md" @ ba4516baec21d94e1fb3d63d3738a1d31bff0f2c L5–5

- The package-local 'test' script maps to 'bun test --timeout 30000 --only-failures'. This is the declared recipe, not a recorded pass.
  Source: git "packages/effect-drizzle-sqlite/package.json" @ 6cb1e7d7c4f9eeb2978c7d6af0dc83a466e78727 L9–9

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/effect-drizzle-sqlite/package.json" @ 6cb1e7d7c4f9eeb2978c7d6af0dc83a466e78727 L10–10

- `@orchestra/effect-drizzle-sqlite`: `EffectDrizzleSqlite` (`make`, `makeWithDefaults`, `migrate`), `EffectSQLiteDatabase`, `EffectLogger`, session exports.
  Source: git "packages/effect-drizzle-sqlite/README.md" @ ba4516baec21d94e1fb3d63d3738a1d31bff0f2c L13–13

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
