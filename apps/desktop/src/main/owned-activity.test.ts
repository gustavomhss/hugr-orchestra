import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { createOwnedActivity } from "./owned-activity"

const plan = { ready: [], approvals: [], partial: false }
const applied = { available: true, eligible: [], results: [], partial: false }

async function fixture(transport: "loopback" | "custody" = "loopback") {
  const directory = await mkdtemp(join(tmpdir(), "owned-activity-"))
  const socketPath = join(directory, "channel.sock")
  const key = crypto.getRandomValues(new Uint8Array(32))
  const signer = await ActivityPrivateChannel.signer(key)
  key.fill(0)
  const replies = {
    mode: "valid" as "valid" | "bad-mac" | "wrong-domain" | "bad-schema" | "refused",
    authenticated: 0,
    nonces: [] as string[],
    gate: undefined as { entered: ReturnType<typeof Promise.withResolvers<void>>; release: ReturnType<typeof Promise.withResolvers<void>> } | undefined,
  }
  const fetch = async (request: Request) => {
    const endpoint = new URL(request.url).pathname
    const nonce = request.headers.get(ActivityPrivateChannel.nonceHeader)
    const mac = request.headers.get(ActivityPrivateChannel.macHeader)
    const body = await request.text()
    const probe = endpoint === ActivityPrivateChannel.path
    if (!probe && endpoint !== ActivityPrivateChannel.inspectArmPath && endpoint !== ActivityPrivateChannel.applyStatePath)
      return new Response("missing", { status: 404 })
    const valid = probe
      ? await signer.verify("probe-request", nonce, mac)
      : await signer.verifyArm("arm-request", endpoint as ActivityPrivateChannel.ArmPath, nonce, mac, body)
    if (!valid || !nonce || request.method !== "POST") return new Response("refused", { status: 401 })
    replies.authenticated += 1
    replies.nonces.push(nonce)
    const gate = replies.gate
    if (gate) {
      gate.entered.resolve()
      await gate.release.promise
    }
    if (replies.mode === "refused") return new Response("refused", { status: 409 })
    const result = JSON.stringify(replies.mode === "bad-schema" ? { unexpected: true } :
      endpoint === ActivityPrivateChannel.inspectArmPath ? plan : applied)
    const signature = replies.mode === "bad-mac" ? "0".repeat(64) : probe
      ? await signer.sign(replies.mode === "wrong-domain" ? "probe-request" : "probe-response", nonce)
      : await signer.signArm(replies.mode === "wrong-domain" ? "arm-request" : "arm-response", endpoint as ActivityPrivateChannel.ArmPath, nonce, result)
    return new Response(probe ? null : result, { status: probe ? 204 : 200, headers: { [ActivityPrivateChannel.macHeader]: signature } })
  }
  const server = transport === "custody" ? Bun.serve({ unix: socketPath, fetch }) : Bun.serve({ hostname: "127.0.0.1", port: 0, fetch })
  // The client only observes identity; process ownership itself is covered by the real owned-serve/Omni suites.
  const state = {
    child: {} as object | undefined,
    generation: new AbortController(),
    activity: Promise.resolve(signer),
    activitySession: { id: "session-first" },
    stopCredential: undefined,
    stopReady: false,
    stopping: false,
  }
  const artifactKey = crypto.getRandomValues(new Uint8Array(32))
  const input = {
    state,
    options: transport === "custody" ? { custody: { socketPath, signer, artifactKey }, custodyRequired: true } : {},
    hostname: "127.0.0.1",
    port: server.port ?? 0,
    url: `http://127.0.0.1:${server.port ?? 0}`,
    env: {},
  }
  return {
    state, input, signer, replies, clients: createOwnedActivity(input),
    hold() {
      const gate = { entered: Promise.withResolvers<void>(), release: Promise.withResolvers<void>() }
      replies.gate = gate
      return gate
    },
    async close() {
      replies.gate?.release.resolve()
      await server.stop(true)
      artifactKey.fill(0)
      await rm(directory, { recursive: true, force: true })
    },
  }
}

async function entered(phase: string, gate: { entered: { promise: Promise<void> } }, pending: Promise<unknown>) {
  console.log(`OWNED_ACTIVITY_PHASE ${phase}: waiting for authenticated fixture request`)
  await Promise.race([
    gate.entered.promise,
    pending.then(() => { throw new Error(`${phase}: client settled before the fixture received its authenticated request`) }),
  ])
  console.log(`OWNED_ACTIVITY_PHASE ${phase}: authenticated request held`)
}

test("owned Activity clients authenticate real loopback exchanges and reject response substitution", async () => {
  const owned = await fixture()
  try {
    expect(await owned.clients.probeActivityApproval()).toBe(true)
    expect(await owned.clients.openActivityArm()?.inspect()).toEqual(plan)
    for (const mode of ["bad-mac", "wrong-domain"] as const) {
      owned.replies.mode = mode
      expect(await owned.clients.probeActivityApproval()).toBe(false)
      expect(await owned.clients.openActivityArm()?.inspect()).toBeUndefined()
    }
    for (const mode of ["bad-schema", "refused"] as const) {
      owned.replies.mode = mode
      expect(await owned.clients.openActivityArm()?.inspect()).toBeUndefined()
    }
    expect(owned.replies.authenticated).toBe(8)
  } finally {
    await owned.close()
  }
}, 10_000)

