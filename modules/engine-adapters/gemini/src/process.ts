export * as GeminiProcess from "./process"

import { AcpProcess } from "@orchestra/engine-common/acp-process"
import { GeminiSession } from "./session"
import type { GeminiInstructionProfile } from "./instruction-profile"

export type Options = Omit<AcpProcess.Options, "args" | "diagnosticName"> & {
  readonly instructionProfile?: GeminiInstructionProfile.Profile
}

/** Gemini supplies only its fixed documented command and caller-owned executable/environment. */
export function withSession<A, E, R>(
  options: Options,
  use: Parameters<typeof AcpProcess.withSession<A, E, R>>[1],
) {
  return AcpProcess.withSession({
    ...options,
    // This documented source directory expands the native workspace list; canonical cwd is unchanged.
    args: options.instructionProfile
      ? [...GeminiSession.argumentsForCLI, "--add-dir", options.instructionProfile.directory]
      : GeminiSession.argumentsForCLI,
    diagnosticName: "Gemini ACP",
  }, use)
}
