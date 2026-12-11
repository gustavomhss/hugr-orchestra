export * as GeminiProcess from "./process"

import { AcpProcess } from "@orchestra/engine-common/acp-process"
import { GeminiSession } from "./session"

export type Options = Omit<AcpProcess.Options, "args" | "diagnosticName">

/** Gemini supplies only its fixed documented command and caller-owned executable/environment. */
export function withSession<A, E, R>(
  options: Options,
  use: Parameters<typeof AcpProcess.withSession<A, E, R>>[1],
) {
  return AcpProcess.withSession({ ...options, args: GeminiSession.argumentsForCLI, diagnosticName: "Gemini ACP" }, use)
}
