import { expect } from "bun:test"
import { Orchestra } from "@orchestra/client"
import { AgentV2 } from "@orchestra/core/agent"
import { ProviderV2 } from "@orchestra/core/provider"
import { ModelExecution } from "@orchestra/core/model-execution"
import { Location } from "@orchestra/schema/location"
import { Context, Effect, Schema } from "effect"
import { FetchHttpClient } from "effect/unstable/http"
import { ModelExecutionFixture } from "./model-execution-fixture"

const it = ModelExecutionFixture.it
const ref = ModelExecutionFixture.ref
const json = ModelExecutionFixture.json
const untouched = ModelExecutionFixture.untouched
const reachable = ModelExecutionFixture.reachable

it.live("Plugin Mode status wire: real Location registry, isolated host observations, and no execution", () =>
  Effect.gen(function* () {
    const fixture = yield* ModelExecutionFixture.setup
    const before = yield* fixture.snapshot()
    const wire = yield* Effect.promise(() => import("@orchestra/schema/model-execution"))
    const registered = [
      { id: "claude-code", registration: "registered", providerID: ProviderV2.ID.anthropic, qualification: "qualified",
        account: { installation: "installed", authentication: "signed-in" }, login: "supported" },
      { id: "wire-unqualified", registration: "registered", providerID: ProviderV2.ID.anthropic, qualification: "unqualified",
        account: { installation: "unknown", authentication: "unknown" }, login: "unsupported" },
      { id: "wire-browser-only", registration: "registered", providerID: ProviderV2.ID.anthropic, qualification: "unqualified",
        account: { installation: "installed", authentication: "unknown" }, login: "supported" },
    ] as const
    const list = yield* fixture.request("/api/provider/execution-hosts/status")
    expect(list.status).toBe(200)
    const decoded = yield* json(list).pipe(Effect.flatMap(Schema.decodeUnknownEffect(Location.response(wire.ModelExecution.HostStatusList))))
    expect(decoded.location.directory).toBe(fixture.directory)
    expect(decoded.data).toEqual(registered)
    const promise = Orchestra.make({ baseUrl: fixture.baseUrl })
    expect((yield* Effect.promise(() => promise.providers.executionHosts({ location: { directory: fixture.directory } }))).data).toEqual(registered)
    const effect = yield* Effect.gen(function* () {
      const { Orchestra } = yield* Effect.promise(() => import("@orchestra/client/effect"))
      const client = yield* Orchestra.make({ baseUrl: fixture.baseUrl })
      return yield* client.providers.executionHostStatus({ engine: "wire-unqualified", location: { directory: fixture.directory } })
    }).pipe(Effect.provide(FetchHttpClient.layer))
    expect(effect.data).toEqual(registered[1])
    for (const expected of [...registered, { id: "fixture-missing", registration: "unregistered" }]) {
      const result = yield* fixture.request(`/api/provider/execution-hosts/${expected.id}/status`)
      expect(result.status).toBe(200)
      expect(yield* json(result)).toMatchObject({ location: { directory: fixture.directory }, data: expected })
    }
    const invalid = yield* fixture.request("/api/provider/execution-hosts/Bad%20Engine/status")
    expect(invalid.status).toBe(400)
    const legacy = yield* fixture.request("/api/provider/claude-code/account")
    expect(legacy.status).toBe(200)
    expect(yield* json(legacy)).toEqual({ signedIn: false })
    expect(yield* fixture.snapshot()).toEqual(before)
    untouched()
  }),
)

it.live("Plugin Mode qualification is mandatory at discovery and admission; a usable native API cannot replace an explicit unqualified host", () =>
  Effect.gen(function* () {
    const fixture = yield* ModelExecutionFixture.setup
    const before = yield* fixture.snapshot()
    const core = Context.get(fixture.context, ModelExecution.Service)
    const native = yield* reachable(fixture)
    expect(native.data.selection).toMatchObject({ engine: "orchestra", status: "ready" })
    const seat = AgentV2.ID.make("host-seat")
    yield* fixture.agents.transform((draft) => {
      draft.update(seat, (agent) => { agent.engine = "wire-browser-only" })
    })
    const agent = yield* fixture.agents.select(seat)
    expect(agent.info?.engine).toBe("wire-browser-only")
    const wire = yield* Effect.promise(() => import("@orchestra/schema/model-execution"))
    for (const context of [
      { type: "draft", agentID: seat } as const,
      { type: "session", sessionID: fixture.session.id, agentID: seat } as const,
    ]) {
      for (const model of [ref("openai"), ref("anthropic", "wire-model", "high")]) {
        const response = yield* fixture.request("/api/model/execution", { context, model })
        expect(response.status).toBe(200)
        const decoded = yield* json(response).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(Location.response(wire.ModelExecution.Response))),
        )
        expect(decoded.data.selection).toEqual({
          engine: "wire-browser-only", ref: model, status: "unavailable", reason: "host-unavailable",
        })
        expect(decoded.data.models.every((entry) => entry.status !== "ready")).toBe(true)
      }
    }
    const refusal = yield* core.assertHost({
      session: fixture.session, agent, engine: "wire-browser-only",
    }).pipe(Effect.flip)
    expect(refusal).toBeInstanceOf(ModelExecution.ExecutionUnavailableError)
    expect(refusal).toMatchObject({ engine: "wire-browser-only", reason: "host-unavailable" })
    const status = yield* fixture.request("/api/provider/execution-hosts/wire-browser-only/status")
    expect(status.status).toBe(200)
    expect(yield* json(status)).toMatchObject({
      data: { qualification: "unqualified", login: "supported" },
    })
    expect(yield* fixture.snapshot()).toEqual(before)
    untouched()
  }),
)

