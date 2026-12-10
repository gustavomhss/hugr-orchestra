import { describe, expect, test } from "bun:test"
import { AgentV2 } from "@orchestra/core/agent"
import { ConfigAgent } from "../src/config/agent"
import { ConfigUpgradeAgent } from "../src/config/upgrade/agent"
import { ProviderV2 } from "@orchestra/core/provider"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { Effect, Schema, Stream } from "effect"

// Strict target assertions: run before extraction to document genuine baseline gaps.
// These are deliberately not skipped, inverted, or marked as expected failures.
function host(id: string, stateKey: string): ExecutionHost.Interface {
  return {
    id, stateKey, providerID: ProviderV2.ID.make("fixture-provider"),
    describeModel: () => Effect.succeed({ status: "ready" as const }),
    stream: () => Stream.empty,
  }
}

describe("Plugin Mode v1 target acceptance — pre-extraction", () => {
  test("C01: duplicate engine ID is rejected, not silently resolved by registration order", () => {
    expect(() => ExecutionHost.of([host("fixture-a", "stateA"), host("fixture-a", "stateB")])).toThrow()
  })
  test("C01/C08: duplicate metadata namespace is rejected", () => {
    expect(() => ExecutionHost.of([host("fixture-a", "same"), host("fixture-b", "same")])).toThrow()
  })
  test("C01: the native sentinel cannot register an external host", () => {
    expect(() => ExecutionHost.of([host("orchestra", "stateA")])).toThrow()
  })
  test("C01: malformed host IDs and reserved or unsafe metadata namespaces cannot register", () => {
    for (const id of ["", "Uppercase", "fixture/bad", "fixture bad", "x".repeat(65)])
      expect(() => ExecutionHost.of([host(id, "stateA")])).toThrow()
    for (const key of ["", "a.b", "a[0]", "scope"])
      expect(() => ExecutionHost.of([host("fixture-a", key)])).toThrow()
  })
  test("C01: a new host cannot omit its provider identity", () => {
    const { providerID: _providerID, ...incomplete } = host("fixture-a", "stateA")
    expect(() => ExecutionHost.of([incomplete])).toThrow()
  })
  test("C01/C12: registry accepts four distinct provider-neutral identities without core edits", () => {
    const entries = ["fixture-a", "fixture-b", "fixture-c", "fixture-d"].map((id, index) => host(id, "fixture" + index))
    const registry = ExecutionHost.of(entries)
    for (const entry of entries) expect(registry.get(entry.id)).toBe(entry)
    expect(registry.get("fixture-unknown")).toBeUndefined()
  })
  test("C10/C12: agent schema decodes a fourth engine and old identities without a vendor enum", () => {
    const decode = Schema.decodeUnknownSync(AgentV2.Info)
    const base = AgentV2.Info.empty(AgentV2.ID.make("fixture-seat"))
    for (const engine of ["orchestra", "claude-code", "fixture-d"])
      expect(decode({ ...base, engine }).engine).toBe(engine)
  })
  test("C10/C12: current config schema decodes a fourth engine", () => {
    for (const engine of ["orchestra", "claude-code", "fixture-d"]) {
      expect(Schema.decodeUnknownSync(ConfigAgent.Info)({ engine }).engine).toBe(engine)
    }
  })
  test("C10/C12: legacy config schema decodes a fourth engine without discarding the identity", () => {
    for (const engine of ["orchestra", "claude-code", "fixture-d"])
      expect(Schema.decodeUnknownSync(ConfigUpgradeAgent.Info)({ engine }).engine).toBe(engine)
  })
  test("C01 negative control: malformed engine IDs cannot decode as selections", () => {
    const decode = Schema.decodeUnknownSync(ConfigAgent.Info)
    for (const engine of ["", "../fixture", "a/b", "https://example.invalid", "a b", "Uppercase", "x".repeat(65)])
      expect(() => decode({ engine })).toThrow()
  })
})


