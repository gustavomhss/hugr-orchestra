import fs from "node:fs/promises"
import path from "node:path"
import { afterAll, expect } from "bun:test"
import { eq } from "drizzle-orm"
import { Effect, Layer, Stream } from "effect"
import { LLMClient, LLMEvent, type LLMRequest } from "@orchestra/llm"
import { Database } from "../src/database/database"
import { PermissionV2 } from "../src/permission"
import { SessionV2 } from "../src/session"
import { Prompt } from "../src/session/prompt"
import { SessionExecutionToolTable } from "../src/session/recovery.sql"
import { SessionRunnerModel } from "../src/session/runner/model"
import { SkillGuidance } from "../src/skill/guidance"
import { SystemContext } from "../src/system-context"
import { ApplyPatchTool } from "../src/tool/apply-patch"
import { tmpdir } from "./fixture/tmpdir"
import { Harness, sessionID } from "./session-runner-harness"

const directory = await tmpdir()
afterAll(() => directory[Symbol.asyncDispose]())
const requests: LLMRequest[] = []
const patch = (id: string, lines: string) => [
  LLMEvent.stepStart({ index: 0 }),
  LLMEvent.toolCall({
    id, name: "apply_patch",
    input: { patchText: [
      "*** Begin Patch", "*** Update File: duration.py", "@@", "-old", "+new",
      "*** Update File: test_duration.py", "@@", lines, "*** End Patch",
    ].join("\n") },
  }),
  LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }),
  LLMEvent.finish({ reason: "tool-calls" }),
]
const script: LLMEvent[][] = [
  patch("mismatch", " class TestFormatDuration(unittest.TestCase):\n+    pass"),
  patch("corrected", " import unittest\n+class TestFormatDuration(unittest.TestCase):\n+    pass"),
  [
    LLMEvent.stepStart({ index: 0 }),
    LLMEvent.textStart({ id: "done" }),
    LLMEvent.textDelta({ id: "done", text: "Updated" }),
    LLMEvent.textEnd({ id: "done" }),
    LLMEvent.stepFinish({ index: 0, reason: "stop" }),
    LLMEvent.finish({ reason: "stop" }),
  ],
]
const it = Harness.make({
  directory: directory.path,
  nodes: [ApplyPatchTool.node],
  permissions: Layer.mock(PermissionV2.Service, { assert: () => Effect.void }),
  client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("unused"),
    generate: () => Effect.die("unused"),
    stream: (request) => Stream.unwrap(Effect.sync(() => {
      requests.push(request)
      return Stream.fromIterable(script.shift() ?? [])
    })),
  })),
  models: SessionRunnerModel.layerWith(() => Effect.succeed(Harness.recoveryModel)),
  echo: Layer.empty,
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
})

it.live("a rejected patch records failure and the next turn can correct both files", () =>
  Effect.gen(function* () {
    yield* Harness.setupAt(directory.path)
    const first = path.join(directory.path, "duration.py")
    const second = path.join(directory.path, "test_duration.py")
    yield* Effect.promise(() => fs.writeFile(first, "old\n"))
    yield* Effect.promise(() => fs.writeFile(second, "import unittest\n"))
    const session = yield* SessionV2.Service
    yield* session.prompt({ sessionID, prompt: Prompt.make({ text: "Update both files" }), resume: false })
    yield* session.resume(sessionID)
    expect(requests).toHaveLength(3)
    expect(JSON.stringify(requests[1])).toContain("Failed to find expected lines in test_duration.py")
    const database = yield* Database.Service
    const receipt = (id: string) => database.db
      .select({ outcome: SessionExecutionToolTable.outcome, source: SessionExecutionToolTable.source })
      .from(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.call_id, id)).get().pipe(Effect.orDie)
    expect(yield* receipt("mismatch")).toEqual({ outcome: "failed", source: "runtime" })
    expect(yield* receipt("corrected")).toEqual({ outcome: "succeeded", source: "runtime" })
    expect(yield* Effect.promise(() => fs.readFile(first, "utf8"))).toBe("new\n")
    expect(yield* Effect.promise(() => fs.readFile(second, "utf8"))).toBe("import unittest\nclass TestFormatDuration(unittest.TestCase):\n    pass\n")
  }))
