import { test } from "bun:test"
import { Effect } from "effect"
import { main } from "./httpapi-exercise"
import { ragStudioScenarios } from "./httpapi-exercise/rag-studio"

// Each real route owns the existing 30s test budget; retain every scenario, including both pipeline updates.
ragStudioScenarios.forEach((scenario, index) => {
  test(`rag studio http exercise ${index + 1}: ${scenario.name}`, async () => {
    await Effect.runPromise(main(["--mode", "effect", "--include", "/api/rag-studio",
      "--shard", `${index + 1}/${ragStudioScenarios.length}`, "--fail-on-skip"]))
  })
})
