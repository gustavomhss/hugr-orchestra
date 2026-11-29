import { expect } from "bun:test"
import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { AppProcess } from "../src/process"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(AppProcess.node))
const generate = path.resolve(import.meta.dirname, "../../../apps/cli/script/generate.ts")

it.live("release generation uses retained exact bytes with an unreachable endpoint and refuses missing or changed inputs", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const app = yield* AppProcess.Service
    const directory = yield* Effect.acquireRelease(Effect.promise(tmpdir), (directory) => Effect.promise(() => directory[Symbol.asyncDispose]()))
    const catalog = path.join(directory.path, "models.json")
    const bytes = JSON.stringify({ fixture: { id: "fixture", name: "Fixture", env: [], models: {} } })
    yield* Effect.promise(() => writeFile(catalog, bytes))
    const digest = createHash("sha256").update(bytes).digest("hex")
    const run = (extra: Record<string, string>) => app.run(ChildProcess.make(process.execPath, [generate], {
      cwd: directory.path,
      env: { ...process.env, ORCHESTRA_RELEASE_BUILD: "1", MODELS_DEV_API_JSON: catalog, MODELS_DEV_API_SHA256: digest,
        ORCHESTRA_MODELS_URL: "http://127.0.0.1:1", ...extra },
    }))
    const first = yield* run({})
    expect(first.exitCode).toBe(0)
    expect(first.stdout.toString()).toContain(digest)
    const changedEndpoint = yield* run({ ORCHESTRA_MODELS_URL: "http://127.0.0.1:2" })
    expect(changedEndpoint.exitCode).toBe(0)
    expect(changedEndpoint.stdout.toString()).toBe(first.stdout.toString())
    const missing = yield* run({ MODELS_DEV_API_JSON: "" })
    expect(missing.exitCode).not.toBe(0)
    expect(missing.stderr.toString()).toContain("MODELS_RELEASE_SNAPSHOT_REQUIRED")
    const changed = yield* run({ MODELS_DEV_API_SHA256: "a".repeat(64) })
    expect(changed.exitCode).not.toBe(0)
    expect(changed.stderr.toString()).toContain("MODELS_SNAPSHOT_DIGEST_MISMATCH")
    const absent = yield* run({ MODELS_DEV_API_JSON: path.join(directory.path, "missing.json") })
    expect(absent.exitCode).not.toBe(0)
    expect(absent.stderr.toString()).not.toContain("MODELS_SNAPSHOT_HTTP_FAILURE")
  }),
)
