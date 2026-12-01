import { test } from "bun:test"
import { Effect } from "effect"
import { main } from "./httpapi-exercise"
import { atlasScenarios } from "./httpapi-exercise/atlas"

const scenarios = atlasScenarios.filter((scenario) => scenario.path.startsWith("/api/atlas/workspace/"))

// Each scenario uses the exerciser's isolated database and filesystem, through the actual public HttpApi.
scenarios.forEach((scenario, index) => {
  test(`Atlas workspace HTTP ${index + 1}: ${scenario.name}`, async () => {
    await Effect.runPromise(main(["--mode", "effect", "--include", "/api/atlas/workspace/",
      "--shard", `${index + 1}/${scenarios.length}`, "--fail-on-skip"]))
  })
})
