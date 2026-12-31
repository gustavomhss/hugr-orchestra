import fs from "fs/promises"
import os from "os"
import path from "path"
import { expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { AbsolutePath } from "@orchestra/core/schema"
import { SkillV2 } from "@orchestra/core/skill"
import { SkillDiscovery } from "@orchestra/core/skill/discovery"
import { guides, syncGuides } from "../../../../.orchestra/skills/atlas-usage/area-skills"
import { PlaybookContent } from "../src/playbook-content"
import { nativeProfiles } from "../src/roster"
import { SeatSkillRoot } from "../src/seat-skill-root"
import { SeatSkillContent } from "../src/seat-skill-content"
import { Seats } from "../src/seats"
import { MaestroSeatsV2 } from "../src/v2/seats"
import { MaestroSkillSourcesV2 } from "../src/v2/skill-sources"

const discovery = Layer.succeed(SkillDiscovery.Service, SkillDiscovery.Service.of({ pull: () => Effect.succeed([]) }))

const agent = (id: string) => ({
  ...AgentV2.Info.empty(AgentV2.ID.make(id)),
  permissions: [{ action: "*", resource: "*", effect: "allow" as const }, ...MaestroSeatsV2.visibility(id)],
})

test("Maestro lists every playbook, a same-name skill from another source cannot replace one, and other agents cannot load them", async () => {
  const other = await fs.mkdtemp(path.join(os.tmpdir(), "maestro-v2-skills-"))
  await Promise.all(
    ["frame-request", "my-skill"].map(async (name) => {
      await fs.mkdir(path.join(other, name))
      await fs.writeFile(
        path.join(other, name, "SKILL.md"),
        `---\nname: ${name}\ndescription: Other ${name}\n---\n# ${name}`,
      )
    }),
  )
  const result = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const skills = yield* SkillV2.Service
        // Configuration's sources register before the Maestro plugin, as in a Location.
        yield* skills.transform((draft) => draft.source({ type: "directory", path: AbsolutePath.make(other) }))
        yield* skills.transform(MaestroSkillSourcesV2.playbooks(SeatSkillRoot.playbooks))
        return { sources: yield* skills.sources(), list: yield* skills.list() }
      }),
    ).pipe(
      Effect.provide(
        AppNodeBuilder.build(LayerNode.group([SkillV2.node]), [
          [SkillDiscovery.node, discovery],
        ]) as Layer.Layer<SkillV2.Service>,
      ),
    ),
  ).finally(() => fs.rm(other, { recursive: true, force: true }))

  expect(result.sources.map((source) => (source.type === "directory" ? String(source.path) : ""))).toEqual([
    SeatSkillRoot.playbooks,
    other,
  ])
  const byName = new Map(result.list.map((skill) => [skill.name, skill]))
  for (const name of PlaybookContent.names) expect(byName.has(name)).toBe(true)
  expect(byName.get("frame-request")?.location).toBe(
    AbsolutePath.make(path.join(SeatSkillRoot.playbooks, "frame-request", "SKILL.md")),
  )
  expect(byName.get("maestro-run-governed")?.location).toBe(
    AbsolutePath.make(path.join(SeatSkillRoot.playbooks, "maestro-run", "governed", "SKILL.md")),
  )

  const maestro = SkillV2.available(result.list, agent("maestro")).map((skill) => skill.name)
  expect(maestro).toEqual(expect.arrayContaining([...PlaybookContent.names, "my-skill"]))
  for (const id of ["general", "backend", "lucy"]) {
    const names = SkillV2.available(result.list, agent(id)).map((skill) => skill.name)
    expect(names).toContain("my-skill")
    for (const name of PlaybookContent.names) expect(names).not.toContain(name)
  }
})

