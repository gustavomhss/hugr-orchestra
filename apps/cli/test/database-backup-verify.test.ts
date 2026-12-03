import { expect } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { testEffect } from "@orchestra/core/test/lib/effect"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"

const it = testEffect(LayerNode.compile(AppProcess.node))
const entrypoint = fileURLToPath(new URL("../src/index.ts", import.meta.url))

it.live("the CLI verifies a pinned backup and refuses changed bytes without opening the live database", () =>
  Effect.gen(function* () {
    const directory = yield* Effect.acquireRelease(
      Effect.promise(() => mkdtemp(join(tmpdir(), "orchestra-backup-verify-"))),
      (directory) => Effect.promise(() => rm(directory, { recursive: true, force: true })),
    )
    const database = join(directory, "orchestra.db")
    const name = "orchestra.db.backup-fixture"
    const backup = join(directory, name)
    const bytes = yield* Effect.promise(async () => {
      using sqlite = new Database(backup)
      sqlite.run("CREATE TABLE fixture (message TEXT)")
      return new Uint8Array(await Bun.file(backup).arrayBuffer())
    })
    yield* Effect.promise(() => mkdir(join(directory, "data")))
    yield* Effect.promise(() => Bun.write(`${database}.migration-backups.json`, JSON.stringify({
      version: 1, revision: 0, legacyAdopted: true, recentAttempts: [], currentBaselinePin: null, active: null, garbage: [],
      legacyPins: [{ name, sha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"), bytes: bytes.length }],
    })))
    const processService = yield* AppProcess.Service
    const command = ChildProcess.make(process.execPath, [entrypoint, "db", "verify-backup", name], {
      extendEnv: true,
      env: { ORCHESTRA_DB: database, XDG_DATA_HOME: join(directory, "data"), XDG_CONFIG_HOME: join(directory, "config"),
        XDG_CACHE_HOME: join(directory, "cache"), XDG_STATE_HOME: join(directory, "state") },
    })
    const limits = { timeout: "60 seconds", maxOutputBytes: 16_384, maxErrorBytes: 16_384 } as const
    expectSpawn(import.meta.path)
    const valid = yield* processService.run(command, limits)
    expect(valid.exitCode).toBe(0)
    expect(valid.stdout.toString("utf8")).toContain(`Verified migration backup ${name}`)
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 0xff
    yield* Effect.promise(() => Bun.write(backup, bytes))
    const invalid = yield* processService.run(command, limits)
    expect(invalid.exitCode).not.toBe(0)
    expect(invalid.stderr.toString("utf8")).toContain("Migration backup bytes changed")
    expect(yield* Effect.promise(() => Bun.file(database).exists())).toBe(false)
  }), 120_000)
