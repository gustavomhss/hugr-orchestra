import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import { ModelExecution } from "@orchestra/schema/model-execution"
import { Provider } from "@orchestra/schema/provider"
import { ConfigPatch, ConfigSettings } from "../src/groups/config"

describe("Plugin Mode v1 configuration wire contract", () => {
  test("C11: a fourth engine survives config patch and read response decoding", () => {
    const agents = {
      maestro: { engine: "fixture-d" },
      legacy: { engine: "claude-code" },
      native: { engine: "orchestra" },
    }
    expect(Schema.decodeUnknownSync(ConfigPatch)({ agents }).agents).toEqual(agents)
    expect(Schema.decodeUnknownSync(ConfigSettings)({ agents, disabledProviders: [], permissions: [] }).agents).toEqual(agents)
  })

  test("C11 negative control: malformed engine identities never become wire selections", () => {
    for (const engine of ["", "../fixture", "fixture/engine", "Fixture", "fixture engine", "x".repeat(65)]) {
      const agents = { maestro: { engine } }
      expect(() => Schema.decodeUnknownSync(ConfigPatch)({ agents })).toThrow()
      expect(() => Schema.decodeUnknownSync(ConfigSettings)({ agents, disabledProviders: [], permissions: [] })).toThrow()
    }
  })
})


test("C08/C11: account status wire keeps unknown, unavailable, and unregistered distinct", () => {
  const registered: ModelExecution.HostStatus = { id: "fixture-host", registration: "registered", providerID: Provider.ID.make("anthropic"),
    qualification: "unqualified", account: { installation: "installed", authentication: "unknown" }, login: "unsupported" }
  const missing: ModelExecution.HostStatus = { id: "fixture-missing", registration: "unregistered" }
  expect(Schema.decodeUnknownSync(ModelExecution.HostStatusList)([registered, missing])).toEqual([registered, missing])
  expect(Schema.decodeUnknownSync(ModelExecution.HostStatusList)(null)).toBeNull()
  expect(Schema.decodeUnknownSync(ModelExecution.HostStatusList)([])).toEqual([])
  expect(() => Schema.decodeUnknownSync(ModelExecution.HostStatus)({ ...registered, id: "bad/engine" })).toThrow()
  expect(() => Schema.decodeUnknownSync(ModelExecution.HostStatus)({ ...registered, account: { installation: "installed", authentication: "ready" } })).toThrow()
})
