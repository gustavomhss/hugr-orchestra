import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import { FileSystem, Integration, MaestroEvent, Permission, Project, Reference, Session, Workspace } from "../src"
import { EventManifest } from "../src/event-manifest"
import { Board } from "../src/board"
import { IdeEvent } from "../src/ide-event"
import { RelayHook } from "../src/relay-hook"
import { ResearchEvent } from "../src/research-event"
import { ReviewPrecisionEvent } from "../src/review-precision-event"
import { SessionEvent } from "../src/session-event"
import { SessionTodo } from "../src/session-todo"
import { VcsEvent } from "../src/vcs-event"
import { WorkspaceEvent } from "../src/workspace-event"

// Deliberate public-name oracle for the joined contract, independent of the implementation's inventory assembly.
const publicEventTypes = [
  "models-dev.refreshed",
  "integration.updated",
  "integration.connection.updated",
  "catalog.updated",
  "board.changed",
  "session.next.created",
  "session.next.renamed",
  "session.next.deleted",
  "session.next.agent.switched",
  "session.next.model.switched",
  "session.next.subagent.models.changed",
  "session.next.archive.changed",
  "session.next.moved",
  "session.next.permission.changed",
  "session.next.prompted",
  "session.next.prompt.admitted",
  "session.next.context.updated",
  "session.next.synthetic",
  "session.next.shell.started",
  "session.next.shell.ended",
  "session.next.step.started",
  "session.next.step.ended",
  "session.next.step.failed",
  "session.next.text.started",
  "session.next.text.delta",
  "session.next.text.ended",
  "session.next.reasoning.started",
  "session.next.reasoning.delta",
  "session.next.reasoning.ended",
  "session.next.tool.input.started",
  "session.next.tool.input.delta",
  "session.next.tool.input.ended",
  "session.next.tool.called",
  "session.next.tool.progress",
  "session.next.tool.success",
  "session.next.tool.failed",
  "session.next.retried",
  "session.next.compaction.started",
  "session.next.compaction.delta",
  "session.next.compaction.ended",
  "session.next.compaction.failed",
  "session.next.revert.staged",
  "session.next.revert.cleared",
  "session.next.revert.committed",
  "maestro.approval.presented",
  "maestro.approval.decided",
  "maestro.approval.consumed",
  "maestro.approval.reserved",
  "maestro.admission.decided",
  "maestro.plan_revision.recorded",
  "maestro.context.recorded",
  "maestro.clarification.decided",
  "maestro.scope.decided",
  "maestro.held.entered",
  "maestro.validation.recorded",
  "maestro.review.received",
  "maestro.authorization.granted",
  "maestro.dispatch.reserved",
  "maestro.task.bound",
  "maestro.task.workflow_bound",
  "maestro.work_result.decided",
  "installation.updated",
  "installation.update-available",
  "file.edited",
  "reference.updated",
  "permission.v2.asked",
  "permission.v2.replied",
  "plugin.added",
  "project.directories.updated",
  "file.watcher.updated",
  "pty.created",
  "pty.updated",
  "pty.exited",
  "pty.deleted",
  "question.v2.asked",
  "question.v2.replied",
  "question.v2.rejected",
  "relay.hook.decided",
  "todo.updated",
  "lsp.updated",
  "tui.prompt.append",
  "tui.command.execute",
  "tui.toast.show",
  "tui.session.select",
  "mcp.tools.changed",
  "mcp.status.changed",
  "mcp.browser.open.failed",
  "project.updated",
  "session.status",
  "session.idle",
  "session.compacted",
  "vcs.branch.updated",
  "workspace.ready",
  "workspace.failed",
  "workspace.status",
  "worktree.ready",
  "worktree.failed",
  "server.connected",
]

const retiredEventTypes = [
  "session.created",
  "session.updated",
  "session.deleted",
  "message.updated",
  "message.removed",
  "message.part.updated",
  "message.part.removed",
  "message.part.delta",
  "session.diff",
  "session.error",
  "permission.asked",
  "permission.replied",
  "question.asked",
  "question.replied",
  "question.rejected",
]