test("guide refresh rejects redirected roots and preserves handwritten skills", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "area-guides-"))
  const outside = path.join(root, "outside")
  const project = path.join(root, "project")
  const orchestra = path.join(project, ".orchestra")
  const skills = path.join(orchestra, "skills")
  try {
    await fs.mkdir(project)
    await fs.mkdir(path.join(outside, "skills"), { recursive: true })
    for (const dir of [orchestra, skills]) {
      await fs.symlink(outside, dir, "junction")
      await expect(syncGuides(project, true)).rejects.toThrow("Unexpected skill directory")
      await fs.unlink(dir)
      await fs.mkdir(dir)
    }
    expect(await fs.readdir(outside)).toEqual(["skills"])
    expect(await fs.readdir(path.join(outside, "skills"))).toEqual([])
    await syncGuides(project, true)
    const file = path.join(skills, guides[0].name, "SKILL.md")
    await fs.writeFile(file, guides[0].text.replaceAll("\n", "\r\n"))
    await syncGuides(project, false)
    await fs.appendFile(file, "stale")
    await expect(syncGuides(project, false)).rejects.toThrow("stale skill")
    await syncGuides(project, true)
    await syncGuides(project, false)
    await fs.writeFile(file, "manual")
    await expect(syncGuides(project, true)).rejects.toThrow("Handwritten skill")
    expect(await fs.readFile(file, "utf8")).toBe("manual")
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test("Orchestra area guides are discoverable alongside bundled skills and link to actual project paths", async () => {
  const root = path.resolve(import.meta.dir, "../../../..")
  const directory = AbsolutePath.make(path.join(root, ".orchestra/skills"))
  const list = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const skills = yield* SkillV2.Service
        yield* skills.transform((draft) => draft.source({ type: "directory", path: directory }))
        yield* skills.transform(MaestroSkillSourcesV2.playbooks(SeatSkillRoot.playbooks))
        return yield* skills.list()
      }),
    ).pipe(
      Effect.provide(
        AppNodeBuilder.build(LayerNode.group([SkillV2.node]), [
          [SkillDiscovery.node, discovery],
        ]) as Layer.Layer<SkillV2.Service>,
      ),
    ),
  )
  const areas = {
    ...Object.fromEntries(guides.map(({ name, unit }) => [name, unit])),
    "desktop-startup-map": "apps/desktop",
    "cli-service-identity": "apps/cli",
    "core-session-admission": "packages/core",
    "maestro-tool-routing": "modules/maestro/coordination",
    "shared-app-routing": "packages/app-shell",
    "session-transcript-rendering": "packages/session-ui",
    "tui-input-routing": "packages/tui",
    "model-provider-adapters": "packages/llm",
    "api-route-contract": "packages/protocol",
    "http-handler-routing": "packages/server",
    "client-api-generation": "packages/client",
    "relay-acceptance": "modules/relay",
    "genesis-proposal-review": "modules/atlas/packages/genesis",
    "atlas-fact-freshness": "modules/atlas/packages/grounding",
    "atlas-fact-approval": "modules/atlas/packages/knowledge",
    "atlas-memory-scope": "modules/atlas/packages/memory",
    "atlas-own-export": "modules/atlas/packages/adapter-io",
    "atlas-briefing-checks": "modules/atlas/packages/retrieval",
    "atlas-status-fields": "modules/atlas/packages/contracts",
    "atlas-object-identity": "modules/atlas/packages/kernel",
    "atlas-portable-state": "modules/atlas/packages/persist",
    "atlas-dependency-impact": "modules/atlas/packages/index",
    "atlas-doctor-triage": "modules/atlas/packages/cli",
    "atlas-write-verdicts": "modules/atlas/packages/tools",
    "atlas-mcp-routing": "modules/atlas/packages/mcp-server",
    "atlas-integration-stories": "modules/atlas/packages/e2e",
    "atlas-wire-stories": "modules/atlas/packages/e2e-blackbox",
  }
  const packages = "modules/atlas/packages/"
  expect(new Set(guides.map((guide) => guide.name)).size).toBe(guides.length)
  for (const guide of guides) {
    expect((await Bun.file(path.join(directory, guide.name, "SKILL.md")).text()).replaceAll("\r\n", "\n")).toBe(guide.text)
    expect(await Bun.file(path.join(root, guide.unit, "README.md")).exists()).toBe(true)
  }
  const top = [...new Bun.Glob("{apps,packages,modules}/*/package.json").scanSync({ cwd: root })]
  expect(top.length).toBeGreaterThan(0)
  expect(Object.values(areas).filter((unit) => unit.split("/").length === 2).sort()).toEqual(
    top.map((file) => path.dirname(file).split(path.sep).join("/")).sort(),
  )
  const workspace = await fs.readdir(path.join(root, packages), { withFileTypes: true })
  const units = workspace.filter((entry) => entry.isDirectory()).map((entry) => packages + entry.name)
  expect(Object.values(areas).filter((unit) => unit.startsWith(packages)).sort()).toEqual(units.sort())
  for (const id of ["maestro", "general", "backend", "archie"]) {
    const available = SkillV2.available(list, agent(id))
    for (const [name, unit] of Object.entries(areas)) {
      const guide = available.find((entry) => entry.name === name)
      if (!guide) throw new Error(`${id} cannot discover ${name}`)
      expect(guide.location).toBe(AbsolutePath.make(path.join(directory, name, "SKILL.md")))
      const requests = [...guide.content.matchAll(/`(\{[^`]*\})`/g)].filter(([text]) => text.includes('"action"'))
      expect(requests.map((match) => JSON.parse(match[1])).filter((input) => input.action === "unit")).toEqual([{ action: "unit", unit }])
      expect(await Bun.file(path.join(root, unit, "package.json")).exists()).toBe(true)
      const link = guide.content.match(/\]\(([^)]+\.md)\)/)?.[1]
      if (!link) throw new Error(`Missing Genesis source in ${name}`)
      const source = path.resolve(path.dirname(guide.location), link)
      expect(source.startsWith(path.join(root, "modules/atlas/docs/genesis-maintenance/documents") + path.sep)).toBe(true)
      expect(await Bun.file(source).exists()).toBe(true)
    }
  }
  for (const id of ["backend", "archie"]) {
    const seat = agent(id)
    const permissions = [...MaestroSeatsV2.floor(nativeProfiles[id]), ...MaestroSeatsV2.visibility(id)]
    const names = SkillV2.available(list, { ...seat, permissions }).map((skill) => skill.name)
    expect(names.filter((name) => Object.hasOwn(areas, name))).toEqual([])
  }
})

test("every seat lists and loads its own skill tree, and no other agent sees it", async () => {
  const list = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const skills = yield* SkillV2.Service
        yield* skills.transform(
          MaestroSkillSourcesV2.seats({ ...SeatSkillRoot.roots, ...(SeatSkillRoot.shared ? { team: SeatSkillRoot.shared } : {}) }),
        )
        yield* skills.transform(MaestroSkillSourcesV2.playbooks(SeatSkillRoot.playbooks))
        return yield* skills.list()
      }),
    ).pipe(
      Effect.provide(
        AppNodeBuilder.build(LayerNode.group([SkillV2.node]), [
          [SkillDiscovery.node, discovery],
        ]) as Layer.Layer<SkillV2.Service>,
      ),
    ),
  )
  const byName = new Map(list.map((skill) => [skill.name, skill]))
  const inventories = await Promise.all([
    ...Object.values(Seats.all).filter((seat) => seat.skills.length > 0).map(async (seat) => ({
      root: SeatSkillRoot.roots[seat.id],
      files: await SeatSkillContent.read(seat.id, SeatSkillRoot.roots[seat.id], seat.skills),
    })),
    ...(SeatSkillRoot.shared ? [{
      root: SeatSkillRoot.shared,
      files: await SeatSkillContent.read("team", SeatSkillRoot.shared, Seats.shared()),
    }] : []),
  ])
  const nodes = inventories.flatMap(({ root, files }) => Object.keys(files)
    .filter((file) => file.endsWith("/SKILL.md"))
    .map((file) => ({
      name: file.slice(0, -"/SKILL.md".length).replaceAll("/", "-"),
      location: path.join(root, file),
    })))
  expect(new Set(nodes.map((node) => node.name)).size).toBe(nodes.length)
  expect(Object.values(Seats.all).filter((seat) => seat.skills.length > 0).map((seat) => seat.id))
    .toEqual(expect.arrayContaining(["backend", "archie", "jimmy", "lucy", "billy", "frankie", "patty", "rosie"]))
  for (const node of nodes) {
    const actual = byName.get(node.name)
    expect(actual?.location).toBe(AbsolutePath.make(node.location))
    if (!actual) throw new Error(`Missing packaged skill: ${node.name}`)
    expect(actual.content.trim()).not.toBe("")
    expect(SkillV2.children(list, actual).map((child) => child.name).sort()).toEqual(nodes
      .filter((candidate) => path.dirname(path.dirname(candidate.location)) === path.dirname(node.location))
      .map((candidate) => candidate.name).sort())
  }
  const packagedNames = new Set(nodes.map((node) => node.name))
  for (const id of [...Object.keys(Seats.all), "maestro", "general"]) {
    const roots = Seats.find(id)?.skills ?? []
    const expected = nodes.filter((node) => roots.some((root) => node.name === root || node.name.startsWith(root + "-")))
    const available = SkillV2.available(list, agent(id)).filter((skill) => packagedNames.has(skill.name))
    expect(available.map((skill) => skill.name).sort()).toEqual(expected.map((node) => node.name).sort())
    expect(available.filter((skill) => !SkillV2.nested(list, skill)).map((skill) => skill.name).sort())
      .toEqual([...roots].sort())
  }
})
