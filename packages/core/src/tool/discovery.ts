export * as ToolDiscovery from "./discovery"

import { ContextBudget } from "../session/context-budget"
import { ContextHistory } from "../session/context-history"
import { Effect, Schema } from "effect"
import { Tool } from "./tool"

export const name = "discover_tools"

// This is a navigation index, never an allow-list. Unknown registrations remain
// reachable without adding a new case here or trusting their descriptions.
const groups = new Map(Object.entries({
  "board/cards": "board_read board_project board_epic board_issue",
  "board/flow": "board_move board_request_move board_steps board_queue board_dequeue board_bundle",
  "board/decisions": "board_question board_settings board_decision",
  "coordination/team": "task team_message todowrite schedule_manage",
  "coordination/planning": "maestro_record_plan_revision maestro_record_context maestro_catalog_context maestro_workflows maestro_assess_modernization",
  "coordination/approval": "maestro_record_admission maestro_present_approval maestro_record_approval maestro_grant_authorization",
  "review/checks": "ci_run maestro_record_validation maestro_prepare_review_checks",
  "review/decision": "maestro_request_review maestro_read_review_evidence maestro_record_result_decision",
  "code/inspect": "glob grep read",
  "code/change": "apply_patch write edit",
  "code/run": "bash process_control process_get process_wait process_cancel session_diagnostics",
  "content/sheets": "sheet_read sheet_edit",
  "content/documents": "document_read document_edit",
  "content/media": "image_create video_create",
  "integrations/arsenal": "maestro_arsenal_catalog maestro_arsenal_describe maestro_arsenal_execute",
  "integrations/services": "service_find service_describe service_call",
  "communication/channels": "channel_read channel_send channel_update",
  "communication/meetings": "meeting_recall meeting_commitments live_look",
  "context/skills": "skill maestro_evaluate_skills",
  "context/atlas": "atlas_context atlas_memory_recall atlas_memory_emit",
  "context/memory": "context_compact context_recall lean_recall",
}).flatMap(([path, names]) => names.split(" ").map((id) => [id, path] as const)))

const width = 8
type Entry = { readonly identity: object }
type Index = ReadonlyMap<string, Entry>
type Page = { children: string[]; tools: string[]; notice?: string }

function index(entries: Index) {
  const pages = new Map<string, Page>()
  function add(path: string, tools: string[]) {
    const page: Page = { children: [], tools: [] }
    pages.set(path, page)
    if (path !== "/") {
      const parent = path.slice(0, path.lastIndexOf("/")) || "/"
      if (!pages.has(parent)) add(parent, [])
      pages.get(parent)?.children.push(path)
    }
    if (tools.length <= width) {
      page.tools = tools
      return
    }
    // Split even an arbitrarily large extension family into bounded pages.
    const size = Math.ceil(tools.length / width)
    for (let start = 0; start < tools.length; start += size)
      add(path + "/" + (start / size + 1), tools.slice(start, start + size))
  }
  const buckets = Map.groupBy([...entries.keys()].sort(), (id) =>
    groups.get(id) ?? (id.startsWith("mcp_") ? "integrations/mcp" : "extensions/other"))
  for (const [path, tools] of buckets) add("/" + path, tools)
  return pages
}

const base = (seat: string) => seat === "maestro"
  ? ["skill", "board_read", "board_project", "board_issue", "task"]
  : ["skill", "read", "glob", "grep", "bash", "apply_patch"]

// One cursor per user input, owned by the drain. No session transcript, tool
// output or provider-supplied text can impersonate an earlier successful open.
export type InstructionPhase = "initial" | "working" | "verification" | "decision" | "expanded"

