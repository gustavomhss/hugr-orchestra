import { expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { access } from "node:fs/promises"
import { join } from "node:path"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { ActivityStopLocalTrust } from "@orchestra/core/activity-stop-local-trust"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { DesktopOmni } from "./omni-process"
import { startOwnedServe } from "./owned-serve"

const fixture = join(import.meta.dir, "owned-serve-protected.fixture.ts")
const linux = process.platform === "linux"

async function until(check: () => boolean, failure: () => Error | undefined = () => undefined) {
  const deadline = Date.now() + 5000
  while (!check()) {
    const error = failure()
    if (error) throw error
    if (Date.now() > deadline) throw new Error("Protected polling fixture did not reach its required witness")
    await Bun.sleep(10)
  }
}

async function custody() {
  expect(process.getuid?.()).toBeGreaterThan(0)
  expect(process.geteuid?.()).toBeGreaterThan(0)
  const directory = `/run/orchestra-owned-${randomUUID()}`
  const socketPath = `${directory}/custody.sock`
  const state = { ready: false, issued: 0, closed: false, error: undefined as Error | undefined }
  const child = DesktopOmni.spawn("sudo", ["-n", process.execPath, fixture, "custody", directory], {
    env: process.env, cwd: process.cwd(), stdin: "pipe", graceMs: 1000,
  })
  const closed = new Promise<void>((resolve) => child.once("close", () => resolve()))
  child.once("error", (error) => { state.error = error })
  child.stdout.setEncoding("utf8")
  const output = { text: "" }
  child.stdout.on("data", (chunk: string) => {
    output.text += chunk
    state.ready ||= output.text.includes("CUSTODY_READY\n")
    state.closed ||= output.text.includes("CUSTODY_CLOSED\n")
    state.issued = output.text.split("CREDENTIAL_ISSUED\n").length - 1
  })
  // Drain stderr without publishing keys, protocol bodies, or ambient environment.
  child.stderr.resume()
  const close = async () => {
    child.stdin.end()
    await Promise.race([closed, Bun.sleep(5000).then(() => { throw new Error("Custody fixture did not clean up") })])
    expect(state.closed).toBe(true)
    expect(await access(directory).then(() => true, () => false)).toBe(false)
  }
  try {
    await until(() => state.ready, () => state.error)
    expect(await ActivityStopLocalTrust.socketIdentity(socketPath)).toBeDefined()
    return { state, close, value: { socketPath, signer: await ActivityPrivateChannel.signer(new Uint8Array(32).fill(19)), artifactKey: new Uint8Array(32).fill(19) } }
  } catch (error) {
    await close()
    throw error
  }
}

for (const healthy of [true, false]) test.skipIf(!linux)(
  healthy ? "protected startup reaches private readiness with real root custody" : "protected startup polling is joined on stop before a replacement listener can be contacted",
  async () => {
    expectSpawn(import.meta.path)
    const owner = await custody()
    let serve: Awaited<ReturnType<typeof startOwnedServe>> | undefined
    let replacement: ReturnType<typeof Bun.serve> | undefined
    const state = { bootstrap: false, checks: 0, privateProbes: 0, unexpected: 0 }
    try {
      serve = await startOwnedServe({
        logger: { log: () => {}, error: () => {} }, command: [process.execPath, fixture, "owned"], cwd: process.cwd(),
        privateActivityApproval: true, privateActivityHumanID: "fixture-human", privateActivityOwnerID: "fixture-owner",
        custody: owner.value,
        env: { ...process.env, ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES: process.execPath,
          OWNED_TEST_STATUS: healthy ? "200" : "503", OWNED_TEST_SOCKET: owner.value.socketPath },
        write: (_stream, line) => {
          if (line === "PROTECTED_BOOTSTRAP") state.bootstrap = true
          if (line === "HEALTH") state.checks += 1
          if (line === "PRIVATE_PROBE") state.privateProbes += 1
        },
      })
      const readiness = serve.health.wait.catch((error: unknown) => error)
      await until(() => state.bootstrap && owner.state.issued === 1 && state.checks > 0)
      if (healthy) {
        expect(await readiness).toBeUndefined()
        await until(() => serve?.openActivityStopQueryConfirmation() !== undefined && state.privateProbes === 1)
        expect(state.privateProbes).toBe(1)
        expect(await serve.openActivityStopQueryConfirmation()?.isAvailable?.()).toBe(true)
        return
      }
      await until(() => state.checks >= 3)
      expect(serve.openActivityStopQueryConfirmation()).toBeUndefined()
      await serve.listener.stop()
      replacement = Bun.serve({
        hostname: "127.0.0.1", port: Number(new URL(serve.url).port),
        fetch() { state.unexpected += 1; return new Response("ok") },
      })
      expect(await readiness).toBeInstanceOf(Error)
      await Bun.sleep(500)
      expect(state.unexpected).toBe(0)
      expect(state.privateProbes).toBe(0)
    } finally {
      replacement?.stop(true)
      await serve?.listener.stop()
      await owner.close()
    }
  }, 15_000,
)
