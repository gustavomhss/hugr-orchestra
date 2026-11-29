import { Effect } from "effect"
import { ResearchProcess } from "../research-toolkit/process"
import { Probe } from "../research-toolkit/probe/types"
import { ToolSafetySandbox } from "../tool-safety-sandbox"
import { ReviewEngagementEvidence } from "./engagement-evidence"

export namespace ReviewConfined {
  /** One host-owned argv under `ToolSafetySandbox.confine` through AppProcess/omni; never unconfined (plan R9). */
  export const run = Effect.fnUntraced(function* (input: {
    readonly argv: ReadonlyArray<string>
    readonly cwd: string
    readonly write: ReadonlyArray<string>
    readonly env: Record<string, string>
    readonly commandEnvironment?: Readonly<Record<string, string>>
    readonly timeoutMs: number
    readonly maxBytes: number
    readonly tailBytes?: number
    readonly acquire?: boolean
    readonly beforeLaunch?: Effect.Effect<boolean>
  }) {
    const launch = yield* ToolSafetySandbox.confine({
      command: input.argv[0], args: input.argv.slice(1), cwd: input.cwd, env: input.env, write: input.write,
      acquire: input.acquire, commandEnvironment: input.commandEnvironment,
    }).pipe(
      Effect.map((value) => ({ value })),
      Effect.catch((error) => Effect.succeed({ denied: `sandbox: ${error.reason}` })),
    )
    if ("denied" in launch) return launch
    if (input.beforeLaunch && !(yield* input.beforeLaunch)) return { denied: ReviewEngagementEvidence.MISMATCH }
    const outcome = yield* ResearchProcess.run({
      command: launch.value.command, args: launch.value.args, cwd: input.cwd,
      env: Object.fromEntries(Object.entries(launch.value.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
      timeoutMs: input.timeoutMs, maxBytes: input.maxBytes, maxRssBytes: Probe.Limits.rssBytes,
      ...(input.tailBytes === undefined ? {} : { tailBytes: input.tailBytes }),
    })
    return { outcome }
  })
}
