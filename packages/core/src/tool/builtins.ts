export * as BuiltInTools from "./builtins"

import { makeLocationNode } from "../effect/app-node"
import { Layer } from "effect"
import { BashTool } from "./bash"
import { ProcessTool } from "./process"
import { ApplyPatchTool } from "./apply-patch"
import { EditTool } from "./edit"
import { GlobTool } from "./glob"
import { GrepTool } from "./grep"
import { LeanRecallTool } from "./lean-recall"
import { LiveLookTool } from "./live-look"
import { LspTool } from "./lsp"
import { MeetingRecallTool } from "./meeting-recall"
import { QuestionTool } from "./question"
import { ReadTool } from "./read"
import { SessionDiagnosticsTool } from "./session-diagnostics"
import { SkillTool } from "./skill"
import { TaskTool } from "./task"
import { TeamMessageTool } from "./team-message"
import { TodoWriteTool } from "./todowrite"
import { WebFetchTool } from "./webfetch"
import { WebSearchTool } from "./websearch"
import { WriteTool } from "./write"
import { CapabilityTools } from "../capability/tools"

/**
 * Composes only the shipped Location-scoped built-in tool transforms.
 * Each tool retains its implementation and focused tests independently. Dynamic
 * MCP and plugin tools later use separate scoped canonical registrations, while
 * provider/model filtering belongs to a future materialization phase rather
 * than this static list. The caller intentionally supplies shared Location
 * services once to this merged set.
 *
 * TODO: Port the remaining launch-follow-up leaves deliberately: edit fuzzy
 * parity,
 * repo_clone, repo_overview, and Rune/code mode. Keep MCP and plugin
 * transforms separate from this static built-in list.
 */
export const node = makeLocationNode({
  name: "built-in-tools",
  layer: Layer.empty,
  deps: [
    CapabilityTools.node,
    ApplyPatchTool.node,
    BashTool.node,
    ProcessTool.node,
    EditTool.node,
    GlobTool.node,
    GrepTool.node,
    LeanRecallTool.node,
    LiveLookTool.node,
    LspTool.node,
    MeetingRecallTool.node,
    QuestionTool.node,
    ReadTool.node,
    SessionDiagnosticsTool.node,
    SkillTool.node,
    TaskTool.node,
    TeamMessageTool.node,
    TodoWriteTool.node,
    WebFetchTool.node,
    WebSearchTool.node,
    WriteTool.node,
  ],
})
