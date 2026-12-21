import { Database } from "bun:sqlite"
import { Effect } from "effect"
import assert from "node:assert/strict"
import { copyFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { layerFromPath, path, Service } from "../../src/database/database"

// Exercise a returning user's real migration and pin discovery before measuring the next launch.
assert.equal(process.env.GITHUB_ACTIONS, "true")
assert.equal(process.platform, "darwin")
assert.ok(process.env.RUNNER_TEMP)
const file = path()
assert.equal(file, join(process.env.RUNNER_TEMP, "mac-startup", "data/orchestra/atlas-delivery.sqlite"))
assert.equal(existsSync(file), false)
const archive = join(process.env.RUNNER_TEMP, "mac-startup", "temporary/historical.sqlite")
const historical = new Database(archive)
try {
  historical.run("CREATE TABLE historical_fixture (payload BLOB)")
  historical.run("INSERT INTO historical_fixture VALUES (zeroblob(345000000))")
  assert.equal(historical.query<{ quick_check: string }, []>("PRAGMA quick_check").get()?.quick_check, "ok")
} finally {
  historical.close()
}
for (const index of [1, 2, 3, 4]) copyFileSync(archive, file + ".backup-fixture-" + index)

const open = () => Effect.runPromise(Effect.service(Service).pipe(Effect.provide(layerFromPath(file))))
await open()
const db = new Database(file)
try {
  db.exec("BEGIN; CREATE TABLE __drizzle_migrations (name TEXT NOT NULL); INSERT INTO __drizzle_migrations SELECT id FROM migration; DROP TABLE migration; COMMIT")
} finally {
  db.close()
}
await open()
