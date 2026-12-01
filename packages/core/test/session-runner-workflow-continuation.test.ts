import { afterAll, describe, expect } from "bun:test"
import path from "node:path"
import { readdir } from "node:fs/promises"
import { LLMClient, LLMEvent, Model, type LLMRequest } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { EventV2 } from "@orchestra/core/event"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { RelayWorkflowCurrentStep } from "@orchestra/core/relay-workflow-currentstep"
import { RelayWorkflowEvaluator } from "@orchestra/core/relay-workflow-evaluator"
import { RelayWorkflowSession } from "@orchestra/core/relay-workflow-session"
import { RelayWorkflowTransition } from "@orchestra/core/relay-workflow-transition"
import { SessionV2 } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { ArmState } from "@orchestra/relay/arm/state"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { Cause, Effect, Exit, Layer, Option, Redacted, Result, Schema, Stream } from "effect"
import { Harness, fragmentFixture, sessionID } from "./session-runner-harness"
import { cleanup, entries, read, repo, run, scratch, write, type Requirements } from "../../../modules/relay/test/arm-harness"

// The provider is scripted; the runner, local tool settlement, workflow boundary, evaluator and signed ledger are real.
afterAll(cleanup)
const key = "runner-workflow-continuation-test-key"
const requests: LLMRequest[] = []
const boundaries: Array<{ ledger: number; checkpoints: string[]; position: string; state: string }> = []
const settlements: RelayArm.WorkflowSettlement[] = []
let responses: LLMEvent[][] = []
let active: Awaited<ReturnType<typeof fixture>>

async function fixture() {
  const env = await scratch()
  await repo(env, [{ "source.ts": "baseline\n", "source.test.ts": "original\n" }])
  const sprint = JSON.stringify({
    gen: 1,
    retry_budget: 0,
    work_packages: [{
      id: "candidate.prepare",
      instructions: "Read both files, write the complete two-file overlay, then finish for the host gate.",
      checklist: [{
        id: "exact-overlay",
        cmd: "printf 'gate\\n' >> gates; test \"$(cat source.ts)\" = changed && test \"$(cat source.test.ts)\" = regression",
      }],
    }],
  })
  const binding = Schema.decodeUnknownSync(RelayArm.WorkflowBinding)({
    definition: {
      publication: {
        projectID: "project", documentID: "doc", activeVersionID: "version",
        immutableVersionBodyChecksum: "1".repeat(64), livePublicationChecksum: "2".repeat(64),
      },
      materialization: {
        schemaIdentifier: "RelaySprint.Sprint",
        digest: RelayWorkflowBinding.digest(Buffer.from(sprint)),
        byteLength: Buffer.byteLength(sprint),
      },
      resolvedSkills: [], parameters: {}, writePaths: ["source.ts", "source.test.ts"],
    },
    planRevisionID: "evt_revision", executionSessionID: sessionID,
    authoritySessionID: "ses_owner", logicalTaskID: "task",
  })
  await write(env.arm, {
    "sprint.json": sprint,
    "meta.json": JSON.stringify({
      workdir: env.work, workflow: binding,
      project_id: binding.definition.publication.projectID, session_id: sessionID,
    }),
    position: "candidate.prepare", counter: "0\n", state: "active",
  })
  return { env, binding }
}

const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
  prepare: () => Effect.die("unused"),
  generate: () => Effect.die("unused"),
  stream: (request) => Stream.unwrap(Effect.gen(function* () {
    requests.push(request)
    boundaries.push({
      ledger: (yield* Effect.promise(() => entries(active.env))).length,
      checkpoints: (yield* Effect.promise(() => readdir(active.env.arm))).filter((name) => name.startsWith("workflow_")),
      position: yield* Effect.promise(() => read(path.join(active.env.arm, "position"))),
      state: yield* Effect.promise(() => read(path.join(active.env.arm, "state"))),
    })
    const events = responses.shift()
    if (!events) return yield* Effect.die("Unexpected provider turn")
    return Stream.fromIterable(events)
  })),
}))
const model = Model.make({ id: "fake-model", provider: "fake", route })
const tools = Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
  read_fixture: Tool.make({
    description: "Read a fixture source file",
    input: Schema.Struct({ path: Schema.Literals(["source.ts", "source.test.ts"]) }),
    output: Schema.Struct({ text: Schema.String }),
    toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
    execute: (input) => Effect.promise(async () => ({ text: await Bun.file(path.join(active.env.work, input.path)).text() })),
  }),
  write_fixture: Tool.make({
    description: "Write a fixture source file",
    input: Schema.Struct({ path: Schema.Literals(["source.ts", "source.test.ts"]), text: Schema.String }),
    output: Schema.Struct({ text: Schema.String }),
    toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
    execute: (input) => Effect.promise(async () => {
      await Bun.write(path.join(active.env.work, input.path), input.text)
      return { text: "Written " + input.path }
    }),
  }),
})))
const it = Harness.make({
  client, models: SessionRunnerModel.layerWith(() => Effect.succeed(model)), echo: tools,
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
  nodes: [RelayWorkflowSession.node],
})

