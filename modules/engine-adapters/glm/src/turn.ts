export * as ZCodeTurn from "./turn"

import path from "node:path"
import type { AppProcess } from "@orchestra/core/process"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { HostedMcp } from "@orchestra/engine-common/hosted-mcp"
import { LLMEvent } from "@orchestra/llm"
import { Cause, Effect, Queue, Stream } from "effect"
import { ZCodeCommand } from "./command"
import { ZCodeDelivery } from "./delivery"
import { ZCodeInstructionProfile } from "./instruction-profile"
import { ZCodeProcess } from "./process"
import { ZCodeTextProjection } from "./text-projection"

type Turn = Parameters<typeof ZCodeDelivery.prepare>[0]
type Options = ZCodeDelivery.Options & ZCodeProcess.Options & {
  /** Explicit private profile; never inferred from the caller's global native configuration. */
  readonly instructionProfile?: ZCodeInstructionProfile.Options
  readonly requireRequestAttribution?: boolean
}
const OUTPUT_EVENTS = 128
const OUTPUT_BYTES = 4 * 1024 * 1024

/** Private protocol integration only. It does not register a host or qualify native effects/instructions. */
export function streamWithTools(
  turn: ExecutionHost.Turn,
  options: Options,
  governed: ReturnType<typeof ExecutionHost.governedPlaybookGate>,
) {
  return streamed(turn, options, { turn, governed })
}

/** The same owned transport can exercise text delivery without offering any Orchestra tools. */
export function stream(turn: Turn, options: Options) {
  return streamed(turn, options)
}

function streamed(
  turn: Turn,
  options: Options,
  tools?: {
    readonly turn: ExecutionHost.Turn
    readonly governed: ReturnType<typeof ExecutionHost.governedPlaybookGate>
  },
) {
  return Stream.suspend(() => {
    // Snapshot invocation before the first asynchronous metadata read; delivery captures model/command identity.
    const invocation = { executable: options.executable, cwd: options.cwd, env: { ...options.env } }
    const requested = { ...options, workspace: { ...options.workspace },
      instructionProfile: options.instructionProfile ? { ...options.instructionProfile } : undefined }
    let pendingBytes = 0
    let overflow: Error | undefined
    const terminalBytes = Buffer.byteLength(JSON.stringify(LLMEvent.stepFinish({ index: 0, reason: "stop" })), "utf8")
    return Stream.callback<{ event: LLMEvent; bytes: number }, unknown, AppProcess.Service>((queue) => {
      const emit = (event: LLMEvent) => {
        if (overflow) throw overflow
        const bytes = Buffer.byteLength(JSON.stringify(event), "utf8")
        if (!LLMEvent.is.stepFinish(event)) {
          const limit = Queue.sizeUnsafe(queue) >= OUTPUT_EVENTS ? "event"
            : pendingBytes + bytes > OUTPUT_BYTES - terminalBytes ? "byte" : undefined
          if (limit) {
            overflow = new Error("ZCode stream output exceeded the " + limit + " budget")
            throw overflow
          }
        }
        if (!Queue.offerUnsafe(queue, { event, bytes })) throw new Error("ZCode stream consumer is closed")
        pendingBytes += bytes
      }
      return Effect.gen(function* () {
        // Known unsupported invocation/configuration fails before creating an uncertain handoff.
        const toolNames = yield* Effect.try({
          try: () => {
            if (!path.isAbsolute(invocation.executable) || !path.isAbsolute(invocation.cwd) ||
                !path.isAbsolute(requested.workspace.workspacePath) ||
                requested.workspace.workspaceKey !== requested.workspace.workspacePath)
              throw new Error("ZCode private turns require absolute executable/cwd and a local workspace identity")
            const names = tools && tools.turn.terminal !== true
              ? tools.turn.tools.map((tool) => ZCodeTextProjection.mcpToolName("orchestra", tool.name)) : []
            return ZCodeCommand.toolAllowlist(names)
          },
          catch: (error) => error,
        })
        const profile = yield* Effect.try({
          try: () => {
            if (!requested.instructionProfile) return undefined
            const session = "session" in turn ? turn.session : undefined
            if (!session || typeof session !== "object" || !("id" in session) || typeof session.id !== "string")
              throw new Error("An isolated instruction profile requires its Core Session identity")
            return ZCodeInstructionProfile.snap(requested.instructionProfile, invocation.env,
              session.id, requested.sessionId, requested.workspace)
          },
          catch: (error) => error,
        })
        const settled = yield* Effect.scoped(Effect.gen(function* () {
          const delivery = yield* ZCodeDelivery.prepare(turn, requested, "legacy-session", profile ? {
            identity: profile.identity,
            open: (instructions) => ZCodeInstructionProfile.open(profile, instructions),
          } : undefined)
          const mcp = tools ? yield* HostedMcp.open(tools.turn, { governed: tools.governed }) : undefined
          const result = yield* ZCodeProcess.run(profile ? { ...invocation, env: profile.env } : invocation, delivery.plan, {
            mcpServers: mcp ? [mcp.descriptor] : [],
            toolNames,
            requireRequestAttribution: requested.requireRequestAttribution,
            beforePrompt: () => mcp ? Effect.runPromise(mcp.activate) : Promise.resolve(),
            beforeClose: () => mcp ? Effect.runPromise(mcp.receipt) : Promise.resolve(),
            emit,
          })
          return { delivery, result }
        }))
        // Process, HTTP and any instruction-file scope join before durable retirement.
        yield* settled.delivery.complete(settled.result)
        emit(settled.result.terminal)
      }).pipe(
        Effect.matchCauseEffect({
          onFailure: (cause) => Queue.failCause(queue,
            overflow && !Cause.hasInterrupts(cause) ? Cause.fail(overflow) : cause),
          onSuccess: () => Queue.end(queue),
        }),
        Effect.asVoid,
      )
    }, { bufferSize: OUTPUT_EVENTS + 1 }).pipe(Stream.map(({ event, bytes }) => {
      pendingBytes -= bytes
      return event
    }))
  })
}


