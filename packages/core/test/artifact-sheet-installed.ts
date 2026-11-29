import assert from "node:assert/strict"
import { ToolCall } from "@orchestra/llm"
import { Capability } from "@orchestra/schema/capability"
import { Model } from "@orchestra/schema/model"
import { Provider } from "@orchestra/schema/provider"
import { eq } from "drizzle-orm"
import { DateTime, Effect, Layer, Schema } from "effect"
import { join } from "node:path"
import { AgentV2 } from "../src/agent"
import { CapabilityArtifacts } from "../src/capability/artifact"
import { ArtifactWorktreePlacement } from "../src/capability/artifact/worktree-placement"
import type { WorktreeProvider } from "../src/capability/artifact/worktree-provider"
import { Output } from "../src/capability/document/schema"
import { CapabilityInvocation } from "../src/capability/invocation"
import { CapabilitySheets } from "../src/capability/sheet"
import { CapabilityArtifactTable } from "../src/capability/sql"
import { Database } from "../src/database/database"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { LayerNode } from "../src/effect/layer-node"
import { EventV2 } from "../src/event"
import { FSUtil } from "../src/fs-util"
import { Global } from "../src/global"
import { Location } from "../src/location"
import { PermissionV2 } from "../src/permission"
import { PermissionSaved } from "../src/permission/saved"
import { Project } from "../src/project"
import { ProjectDirectoryTable, ProjectTable } from "../src/project/sql"
import { AbsolutePath } from "../src/schema"
import { SessionV2 } from "../src/session"
import { SessionEvent } from "../src/session/event"
import { SessionMessage } from "../src/session/message"
import { SessionProjector } from "../src/session/projector"
import { SessionTable } from "../src/session/sql"
import { SessionStore } from "../src/session/store"
import { Tool } from "../src/tool/tool"

/** Exercise the real sheet tool with a provider connected to the installed broker. */
export async function createInstalledSheet(input: { root: string; directory: string; repository: string; projectID: string; registrationID: string; provider: WorktreeProvider }) {
  const directory = AbsolutePath.make(input.directory)
  const projectID = Project.ID.make(input.projectID)
  const location = Location.Service.of({ directory, project: { id: projectID, directory: AbsolutePath.make(input.repository) }, vcs: "git" })
  const host = Layer.mergeAll(
    Layer.succeed(Location.Service, location),
    Global.layerWith({ data: join(input.root, "data"), config: join(input.root, "config"), state: join(input.root, "state"),
      cache: join(input.root, "cache"), tmp: join(input.root, "tmp"), home: input.root, bin: join(input.root, "bin"),
      log: join(input.root, "log"), repos: join(input.root, "repos") }),
  )
  const layer = AppNodeBuilder.build(LayerNode.group([Database.node, EventV2.node, SessionProjector.node,
    SessionStore.node, PermissionV2.node, AgentV2.node, Location.node, PermissionSaved.node, FSUtil.node, Global.node]), [
    [Database.node, Database.layerFromPath(join(input.root, "sheet-fixture.sqlite"))], [Location.node, host], [Global.node, host],
  ])
  return await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const events = yield* EventV2.Service
    const agents = yield* AgentV2.Service
    const context: Tool.Context = { sessionID: SessionV2.ID.create(), agent: AgentV2.ID.make("test"),
      assistantMessageID: SessionMessage.ID.create(), toolCallID: "sheet-call" }
    yield* database.db.insert(ProjectTable).values({ id: projectID, worktree: AbsolutePath.make(input.repository), vcs: "git", sandboxes: [] }).run()
    yield* database.db.insert(ProjectDirectoryTable).values({ project_id: projectID, directory,
      registration_id: input.registrationID, strategy: "git_worktree" }).run()
    yield* database.db.insert(SessionTable).values({ id: context.sessionID, project_id: projectID, directory,
      slug: "sheet", title: "sheet", version: "test", agent: "test" }).run()
    const timestamp = DateTime.makeUnsafe(1)
    yield* events.publish(SessionEvent.Step.Started, { ...context, timestamp, agent: "test",
      model: { id: Model.ID.make("model"), providerID: Provider.ID.make("provider") } })
    yield* events.publish(SessionEvent.Tool.Input.Started, { sessionID: context.sessionID,
      assistantMessageID: context.assistantMessageID, callID: context.toolCallID, name: "sheet_edit", timestamp })
    const rules: PermissionV2.Ruleset = [{ action: "artifact.*", resource: "*", effect: "allow" },
      { action: "sheet_*", resource: "*", effect: "allow" }]
    yield* agents.transform((editor) => editor.update(context.agent, (agent) => { agent.permissions = rules.map((rule) => ({ ...rule })) }))
    const binding: CapabilityInvocation.HostInput = { issuer: "core", owner: { projectID, location: { directory },
      sessionID: context.sessionID, agentID: context.agent }, invocation: { sessionID: context.sessionID,
      agentID: context.agent, assistantMessageID: context.assistantMessageID, callID: context.toolCallID },
      rootToolName: "sheet_edit", effectiveRules: rules, nativeDenyFloor: [] }
    const expected = { projectID, directory }
    assert.equal(yield* Effect.promise(() => input.provider.authorize!({ registrationID: input.registrationID, ...expected })), true)
    assert.equal(yield* ArtifactWorktreePlacement.make(database).optIn(input.registrationID, expected), true)
    const options = { root: join(input.root, "artifacts"), worktree: input.provider }
    const sheets = yield* CapabilitySheets.make(options)
    const artifacts = yield* CapabilityArtifacts.make(options)
    const output = yield* CapabilityInvocation.withContext(binding, Tool.settle(sheets.sheet_edit, ToolCall.make({ type: "tool-call",
      id: context.toolCallID, name: "sheet_edit", input: { format: "xlsx", operation: "create", worksheets: [{ name: "Custody data", cells: [
        { address: "A1", value: { kind: "literal", value: "Selected label" }, style: { bold: true, color: "FF123456" } },
        { address: "B2", value: { kind: "literal", value: "00123" }, style: { numberFormat: "@" } },
      ] }] } }), context).pipe(Effect.flatMap((out) => Schema.decodeUnknownEffect(Output)(out.structured))))
    if (!("artifactRefs" in output.result) || !output.result.artifactRefs[0]) throw new Error("sheet_edit did not return an artifact")
    const ref: Capability.ArtifactRef = output.result.artifactRefs[0]
    const placement = yield* ArtifactWorktreePlacement.make(database).resolve(ref)
    assert.equal(placement.state, "worktree")
    const record = yield* database.db.select().from(CapabilityArtifactTable).where(eq(CapabilityArtifactTable.id, ref.id)).get()
    assert.ok(record)
    const data = yield* CapabilityInvocation.withContext(binding, artifacts.read(context, ref))
    return { hash: record.hash, data: data.data }
  }).pipe(Effect.provide(layer), Effect.scoped))
}
