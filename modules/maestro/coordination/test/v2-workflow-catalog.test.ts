import { expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect, Layer, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { PermissionV2 } from "@orchestra/core/permission"
import { PermissionSaved } from "@orchestra/core/permission/saved"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { Relay } from "@orchestra/core/relay"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionSchema } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionTable } from "@orchestra/core/session/sql"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { AuthoringGraph } from "@orchestra/relay/authoring/graph"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { RelayAuthoring } from "@orchestra/schema/relay-authoring"
import { MaestroToolsV2 } from "../src/v2/tools"
import { SolWorkflowCatalog } from "./fixture/verify-sol-workflow-catalog"

test("registered native workflow discovery exposes all six SOL parameters from the exact published checklist commands", async () => {
  const directory = await realpath(await mkdtemp(path.join(tmpdir(), "sol-native-catalog-")))
  try {
    await mkdir(path.join(directory, "data"), { recursive: true })
    const root = AbsolutePath.make(directory)
    const projectID = Project.ID.make(SolWorkflowCatalog.projectID)
    const sessionID = SessionSchema.ID.make("ses_sol_catalog_synthetic")
    const host = AppNodeBuilder.build(
      LayerNode.group([
        MaestroToolsV2.node,
        ToolRegistry.node,
        Database.node,
        EventV2.node,
        AgentV2.node,
        Location.node,
        PermissionV2.node,
        PermissionSaved.node,
        Relay.node,
      ]),
      [
        [Database.node, Database.layerFromPath(":memory:")],
        [Global.node, Global.layerWith({ data: path.join(directory, "data") })],
        [
          Location.node,
          Layer.succeed(
            Location.Service,
            Location.Service.of({
              directory: root,
              project: { id: projectID, directory: root },
            }),
          ),
        ],
        [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
      ],
    )
    await Effect.runPromise(
      Effect.gen(function* () {
        const database = yield* Database.Service
        const agents = yield* AgentV2.Service
        const relay = yield* Relay.Service
        const registry = yield* ToolRegistry.Service
        yield* database.db
          .insert(ProjectTable)
          .values({ id: projectID, worktree: root, sandboxes: [] })
          .run()
          .pipe(Effect.orDie)
        yield* database.db
          .insert(SessionTable)
          .values({
            id: sessionID,
            project_id: projectID,
            slug: "sol-catalog",
            directory: root,
            title: "Synthetic exact-publication catalog fixture",
            version: "test",
            agent: AgentV2.defaultID,
          })
          .run()
          .pipe(Effect.orDie)
        yield* agents.transform((draft) => {
          draft.update(AgentV2.defaultID, () => {})
        })
        const published = Schema.decodeUnknownSync(RelayAuthoring.Version)(
          yield* Effect.promise(() =>
            Bun.file(path.join(import.meta.dir, "fixture/sol-catalog-publication.json")).json(),
          ),
        )
        expect(AuthoringStore.checksum(published)).toBe(
          "2dbd699ea7e0be4e7ff74732143dd271549a00fd2586aebbf5bbf73e685ebc6a",
        )
        expect(published.id).toBe(SolWorkflowCatalog.documentID)
        expect(published.versionId).toBe(SolWorkflowCatalog.versionID)
        const compiled = yield* AuthoringGraph.compile(published, () =>
          Effect.die("The exact SOL publication names no skills"),
        )
        expect(compiled.sprint.work_packages.every((step) => !step.instructions?.includes("${SOL_"))).toBe(true)
        const commands = compiled.sprint.work_packages
          .flatMap((step) => step.checklist ?? [])
          .map((control) => control.cmd ?? "")
          .join("\n")
        SolWorkflowCatalog.parameterNames.forEach((name) => expect(commands).toContain(`\${${name}}`))
        // Install the immutable version unchanged into a disposable synthetic publication store only.
        yield* AuthoringStore.open(relay.paths.root, projectID)
        yield* Effect.promise(async () => {
          const { Database } = await import("bun:sqlite")
          using store = new Database(path.join(relay.paths.root, "authoring.sqlite3"), { strict: true })
          store
            .query("insert into documents(workspace,id,body) values(?,?,?)")
            .run(
              projectID,
              published.id,
              JSON.stringify({ ...published, active: true, activeVersionId: published.versionId }),
            )
          store
            .query("insert into versions(workspace,document_id,id,body) values(?,?,?,?)")
            .run(projectID, published.id, published.versionId, JSON.stringify(published))
        })
        const tools = yield* registry.materialize([{ action: "*", resource: "*", effect: "allow" }])
        expect(tools.definition("maestro_workflows")).toBeDefined()
        const settled = yield* tools.settle({
          sessionID,
          agent: AgentV2.defaultID,
          assistantMessageID: SessionMessage.ID.make("msg_sol_catalog_synthetic"),
          call: {
            type: "tool-call",
            id: "sol_catalog_synthetic",
            name: "maestro_workflows",
            input: { workflow: SolWorkflowCatalog.documentID },
          },
        })
        expect(settled.result.type).toBe("text")
        const catalog = SolWorkflowCatalog.verifyWorkflowCatalog(
          Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(String(settled.result.value)),
        )
        expect(catalog.workflows[0]?.parameters).toEqual([
          "SOL_BASE_SOURCE_BLOB",
          "SOL_BASE_TEST_BLOB",
          "SOL_GUARD_BASE",
          "SOL_PLAN_HEAD",
          "SOL_PLAN_TREE",
          "SOL_WORKTREE",
        ])
        expect(() =>
          SolWorkflowCatalog.verifyWorkflowCatalog({
            ...catalog,
            workflows: catalog.workflows.map((workflow) => ({
              ...workflow,
              parameters: workflow.parameters.filter((key) => key !== "SOL_PLAN_TREE"),
            })),
          }),
        ).toThrow("Native discovery must expose all six SOL parameters")
      }).pipe(Effect.provide(host), Effect.scoped),
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
