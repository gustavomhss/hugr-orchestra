import "./httpapi-exercise/environment"
import { expect, test } from "bun:test"
import { Effect } from "effect"
import { mkdir } from "node:fs/promises"
import { main, scenarios } from "./httpapi-exercise"
import { exerciseDataDirectory } from "./httpapi-exercise/environment"
import { parseOptions, selectedScenarios } from "./httpapi-exercise/routing"

test("skill HTTP preserves successful writes, typed conflicts and refused removals", async () => {
  const args = ["--mode", "effect", "--include", "v2.skill", "--fail-on-missing", "--fail-on-skip"]
  // Require the real write and refusal scenarios before running the registered HTTP exerciser.
  expect(selectedScenarios(parseOptions(args), scenarios).map((scenario) => scenario.name)).toEqual(
    expect.arrayContaining(["v2.skill.save", "v2.skill.save.conflict", "v2.skill.remove"]),
  )
  // Other exerciser tests may have removed its fixture directory after Core's first import.
  await mkdir(exerciseDataDirectory, { recursive: true })
  await Effect.runPromise(main(args))
})
