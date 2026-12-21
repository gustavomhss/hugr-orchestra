import { expect, test } from "bun:test"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { profileAtlasOwn } from "../e2e/performance/atlas/atlas-own-profile"

test("Own diagnostic samples one async call and preserves the exact unconsumed response", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "atlas-own-profile-"))
  const output = join(scratch, "profile.json")
  const response = new Response("exact-own-body", { status: 207, headers: { "x-test": "preserved" } })
  let calls = 0
  try {
    const observed = await profileAtlasOwn(new Request("http://127.0.0.1/api/atlas/own?scope=src"), async () => {
      calls++
      await Promise.resolve()
      return response
    }, output, () => {})
    expect(calls).toBe(1)
    expect(observed).toBe(response)
    expect(observed.bodyUsed).toBe(false)
    expect(observed.status).toBe(207)
    expect(observed.headers.get("x-test")).toBe("preserved")
    expect(await observed.text()).toBe("exact-own-body")
    const receipt = JSON.parse(readFileSync(output, "utf8"))
    expect(receipt.samplerState).toBe("collected")
    expect(typeof receipt.profile.functions).toBe("string")
    expect(receipt.profile.stackTraces).toBeDefined()
    expect(receipt.request.scope).toBe("src")
    expect(receipt.handlerOutcome).toBe("returned-response")
    expect(receipt.status).toBe(207)
    expect(receipt.profileWindowMs).toBeGreaterThanOrEqual(receipt.handlerElapsedMs)
    expect(receipt.qualification).toBe("DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT")
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})

test("Own diagnostic preserves a synchronous handler failure without repeating it", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "atlas-own-profile-"))
  const output = join(scratch, "profile.json")
  const original = new Error("original-handler-failure")
  let calls = 0
  try {
    const observed = profileAtlasOwn(new Request("http://127.0.0.1/api/atlas/own?scope=src"), () => {
      calls++
      throw original
    }, output, () => {})
    expect(await observed.then(() => undefined, (error) => error)).toBe(original)
    expect(calls).toBe(1)
    expect(JSON.parse(readFileSync(output, "utf8")).handlerOutcome).toBe("rejected")
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})

test("Own diagnostic artifact failure cannot replace a successful response", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "atlas-own-profile-"))
  const response = new Response("still-returned")
  let calls = 0
  try {
    const observed = await profileAtlasOwn(new Request("http://127.0.0.1/api/atlas/own?scope=src"), async () => {
      calls++
      return response
    }, scratch, () => { throw new Error("observer-must-not-replace-response") })
    expect(observed).toBe(response)
    expect(calls).toBe(1)
    expect(await observed.text()).toBe("still-returned")
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
