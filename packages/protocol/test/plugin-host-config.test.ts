import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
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