const setup = Effect.gen(function* () {
  requests.length = 0
  boundaries.length = 0
  settlements.length = 0
  responses = []
  active = yield* Effect.promise(fixture)
  yield* Harness.setup
  const events = yield* EventV2.Service
  yield* events.publish(MaestroEvent.Task.WorkflowBound, {
    executionSessionID: sessionID, authorityMessageID: SessionMessage.ID.make("msg_owner"),
    authorityCallID: "call_owner", token: "tok", binding: active.binding,
  })
  const hosts = yield* RelayWorkflowSession.Service
  yield* hosts.register({
    current: () => RelayWorkflowCurrentStep.read("tok", active.binding).pipe(
      Effect.provideService(ArmState.Store, { armsDir: active.env.arms, ledgerKey: Option.some(Redacted.make(key)) }),
      Effect.orDie,
      Effect.map((view) => ({ token: "tok", binding: active.binding, view })),
    ),
    settle: (current, settlement) => Effect.gen(function* () {
      settlements.push(settlement)
      const input = {
        token: current.token, binding: current.binding, settlement,
        agentID: sessionID, revalidate: () => Effect.void,
      }
      const result = yield* Effect.promise(() => run(active.env, Effect.gen(function* () {
        const ports = yield* Effect.context<Requirements>()
        const evaluator: RelayWorkflowTransition.Evaluator = {
          evaluate: (plain, boundary) => RelayWorkflowEvaluator.native.evaluate({
            ...plain, binding: input.binding, settlement: input.settlement,
          }, boundary).pipe(Effect.provide(ports)),
          reconcile: (pending, checkpoint) => RelayWorkflowEvaluator.native.reconcile(pending, checkpoint).pipe(Effect.provide(ports)),
        }
        return yield* RelayWorkflowTransition.transition(input).pipe(
          Effect.provideService(RelayWorkflowTransition.NativeEvaluator, evaluator), Effect.result,
        )
      }), { key }))
      if (Result.isFailure(result)) {
        if (!(result.failure instanceof RelayWorkflowBinding.Held)) return yield* Effect.die(result.failure)
        return yield* result.failure
      }
      return result.success
    }),
  })
  const session = yield* SessionV2.Service
  yield* session.prompt({ sessionID, prompt: Prompt.make({ text: "Prepare the two-file overlay." }), resume: false })
  return session
})

function localStep(calls: LLMEvent[], finish: "tool-calls" | "stop" | "unknown" | "error" | "content-filter" = "tool-calls") {
  return [
    LLMEvent.stepStart({ index: 0 }), ...calls,
    LLMEvent.stepFinish({ index: 0, reason: finish }), LLMEvent.finish({ reason: finish }),
  ]
}

