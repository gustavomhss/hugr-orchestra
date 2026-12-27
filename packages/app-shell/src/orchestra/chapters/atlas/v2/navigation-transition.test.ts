import { describe, expect, test } from "bun:test"
import { atlasExploreQuery, atlasHref, parseAtlasRoute } from "../atlas-route"
import { migrateAtlasHref } from "./navigation-transition"
import { investigationHref } from "./state"

const route = (href: string) => {
  const url = new URL(href, "https://atlas.test")
  return parseAtlasRoute(url.pathname, url.search)
}
const current = route(
  "/orchestra/atlas/explore?scope=packages%2Fa&object=packages%2Fa%2Fread.ts&target=packages%2Fc&read=manifest-a&prepare=packages%2Fc&preparedRead=manifest-original&hostOperation=operation-a&mapFilter=read&mapMode=list&flow=flow-a&step=step-2",
)

describe("Atlas route migration", () => {
  test("legacy fact and palette links retain the investigation core and its original work target", () => {
    const next = route(migrateAtlasHref(current, "/orchestra/atlas/fact/fact%3A42"))
    expect(next.view).toBe("fact")
    expect(next.param).toBe("fact:42")
    expect(next.query).toMatchObject({
      scope: current.query.scope,
      object: current.query.object,
      target: current.query.target,
      read: current.query.read,
      prepare: current.query.prepare,
      preparedRead: current.query.preparedRead,
      hostOperation: current.query.hostOperation,
      experience: "2",
    })
    expect(next.query.flow).toBeUndefined()
    expect(next.query.mapFilter).toBeUndefined()
    expect(next.query.mapMode).toBeUndefined()
  })

  test("a legacy unit link declares its own scope without silently retargeting a prepared operation", () => {
    const next = route(migrateAtlasHref(current, "/orchestra/atlas/unit/packages%2Fb"))
    expect(next.query).toMatchObject({
      scope: "packages/b",
      target: "packages/c",
      prepare: "packages/c",
      preparedRead: "manifest-original",
      hostOperation: "operation-a",
    })
    expect(
      route(migrateAtlasHref(current, "/orchestra/atlas/unit/packages%2Fb?scope=packages%2Fexplicit")).query.scope,
    ).toBe("packages/explicit")
  })

  test("previous explanation and architecture routes have explicit new destinations", () => {
    expect(route(migrateAtlasHref(current, "/orchestra/atlas/how")).query.surface).toBe("flows")
    expect(route(migrateAtlasHref(current, "/orchestra/atlas/architecture")).query.surface).toBe("flows")
    expect(route(migrateAtlasHref(current, "/orchestra/atlas/architecture")).query.flow).toBeUndefined()
    expect(route(migrateAtlasHref(current, "/orchestra/atlas/how")).query.flow).toBe("fact-to-context")
  })

  test("the Atlas chapter opens the overview and keeps an explicit overview link", () => {
    const home = route(migrateAtlasHref(current, "/orchestra/atlas"))
    expect(home.view).toBe("overview")
    expect(route(migrateAtlasHref(current, "/orchestra/atlas/overview")).view).toBe("overview")
  })

  test.each(["1", "2"])(
    "explicit experience=%s links retain only their destination context in Atlas 2",
    (experience) => {
      const target = route(
        atlasHref("fact", "fact:42", {
          experience,
          scope: "packages/other",
          factRead: "fact-read-b",
          mapFilter: "fetch",
          mapMode: "map",
          target: "packages/prepared",
          prepare: "packages/prepared",
          preparedRead: "prepared-b",
          hostOperation: "operation-b",
          tab: "stale",
        }),
      )
      const next = route(migrateAtlasHref(current, atlasHref(target.view, target.param, target.query)))
      expect(next).toEqual({ ...target, query: { ...target.query, experience: "2" } })
    },
  )

  test("unversioned internal links from an old location retain the investigation core without restoring the old renderer", () => {
    const legacy = { ...current, query: { ...current.query, experience: "1" } }
    const next = route(migrateAtlasHref(legacy, "/orchestra/atlas/ownership"))
    expect(next.view).toBe("ownership")
    expect(next.query).toEqual({
      scope: current.query.scope,
      object: current.query.object,
      target: current.query.target,
      read: current.query.read,
      prepare: current.query.prepare,
      preparedRead: current.query.preparedRead,
      hostOperation: current.query.hostOperation,
      experience: "2",
    })
  })

  test("direct and history locations canonicalize once while preserving native IDs and prepared targets", () => {
    for (const href of [
      "/orchestra/atlas?experience=1&show=health&hostOperation=operation-a&target=packages%2Fc",
      "/orchestra/atlas/unit/packages%2Fb?experience=1&prepare=packages%2Fc&target=packages%2Fc",
      "/orchestra/atlas/fact/fact%3A42?experience=1&factRead=read-a&scope=packages%2Fb",
      "/orchestra/atlas/memory/backend%2Ftask%2Ftask%3A42?experience=1&resumeEvent=event-a&resumeSession=session-a",
      "/orchestra/atlas/how?experience=1&step=step-2",
      "/orchestra/atlas/architecture?experience=1&flow=flow-a",
    ]) {
      const before = route(href)
      const canonical = migrateAtlasHref(before, href)
      const after = route(canonical)
      expect(after.param).toBe(before.param)
      expect(after.query.experience).toBe("2")
      for (const [key, value] of Object.entries(before.query))
        if (key !== "experience" && key !== "show") expect(after.query[key]).toBe(value)
      expect(after.query.show).toBeUndefined()
      expect(migrateAtlasHref(after, canonical)).toBe(canonical)
    }
  })

  test("a restricted-access health link opens Operations and retains the investigation core", () => {
    const next = route(migrateAtlasHref(current, "/orchestra/atlas/overview?show=health"))
    expect(next.view).toBe("genesis")
    expect(next.query).toMatchObject({
      scope: current.query.scope,
      target: current.query.target,
      prepare: current.query.prepare,
      hostOperation: current.query.hostOperation,
      operationTab: "health",
      experience: "2",
    })
    expect(next.query.show).toBeUndefined()
    expect(next.query.mapFilter).toBeUndefined()
  })

  test("external and adjacent chapter URLs are not captured by the adapter", () => {
    for (const href of [
      "https://example.com/orchestra/atlas",
      "/orchestra/atlas-extra",
      "/orchestra/session/abc",
      "/orchestra",
    ])
      expect(migrateAtlasHref(current, href)).toBe(href)
  })

  test("screen-local keys stay in Explore; only the investigation core survives an ownership round trip", () => {
    const source = route(
      "/orchestra/atlas/explore?scope=packages%2Fa&surface=screens&screenMap=screen-doc&screen=atlas&base=base-sha&head=head-sha&impactScope=packages%2Fa&comparison=report-a",
    )
    const away = route(investigationHref(source, "ownership"))
    expect(away.query.screen).toBeUndefined()
    expect(away.query.comparison).toBeUndefined()
    expect(away.query.scope).toBe(source.query.scope)
    const returned = route(investigationHref(away, "explore"))
    expect(returned.query.scope).toBe(source.query.scope)
    expect(returned.query.screen).toBeUndefined()
  })
  test.each(["map", "list"] as const)("legacy %s destination overrides the previous surface and representation", (destination) => {
    for (const source of [current, route("/orchestra/atlas/explore?surface=knowledge&corpus=genesis")]) {
      for (const version of ["", "&experience=1", "&experience=2"]) {
        const next = route(migrateAtlasHref(source, `/orchestra/atlas/explore?view=${destination}${version}`))
        expect(next.query.surface).toBe("map")
        expect(next.query.mapMode).toBe(destination)
        expect(next.query.view).toBeUndefined()
        expect(next.query.corpus).toBeUndefined()
      }
    }
  })

  test.each(["map", "list", "knowledge"] as const)("canonical %s commands match their visible destination", (destination) => {
    const next = route(migrateAtlasHref(current, atlasHref("explore", "", atlasExploreQuery(destination))))
    expect(next.query.surface).toBe(destination === "knowledge" ? "knowledge" : "map")
    if (destination !== "knowledge") expect(next.query.mapMode).toBe(destination)
    expect(next.query.target).toBe(current.query.target)
    expect(next.query.prepare).toBe(current.query.prepare)
  })

})