test("owned Activity handles refuse late authority and aborts while new factories read current state", async () => {
  const owned = await fixture()
  try {
    const arm = owned.clients.openActivityArm()!
    expect(await arm.inspect()).toEqual(plan)
    const stale = owned.hold()
    const oldRead = arm.inspect()
    await entered("late-session", stale, oldRead)
    owned.state.activitySession = { id: "session-next" }
    stale.release.resolve()
    expect(await oldRead).toBeUndefined()
    console.log("OWNED_ACTIVITY_PHASE late-session: reply refused")
    expect(arm.isCurrent()).toBe(false)
    owned.replies.gate = undefined
    expect(await owned.clients.openActivityArm()?.inspect()).toEqual(plan)

    const changedChild = owned.hold()
    const oldProbe = owned.clients.probeActivityApproval()
    await entered("late-child", changedChild, oldProbe)
    owned.state.child = {}
    changedChild.release.resolve()
    expect(await oldProbe).toBe(false)
    console.log("OWNED_ACTIVITY_PHASE late-child: reply refused")
    owned.replies.gate = undefined
    expect(await owned.clients.probeActivityApproval()).toBe(true)

    const held = owned.hold()
    const abort = new AbortController()
    const pending = owned.clients.openActivityArm()!.inspect(abort.signal)
    await entered("abort", held, pending)
    abort.abort()
    expect(await pending).toBeUndefined()
    console.log("OWNED_ACTIVITY_PHASE abort: reply refused before response release")
    held.release.resolve()
    owned.replies.gate = undefined
    expect(await owned.clients.openActivityArm()?.inspect()).toEqual(plan)
    owned.state.stopping = true
    expect(owned.clients.openActivityArm()).toBeUndefined()
    expect(await owned.clients.probeActivityApproval()).toBe(false)
  } finally {
    await owned.close()
  }
}, 10_000)

test.skipIf(process.platform !== "linux")("owned Activity custody uses a real Unix channel and keeps apply replay nonces", async () => {
  const owned = await fixture("custody")
  try {
    expect(await owned.clients.openActivityArm()?.inspect()).toEqual(plan)
    const before = Date.now()
    expect(await owned.clients.openActivityApply()?.read()).toEqual(applied)
    const after = Date.now()
    const nonceTime = Number.parseInt(owned.replies.nonces.at(-1)!.slice(0, 12), 16)
    expect(nonceTime).toBeGreaterThanOrEqual(before)
    expect(nonceTime).toBeLessThanOrEqual(after)
    expect(owned.replies.authenticated).toBe(2)
    const unavailable = createOwnedActivity({ ...owned.input, options: { custodyRequired: true } })
    expect(unavailable.openActivityArm()).toBeUndefined()
    expect(unavailable.openActivityApply()).toBeUndefined()
    expect(unavailable.openActivityRestore()).toBeUndefined()
    expect(unavailable.openActivityMove()).toBeUndefined()
    expect(unavailable.openActivityEmpty()).toBeUndefined()
    expect(unavailable.openActivityAttestation()).toBeUndefined()
  } finally {
    await owned.close()
  }
}, 10_000)

test("owned Activity stop-query keeps its existing main-only generation fence", async () => {
  const owned = await fixture()
  try {
    const options = { privateActivityHumanID: "fixture-human", privateActivityOwnerID: "fixture-owner" }
    expect(createOwnedActivity({ ...owned.input, options }).openActivityStopQueryConfirmation()).toBeUndefined()
    // This pre-existing harness has no protected credential; protected startup remains a separate real-custody suite.
    const client = createOwnedActivity({ ...owned.input, options: { ...options, activityStopQueryHarness: true } })
    const session = client.openActivityStopQueryConfirmation()!
    expect(session.isCurrent()).toBe(true)
    expect(await session.isAvailable?.()).toBe(true)
    expect(session.sidecarSessionID).toBe("session-first")
    const nonce = ActivityPrivateChannel.nonce()
    const body = "{}"
    const mac = await owned.signer.signArm("arm-request", ActivityPrivateChannel.stopQueryHumanPath, nonce, body)
    expect(await session.verifyProof({ nonce, body, mac }, ActivityPrivateChannel.stopQueryHumanPath)).toBe(true)
    expect(await session.verifyProof({ nonce, body, mac }, ActivityPrivateChannel.stopConfirmPath)).toBe(false)
    owned.state.generation.abort()
    expect(session.isCurrent()).toBe(false)
    expect(await session.verifyProof({ nonce, body, mac }, ActivityPrivateChannel.stopQueryHumanPath)).toBe(false)
    owned.state.generation = new AbortController()
    expect(session.isCurrent()).toBe(false)
    expect(client.openActivityStopQueryConfirmation()?.isCurrent()).toBe(true)
  } finally {
    await owned.close()
  }
}, 10_000)
