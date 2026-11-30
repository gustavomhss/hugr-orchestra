import { expect, test } from "bun:test"
import { chmod, lstat, mkdir, rmdir } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { WorkflowReceiptCustody } from "../src/v2/workflow/receipt-custody"
import { withHostedApproval } from "./fixture/v2-hosted-approval"
import { worktree } from "./fixture/v2-governance"

test.skipIf(process.platform !== "linux")("native approval replays after a failed custody release and preserves a foreign lock", () => {
  expectSpawn(import.meta.path)
  expect(process.getuid?.(), "The Actions runner must be able to induce EACCES").not.toBe(0)
  return Effect.runPromise(withHostedApproval((fixture) => Effect.gen(function* () {
    const lock = path.join(fixture.receipts, ".workflow-custody.lock")
    const restore = Effect.promise(() => chmod(fixture.receipts, 0o700))
    yield* fixture.services.events.project(MaestroEvent.Approval.Presented, () => Effect.promise(async () => {
      expect((await lstat(lock)).isDirectory()).toBe(true)
      await chmod(fixture.receipts, 0o500)
    }))

    // The real presentation transaction commits, then its scope attempts the denied release.
    const presented = yield* fixture.present.pipe(
      Effect.tap(() => Effect.promise(async () => {
        expect((await lstat(lock)).isDirectory()).toBe(true)
        await expect(rmdir(lock)).rejects.toMatchObject({ code: "EACCES" })
      })),
      Effect.ensuring(restore),
    )
    const durable = yield* fixture.records
    expect(durable).toHaveLength(1)
    expect(yield* fixture.present).toEqual(presented)
    expect(yield* fixture.records).toEqual(durable)
    yield* Effect.promise(async () => {
      await expect(lstat(lock)).rejects.toMatchObject({ code: "ENOENT" })
    })

    // Reproduce the same release failure, then have another custodian create a new directory.
    yield* WorkflowReceiptCustody.hold(fixture.directory, Effect.promise(() => chmod(fixture.receipts, 0o500)))
      .pipe(Effect.ensuring(restore))
    const foreign = yield* Effect.promise(async () => {
      const abandoned = await lstat(lock, { bigint: true })
      await rmdir(lock)
      await mkdir(lock, { mode: 0o700 })
      const replacement = await lstat(lock, { bigint: true })
      expect(replacement.ino).not.toBe(abandoned.ino)
      return replacement
    })
    expect((yield* Effect.flip(fixture.present)).message).toContain("WORKFLOW_HOSTED_CUSTODY_BUSY")
    const kept = yield* Effect.promise(() => lstat(lock, { bigint: true }))
    expect([kept.dev, kept.ino]).toEqual([foreign.dev, foreign.ino])
    expect(yield* fixture.records).toEqual(durable)
    yield* Effect.promise(() => rmdir(lock))
    expect(yield* fixture.present).toEqual(presented)
    expect(yield* fixture.records).toEqual(durable)
  })))
}, 60_000)

test.skipIf(process.platform !== "linux")("a fresh process refuses native approval replay while the original failed-release inode remains", () => {
  expectSpawn(import.meta.path)
  expect(process.getuid?.(), "The Actions runner must be able to induce EACCES").not.toBe(0)
  return Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const storage = yield* worktree
    return yield* withHostedApproval((fixture) => Effect.gen(function* () {
      const lock = path.join(fixture.receipts, ".workflow-custody.lock")
      yield* fixture.services.events.project(MaestroEvent.Approval.Presented, () =>
        Effect.promise(() => chmod(fixture.receipts, 0o500)))
      const presented = yield* fixture.present.pipe(
        Effect.ensuring(Effect.promise(() => chmod(fixture.receipts, 0o700))),
      )
      const durable = yield* fixture.records
      expect(durable).toHaveLength(1)
      const original = yield* Effect.promise(() => lstat(lock, { bigint: true }))
      expect(original.isDirectory()).toBe(true)

      // Keep the original process and its pinned descriptor alive. The child must not inherit its recovery map.
      const child = yield* Effect.gen(function* () {
        const processes = yield* AppProcess.Service
        return yield* processes.run(ChildProcess.make(process.execPath,
          [path.join(import.meta.dir, "fixture", "v2-custody-replay.ts")],
          { cwd: path.resolve(import.meta.dir, ".."), extendEnv: true, stdin: "pipe" }), {
          stdin: JSON.stringify({ directory: fixture.directory, nativeDatabase: fixture.nativeDatabase,
            globalData: fixture.globalData, sessionID: fixture.sessionID, input: fixture.input, parentPID: process.pid }),
          timeout: "30 seconds",
        })
      }).pipe(Effect.provide(AppNodeBuilder.build(AppProcess.node)))
      expect(child.exitCode, child.stderr.toString()).toBe(0)
      expect(child.stdoutTruncated).toBe(false)
      expect(child.stdout.toString()).toContain('"status":"BUSY"')
      expect(child.stdout.toString()).toContain('"presentations":1,"rendered":false')
      const kept = yield* Effect.promise(() => lstat(lock, { bigint: true }))
      expect([kept.dev, kept.ino]).toEqual([original.dev, original.ino])
      expect(yield* fixture.records).toEqual(durable)

      // Only the still-owning original process may recover its failed release and replay the existing presentation.
      expect(yield* fixture.present).toEqual(presented)
      expect(yield* fixture.records).toEqual(durable)
      yield* Effect.promise(async () => {
        await expect(lstat(lock)).rejects.toMatchObject({ code: "ENOENT" })
      })
    }), { registeredTools: true, realPublication: true, nativeDatabase: path.join(storage, "native.sqlite") })
  })))
}, 60_000)
