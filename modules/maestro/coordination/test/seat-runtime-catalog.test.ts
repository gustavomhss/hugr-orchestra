import { expect, test } from "bun:test"
import path from "node:path"
import { Effect, Layer } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Database } from "@orchestra/core/database/database"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { PermissionV2 } from "@orchestra/core/permission"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionTable } from "@orchestra/core/session/sql"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionMessage } from "@orchestra/core/session/message"
import { SkillV2 } from "@orchestra/core/skill"
import { SkillTool } from "@orchestra/core/tool/skill"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { Seats } from "../src/seats"
import { SeatSkillRoot } from "../src/seat-skill-root"
import { SeatSkillContent } from "../src/seat-skill-content"
import { nativeProfiles } from "../src/roster"
import { MaestroSeatsV2 } from "../src/v2/seats"
import { MaestroSkillSourcesV2 } from "../src/v2/skill-sources"
import { tmpdir } from "./fixture/tmpdir"

test("every packaged seat skill settles through the actual skill tool and effective role policy", async () => {
  await using tmp = await tmpdir()
  const directory = AbsolutePath.make(tmp.path)
  const layer = AppNodeBuilder.build(
    LayerNode.group([
      ToolRegistry.node, ToolRegistry.toolsNode, SkillTool.node, SkillV2.node,
      AgentV2.node, Database.node, Location.node, PermissionV2.node,
    ]),
    [
      [Database.node, Database.layerFromPath(":memory:")],
      [Global.node, Global.layerWith({
        home: tmp.path, data: path.join(tmp.path, "data"), state: path.join(tmp.path, "state"),
        cache: path.join(tmp.path, "cache"), config: path.join(tmp.path, "config"),
      })],
      [Location.node, Layer.succeed(Location.Service, Location.Service.of({
        directory, project: { id: Project.ID.global, directory },
      }))],
      [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    ],
  )

  const totals = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const db = yield* Database.Service
    const agents = yield* AgentV2.Service
    const skills = yield* SkillV2.Service
    const permission = yield* PermissionV2.Service
    const registry = yield* ToolRegistry.Service
    yield* db.db.insert(ProjectTable).values({
      id: Project.ID.global, worktree: directory, sandboxes: [],
    }).onConflictDoNothing().run().pipe(Effect.orDie)
    yield* skills.transform(MaestroSkillSourcesV2.seats({
      ...SeatSkillRoot.roots, ...(SeatSkillRoot.shared ? { team: SeatSkillRoot.shared } : {}),
    }))
    const trees = yield* Effect.promise(async () => Promise.all([
      ...Object.values(Seats.all).filter((seat) => seat.skills.length > 0).map(async (seat) => ({
        root: SeatSkillRoot.roots[seat.id],
        files: await SeatSkillContent.read(seat.id, SeatSkillRoot.roots[seat.id], seat.skills),
      })),
      ...(SeatSkillRoot.shared ? [{
        root: SeatSkillRoot.shared,
        files: await SeatSkillContent.read("team", SeatSkillRoot.shared, Seats.shared()),
      }] : []),
    ]))
    const nodes = trees.flatMap(({ root, files }) => Object.keys(files)
      .filter((file) => file.endsWith("/SKILL.md"))
      .map((file) => ({ name: file.slice(0, -"/SKILL.md".length).replaceAll("/", "-"),
        location: path.join(root, file) })))
    expect(nodes.length).toBeGreaterThan(0)
    expect(new Set(nodes.map((node) => node.name)).size).toBe(nodes.length)
    const observed = { nodes: nodes.length, loaded: 0, denied: 0, deniedInvocations: 0 }
    const ids = [...Object.keys(Seats.all), "maestro", "general"]
    for (const id of ids) {
      const agent = AgentV2.ID.make(id)
      const rules = [
        { action: "*", resource: "*", effect: "allow" as const },
        ...MaestroSeatsV2.floor(nativeProfiles[id]), ...MaestroSeatsV2.visibility(id),
      ]
      yield* agents.transform((draft) => draft.update(agent, (item) => {
        item.permissions = rules
      }))
      const sessionID = SessionSchema.ID.make(`ses_skill_runtime_${id}`)
      yield* db.db.insert(SessionTable).values({
        id: sessionID, project_id: Project.ID.global, slug: sessionID, directory,
        title: "seat runtime qualification", version: "test", agent,
      }).run().pipe(Effect.orDie)
      const roots = Seats.find(id)?.skills ?? []
      const visible = yield* registry.materialize(rules)
      // Deliberately bypass advertising only to challenge the tool's own authorization on denied calls.
      const unfiltered = yield* registry.materialize()
      const invoke = (name: string, materialized: ToolRegistry.Materialization) =>
        materialized.settle({
          sessionID, agent,
          assistantMessageID: SessionMessage.ID.make("msg_skill_runtime"),
          call: { type: "tool-call", id: `skill-${crypto.randomUUID()}`, name: "skill", input: { name } },
        })
      let negative = false
      for (const node of nodes) {
        const allowed = roots.some((root) => node.name === root || node.name.startsWith(root + "-"))
        const effect = yield* permission.evaluate({
          sessionID, agent, action: "skill", resources: [node.name],
        })
        expect(effect, `${id}/${node.name}`).toBe(allowed ? "allow" : "deny")
        if (!allowed) {
          observed.denied++
          if (!negative) {
            const result = yield* invoke(node.name, unfiltered)
            expect(result.result.type, `${id}/${node.name}`).toBe("error")
            expect(String(result.result.value)).not.toContain(`<skill_content name="${node.name}">`)
            observed.deniedInvocations++
            negative = true
          }
          continue
        }
        expect(visible.definition("skill")).toBeDefined()
        const result = yield* invoke(node.name, visible)
        expect(result.result.type, `${id}/${node.name}`).toBe("text")
        expect(String(result.result.value)).toContain(`<skill_content name="${node.name}">`)
        expect(String(result.result.value)).toContain(`Base directory for this skill: ${path.dirname(node.location)}`)
        observed.loaded++
      }
      expect(yield* permission.forSession(sessionID)).toEqual([])
    }
    return observed
  }).pipe(Effect.provide(layer))))
  expect(totals.loaded).toBeGreaterThanOrEqual(totals.nodes)
  expect(totals.denied).toBeGreaterThan(0)
  expect(totals.deniedInvocations).toBe(Object.keys(Seats.all).length + 2)
  console.log("seat-runtime-catalog", totals)
}, 90000)
