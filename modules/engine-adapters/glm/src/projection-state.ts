export * as ZCodeProjectionState from "./projection-state"

import { createHash } from "node:crypto"
import { ZCodeSelection } from "./model-selection"

export type State = { readonly revision?: number; readonly config?: string; readonly initialization?: string }
type Context = { readonly commandId: string; readonly selection?: ZCodeSelection.Native;
  readonly terminal?: "completedSuccess" | "completedInterrupted" | "failed" }
const patchKeys = new Set(["revision", "control", "inputRouting", "availability", "config", "usage", "meta",
  "pendingCommands", "pendingInteractions", "backgroundWorks", "queue", "runtimeInitialization", "subagents",
  "modelTransition", "goal", "plan", "workspaceHookAdmission", "workspaceMcpAdmission", "latestFileChanges", "activitySummaryDismissed"])
const actionKeys = new Set(["fork", "compact", "switchModelConfig", "setFollowupMode", "queueEdit",
  "sendQueuedNow", "pauseGoal", "resumeGoal", "rewindFiles"])
function invalid(): never { throw new Error("Invalid or unsupported ZCode lifecycle observation") }
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function nat(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}
function text(value: unknown, limit = 512): value is string {
  return typeof value === "string" && value.length <= limit
}
function empty(value: unknown) { return Array.isArray(value) && value.length === 0 }
function keys(value: Record<string, unknown>, allowed: readonly string[]) {
  return Object.keys(value).every((key) => allowed.includes(key))
}
function queue(value: unknown) {
  return record(value) && keys(value, ["items", "autoDrain", "pauseReason"]) && empty(value.items) &&
    typeof value.autoDrain === "boolean" &&
    (value.pauseReason === undefined || ["stopped", "manual", "error"].includes(String(value.pauseReason)))
}
function subagents(value: unknown) {
  return record(value) && keys(value, ["revision", "childSessionIds", "running", "endedTotal", "ended"]) &&
    nat(value.revision) && empty(value.childSessionIds) && empty(value.running) && value.endedTotal === 0 &&
    (value.ended === undefined || empty(value.ended))
}
function activityDismissal(value: unknown) {
  return record(value) && keys(value, ["at", "workIds", "subagentIds", "workflowRunIds"]) &&
    nat(value.at) && empty(value.workIds) && empty(value.subagentIds) && empty(value.workflowRunIds)
}
function config(value: unknown) {
  if (!record(value) || !keys(value, ["modelSelection", "provider", "model", "thought", "thoughtLevels",
      "followupMode", "mode", "planEnabled"]) || !text(value.provider) || !text(value.model) || !text(value.thought) ||
      !Array.isArray(value.thoughtLevels) || value.thoughtLevels.length > 64 ||
      value.thoughtLevels.some((level) => !text(level, 128)) ||
      (value.followupMode !== "queue" && value.followupMode !== "guide") ||
      (value.mode !== undefined && !text(value.mode, 128)) ||
      (value.planEnabled !== undefined && typeof value.planEnabled !== "boolean")) return invalid()
  return createHash("sha256").update(JSON.stringify([value.followupMode, value.mode ?? "build", value.planEnabled ?? false])).digest("hex")
}
function ready(value: unknown) {
  if (!record(value) || !keys(value, ["status", "attemptId"]) || value.status !== "ready" ||
      !text(value.attemptId) || !value.attemptId) return invalid()
  return value.attemptId
}

/** Snapshot metadata never establishes model execution or a tool authorization. */
export function initial(snapshot: Record<string, unknown>): State {
  if ((snapshot.queue !== undefined && !queue(snapshot.queue)) ||
      (snapshot.subagents !== undefined && !subagents(snapshot.subagents)) ||
      (snapshot.activitySummaryDismissed !== undefined && !activityDismissal(snapshot.activitySummaryDismissed)) ||
      ["goal", "plan", "modelTransition", "workspaceHookAdmission", "workspaceMcpAdmission", "sharedContextImport"]
        .some((key) => snapshot[key] !== undefined && snapshot[key] !== null) ||
      (record(snapshot.control) && snapshot.control.phase !== undefined &&
        !["draft", "completedSuccess", "completedInterrupted", "error"].includes(String(snapshot.control.phase))) ||
      (snapshot.revision !== undefined && !nat(snapshot.revision))) return invalid()
  return {
    ...(snapshot.revision === undefined ? {} : { revision: snapshot.revision as number }),
    ...(snapshot.config === undefined ? {} : { config: config(snapshot.config) }),
    ...(snapshot.runtimeInitialization === undefined ? {} : { initialization: ready(snapshot.runtimeInitialization) }),
  }
}