describe("Plugin Mode account observations", () => {
  const mandatory: ExecutionHost.QualificationProfile = {
    documented: ["stream", "cancel", "session-identity", "context-delivery"],
    qualified: ["stream", "cancel", "session-identity", "context-delivery"],
  }
  test("registration, installation, sign-in and qualification are independent and isolated per engine", async () => {
    const observed = { installation: "installed" as const, authentication: "signed-in" as const, privateMetadata: "not public" }
    const first: ExecutionHost.Interface = { ...host("fixture-a", "stateA"), capabilities: mandatory,
      account: { observe: Effect.succeed(observed), login: "supported" } }
    const second: ExecutionHost.Interface = { ...host("fixture-b", "stateB"),
      account: { observe: Effect.succeed({ installation: "uninstalled", authentication: "unknown" }), login: "unsupported" } }
    const registry = ExecutionHost.of([first, second, host("fixture-c", "stateC")])
    expect(await Effect.runPromise(ExecutionHost.statuses(registry))).toEqual([
      { id: first.id, registration: "registered", providerID: first.providerID, qualification: "qualified",
        account: { installation: "installed", authentication: "signed-in" }, login: "supported" },
      { id: second.id, registration: "registered", providerID: second.providerID, qualification: "unqualified",
        account: { installation: "uninstalled", authentication: "unknown" }, login: "unsupported" },
      { id: "fixture-c", registration: "registered", providerID: first.providerID, qualification: "unqualified",
        account: { installation: "unknown", authentication: "unknown" }, login: "unknown" },
    ])
    expect(await Effect.runPromise(ExecutionHost.status(registry, "missing"))).toEqual({ id: "missing", registration: "unregistered" })
  })
  test("a failed observation is unknown, not signed out, and is not a qualification decision", async () => {
    const first: ExecutionHost.Interface = { ...host("fixture-a", "stateA"), capabilities: mandatory,
      account: { observe: Effect.die("synthetic probe failure"), login: "supported" } }
    expect(await Effect.runPromise(ExecutionHost.status(ExecutionHost.of([first]), first.id))).toEqual({
      id: first.id, registration: "registered", providerID: first.providerID, qualification: "qualified",
      account: { installation: "unknown", authentication: "unknown" }, login: "supported",
    })
    expect(await Effect.runPromise(ExecutionHost.statuses({ get: () => undefined }))).toBeUndefined()
  })
})

test("official login dispatch resolves only the selected host, sanitizes failures and never evaluates model readiness", async () => {
  const calls: string[] = []
  const first: ExecutionHost.Interface = {
    ...host("fixture-browser", "browserState"),
    describeModel: () => Effect.die("Unexpected model assessment"),
    account: {
      observe: Effect.die("Unexpected observation"),
      login: "supported",
      signIn: {
        kind: "browser-code",
        start: Effect.sync(() => { calls.push("start"); return { url: "https://login.example.test/authorize?state=fixture" } }),
        submitCode: (code) => Effect.sync(() => { calls.push("code"); return code === "fixture#state" }),
      },
    },
  }
  const unsupported: ExecutionHost.Interface = {
    ...host("fixture-metadata-only", "metadataState"),
    account: { observe: Effect.succeed(ExecutionHost.UNKNOWN_ACCOUNT), login: "supported" },
  }
  const invalid: ExecutionHost.Interface = {
    ...host("fixture-invalid", "invalidState"),
    account: { ...first.account!, signIn: { kind: "browser-code", submitCode: () => Effect.succeed(false), start: Effect.succeed({ url: "javascript:alert(1)" }) } },
  }
  const failing: ExecutionHost.Interface = {
    ...host("fixture-failing", "failingState"),
    account: { ...first.account!, signIn: { kind: "browser-code", submitCode: () => Effect.succeed(false), start: Effect.fail(new Error("private fixture diagnostics")) } },
  }
  const registry = ExecutionHost.of([first, unsupported, invalid, failing])
  expect(await Effect.runPromise(ExecutionHost.startLogin(registry, first.id))).toEqual({
    kind: "browser-code", url: "https://login.example.test/authorize?state=fixture",
  })
  expect(await Effect.runPromise(ExecutionHost.submitLoginCode(registry, first.id, " fixture#state "))).toBe(true)
  expect(await Effect.runPromise(ExecutionHost.submitLoginCode(registry, first.id, "other"))).toBe(false)
  for (const id of ["fixture-missing", unsupported.id, "orchestra"]) {
    expect((await Effect.runPromise(ExecutionHost.startLogin(registry, id).pipe(Effect.flip))).reason).toBe("unavailable")
    expect((await Effect.runPromise(ExecutionHost.submitLoginCode(registry, id, "fixture").pipe(Effect.flip))).reason).toBe("unavailable")
  }
  for (const code of ["", "one\ntwo", "x".repeat(4097)])
    expect((await Effect.runPromise(ExecutionHost.submitLoginCode(registry, first.id, code).pipe(Effect.flip))).reason).toBe("invalid-code")
  expect((await Effect.runPromise(ExecutionHost.startLogin(registry, invalid.id).pipe(Effect.flip))).reason).toBe("invalid-response")
  const error = await Effect.runPromise(ExecutionHost.startLogin(registry, failing.id).pipe(Effect.flip))
  expect(error.reason).toBe("failed")
  expect(error.message).not.toContain("private fixture diagnostics")
  expect(calls).toEqual(["start", "code", "code"])
})


