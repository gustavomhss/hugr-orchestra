export * as MaestroReviewCheckTools from "./review-checks"

import { Effect, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import type { PermissionV2 } from "@orchestra/core/permission"
import { AppProcess } from "@orchestra/core/process"
import { Tool } from "@orchestra/core/tool/tool"
import type { MaestroToolGate } from "./gate"

export const name = "maestro_prepare_review_checks"
const Input = Schema.Struct({ tools: Schema.Array(Schema.Literals([
  "shfmt", "cargo-machete", "kubeconform", "opa", "kyverno", "ort", "axe-core",
])).check(Schema.isMinLength(1), Schema.isMaxLength(2)) })

/** Explicit owner preparation, kept outside every analysis path and in this host process. */
export function tools(input: {
  readonly gate: MaestroToolGate.Gate
  readonly permission: PermissionV2.Interface
  readonly processes: AppProcess.Interface
}) {
  return {
    [name]: Tool.make({
      description: "On an explicit owner request, Maestro may prepare up to two pinned local review tools and the read sandbox. Supported tools are shfmt, cargo-machete, kubeconform, opa, kyverno, ort and axe-core. This asks for one-time permission for preparation and downloads. Linux x64 only. Repeat preparation after a host restart when a runtime reports itself unprepared.",
      input: Input,
      output: Schema.String,
      execute: (params, context) => Effect.gen(function* () {
        yield* input.gate(context, AgentV2.defaultID, "Review check preparation requires Maestro")
        if (process.platform !== "linux" || process.arch !== "x64") return JSON.stringify({ status: "not-run", reason: "read-sandbox-unsupported-host", tools: [] })
        const requested = [...new Set(params.tools)]
        yield* input.permission.askExplicit({
          action: "review_checks_prepare",
          resources: ["review-check:read-sandbox", ...requested.map((tool) => `review-check:${tool}`)],
          sessionID: context.sessionID,
          agent: context.agent,
          source: { type: "tool", messageID: context.assistantMessageID, callID: context.toolCallID },
        }).pipe(Effect.mapError((error) => new Tool.Failure({ message: String(error) })))
        const { ToolSafetySandboxRuntime } = yield* Effect.promise(() => import("@orchestra/core/tool-safety-sandbox-runtime"))
        const runtime = yield* ToolSafetySandboxRuntime.ready()
        if ("reason" in runtime) return JSON.stringify({ status: "not-run", reason: runtime.reason, tools: [] })
        const prepared = yield* Effect.forEach(requested, (tool) => Effect.gen(function* () {
          switch (tool) {
            case "kubeconform": {
              const { ReviewKubeconformPrepare } = yield* Effect.promise(() => import("@orchestra/core/review-toolkit/index"))
              return { tool, ...yield* ReviewKubeconformPrepare.prepare() }
            }
            case "kyverno": {
              const { ReviewKyvernoPrepare } = yield* Effect.promise(() => import("@orchestra/core/review-toolkit/index"))
              return { tool, ...yield* ReviewKyvernoPrepare.prepare() }
            }
            case "ort": {
              const { ReviewOrtEval } = yield* Effect.promise(() => import("@orchestra/core/review-toolkit/ort-eval"))
              const result = yield* ReviewOrtEval.prepare()
              return { tool, ok: result.status === "ready", ...result }
            }
            case "axe-core": {
              const { ReviewAxeRuntime } = yield* Effect.promise(() => import("@orchestra/core/review-toolkit/axe-runtime"))
              const result = yield* ReviewAxeRuntime.prepare()
              return { tool, ok: result.status === "prepared", ...result }
            }
            default: {
              const { ReviewLocalTools } = yield* Effect.promise(() => import("@orchestra/core/review-toolkit/local-tools"))
              return { tool, ...yield* ReviewLocalTools.prepare(tool) }
            }
          }
        }), { concurrency: 1 })
        return JSON.stringify({ status: prepared.every((result) => result.ok) ? "ready" : "not-run", tools: prepared })
      }).pipe(Effect.provideService(AppProcess.Service, input.processes)),
    }),
  }
}
