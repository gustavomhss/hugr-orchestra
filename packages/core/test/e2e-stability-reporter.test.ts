import { expect } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { AppProcess } from "../src/process"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(AppProcess.node))
const appShell = path.resolve(import.meta.dirname, "../../app-shell")

it.live("the real Playwright reporter fails a new retry pass, retains an owned unstable baseline, and admits only a first-pass clean receipt", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const app = yield* AppProcess.Service
    const directory = yield* Effect.acquireRelease(Effect.promise(tmpdir), (directory) => Effect.promise(() => directory[Symbol.asyncDispose]()))
    const node = Bun.which("node")
    if (!node) throw new Error("PLAYWRIGHT_FIXTURE_NODE_MISSING")
    const cli = Bun.resolveSync("@playwright/test/cli", appShell)
    const playwright = Bun.resolveSync("@playwright/test", appShell)
    const config = path.join(directory.path, "playwright.config.ts")
    const spec = path.join(directory.path, "fixture.spec.ts")
    const report = path.join(directory.path, "stability.json")
    const known = path.join(directory.path, "baseline.json")
    yield* Effect.promise(async () => {
      await writeFile(config, `export default ${JSON.stringify({ testDir: directory.path, testMatch: "fixture.spec.ts", retries: 1, workers: 1,
        reporter: [[path.join(appShell, "e2e/utils/flaky-reporter.ts")]], outputDir: path.join(directory.path, "results") })}`)
      await writeFile(spec, `import { test, expect } from ${JSON.stringify(playwright)}; test("transient", ({}, info) => expect(info.retry).toBe(1));`)
      await writeFile(known, JSON.stringify({ schemaVersion: 1, entries: [] }))
    })
    const run = () => app.run(ChildProcess.make(node, [cli, "test", "--config", config], {
      cwd: directory.path,
      env: { ...process.env, CI: "true", GITHUB_SHA: "a".repeat(40), GITHUB_RUN_ID: "123", GITHUB_RUN_ATTEMPT: "1",
        GITHUB_STEP_SUMMARY: path.join(directory.path, "summary.md"), PLAYWRIGHT_STABILITY_REPORT: report,
        PLAYWRIGHT_STABILITY_BASELINE: known, PLAYWRIGHT_STABILITY_SHARD: "e2e-linux-1of1" },
    }))
    const first = yield* run()
    expect(first.exitCode).not.toBe(0)
    const observed = yield* Effect.promise(async () => JSON.parse(await readFile(report, "utf8")))
    expect(observed).toMatchObject({ result: "unstable", admitted: false, executed: 1, flaky: 1, attempts: 2 })
    expect(observed.unapproved).toEqual([observed.cases[0].id])
    yield* Effect.promise(() => writeFile(known, JSON.stringify({ schemaVersion: 1, entries: [{ id: observed.cases[0].id,
      owner: "fixture-owner", reason: "Known transient fixture", expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10) }] })))
    const admitted = yield* run()
    expect(admitted.exitCode).toBe(0)
    expect(yield* Effect.promise(async () => JSON.parse(await readFile(report, "utf8")))).toMatchObject({ result: "unstable", admitted: true, flaky: 1, attempts: 2 })
    yield* Effect.promise(() => writeFile(spec, `import { test, expect } from ${JSON.stringify(playwright)}; test("clean", () => expect(2 + 2).toBe(4));`))
    const clean = yield* run()
    expect(clean.exitCode).toBe(0)
    expect(yield* Effect.promise(async () => JSON.parse(await readFile(report, "utf8")))).toMatchObject({ result: "clean", admitted: true, flaky: 0, attempts: 1 })
    yield* Effect.promise(() => writeFile(spec, `import { test, expect } from ${JSON.stringify(playwright)};
      test("clean", () => expect(2 + 2).toBe(4));
      test("skip on retry", ({}, info) => { test.skip(info.retry > 0); expect(info.retry).toBe(1) });`))
    expect((yield* run()).exitCode).not.toBe(0)
    const skippedRetry = yield* Effect.promise(async () => JSON.parse(await readFile(report, "utf8")))
    expect(skippedRetry.result).not.toBe("clean")
    expect(skippedRetry.attempts).toBe(3)
    expect(skippedRetry.retried).toBe(1)
  }),
)
