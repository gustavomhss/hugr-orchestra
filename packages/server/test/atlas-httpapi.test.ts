import { test } from "bun:test"
import { Effect } from "effect"
import { main } from "./httpapi-exercise"
import { atlasScenarios } from "./httpapi-exercise/atlas"

// Exercise every registered Atlas route through the real server, including Genesis, delegation and mining.
atlasScenarios.forEach((scenario, index) => {
  test(`atlas http exercise ${index + 1}: ${scenario.name}`, async () => {
    await Effect.runPromise(main(["--mode", "effect", "--include", "/api/atlas",
      "--shard", `${index + 1}/${atlasScenarios.length}`, "--fail-on-skip"]))
  })
})
