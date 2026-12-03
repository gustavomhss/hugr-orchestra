import { expect, test } from "bun:test"
import {
  extractScreenMap,
  readSavedScreenMap,
  resolveScreenImport,
  screenTextDigest,
  SCREEN_REGISTRY_PATH,
} from "./screen-data"
import { readScreenRegistry } from "./screen-registry"

const source = `import { createMemo, lazy, Show } from "solid-js"
export const chapterPages: Partial<Record<string, ChapterPage>> = {
  atlas: lazy(() => import("./chapters/atlas/atlas")),
  cicd: lazy(() => import("./chapters/actions")),
  actions: lazy(() => import("./chapters/actions")),
}`
const files = [
  "packages/app-shell/src/orchestra/chapters/atlas/atlas.tsx",
  "packages/app-shell/src/orchestra/chapters/actions.tsx",
]

async function mapping(content = source, paths = files) {
  return extractScreenMap({
    content,
    path: SCREEN_REGISTRY_PATH,
    textDigest: await screenTextDigest(content),
    manifestId: "catalog-read",
    files: paths,
  })
}

test("Orchestra aliases preserve two screen identities and one canonical component identity", async () => {
  const map = await mapping()
  expect(map.screens.map((screen) => screen.key)).toEqual(["atlas", "cicd", "actions"])
  expect(map.components.map((component) => component.id)).toEqual(files)
  expect(map.screens[1].componentId).toBe(map.screens[2].componentId)
  expect(map.coverage).toEqual({ entries: 3, recognized: 3, resolved: 3, classification: "complete" })
  expect(map.source.textDigest).not.toBe(map.catalogManifestId)
  expect(map.source.kind).toBe("working-tree")
  expect(map.source).not.toHaveProperty("revision")
})

test("the real Orchestra chapter registry is recognized without importing or executing it", async () => {
  const text = await Bun.file(new URL("../../../chapter-route.tsx", import.meta.url)).text()
  const registry = readScreenRegistry(text)
  expect(registry.entries.some((entry) => entry.key === "atlas" && entry.importPath === "./chapters/atlas/atlas")).toBe(
    true,
  )
  expect(
    registry.entries.filter((entry) => entry.importPath === "./chapters/actions").map((entry) => entry.key),
  ).toEqual(["cicd", "actions"])
  expect(registry.gaps).toEqual([])
  expect(registry.total).toBe(registry.entries.length)
})

test("unsupported entries, duplicate screen keys and ambiguous resolutions remain explicit gaps", async () => {
  const content = `import { lazy } from "solid-js"
// export const chapterPages = { fake: lazy(() => import("./fake")) }
export const chapterPages = {
  ...otherRoutes,
  [dynamicKey]: lazy(() => import("./chapters/actions")),
  atlas: lazy(async () => import("./chapters/atlas/atlas")),
  duplicate: lazy(() => import("./chapters/actions")),
  duplicate: lazy(() => import("./chapters/actions")),
  ambiguous: lazy(() => import("./chapters/atlas/atlas")),
}`
  const map = await mapping(content, [...files, "packages/app-shell/src/orchestra/chapters/atlas/atlas.ts"])
  expect(map.screens.map((screen) => screen.key)).toEqual(["ambiguous"])
  expect(map.screens[0].componentId).toBeNull()
  expect(map.gaps.filter((gap) => gap.reason === "unsupported-entry")).toHaveLength(3)
  expect(map.gaps.filter((gap) => gap.reason === "duplicate-screen")).toHaveLength(2)
  expect(map.gaps.some((gap) => gap.reason === "ambiguous-import")).toBe(true)
  expect(map.coverage.classification).toBe("partial")
})

test("a missing registry is unknown while a readable empty registry has a measured empty universe", async () => {
  expect((await mapping("export const unrelated = {}\n")).coverage.classification).toBe("unknown")
  const empty = await mapping('import { lazy } from "solid-js"\nexport const chapterPages = {}')
  expect(empty.coverage).toEqual({ entries: 0, recognized: 0, resolved: 0, classification: "complete" })
  expect(resolveScreenImport(SCREEN_REGISTRY_PATH, "@/chapters/actions", files)).toEqual([])
  expect(resolveScreenImport("route.tsx", "../outside", ["outside.tsx"])).toEqual([])
  expect(
    (await mapping('import { lazy } from "solid-js"\nexport const chapterPages;\nconst unrelated = {}')).coverage
      .classification,
  ).toBe("unknown")
})

test("saved screen maps revalidate text fingerprints, source bindings, coverage and references", async () => {
  const map = await mapping()
  expect(await readSavedScreenMap(map)).toEqual(map)
  expect(
    await readSavedScreenMap({ ...map, source: { ...map.source, content: map.source.content + "\n" } }),
  ).toBeUndefined()
  expect(
    await readSavedScreenMap({
      ...map,
      screens: map.screens.map((screen, index) => ({
        ...screen,
        componentId: index === 0 ? files[1] : index === 1 ? files[0] : screen.componentId,
      })),
    }),
  ).toBeUndefined()
  expect(await readSavedScreenMap({ ...map, coverage: { ...map.coverage, resolved: 100 } })).toBeUndefined()
  expect(await readSavedScreenMap({ ...map, components: [...map.components, map.components[0]] })).toBeUndefined()
  const unresolved = await mapping(source, [])
  expect((await readSavedScreenMap(unresolved))?.coverage.classification).toBe("partial")
})
