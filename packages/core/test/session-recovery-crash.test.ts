import { expect, test } from "bun:test"
import { readFile, stat, symlink } from "node:fs/promises"
import { join, resolve } from "node:path"
import { Effect, Layer } from "effect"
import { Database } from "../src/database/database"
import { Omni } from "../src/omni"
import { SessionExecutionFence } from "../src/session/execution/fence"
import { SessionRecovery } from "@orchestra/schema/session-recovery"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"

async function worker(file: string, phase: string) {
  const omni = await Omni.load()
  const child = omni.spawn(process.execPath, [resolve(import.meta.dir, "fixture/session-recovery-worker.ts"), file, phase],
    { inheritEnv: false, env: Omni.childEnv(), stdin: "closed", text: true })
  Omni.count("spawns")
  const reached = Promise.withResolvers<void>()
  const output = { text: "" }
  const reading = (async () => {
    for await (const chunk of child.output) {
      output.text += chunk.data
      if (output.text.includes(`recovery-boundary:${phase}\n`)) reached.resolve()
    }
  })()
  return { child, reached: reached.promise, reading, output }
}

async function bounded<A>(promise: Promise<A>) {
  const timeout = Promise.withResolvers<A>()
  const timer = setTimeout(() => timeout.reject(new Error("Recovery worker timed out")), 15_000)
  return Promise.race([promise, timeout.promise]).finally(() => clearTimeout(timer))
}

async function inspect(file: string) {
  const probe = await worker(file, "inspect")
  try {
    const exit = await bounded(probe.child.wait())
    await probe.reading
    return { exit, output: probe.output.text }
  } finally {
    await probe.child.stop({ graceMs: 0 })
    await probe.reading
  }
}

test.skipIf(process.platform !== "linux")("a paused live process keeps ownership; killing it permits recovery on the same fence inode", async () => {
  expectSpawn(import.meta.path)
  await using tmp = await tmpdir()
  const file = join(tmp.path, "owned.db")
  const owner = await worker(file, "owner")
  try {
    await bounded(Promise.race([owner.reached, owner.child.wait().then(() => { throw new Error(owner.output.text) })]))
    const before = await stat(`${file}.execution-lock`)
    const alias = join(tmp.path, "alias.db")
    await symlink(file, alias)
    process.kill(owner.child.pid, "SIGSTOP")
    // Same physical database, a different spelling, no heartbeat expiry and no liveness guess.
    const refused = await inspect(alias)
    expect(refused.exit.success).toBe(false)
    expect(refused.output).toContain("owner-live")
    await owner.child.stop({ graceMs: 0 })
    await owner.reading
    const recovered = await inspect(alias)
    expect(recovered.exit.success).toBe(true)
    expect(recovered.output).toContain("recovery-result:")
    expect((await stat(`${file}.execution-lock`)).ino).toBe(before.ino)
  } finally {
    await owner.child.stop({ graceMs: 0 })
    await owner.reading
  }
}, 45_000)

for (const phase of ["admit-only", "admitted", "prepared", "dispatched", "tool-effect", "settled"] as const) {
  test(`process death after ${phase} retains the exact safe continuation or uncertainty without replay`, async () => {
    expectSpawn(import.meta.path)
    await using tmp = await tmpdir()
    const file = join(tmp.path, "crash.db")
    const interrupted = await worker(file, phase)
    try {
      await bounded(Promise.race([interrupted.reached, interrupted.child.wait().then(() => { throw new Error(interrupted.output.text) })]))
      await interrupted.child.stop({ graceMs: 0 })
      await interrupted.reading
      const recovered = await inspect(file)
      expect(recovered.exit.success).toBe(true)
      const line = recovered.output.split("\n").find((line) => line.startsWith("recovery-result:"))
      expect(line).toBeDefined()
      const result = JSON.parse(line!.slice("recovery-result:".length)) as { safe: string[]; status: SessionRecovery.Status }
      const safe = phase === "admitted" || phase === "prepared" || phase === "settled"
      expect(result.safe).toHaveLength(Number(safe))
      expect(result.status.state).toBe(phase === "admit-only" ? "idle" : safe ? "pending" : "held")
      if (phase === "prepared") expect(result.status.continuation).toEqual({ step: 1, terminal: false })
      if (phase === "settled") expect(result.status.continuation).toEqual({ step: 2, terminal: false })
      if (phase === "tool-effect") expect(result.status.attempt?.tools).toEqual([
        { callID: "external-effect", name: "write", executor: "orchestra", outcome: "unknown" },
      ])
      if (phase === "tool-effect" || phase === "settled") expect(await readFile(`${file}.effect`, "utf8")).toBe("executed-once\n")
      const again = await inspect(file)
      expect(again.exit.success).toBe(true)
      if (phase === "tool-effect" || phase === "settled") expect(await readFile(`${file}.effect`, "utf8")).toBe("executed-once\n")
    } finally {
      await interrupted.child.stop({ graceMs: 0 })
      await interrupted.reading
    }
  }, 45_000)
}

test("a named shared-memory database cannot silently bypass execution ownership fencing", async () => {
  const exit = await Effect.runPromise(Effect.void.pipe(Effect.provide(SessionExecutionFence.acquire.pipe(
    Layer.provide(Database.layerFromPath(`file:recovery-${crypto.randomUUID()}?mode=memory&cache=shared`)),
  )), Effect.flip))
  expect(exit).toBeInstanceOf(SessionExecutionFence.OwnershipError)
  expect(exit).toMatchObject({ reason: "unsupported-store" })
})
