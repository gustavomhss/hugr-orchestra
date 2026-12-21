import { expect, test } from "bun:test"
import path from "node:path"
import { lstat, mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { checkSkillCatalog, renderSkillCatalog, skillInventory } from "../src/skill-inventory"

const catalog = "docs/architecture/skills.md"
const sources = [
  { id: "maintenance", path: ".orchestra/skills", title: "Maintenance", owner: "Maintainers", lifecycle: "maintenance", purpose: "Contributor instructions." },
  { id: "seat", path: "modules/seat/skills", title: "Seat", owner: "Seat", lifecycle: "shipped-seat", purpose: "Seat procedures." },
]

test("classifies every tracked nested and hidden skill once, excluding untracked files", async () => {
  await using fixture = await repository()
  await Bun.write(path.join(fixture.path, "unknown/untracked/SKILL.md"), "untracked")
  await Bun.write(path.join(fixture.path, "modules/seat/skills/untracked/SKILL.md"), "untracked")
  const inventory = await skillInventory(fixture.path)
  expect(inventory.total).toBe(3)
  expect(inventory.sources.map((source) => [source.id, source.files])).toEqual([
    ["maintenance", [".orchestra/skills/rule/SKILL.md", ".orchestra/skills/rule/child/SKILL.md"]],
    ["seat", ["modules/seat/skills/work/SKILL.md"]],
  ])
  expect(renderSkillCatalog(await skillInventory(fixture.path, { format: 1, sources: sources.toReversed() })))
    .toBe(renderSkillCatalog(inventory))
})

test("rejects new tracked skills outside registered roots", async () => {
  await using fixture = await repository()
  await Bun.write(path.join(fixture.path, "unknown/new/SKILL.md"), "tracked")
  await git(fixture.path, ["add", "unknown"])
  await expect(skillInventory(fixture.path)).rejects.toThrow("SKILL_SOURCE_UNCLASSIFIED:unknown/new/SKILL.md")
})

test("rejects duplicate and overlapping sources before classifying members", async () => {
  await using fixture = await repository()
  await expect(skillInventory(fixture.path, { format: 1, sources: [...sources, sources[0]] })).rejects.toThrow("SKILL_SOURCE_ID_DUPLICATE")
  for (const root of [".orchestra/skills", ".orchestra/skills/empty", ".orchestra"]) {
    await expect(skillInventory(fixture.path, { format: 1, sources: [...sources, { ...sources[0], id: "overlap", path: root }] }))
      .rejects.toThrow("SKILL_SOURCE_OVERLAP")
  }
})

test("rejects unsafe, empty and missing source locations", async () => {
  await using fixture = await repository()
  for (const root of ["../escape", "/absolute", "C:/absolute", "skills/../escape", "skills\\escape"]) {
    await expect(skillInventory(fixture.path, { format: 1, sources: [{ ...sources[0], path: root }] }))
      .rejects.toThrow("SKILL_SOURCE_PATH_INVALID")
  }
  await mkdir(path.join(fixture.path, "empty"))
  await expect(skillInventory(fixture.path, { format: 1, sources: [...sources, { ...sources[0], id: "empty", path: "empty" }] }))
    .rejects.toThrow("SKILL_SOURCE_EMPTY")
  await rm(path.join(fixture.path, "modules/seat/skills"), { recursive: true })
  await expect(skillInventory(fixture.path)).rejects.toThrow("SKILL_SOURCE_MISSING:modules/seat/skills")
})

test("rejects tracked skill files removed from an existing source", async () => {
  await using fixture = await repository()
  await rm(path.join(fixture.path, ".orchestra/skills/rule/child/SKILL.md"))
  await expect(skillInventory(fixture.path)).rejects.toThrow("SKILL_SOURCE_MISSING:.orchestra/skills/rule/child/SKILL.md")
})

test("detects stale output and staged additions; regeneration derives the new count", async () => {
  await using fixture = await repository()
  const original = renderSkillCatalog(await skillInventory(fixture.path))
  await Bun.write(path.join(fixture.path, catalog), original)
  await checkSkillCatalog(fixture.path)
  await Bun.write(path.join(fixture.path, catalog), original.replace("3 tracked SKILL.md", "99 tracked SKILL.md"))
  await expect(checkSkillCatalog(fixture.path)).rejects.toThrow("SKILL_CATALOG_STALE")
  await Bun.write(path.join(fixture.path, catalog), original)
  await Bun.write(path.join(fixture.path, "modules/seat/skills/another/SKILL.md"), "new staged skill")
  await git(fixture.path, ["add", "modules/seat/skills/another"])
  await expect(checkSkillCatalog(fixture.path)).rejects.toThrow("SKILL_CATALOG_STALE")
  await Bun.write(path.join(fixture.path, catalog), renderSkillCatalog(await skillInventory(fixture.path)))
  expect((await checkSkillCatalog(fixture.path)).total).toBe(4)
})

test("repository catalog is complete, current and links to existing sources", async () => {
  const root = path.resolve(import.meta.dirname, "../../..")
  const inventory = await checkSkillCatalog(root)
  const tracked = (await git(root, ["ls-files", "-z"])).split("\0").filter((file) => path.posix.basename(file) === "SKILL.md").sort()
  const classified = inventory.sources.flatMap((source) => source.files)
  expect(classified.toSorted()).toEqual(tracked)
  expect(new Set(classified).size).toBe(classified.length)
  const output = await Bun.file(path.join(root, catalog)).text()
  const links = [...output.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map((match) => match[1])
  expect(links.length).toBeGreaterThan(inventory.sources.length)
  for (const link of links) {
    if (!link) throw new Error("CATALOG_LINK_MISSING")
    const destination = path.resolve(root, path.dirname(catalog), decodeURIComponent(link))
    const entry = await lstat(destination)
    expect(entry.isFile() || entry.isDirectory()).toBe(true)
  }
})

test("root CLI checks its own repository from an unrelated working directory", async () => {
  await using fixture = await repository()
  expect(await Bun.file(path.join(fixture.path, catalog)).exists()).toBe(false)
  const root = path.resolve(import.meta.dirname, "../../..")
  const child = Bun.spawn([process.execPath, path.join(root, "script/skill-inventory.ts"), "--check"], {
    cwd: fixture.path, stdout: "pipe", stderr: "pipe",
  })
  const [output, error, exit] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  expect({ exit, error }).toEqual({ exit: 0, error: "" })
  expect(output).toMatch(/^Skill catalog current: \d+ tracked files, \d+ source groups\n$/)
})

async function repository() {
  const directory = await mkdtemp(path.join(tmpdir(), "skill-inventory-"))
  await git(directory, ["init", "-q"])
  await Bun.write(path.join(directory, "script/skill-source-registry.json"), JSON.stringify({ format: 1, sources }))
  await Promise.all([
    ".orchestra/skills/rule/SKILL.md", ".orchestra/skills/rule/child/SKILL.md", "modules/seat/skills/work/SKILL.md",
  ].map((file) => Bun.write(path.join(directory, file), "fixture skill\n")))
  await git(directory, ["add", "."])
  return { path: directory, async [Symbol.asyncDispose]() { await rm(directory, { recursive: true, force: true }) } }
}

async function git(directory: string, args: string[]) {
  const child = Bun.spawn(["git", "-C", directory, ...args], { stdout: "pipe", stderr: "pipe" })
  const [output, error, exit] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  if (exit !== 0) throw new Error(`FIXTURE_GIT_FAILED:${error}`)
  return output
}
