export * as GeminiProcess from "./process"

import { AcpProcess } from "@orchestra/engine-common/acp-process"
import { Effect } from "effect"
import { GeminiSession } from "./session"
import type { GeminiAccount } from "./account"
import type { GeminiInstructionProfile } from "./instruction-profile"

export type Options = Omit<AcpProcess.Options, "args" | "diagnosticName"> & {
  readonly instructionProfile?: GeminiInstructionProfile.Profile
  readonly coreSessionID?: string
  readonly observer?: GeminiAccount.SessionObserver
}

/** Gemini supplies only its fixed documented command and caller-owned executable/environment. */
export function withSession<A, E, R>(
  options: Options,
  use: Parameters<typeof AcpProcess.withSession<A, E, R>>[1],
) {
  const fixed = { ...options, env: { ...options.env } }
  return Effect.scoped(Effect.gen(function* () {
    const observation = fixed.observer ? yield* fixed.observer.begin({
      executable: fixed.executable, cwd: fixed.cwd, env: fixed.env,
      coreSessionID: fixed.coreSessionID, nativeSessionID: fixed.resumeID,
      additionalDirectories: fixed.instructionProfile ? [fixed.instructionProfile.directory] : [],
    }) : undefined
    if (observation) yield* Effect.addFinalizer(() => Effect.sync(observation.close))
    let opened = false
    return yield* AcpProcess.withSession({
      ...fixed,
      // This documented source directory expands the native workspace list; canonical cwd is unchanged.
      args: fixed.instructionProfile
        ? [...GeminiSession.argumentsForCLI, "--add-dir", fixed.instructionProfile.directory,
          ...(fixed.instructionProfile.agentName ? ["--agent", fixed.instructionProfile.agentName] : [])]
        : GeminiSession.argumentsForCLI,
      diagnosticName: "Gemini ACP",
    }, (session) => Effect.gen(function* () {
      if (observation) yield* Effect.sync(() => observation.accepted(session.id))
      opened = true
      return yield* use(session)
    })).pipe(Effect.tapError((error) => !opened && observation
      ? Effect.sync(() => observation.rejected(error)) : Effect.void))
  }))
}

