import { expect, test } from "bun:test"
import type { HookInput, Options, SDKUserMessage, query } from "@anthropic-ai/claude-agent-sdk"
import { AgentV2 } from "@orchestra/core/agent"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { ToolSafety } from "@orchestra/core/tool-safety"
import { LLMEvent } from "@orchestra/llm"
import { Effect, Layer, Stream } from "effect"
import { ClaudeCodeSDK } from "../src/sdk"
import { ClaudeCodeHost } from "../src/v2/host"
import { ClaudeCodeAccountFixture } from "./fixture/account"
import { frame, turnOf, usage } from "./v2-host.fixture"

const pre = (options: Options, input: Record<string, unknown>, id: string) =>
  options.hooks?.PreToolUse?.[0]?.hooks[0]?.({
    hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: input, tool_use_id: id,
    session_id: "claude-toolkit", transcript_path: "", cwd: "/project",
  } as HookInput, id, { signal: new AbortController().signal })
const permission = (options: Options, input: Record<string, unknown>, id: string) =>
  options.canUseTool?.("Bash", input, { signal: new AbortController().signal, toolUseID: id, requestId: id })

const collect = (
  turn: ExecutionHost.Turn,
  during: (options: Options) => Promise<void>,
  environment: NodeJS.ProcessEnv = {},
) => ClaudeCodeHost.make.pipe(
  Effect.flatMap((host) => Stream.runCollect(host.stream(turn))),
  Effect.provide(Layer.succeed(ClaudeCodeSDK.Service, ClaudeCodeSDK.Service.of({
    query: ((input: { prompt: AsyncIterable<SDKUserMessage>; options: Options }) => (async function* () {
      await input.prompt[Symbol.asyncIterator]().next()
      await during(input.options)
      yield frame({ type: "result", subtype: "success", is_error: false, session_id: "claude-toolkit", result: "", usage })
    })()) as unknown as typeof query,
  }))),
  Effect.provide(ClaudeCodeAccountFixture.layer),
  Effect.provideService(ClaudeCodeSDK.Environment, environment),
)

test("both Claude gates retain an authorized toolkit command without changing the provider environment", async () => {
  const inherited = process.env.BACKEND_TOOLKIT_BIN
  const provider = { ANTHROPIC_API_KEY: "fixture-provider-key", SAFE_PROVIDER_VALUE: "kept" }
  const calls: string[] = []
  const args = { command: 'printf "%s\\n" "$BACKEND_TOOLKIT_BIN"', description: "toolkit location", timeout: 1000 }
  // The public Authorization boundary owns this opaque shell line; core's hosted-toolkit tests exercise its production.
  const authorization: ExecutionHost.Authorization = {
    input: { command: "export 'BACKEND_TOOLKIT_BIN=/fixture/toolkit/bin' || exit\nprintf \"%s\\n\" \"$BACKEND_TOOLKIT_BIN\"" },
  }
  const turn = turnOf({
    agent: { ...AgentV2.Info.empty(AgentV2.ID.make("backend")), toolkit: "backend" },
    authorize: (input) => Effect.sync(() => {
      calls.push(input.callID)
      expect(input.safety).toEqual({ tool: "bash", args: { command: args.command } })
      return authorization
    }),
  })
  const events = await Effect.runPromise(collect(turn, async (options) => {
    expect(options.env).toMatchObject(provider)
    expect(options.env).not.toHaveProperty("BACKEND_TOOLKIT_BIN")
    expect(options.systemPrompt).toMatchObject({ type: "preset", preset: "claude_code" })
    expect(options.settingSources).toEqual(["project"])
    expect(options.permissionMode).toBe("default")
    const hooked = await pre(options, args, "hook-first")
    const permitted = await permission(options, args, "hook-first")
    const updated = { ...args, ...authorization.input }
    expect(hooked).toMatchObject({ hookSpecificOutput: { permissionDecision: "allow", updatedInput: updated } })
    expect(permitted).toEqual({ behavior: "allow", updatedInput: updated })
    expect(calls).toEqual(["hook-first"])
    const permissionFirst = await permission(options, args, "permission-first")
    const hookSecond = await pre(options, args, "permission-first")
    expect(permissionFirst).toEqual({ behavior: "allow", updatedInput: updated })
    expect(hookSecond).toMatchObject({ hookSpecificOutput: { permissionDecision: "allow", updatedInput: updated } })
    expect(calls).toEqual(["hook-first", "permission-first"])
    expect(options.env).toMatchObject(provider)
    expect(options.env).not.toHaveProperty("BACKEND_TOOLKIT_BIN")
  }, provider))
  expect(events.filter(LLMEvent.is.providerError)).toEqual([])
  expect(events.filter(LLMEvent.is.stepFinish)).toMatchObject([{ reason: "stop" }])
  expect(provider).toEqual({ ANTHROPIC_API_KEY: "fixture-provider-key", SAFE_PROVIDER_VALUE: "kept" })
  expect(process.env.BACKEND_TOOLKIT_BIN).toBe(inherited)
})

test.each(["toolkit-not-ready:fetching:sqlc", "unsupported-target:libc-musl"])(
  "both Claude gates deny the same toolkit call with the original blocker: %s",
  async (blocker) => {
    const failure = new ToolSafety.Denied({ reason: "backend-toolkit-not-ready", detail: blocker })
    const calls: string[] = []
    const args = { command: '"$BACKEND_TOOLKIT_BIN/sqlc" version', description: "check engine" }
    const events = await Effect.runPromise(collect(turnOf({
      agent: { ...AgentV2.Info.empty(AgentV2.ID.make("backend")), toolkit: "backend" },
      authorize: (input) => Effect.sync(() => calls.push(input.callID)).pipe(Effect.andThen(Effect.fail(failure))),
    }), async (options) => {
      const decisions = await Promise.all([pre(options, args, "blocked"), permission(options, args, "blocked")])
      expect(decisions[0]).toMatchObject({ hookSpecificOutput: {
        permissionDecision: "deny", permissionDecisionReason: failure.message,
      } })
      expect(decisions[1]).toEqual({ behavior: "deny", message: failure.message })
      expect(failure.message).toContain(blocker)
      expect(calls).toEqual(["blocked"])
      expect(options.env).not.toHaveProperty("BACKEND_TOOLKIT_BIN")
    }))
    expect(events.filter(LLMEvent.is.providerError)).toEqual([])
    expect(events.filter(LLMEvent.is.stepFinish)).toMatchObject([{ reason: "stop" }])
  },
)