it.live("Plugin Mode generic login wire: selected adapter owns sign-in and legacy routes are unchanged", () =>
  Effect.gen(function* () {
    const fixture = yield* ModelExecutionFixture.setup
    const before = yield* fixture.snapshot()
    const base = "/api/provider/execution-hosts"
    const started = yield* fixture.request(base + "/claude-code/login", {})
    expect(started.status).toBe(200)
    expect(yield* json(started)).toMatchObject({
      location: { directory: fixture.directory },
      data: { kind: "browser-code", url: "https://login.example.test/authorize?state=fixture" },
    })
    const promise = Orchestra.make({ baseUrl: fixture.baseUrl })
    expect((yield* Effect.promise(() => promise.providers.executionHostLogin({
      engine: "claude-code", location: { directory: fixture.directory },
    }))).data).toEqual({ kind: "browser-code", url: "https://login.example.test/authorize?state=fixture" })
    const effect = yield* Effect.gen(function* () {
      const { Orchestra } = yield* Effect.promise(() => import("@orchestra/client/effect"))
      const client = yield* Orchestra.make({ baseUrl: fixture.baseUrl })
      return yield* client.providers.executionHostLoginCode({
        engine: "claude-code", location: { directory: fixture.directory }, code: "fixture#state",
      })
    }).pipe(Effect.provide(FetchHttpClient.layer))
    expect(effect.data).toBe(true)
    for (const code of ["fixture#state", "other"]) {
      const submitted = yield* fixture.request(base + "/claude-code/login/code", { code })
      expect(submitted.status).toBe(200)
      expect(yield* json(submitted)).toMatchObject({ data: code === "fixture#state" })
    }
    const browser = yield* fixture.request(base + "/wire-browser-only/login", {})
    expect(browser.status).toBe(200)
    const receipt = (yield* json(browser)) as { location: { directory: string }; data: { attemptID: string } }
    // Bun's asymmetric object matcher can mutate the received nested value. Keep the actual
    // opaque ID for subsequent wire requests and validate it with the canonical schema.
    const attemptID = receipt.data.attemptID
    const wire = yield* Effect.promise(() => import("@orchestra/schema/model-execution"))
    expect(Schema.is(wire.ModelExecution.HostLoginAttemptID)(attemptID)).toBe(true)
    expect(receipt).toMatchObject({
      location: { directory: fixture.directory },
      data: { kind: "browser-only", url: "https://login.example.test/browser", attemptID },
    })
    const attempt = base + "/wire-browser-only/login/" + attemptID
    expect((yield* fixture.request(base + "/wire-browser-only/login", {})).status).toBe(503)
    expect(yield* json(yield* fixture.request(attempt + "/status"))).toMatchObject({ data: "pending" })
    const stale = base + "/wire-browser-only/login/22222222-2222-4222-8222-222222222222"
    expect(yield* json(yield* fixture.request(stale + "/cancel", {}))).toMatchObject({ data: null })
    expect(yield* json(yield* fixture.request(attempt + "/status"))).toMatchObject({ data: "pending" })
    expect((yield* fixture.request(base + "/claude-code/login/" + attemptID + "/cancel", {})).status).toBe(503)
    expect((yield* fixture.request(base + "/wire-browser-only/login/invalid/cancel", {})).status).toBe(400)
    expect(yield* json(yield* fixture.request(attempt + "/cancel", {}))).toMatchObject({ data: "cancelled" })
    expect(yield* json(yield* fixture.request(attempt + "/cancel", {}))).toMatchObject({ data: "cancelled" })
    const next = (yield* Effect.promise(() => promise.providers.executionHostLogin({
      engine: "wire-browser-only", location: { directory: fixture.directory },
    }))).data
    expect(next).toMatchObject({ kind: "browser-only", url: "https://login.example.test/browser" })
    expect(yield* json(yield* fixture.request(attempt + "/cancel", {}))).toMatchObject({ data: null })
    expect(yield* json(yield* fixture.request(base + "/wire-browser-only/status"))).toMatchObject({
      data: { qualification: "unqualified", account: { installation: "installed", authentication: "unknown" } },
    })
    const rejectedCode = yield* fixture.request(base + "/wire-browser-only/login/code", { code: "private-fixture-code" })
    expect(rejectedCode.status).toBe(503)
    expect(JSON.stringify(yield* json(rejectedCode))).not.toContain("private-fixture-code")
    for (const engine of ["wire-unqualified", "fixture-missing"]) {
      expect((yield* fixture.request(base + "/" + engine + "/login", {})).status).toBe(503)
      expect((yield* fixture.request(base + "/" + engine + "/login/code", { code: "fixture" })).status).toBe(503)
    }
    expect((yield* fixture.request(base + "/Bad%20Engine/login", {})).status).toBe(400)
    const invalid = yield* fixture.request(base + "/claude-code/login/code", { code: "private\nfixture" })
    expect(invalid.status).toBe(503)
    expect(JSON.stringify(yield* json(invalid))).not.toContain("private")
    expect((yield* fixture.request("/api/provider/claude-code/login", {})).status).toBe(503)
    expect(yield* json(yield* fixture.request("/api/provider/claude-code/login/code", { code: "fixture#state" }))).toBe(false)
    expect(yield* fixture.snapshot()).toEqual(before)
    untouched()
  }),
)
