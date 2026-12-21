import { expect, test } from "bun:test"
import { productHost } from "./fixture/product-host"

// K1: the product's V2 server composes every module contribution, and the composed Location graph boots with
// the Maestro seats and the Maestro, Atlas, continuity and Dock tools registered.

test("the product registers all three native engines and includes the Dock only with a channel", async () => {
  const host = await productHost()
  const base = ["maestro", "continuity", "engine-claude-code", "engine-glm", "engine-gemini", "plugin-mode"]
  expect(host.ids()).toEqual(base)
  expect(host.ids(host.dock)).toEqual([...base, "app-dock"])
  expect(host.registryOwners).toEqual(["plugin-mode"])
  expect(host.registryReplacementCount).toBe(1)
  expect(host.executionHosts).toEqual([
    { id: "claude-code", stateKey: "claudeCode", provider: "anthropic", qualified: true },
    { id: "glm", stateKey: "zcode", provider: "zai-coding-plan", qualified: true },
    { id: "gemini", stateKey: "gemini", provider: "google", qualified: true },
  ])
}, 60_000)

test("the composed host boots a Location with the seats and the module tools", async () => {
  const host = await productHost()
  expect(host.seats).toEqual(host.rosterSeats)
  expect(host.seats).toContain("backend")
  expect(host.tools).toEqual(
    expect.arrayContaining([
      "maestro_record_admission",
      "maestro_present_approval",
      "maestro_record_approval",
      "maestro_grant_authorization",
      "maestro_record_plan_revision",
      "maestro_request_review",
      "maestro_workflows",
      ...host.arsenal,
      "atlas_context",
      "context_recall",
      "dock_list",
      "lean_recall",
    ]),
  )
}, 60_000)
