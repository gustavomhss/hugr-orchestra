import path from "node:path"
import { Effect } from "effect"
import { ReviewLocalTools } from "@orchestra/core/review-toolkit/local-tools"
import { ToolSafetySandboxRuntime } from "@orchestra/core/tool-safety-sandbox-runtime"

export const temporaryCheckRoots = (base: string) => ({
  tools: path.join(base, "review-local-tools"),
  runtime: path.join(base, "sandbox-runtime"),
})

export const withCheckRoots = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  roots: ReturnType<typeof temporaryCheckRoots>,
  dependencies?: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const source = yield* ToolSafetySandboxRuntime.Source
    return yield* effect.pipe(
      Effect.provideService(ReviewLocalTools.Root, roots.tools),
      Effect.provideService(ToolSafetySandboxRuntime.Source, source && {
        ...source,
        directory: roots.runtime,
        ...(dependencies === undefined ? {} : { dependencies }),
      }),
    )
  })