/** Only source-emitted state observations for one foreground text/MCP turn; no commands or authority. */
export function apply(value: unknown, prior: State, context: Context): State {
  if (!record(value) || Object.keys(value).some((key) => !patchKeys.has(key)) ||
      Buffer.byteLength(JSON.stringify(value), "utf8") > 64 * 1024) return invalid()
  let next = prior
  for (const [key, item] of Object.entries(value)) {
    if (key === "revision") {
      if (!nat(item) || (next.revision !== undefined && item < next.revision)) return invalid()
      next = { ...next, revision: item }
    } else if (key === "control") {
      if (!record(item) || !keys(item, ["phase", "sessionEnded", "canStop", "stopState", "stopTargetKind",
          "activeWorks", "lastError", "apiRetry"]) ||
          !["draft", "prewarming", "running", "completedSuccess", "completedInterrupted", "error"].includes(String(item.phase)) ||
          typeof item.sessionEnded !== "boolean" || typeof item.canStop !== "boolean" ||
          !["idle", "stoppable", "stopping"].includes(String(item.stopState)) ||
          !["assistant", "tool", "unknown"].includes(String(item.stopTargetKind)) ||
          item.lastError !== null || item.apiRetry !== null || !Array.isArray(item.activeWorks) || item.activeWorks.length > 1 ||
          item.sessionEnded !== (item.phase === "completedSuccess" || item.phase === "completedInterrupted")) return invalid()
      for (const work of item.activeWorks) {
        if (!record(work) || !keys(work, ["kind", "foregroundExecutionId", "sourceCommandId", "clientId", "startedAt"]) ||
            work.kind !== "primaryTurn" || work.sourceCommandId !== context.commandId || !nat(work.startedAt) ||
            (work.foregroundExecutionId !== undefined && (!text(work.foregroundExecutionId) || !work.foregroundExecutionId)) ||
            (work.clientId !== undefined && (!text(work.clientId) || !work.clientId))) return invalid()
      }
      if (context.terminal !== undefined && (item.activeWorks.length ||
          item.phase !== (context.terminal === "failed" ? "error" : context.terminal))) return invalid()
    } else if (key === "pendingCommands") {
      if (!Array.isArray(item) || item.length > 1 || item.some((command) => !record(command) ||
          !keys(command, ["commandId", "clientId", "type", "state", "at"]) || command.commandId !== context.commandId ||
          command.type !== "sendText" || !text(command.clientId) || !command.clientId || !nat(command.at) ||
          (command.state !== "accepted" && command.state !== "executing"))) return invalid()
    } else if (key === "pendingInteractions" || key === "backgroundWorks") {
      if (!empty(item)) return invalid()
    } else if (key === "queue") {
      if (!queue(item)) return invalid()
    } else if (key === "subagents") {
      if (!subagents(item)) return invalid()
    } else if (key === "activitySummaryDismissed") {
      // Every real user input refreshes this UI marker, including turns with no background work.
      if (!activityDismissal(item)) return invalid()
    } else if (key === "inputRouting") {
      if (!record(item) || !keys(item, ["mode", "reasonCode"]) ||
          !["startNow", "enqueue", "guide", "reject", "choice"].includes(String(item.mode)) ||
          (item.reasonCode !== undefined && !text(item.reasonCode))) return invalid()
    } else if (key === "availability") {
      if (!record(item) || Object.entries(item).some(([name, entry]) => !actionKeys.has(name) || !record(entry) ||
          !keys(entry, ["allowed", "reasonCode"]) || typeof entry.allowed !== "boolean" ||
          (entry.allowed === false && !text(entry.reasonCode)))) return invalid()
    } else if (key === "config") {
      const guard = config(item)
      // modelSelection is canonical intent; the legacy display fields may show effective defaults.
      if (!record(item) || !context.selection || !ZCodeSelection.matches(context.selection, item.modelSelection) ||
          (next.config !== undefined && next.config !== guard)) return invalid()
      next = { ...next, config: guard }
    } else if (key === "runtimeInitialization") {
      const attempt = ready(item)
      if (next.initialization !== undefined && next.initialization !== attempt) return invalid()
      next = { ...next, initialization: attempt }
    } else if (key === "meta") {
      if (!record(item) || !keys(item, ["title", "titleSource"]) || !text(item.title, 4096) ||
          !["default", "generated", "custom"].includes(String(item.titleSource))) return invalid()
    } else if (key === "usage") {
      if (!record(item) || !keys(item, ["contextWindow", "cumulative"]) || !record(item.cumulative) ||
          !keys(item.cumulative, ["inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens"])) return invalid()
      const cumulative = item.cumulative
      if (["inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens"].some((name) => !nat(cumulative[name]))) return invalid()
      const window = item.contextWindow
      if (window !== null && (!record(window) || !keys(window, ["usedTokens", "maxTokens", "autoCompactThresholdTokens", "cache", "breakdown"]) ||
          !nat(window.usedTokens) || !nat(window.maxTokens) ||
          (window.autoCompactThresholdTokens !== null && !nat(window.autoCompactThresholdTokens)) ||
          (window.cache !== undefined && !record(window.cache)) ||
          (window.breakdown !== undefined && (!Array.isArray(window.breakdown) || window.breakdown.length > 256 ||
            window.breakdown.some((entry) => !record(entry)))))) return invalid()
    } else if (item !== null) return invalid()
  }
  return next
}
