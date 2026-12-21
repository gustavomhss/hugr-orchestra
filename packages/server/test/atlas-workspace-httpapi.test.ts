import { beforeEach, test } from "bun:test"
import { Effect } from "effect"
import { mkdir } from "node:fs/promises"
import { main } from "./httpapi-exercise"
import { atlasScenarios } from "./httpapi-exercise/atlas"
import { exerciseDataDirectory } from "./httpapi-exercise/environment"

const scenarios = atlasScenarios.filter((scenario) => scenario.path.startsWith("/api/atlas/workspace/"))

// Each exerciser invocation removes its global fixture directory. Core's startup module is cached between
// scenarios, so restore its host-data precondition without weakening the workspace's realpath boundary.
beforeEach(async () => {
  await mkdir(exerciseDataDirectory, { recursive: true })
})

// Each scenario uses the exerciser's isolated database and filesystem, through the actual public HttpApi.
scenarios.forEach((scenario, index) => {
  test(`Atlas workspace HTTP ${index + 1}: ${scenario.name}`, async () => {
    await Effect.runPromise(main(["--mode", "effect", "--include", "/api/atlas/workspace/",
      "--shard", `${index + 1}/${scenarios.length}`, "--fail-on-skip"]))
  })
})
