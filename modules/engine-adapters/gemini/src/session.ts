export * as GeminiSession from "./session"

import { AcpSession } from "@orchestra/engine-common/acp-session"

export type Options = Omit<AcpSession.Options, "diagnosticName">
export const argumentsForCLI = ["acp"] as const
export const refusePermission = AcpSession.refusePermission

/** Compatibility entrypoint. The shared transport owns framing, session identity and selection. */
export function open(options: Options) {
  return AcpSession.open({ ...options, diagnosticName: "Gemini ACP" })
}