export function create() {
  const history = ContextHistory.create()
  let restore = false
  let active = false
  let recent = new Map<string, object>()
  let stage: InstructionPhase = "initial"
  let expanded = false
  let enabled = false
  let admitted: readonly string[] | undefined
  let owner = ""
  let focus = new Map<string, object>()
  let phase: string[] = []
  const reset = () => {
    history.reset()
    active = false
    restore = false
    recent.clear()
    owner = ""
    admitted = undefined
    focus.clear()
    phase = []
    stage = "initial"
    expanded = false
    enabled = false
  }
  function project(seat: string, entries: Index, instructions = false, budget?: ContextBudget.Plan) {
    if (owner !== seat) reset()
    owner = seat
    enabled = instructions
    // Names already admitted for the current seat, scope and registrations. Never a new execution surface.
    admitted = enabled ? [...entries.keys()] : undefined
    if (!enabled) expanded = false
    active = !!budget
    const pages = index(entries)
    if (active) {
      pages.set("/history", { children: [], tools: [], notice: "Requested the original budget view for the current window. A durable checkpoint, archive mask or changed access can prevent the earlier results from returning. Do not treat the request as proof; use an authorized recall or report missing evidence." })
      pages.get("/")?.children.push("/history")
    }
    if (enabled) {
      pages.set("/instructions", { children: [], tools: [] })
      pages.get("/")?.children.push("/instructions")
    }
    const lookup = (path: string) => pages.get(path) ??
      (entries.has(path) ? { children: [], tools: [path] } : undefined)
    const retained = [...focus].filter(([id, token]) => entries.get(id)?.identity === token)
    focus = new Map(retained)
    recent = new Map([...recent].filter(([id, token]) => entries.get(id)?.identity === token))
    const visible = new Set([...base(seat), ...phase, ...focus.keys()])
    const opened = new Set<string>()
    const observed = new Map<string, object>()
    let recalled = false
    let requested = false
    const tool = Tool.make({
      description: "Browse this seat's available tools. Use / for the root, a listed path for its children, or an exact tool name. Opening a group or name exposes its original functions next turn. Roots: " +
        pages.get("/")?.children.sort().join(", ") +
        (active ? ". Open /history to request the original budget view of the current window; independent checkpoints and archive masks still apply." : "") +
        (instructions ? ". Open /instructions for full guidance in the next prompt without changing available tools." : ""),
      input: Schema.Struct({ path: Schema.String }),
      inputParseOptions: { onExcessProperty: "error" },
      output: Schema.Struct({ children: Schema.Array(Schema.String), tools: Schema.Array(Schema.String), notice: Schema.optional(Schema.String) }),
      execute: ({ path }) => {
        const page = lookup(path)
        return page ? Effect.succeed(page) : Effect.fail(new Tool.Failure({ message: "Unavailable tool or path. Browse /." }))
      },
      toModelOutput: ({ output }) => [{ type: "text", text: JSON.stringify(output) }],
    })
    // Called only after the registry has validated and settled the canonical call.
    function accepted(id: string, input: unknown) {
      if (active && id === name && typeof input === "object" && input && "path" in input && input.path === "/history") {
        recalled = true
        restore = true
        return
      }
      if (!recalled) restore = false
      const entry = entries.get(id)
      if (entry) {
        // A wide leaf is fully available for the requested turn. After action, let fresh phase and intent rank again.
        // A parallel explicit open in this same materialization always wins.
        if (budget && focus.size >= 5 && !opened.size) focus.clear()
        observed.set(id, entry.identity)
        recent = observed
      }
      if (instructions && id === name && typeof input === "object" && input && "path" in input && input.path === "/instructions") {
        requested = true
        expanded = true
        return
      }
      if (!requested && id !== name) expanded = false
      if (stage === "initial") stage = "working"
      if (stage !== "decision" && ((seat === "maestro" && id === "task") || (seat !== "maestro" && id === "bash"))) stage = "verification"
      if (seat === "maestro" && id === "maestro_request_review") stage = "decision"
      if (id === name && typeof input === "object" && input && "path" in input && typeof input.path === "string") {
        const page = lookup(input.path)
        if (!page) return
        for (const key of page.tools) opened.add(key)
        focus = new Map([...opened].flatMap((key) => {
          const entry = entries.get(key)
          return entry ? [[key, entry.identity] as const] : []
        }))
      }
      if (seat !== "maestro") return
      if (id === "task" && stage !== "decision") phase = ["read", "bash", "maestro_request_review", "maestro_prepare_review_checks"]
      if (id === "maestro_request_review") phase = ["maestro_read_review_evidence", "maestro_record_result_decision", "ci_run"]
    }
    function select(definition: Parameters<typeof ContextBudget.select>[4], catalog?: (id: string) => ContextBudget.CatalogHint | undefined) {
      if (!budget) return visible
      // Retire earlier phases. Explicit opens always win, including a whole group.
      return ContextBudget.select(budget, new Set(entries.keys()), [...focus.keys()], {
        recent: [...recent.keys()].sort(), preferred: phase.length ? [...phase, "skill"] : base(seat),
        group: (id) => groups.get(id) ?? "", catalog,
      }, definition)
    }
    return { tool, visible, accepted, select }
  }
  const guidance = (): InstructionPhase | undefined => enabled ? expanded ? "expanded" : stage : undefined
  return { project, reset, guidance, history, instructionNames: () => admitted, budgeting: () => active, projecting: () => active && !restore && !expanded }
}

export type Cursor = ReturnType<typeof create>
export type Request = { readonly budget?: ContextBudget.Plan; readonly instructions?: boolean; readonly seat: string; readonly cursor: Cursor; readonly accepts: (id: string) => boolean }