test("browser-only harness login uses the same registry dispatch and never accepts a pasted code", async () => {
  let starts = 0
  const id = "11111111-1111-4111-8111-111111111111"
  const stale = "22222222-2222-4222-8222-222222222222"
  const calls: string[] = []
  const browser: ExecutionHost.Interface = {
    ...host("fixture-browser-only", "browserOnly"),
    describeModel: () => Effect.die("Unexpected execution assessment"),
    account: {
      observe: Effect.succeed(ExecutionHost.UNKNOWN_ACCOUNT),
      login: "supported",
      signIn: {
        kind: "browser-only",
        start: Effect.sync(() => { starts++; return { id, url: "https://login.example.test/browser" } }),
        status: (requested) => Effect.sync(() => { calls.push("status:" + requested); return requested === id ? "pending" as const : undefined }),
        cancel: (requested) => Effect.sync(() => { calls.push("cancel:" + requested); return requested === id ? "cancelled" as const : undefined }),
      },
    },
  }
  const registry = ExecutionHost.of([browser])
  expect(await Effect.runPromise(ExecutionHost.startLogin(registry, browser.id))).toEqual({
    kind: "browser-only", url: "https://login.example.test/browser", attemptID: id,
  })
  expect(await Effect.runPromise(ExecutionHost.loginAttempt(registry, browser.id, id, "status"))).toBe("pending")
  expect(await Effect.runPromise(ExecutionHost.loginAttempt(registry, browser.id, stale, "cancel"))).toBeNull()
  expect(await Effect.runPromise(ExecutionHost.loginAttempt(registry, browser.id, id, "cancel"))).toBe("cancelled")
  expect((await Effect.runPromise(ExecutionHost.loginAttempt(registry, browser.id, "invalid", "cancel").pipe(Effect.flip))).reason).toBe("unavailable")
  expect((await Effect.runPromise(ExecutionHost.loginAttempt(registry, "missing", id, "cancel").pipe(Effect.flip))).reason).toBe("unavailable")
  expect(calls).toEqual(["status:" + id, "cancel:" + stale, "cancel:" + id])
  expect((await Effect.runPromise(ExecutionHost.submitLoginCode(registry, browser.id, "not-for-this-flow").pipe(Effect.flip))).reason)
    .toBe("unavailable")
  expect(starts).toBe(1)
  expect(await Effect.runPromise(ExecutionHost.status(registry, browser.id))).toMatchObject({
    registration: "registered", qualification: "unqualified", account: ExecutionHost.UNKNOWN_ACCOUNT, login: "supported",
  })
})