describe("workflow worker tool continuation", () => {
  for (const finish of ["tool-calls", "stop"] as const) {
    it.live("grades the final overlay once after local tool steps ending " + finish, () => Effect.gen(function* () {
      const session = yield* setup
      responses = [
        localStep([
          LLMEvent.toolCall({ id: "read-source", name: "read_fixture", input: { path: "source.ts" } }),
          LLMEvent.toolCall({ id: "read-test", name: "read_fixture", input: { path: "source.test.ts" } }),
        ], finish),
        localStep([
          LLMEvent.toolCall({ id: "write-source", name: "write_fixture", input: { path: "source.ts", text: "changed\n" } }),
          LLMEvent.toolCall({ id: "write-test", name: "write_fixture", input: { path: "source.test.ts", text: "regression\n" } }),
        ], finish),
        fragmentFixture("text", "final", ["The complete overlay is ready for host verification."]).completeEvents,
      ]
      yield* session.resume(sessionID)

      expect(requests).toHaveLength(3)
      expect(boundaries).toEqual(Array.from({ length: 3 }, () => ({
        ledger: 0, checkpoints: [], position: "candidate.prepare", state: "active",
      })))
      const second = requests[1]?.messages.filter((message) => message.role === "tool")
      expect(JSON.stringify(second)).toContain("baseline")
      expect(JSON.stringify(second)).toContain("original")
      const third = requests[2]?.messages.filter((message) => message.role === "tool")
      expect(JSON.stringify(third)).toContain("Written source.ts")
      expect(JSON.stringify(third)).toContain("Written source.test.ts")
      expect(settlements).toHaveLength(1)
      const messages = yield* session.messages({ sessionID, order: "asc" })
      const final = messages.at(-1)
      expect(final?.type).toBe("assistant")
      expect(final?.id).toBe(settlements[0]?.assistantMessageID)
      expect(final).toMatchObject({ finish: "stop", content: [{ type: "text", text: "The complete overlay is ready for host verification." }] })
      expect(yield* Effect.promise(() => read(path.join(active.env.work, "gates")))).toBe("gate\n")
      const ledger = yield* Effect.promise(() => entries(active.env))
      const dispositions = ledger.filter((entry) => entry.event === "workflow-disposition")
      expect(dispositions).toHaveLength(1)
      expect(dispositions[0]).toMatchObject({
        checkpoint: { settlement: {
          assistantMessageID: final?.id, expected: { position: "candidate.prepare", attempt: 0, ledgerSeq: -1 },
        } },
        evaluation: { outcome: "complete", failing: [] },
      })
      expect(yield* Effect.promise(() => read(path.join(active.env.arm, "state")))).toBe("complete")
    }))
  }

  it.live("escalates a real final reply with an incomplete overlay at the zero-retry gate", () => Effect.gen(function* () {
    const session = yield* setup
    responses = [fragmentFixture("text", "incomplete", ["Finished without changing the fixture."]).completeEvents]
    const exit = yield* session.resume(sessionID).pipe(Effect.exit)

    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isFailure(exit)) expect(Cause.pretty(exit.cause)).toContain("WORKFLOW_TRANSITION_ESCALATE")
    expect(requests).toHaveLength(1)
    expect(settlements).toHaveLength(1)
    expect(yield* Effect.promise(() => read(path.join(active.env.work, "gates")))).toBe("gate\n")
    const ledger = yield* Effect.promise(() => entries(active.env))
    expect(ledger.filter((entry) => entry.event === "checklist-item")).toMatchObject([{ verdict: "fail" }])
    expect(ledger.filter((entry) => entry.event === "escalate")).toHaveLength(1)
    expect(ledger.filter((entry) => entry.event === "workflow-disposition")).toMatchObject([{
      checkpoint: { settlement: {
        assistantMessageID: settlements[0]?.assistantMessageID,
        expected: { position: "candidate.prepare", attempt: 0, ledgerSeq: -1 },
      } },
      evaluation: { outcome: "escalate", failing: ["exact-overlay"] },
    }])
    expect(yield* Effect.promise(() => read(path.join(active.env.arm, "state")))).toBe("awaiting-human")
  }))

  for (const finish of ["unknown", "error", "content-filter"] as const) {
    it.live("holds an invalid " + finish + " step even after a local tool ran", () => Effect.gen(function* () {
      const session = yield* setup
      responses = [localStep([
        LLMEvent.toolCall({ id: "read-invalid", name: "read_fixture", input: { path: "source.ts" } }),
      ], finish)]
      const exit = yield* session.resume(sessionID).pipe(Effect.exit)

      expect(Exit.isFailure(exit)).toBe(true)
      if (Exit.isFailure(exit)) expect(Cause.pretty(exit.cause)).toContain("WORKFLOW_ASSISTANT_NOT_SETTLED")
      expect(requests).toHaveLength(1)
      expect(settlements).toEqual([])
      expect(yield* Effect.promise(() => entries(active.env))).toEqual([])
      expect(yield* Effect.promise(() => read(path.join(active.env.work, "gates")))).toBe("")
      expect((yield* Effect.promise(() => readdir(active.env.arm))).filter((name) => name.startsWith("workflow_"))).toEqual([])
      expect(yield* Effect.promise(() => read(path.join(active.env.arm, "state")))).toBe("active")
    }))
  }

  it.live("holds tool-calls without a local continuation instead of grading or starting another turn", () => Effect.gen(function* () {
    const session = yield* setup
    responses = [localStep([])]
    const exit = yield* session.resume(sessionID).pipe(Effect.exit)

    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isFailure(exit)) expect(Cause.pretty(exit.cause)).toContain("WORKFLOW_ASSISTANT_NOT_SETTLED")
    expect(requests).toHaveLength(1)
    expect(settlements).toEqual([])
    expect(yield* Effect.promise(() => entries(active.env))).toEqual([])
    expect(yield* Effect.promise(() => read(path.join(active.env.work, "gates")))).toBe("")
  }))
})