describe("public event manifest", () => {
  test("owns the complete public event surface", () => {
    expect(EventManifest.ServerDefinitions.length).toBe(87)
    // The V2 server's HEAD watcher announces branch switches.
    expect(EventManifest.ServerDefinitions).toContain(VcsEvent.BranchUpdated)
    expect(EventManifest.Definitions.length).toBe(107)
    expect(EventManifest.Durable.get("session.next.created.1")).toBe(SessionEvent.Created)
    expect(EventManifest.Durable.get("session.next.renamed.1")).toBe(SessionEvent.Renamed)
    expect(EventManifest.Durable.get("session.next.deleted.1")).toBe(SessionEvent.Deleted)
    expectPublicTypes([...EventManifest.Latest.keys()])
    expectPublicTypes([...new Set(EventManifest.Definitions.map((event) => event.type))])
    expect(EventManifest.Latest.size).toBe(publicEventTypes.length)
    // Research's ten durable-only definitions are already canonical; the two Session settings events add two more,
    // Maestro's durable-only workflow review hold, workflow rebind, review findings and resume admission four,
    // the host review-precision observation one, and the upstream second durable compaction version one.
    // Plus the Board-native private project journal and the v2 candidate-bound review hold.
    // Plus two private Board admission request/decision events.
    expect(EventManifest.Durable.size).toBe(95)
    expect(EventManifest.Durable.get("maestro.task.package_observed.1")).toBe(MaestroEvent.Task.PackageObserved)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Task.PackageObserved)
    expect(EventManifest.Durable.get("maestro.authorization.granted.2")).toBe(MaestroEvent.Authorization.GrantedV2)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Authorization.GrantedV2)
    expect(EventManifest.Durable.get("maestro.task.workflow_bound.3")).toBe(MaestroEvent.Task.WorkflowBoundV3)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Task.WorkflowBoundV3)
    expect(EventManifest.Durable.get("maestro.dispatch.reserved.4")).toBe(MaestroEvent.Dispatch.ReservedV4)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Dispatch.ReservedV4)
    expect(EventManifest.Durable.get("maestro.review.task_received.1")).toBe(MaestroEvent.Review.TaskReceived)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Review.TaskReceived)
    const settings=Schema.decodeUnknownSync(MaestroEvent.Review.TaskReviewSettings)
    expect(settings({tier:null,acceptedUnavailable:[]})).toEqual({tier:null,acceptedUnavailable:[]})
    expect(settings({tier:'quick',acceptedUnavailable:['pack-x']})).toEqual({tier:'quick',acceptedUnavailable:['pack-x']})
    expect(()=>settings({tier:null})).toThrow()
    expect(()=>settings({acceptedUnavailable:[]})).toThrow()
    expect(EventManifest.Durable.get("maestro.review.board_session_reserved.1")).toBe(MaestroEvent.Review.BoardSessionReserved)
    expect(EventManifest.Durable.get("maestro.review.board_turn_authorized.1")).toBe(MaestroEvent.Review.BoardTurnAuthorized)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Review.BoardSessionReserved)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Review.BoardTurnAuthorized)
    expect(EventManifest.Durable.get("maestro.integration.recorded.1")).toBe(MaestroEvent.Integration.Recorded)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Integration.Recorded)
    expect(EventManifest.Durable.get("maestro.review.board_origin_recorded.1")).toBe(MaestroEvent.Review.BoardOriginRecorded)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Review.BoardOriginRecorded)
    expect(EventManifest.Durable.get("maestro.task.workflow_bound.2")).toBe(MaestroEvent.Task.WorkflowBoundV2)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Task.WorkflowBoundV2)
    expect(EventManifest.Durable.get("maestro.dispatch.reserved.3")).toBe(MaestroEvent.Dispatch.ReservedV3)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Dispatch.ReservedV3)
    expect(EventManifest.Durable.get("maestro.plan_revision.recorded.4")).toBe(MaestroEvent.PlanRevision.RecordedV4)
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.PlanRevision.RecordedV4)
    expect(EventManifest.Durable.get("maestro.task.workflow_review_held.1")).toBe(MaestroEvent.Task.WorkflowReviewHeld)
    expect(EventManifest.Latest.has("maestro.task.workflow_review_held")).toBe(false)
    expect(EventManifest.Durable.get("maestro.task.workflow_review_held.2")).toBe(
      MaestroEvent.Task.WorkflowReviewHeldV2,
    )
    expect(EventManifest.Definitions).not.toContain(MaestroEvent.Task.WorkflowReviewHeldV2)
    expect(EventManifest.Durable.get("board.native.changed.1")).toBe(Board.Event.NativeEvent)
    expect(EventManifest.Latest.has("board.native.changed")).toBe(false)
    expect(EventManifest.Durable.get("board.native.scope.changed.1")).toBe(Board.Event.NativeScopeEvent)
    expect(EventManifest.Latest.has("board.native.scope.changed")).toBe(false)
    expect(EventManifest.Definitions).not.toContain(Board.Event.NativeScopeEvent)

    expect(EventManifest.Durable.get("maestro.admission.board_requested.1")).toBe(MaestroEvent.Admission.BoardRequested)
    expect(EventManifest.Durable.get("maestro.admission.board_decided.1")).toBe(MaestroEvent.Admission.BoardDecided)
    expect(EventManifest.Latest.has("maestro.admission.board_requested")).toBe(false)
    expect(EventManifest.Latest.has("maestro.admission.board_decided")).toBe(false)

    expect(EventManifest.Definitions).not.toContain(Board.Event.NativeEvent)
    expect(EventManifest.Durable.get("maestro.task.workflow_rebound.1")).toBe(MaestroEvent.Task.WorkflowRebound)
    expect(EventManifest.Latest.has("maestro.task.workflow_rebound")).toBe(false)
    expect(EventManifest.Durable.get("maestro.task.workflow_review_findings.1")).toBe(
      MaestroEvent.Task.WorkflowReviewFindings,
    )
    expect(EventManifest.Latest.has("maestro.task.workflow_review_findings")).toBe(false)
    expect(EventManifest.Durable.get("maestro.task.resume_admitted.1")).toBe(MaestroEvent.Task.ResumeAdmitted)
    expect(EventManifest.Latest.has("maestro.task.resume_admitted")).toBe(false)
    expect(EventManifest.Durable.get("review.precision.observed.1")).toBe(ReviewPrecisionEvent.Observed)
    expect(EventManifest.Latest.has("review.precision.observed")).toBe(false)
  })

  test("owns canonical research definitions only on the durable surface", () => {
    const research = [
      ["research.source.admitted", ResearchEvent.SourceAdmitted],
      ["research.source.requested", ResearchEvent.SourceRequested],
      ["research.source.attempted", ResearchEvent.SourceAttempted],
      ["research.record.committed", ResearchEvent.RecordCommitted],
      ["research.document.published", ResearchEvent.DocumentPublished],
      ["research.allowance.bound", ResearchEvent.AllowanceBound],
      ["research.allowance.charged", ResearchEvent.AllowanceCharged],
      ["research.inquiry.opened", ResearchEvent.InquiryOpened],
      ["research.inquiry.checked", ResearchEvent.InquiryChecked],
      ["research.inquiry.closed", ResearchEvent.InquiryClosed],
    ] as const
    expect([...ResearchEvent.Definitions]).toEqual(research.map((event) => event[1]))
    expect([...EventManifest.Durable.keys()].filter((key) => key.startsWith("research.")).sort()).toEqual(
      research.map((event) => `${event[0]}.1`).sort(),
    )
    research.forEach((event) => {
      expect(event[1].type, event[0]).toBe(event[0])
      expect(event[1].durable, event[0]).toEqual({ version: 1, aggregate: "sessionID" })
      expect(EventManifest.Durable.get(`${event[0]}.1`), event[0]).toBe(event[1])
      expect(EventManifest.ServerDefinitions, event[0]).not.toContain(event[1])
      expect(EventManifest.Definitions, event[0]).not.toContain(event[1])
      expect(EventManifest.Latest.has(event[0]), event[0]).toBe(false)
    })
  })

  test("public-name pin rejects missing, unknown and same-count replacement events", () => {
    const actual = [...EventManifest.Latest.keys()]
    expectPublicTypes(actual)
    expect(() => expectPublicTypes(actual.filter((type) => type !== SessionEvent.ArchiveChanged.type))).toThrow(
      SessionEvent.ArchiveChanged.type,
    )
    expect(() => expectPublicTypes([...actual, "unknown.event.join"])).toThrow("unknown.event.join")
    expect(() =>
      expectPublicTypes(
        actual.map((type) => (type === SessionEvent.ArchiveChanged.type ? "unknown.event.join" : type)),
      ),
    ).toThrow("unknown.event.join")
  })

  test.each([
    ["session.next.subagent.models.changed", SessionEvent.SubagentModelsChanged],
    ["session.next.archive.changed", SessionEvent.ArchiveChanged],
    ["session.next.compaction.failed", SessionEvent.Compaction.Failed],
  ] as const)("includes canonical current and durable definition %s", (type, definition) => {
    expect(definition.type).toBe(type)
    expect(definition.durable).toEqual({ aggregate: "sessionID", version: 1 })
    expect(SessionEvent.DurableDefinitions).toContain(definition)
    expect(SessionEvent.Definitions).toContain(definition)
    expect(EventManifest.ServerDefinitions.filter((event) => event.type === type)).toEqual([definition])
    expect(EventManifest.Definitions.filter((event) => event.type === type)).toEqual([definition])
    expect(EventManifest.ServerDefinitions).toContain(definition)
    expect(EventManifest.Definitions).toContain(definition)
    expect(EventManifest.Latest.get(type)).toBe(definition)
    expect(EventManifest.Durable.get(`${type}.1`)).toBe(definition)
  })

  test("uses canonical definitions for current public events", () => {
    expect(Session.Event).toBe(SessionEvent)
    expect(Session.Event.Definitions).toBe(SessionEvent.Definitions)
    expect(Workspace.Event).toBe(WorkspaceEvent)
    expect(Workspace.Event.Definitions).toBe(WorkspaceEvent.Definitions)
    expect(EventManifest.Latest.get("session.next.step.ended")).toBe(SessionEvent.Step.Ended)
    expect(EventManifest.Latest.get("todo.updated")).toBe(SessionTodo.Event.Updated)
    expect(EventManifest.Latest.get("maestro.approval.decided")).toBe(MaestroEvent.Approval.Decided)
    expect(EventManifest.Latest.get("maestro.approval.presented")).toBe(MaestroEvent.Approval.Presented)
    expect(EventManifest.Latest.get("maestro.approval.consumed")).toBe(MaestroEvent.Approval.ConsumedV2)
    expect(EventManifest.Latest.get("maestro.approval.reserved")).toBe(MaestroEvent.Approval.ReservedV2)
    expect(EventManifest.Latest.get("maestro.admission.decided")).toBe(MaestroEvent.Admission.Decided)
    expect(EventManifest.Latest.get("maestro.plan_revision.recorded")).toBe(MaestroEvent.PlanRevision.RecordedV3)
    expect(EventManifest.Latest.get("maestro.context.recorded")).toBe(MaestroEvent.Context.RecordedV2)
    expect(EventManifest.Latest.get("maestro.clarification.decided")).toBe(MaestroEvent.Clarification.Decided)
    expect(EventManifest.Latest.get("maestro.scope.decided")).toBe(MaestroEvent.Scope.Decided)
    expect(EventManifest.Latest.get("maestro.held.entered")).toBe(MaestroEvent.Held.Entered)
    expect(EventManifest.Latest.get("maestro.validation.recorded")).toBe(MaestroEvent.Validation.RecordedV3)
    expect(EventManifest.Latest.get("maestro.review.received")).toBe(MaestroEvent.Review.ReceivedV2)
    expect(EventManifest.Latest.get("maestro.authorization.granted")).toBe(MaestroEvent.Authorization.Granted)
    expect(EventManifest.Latest.get("maestro.dispatch.reserved")).toBe(MaestroEvent.Dispatch.ReservedV2)
    expect(EventManifest.Latest.get("maestro.task.bound")).toBe(MaestroEvent.Task.Bound)
    expect(EventManifest.Latest.get("maestro.work_result.decided")).toBe(MaestroEvent.WorkResult.Decided)
    expect(EventManifest.ServerDefinitions).toContain(MaestroEvent.WorkResult.Decided)
    expect(EventManifest.Latest.get("project.updated")).toBe(Project.Event.Updated)
    expect(Project.Event.Definitions).toEqual([Project.Event.Updated])
    expect(FileSystem.Event.Definitions).toEqual([FileSystem.Event.Edited])
    expect(Integration.Event.Definitions).toEqual([Integration.Event.Updated, Integration.Event.ConnectionUpdated])
    expect(Permission.Event.Definitions).toEqual([Permission.Event.Asked, Permission.Event.Replied])
    expect(Reference.Event.Definitions).toEqual([Reference.Event.Updated])
    expect(EventManifest.Latest.has("ide.installed")).toBe(false)
    expect(IdeEvent.Definitions).toEqual([IdeEvent.Installed])
    // The retired session lifecycle and transcript events have no definition, public or durable.
    expect(
      EventManifest.Definitions.map((event) => event.type).filter((type) => retiredEventTypes.includes(type)),
    ).toEqual([])
    expect(
      [...EventManifest.Durable.keys()].filter((type) =>
        retiredEventTypes.some((retired) => type.startsWith(`${retired}.`)),
      ),
    ).toEqual([])
    expect(EventManifest.Durable.has("session.next.step.ended.1")).toBe(false)
    expect(EventManifest.Durable.get("session.next.step.ended.2")).toBe(SessionEvent.Step.Ended)
    expect(EventManifest.Durable.get("maestro.plan_revision.recorded.1")).toBe(MaestroEvent.PlanRevision.Recorded)
    expect(EventManifest.Durable.get("maestro.context.recorded.1")).toBe(MaestroEvent.Context.Recorded)
    expect(EventManifest.Durable.get("maestro.plan_revision.recorded.2")).toBe(MaestroEvent.PlanRevision.RecordedV2)
    expect(EventManifest.Durable.get("maestro.context.recorded.2")).toBe(MaestroEvent.Context.RecordedV2)
    expect(EventManifest.Durable.get("maestro.validation.recorded.1")).toBe(MaestroEvent.Validation.Recorded)
    expect(EventManifest.Durable.get("maestro.validation.recorded.2")).toBe(MaestroEvent.Validation.RecordedV2)
    expect(EventManifest.Durable.get("maestro.validation.recorded.3")).toBe(MaestroEvent.Validation.RecordedV3)
    expect(EventManifest.Durable.get("maestro.review.received.1")).toBe(MaestroEvent.Review.Received)
    expect(EventManifest.Durable.get("maestro.review.received.2")).toBe(MaestroEvent.Review.ReceivedV2)
    expect(EventManifest.Durable.get("maestro.authorization.granted.1")).toBe(MaestroEvent.Authorization.Granted)
    expect(EventManifest.Durable.get("maestro.dispatch.reserved.1")).toBe(MaestroEvent.Dispatch.Reserved)
    expect(EventManifest.Durable.get("maestro.dispatch.reserved.2")).toBe(MaestroEvent.Dispatch.ReservedV2)
    expect(EventManifest.Durable.get("maestro.task.bound.1")).toBe(MaestroEvent.Task.Bound)
    expect(EventManifest.Durable.get("maestro.work_result.decided.1")).toBe(MaestroEvent.WorkResult.Decided)
    expect(EventManifest.Latest.get("relay.hook.decided")).toBe(RelayHook.Decided)
    expect(EventManifest.Durable.get("relay.hook.decided.1")).toBe(RelayHook.Decided)
  })
})

function expectPublicTypes(actual: readonly string[]) {
  expect(actual.toSorted()).toEqual(publicEventTypes.toSorted())
}
