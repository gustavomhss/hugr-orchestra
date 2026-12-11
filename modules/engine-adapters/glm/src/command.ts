export * as ZCodeCommand from "./command"

import path from "node:path"
import { ZCodeCommandEvidence } from "./command-evidence"
import { ZCodeSelection } from "./model-selection"

/** Internal, pure wire qualification. No transport, credential source, or tool dispatch. */
interface Common {
  readonly commandId: string
  readonly clientId: string
  readonly issuedAt: number
  readonly workspace: { readonly workspacePath: string; readonly workspaceKey: string }
}

function identity(value: string) {
  return typeof value === "string" && value.length > 0 && value.length <= 512 &&
    value === value.trim() && !/[\x00-\x1f\x7f]/.test(value)
}

function envelope(input: Common) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.commandId) ||
      !identity(input.clientId) || !identity(input.workspace.workspaceKey) ||
      !path.isAbsolute(input.workspace.workspacePath) || !Number.isSafeInteger(input.issuedAt) || input.issuedAt < 0)
    throw new Error("Invalid ZCode qualification command identity")
  return {
    commandId: input.commandId, clientId: input.clientId, issuedAt: input.issuedAt,
    workspace: { workspacePath: input.workspace.workspacePath, workspaceKey: input.workspace.workspaceKey },
  }
}

/** Create a draft identity only. No firstInput or implicit model execution. */
export function createDraft(input: Common & { readonly sessionId: string }) {
  if (!identity(input.sessionId)) throw new Error("Invalid ZCode draft identity")
  return {
    ...envelope(input), sessionId: null, type: "createSession" as const,
    payload: { sessionId: input.sessionId, workspaceId: input.workspace.workspaceKey },
  }
}

/** Encode text only. Never request preemption, change permissions, clear a queue or include model credentials. */
export function text(input: Common & { readonly sessionId: string; readonly text: string; readonly modelSelection: ZCodeSelection.Native }) {
  if (!identity(input.sessionId) || typeof input.text !== "string" || !input.text.trim() ||
      Buffer.byteLength(input.text, "utf8") > 1024 * 1024)
    throw new Error("Invalid ZCode qualification text")
  return {
    ...envelope(input), sessionId: input.sessionId, type: "sendText" as const,
    payload: { text: input.text, modelSelection: ZCodeSelection.decode(input.modelSelection) },
  }
}

/** Direct ACK uses the same decoder as the query path. No ACK alone is completion evidence. */
export function acknowledge(command: ReturnType<typeof createDraft> | ReturnType<typeof text>, ack: unknown) {
  const key = { commandId: command.commandId, sessionId: command.sessionId }
  const observed = ZCodeCommandEvidence.decode([key], { results: [{ key, result: ack }] })[0]!
  if (observed.acknowledgement !== "accepted" && observed.acknowledgement !== "duplicate")
    return observed
  if (!("receipt" in observed) || !observed.receipt)
    throw new Error("ZCode command acceptance has no input or session receipt")
  if (command.type === "createSession") {
    if (observed.receipt.type !== "createSession" || observed.receipt.sessionId !== command.payload.sessionId ||
        observed.receipt.input !== undefined)
      throw new Error("ZCode draft acceptance does not match the reserved identity")
  } else if (observed.receipt.type !== "inputAccepted") {
    throw new Error("ZCode text acceptance does not match the submitted command")
  }
  return observed
}
