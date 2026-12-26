import { Effect, Option, Schema } from "effect"
import { EditTool } from "@orchestra/core/tool/edit"
import { WriteTool } from "@orchestra/core/tool/write"
import { ApplyPatchTool } from "@orchestra/core/tool/apply-patch"
import { SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import type { Database } from "@orchestra/core/database/database"
import type { InventoryEntry, SourceWitness, WorkingMemoryArtifact } from "./types"
import { bytes, identifier, safeLiteral, require } from "./protocol"

// Decode native successful structured outputs only. Output paths, spill files,
// rendered reply text, and arbitrary model claims are never mutation receipts.
const edit = Schema.decodeUnknownOption(EditTool.Output, { onExcessProperty: "error" })
const write = Schema.decodeUnknownOption(WriteTool.Output, { onExcessProperty: "error" })
const patch = Schema.decodeUnknownOption(ApplyPatchTool.Output, { onExcessProperty: "error" })

export function nativeInventoryWitness(receipt: Host.ToolReceipt): Pick<SourceWitness, "mutationPaths" | "delegation"> {
  const call = receipt.call
  if (call.state.status !== "completed") return {}
  const structured = call.state.structured
  let paths: readonly string[] | undefined
  if (call.name === "edit") {
    const result = Option.getOrUndefined(edit(structured))
    require(result && result.files.length > 0, "invalid-inventory")
    paths = result.files.map((file) => {
      require(typeof file.file === "string", "invalid-inventory")
      return file.file
    })
  }
  if (call.name === "write") {
    const result = Option.getOrUndefined(write(structured))
    require(result, "invalid-inventory")
    paths = [result.resource]
  }
  if (call.name === "apply_patch") {
    const result = Option.getOrUndefined(patch(structured))
    require(result && result.applied.length > 0, "invalid-inventory")
    paths = result.applied.map((item) => item.resource)
  }
  if (paths) {
    const unique = [...new Set(paths)]
    require(unique.length > 0 && unique.length <= 128 && unique.every((path) => safeLiteral(path) && bytes(path) <= 1024), "invalid-inventory")
    return { mutationPaths: unique }
  }
  if (call.name === "task") {
    // Only the actual terminal native Output, already decoded and bound to the
    // selected child by the receipt; the projected root annotation is not evidence.
    const selection = receipt.taskSelection
    const result = selection?.output
    require(selection && result && selection.child.id === result.sessionId &&
      selection.child.parentID === receipt.row.sessionID && selection.child.member === result.agentId &&
      result.sessionID === result.sessionId && result.agent === result.agentId &&
      result.parentSessionId === receipt.row.sessionID && result.agent === call.state.input.subagent_type &&
      (call.state.input.task_id === undefined || call.state.input.task_id === result.sessionId || selection.causal !== undefined) &&
      identifier(result.sessionId) && safeLiteral(result.agentId) && bytes(result.agentId) <= 160, "invalid-inventory")
    return { delegation: { taskID: result.sessionId, member: result.agentId } }
  }
  return {}
}

export const nativeInventory = Effect.fnUntraced(function* (db: Database.Query, capture: Host.Capture,
  prior: WorkingMemoryArtifact | undefined, fresh: readonly SourceWitness[], budget: Host.ReadBudget) {
  const paths = new Map<string, InventoryEntry>()
  const launches = new Map<string, { taskID: string; member: string; src: string }>()
  for (const entry of prior?.inventory ?? []) {
    if (entry.kind === "artifact") paths.set(entry.path, entry)
    else launches.set(entry.taskID, entry)
  }
  for (const source of fresh) {
    for (const path of source.mutationPaths ?? []) paths.set(path, { kind: "artifact", path, src: source.alias! })
    if (source.delegation) launches.set(source.delegation.taskID, { ...source.delegation, src: source.alias! })
  }
  const entries: InventoryEntry[] = [...paths.values()]
  const receipts: Host.DelegationReceipt[] = []
  for (const launch of launches.values()) {
    const receipt = yield* Host.delegationReceipt(db, capture.sessionID, capture.scope.projectID, launch.taskID, launch.member, budget)
    receipts.push(receipt)
    // Only an exact child recovery observation removes a settled child from inventory.
    if (receipt.status !== "idle") entries.push({ kind: "delegation", ...launch, status: receipt.status })
  }
  return { entries, receipts }
})
