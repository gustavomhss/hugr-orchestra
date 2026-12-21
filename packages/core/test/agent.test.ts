import { describe, expect } from "bun:test"
import { Effect, Exit, Scope } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { Location } from "@orchestra/core/location"
import { AgentPlugin } from "@orchestra/core/plugin/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { PermissionV2 } from "@orchestra/core/permission"
import { AbsolutePath } from "@orchestra/core/schema"
import { location } from "./fixture/location"
import { testEffect } from "./lib/effect"
import { agentHost, host } from "./plugin/host"

const it = testEffect(AppNodeBuilder.build(AgentV2.node))

describe("AgentV2", () => {
  it.effect("binds guidance to the installed native prompt and drops it on override and removal", () =>
    Effect.gen(function* () {
      const agents = yield* AgentV2.Service
      const id = AgentV2.ID.make("worker")
      const value = { original: "original", working: "working" }
      yield* agents.transform((draft) => {
        draft.update(id, (item) => { item.native = true; item.system = value.original })
        draft.seatInstructions(id, value)
      })
      expect((yield* agents.select(id)).instructions).toEqual(value)
      const override = yield* agents.transform((draft) => draft.update(id, (item) => { item.system = "personal" }))
      expect((yield* agents.select(id)).instructions).toBeUndefined()
      yield* override.dispose
      expect((yield* agents.select(id)).instructions).toEqual(value)
      yield* agents.transform((draft) => {
        draft.remove(id)
        draft.update(id, (item) => { item.native = true; item.system = value.original })
      })
      expect((yield* agents.select(id)).instructions).toBeUndefined()
    }))

  it.effect("starts without agents", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service

      expect(yield* agent.all()).toEqual([])
      expect(yield* agent.get(AgentV2.ID.make("maestro"))).toBeUndefined()
    }),
  )

  it.effect("materializes replayable agent transforms", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      const id = AgentV2.ID.make("reviewer")
      yield* agent.transform((editor) =>
        editor.update(id, (info) => {
          info.description = "Reviews code"
          info.mode = "subagent"
        }),
      )

      expect(yield* agent.get(id)).toMatchObject({ id, description: "Reviews code", mode: "subagent" })
      expect((yield* agent.all()).map((info) => info.id)).toEqual([id])
    }),
  )

  it.effect("rebuilds state when a transform is replaced", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      const id = AgentV2.ID.make("reviewer")
      let description = "Old description"
      let hidden = true
      yield* agent.transform((editor) =>
        editor.update(id, (info) => {
          info.description = description
          info.hidden = hidden
        }),
      )
      description = "New description"
      hidden = false
      yield* agent.reload()

      expect(yield* agent.get(id)).toMatchObject({ description: "New description", hidden: false })
    }),
  )

  it.effect("removes a transform when its scope closes", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      const id = AgentV2.ID.make("scoped")
      const scope = yield* Scope.make()
      yield* agent.transform((editor) => editor.update(id, () => {})).pipe(Scope.provide(scope))
      expect(yield* agent.get(id)).toBeDefined()

      yield* Scope.close(scope, Exit.void)
      expect(yield* agent.get(id)).toBeUndefined()
    }),
  )

  it.effect("applies direct agent updates", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      const id = AgentV2.ID.make("maestro")

      yield* agent.transform((editor) =>
        editor.update(id, (info) => {
          info.mode = "primary"
          info.hidden = true
        }),
      )

      expect(yield* agent.get(id)).toMatchObject({ id, mode: "primary", hidden: true })
    }),
  )

  it.effect("creates agents with runtime defaults and supports direct removal", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      const id = AgentV2.ID.make("custom")

      yield* agent.transform((editor) => editor.update(id, () => {}))
      expect(yield* agent.get(id)).toEqual(AgentV2.Info.empty(id))

      yield* agent.transform((editor) => editor.remove(id))
      expect(yield* agent.get(id)).toBeUndefined()
    }),
  )

  it.effect("defaults to maestro and never to another selectable agent", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      const maestro = AgentV2.ID.make("maestro")
      const conductor = AgentV2.ID.make("conductor")
      yield* agent.transform((editor) =>
        editor.update(conductor, (info) => {
          info.mode = "primary"
        }),
      )

      expect(yield* agent.default()).toBeUndefined()
      expect(yield* agent.resolve()).toBeUndefined()
      expect(yield* agent.select()).toEqual({ id: maestro, info: undefined })

      yield* agent.transform((editor) =>
        editor.update(maestro, (info) => {
          info.mode = "primary"
        }),
      )
      expect((yield* agent.default())?.id).toBe(maestro)
      expect((yield* agent.select()).id).toBe(maestro)

      yield* agent.transform((editor) => editor.default(conductor))
      expect((yield* agent.default())?.id).toBe(conductor)
      expect((yield* agent.select()).id).toBe(conductor)
    }),
  )

  it.effect("falls back to maestro when the configured default cannot be selected", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      const maestro = AgentV2.ID.make("maestro")
      const scout = AgentV2.ID.make("scout")
      yield* agent.transform((editor) => {
        editor.update(maestro, (info) => {
          info.mode = "primary"
        })
        editor.update(scout, (info) => {
          info.mode = "subagent"
        })
        editor.default(scout)
      })

      expect((yield* agent.default())?.id).toBe(maestro)
    }),
  )

  it.effect("does not ambiently opt built-in agents into bash", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      yield* AgentPlugin.Plugin.effect(
        host({
          agent: agentHost(agent),
        }),
      ).pipe(
        Effect.provideService(
          Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make("/project") })),
        ),
      )

      const agents = yield* agent.all()
      expect(agents.map((item) => String(item.id)).sort()).toEqual([
        "compaction",
        "explore",
        "general",
        "maestro",
        "summary",
        "title",
      ])
      expect(yield* agent.default()).toMatchObject({ id: "maestro", mode: "primary" })
      for (const item of agents.filter((item) => item.id !== "explore")) {
        expect(item.permissions.some((rule) => rule.action === "bash" && rule.effect === "allow")).toBe(false)
      }
    }),
  )

  it.effect("asks before Maestro or general publish work and before explore reads a .env file", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      yield* AgentPlugin.Plugin.effect(host({ agent: agentHost(agent) })).pipe(
        Effect.provideService(
          Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make("/project") })),
        ),
      )
      const rules = Object.fromEntries((yield* agent.all()).map((item) => [String(item.id), item.permissions]))
      const decide = (id: string, action: string, resource: string) => PermissionV2.evaluate(action, resource, rules[id]).effect

      expect(
        ["maestro", "general"].flatMap((id) =>
          ["git push origin dev", "git -C /project push", "gh pr create --fill", "gh pr merge 1", "gh release create v1", "ls"].map(
            (command) => decide(id, "bash", command),
          ),
        ),
      ).toEqual(["ask", "ask", "ask", "ask", "ask", "allow", "ask", "ask", "ask", "ask", "ask", "allow"])
      expect(
        ["/project/.env", "/project/.env.local", "/project/.env.example", "/project/src/a.ts"].map((file) =>
          decide("explore", "read", file),
        ),
      ).toEqual(["ask", "ask", "allow", "allow"])
      // Explore's shell is read-only by sandbox (tool/bash.ts); publishing stays denied outright.
      expect(
        ["ls", "git log -1", "git push origin dev", "git -C /project push", "gh pr create --fill", "gh pr merge 1", "gh release create v1"].map(
          (command) => decide("explore", "bash", command),
        ),
      ).toEqual(["allow", "allow", "deny", "deny", "deny", "deny", "deny"])
    }),
  )

  it.effect("gives built-in agents the prompts the legacy session path uses", () =>
    Effect.gen(function* () {
      const agent = yield* AgentV2.Service
      yield* AgentPlugin.Plugin.effect(host({ agent: agentHost(agent) })).pipe(
        Effect.provideService(
          Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make("/project") })),
        ),
      )

      expect(Object.fromEntries((yield* agent.all()).map((item) => [item.id, item.system]))).toEqual({
        maestro: AgentPrompt.maestro,
        general: AgentPrompt.general,
        explore: AgentPrompt.explore,
        compaction: AgentPrompt.compaction,
        title: AgentPrompt.title,
        summary: AgentPrompt.summary,
      })
      expect(AgentPrompt.maestro).toStartWith("You are Maestro")
    }),
  )
})
