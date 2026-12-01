import { describe, expect, test } from "bun:test"
import { parseAtlasRoute } from "../atlas-route"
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
  test("legacy fact and palette links retain the investigation and its original work target", () => {
    const next = route(migrateAtlasHref(current, "/orchestra/atlas/fact/fact%3A42"))
    expect(next.view).toBe("fact")
    expect(next.param).toBe("fact:42")
    expect(next.query).toMatchObject({ ...current.query, experience: "2" })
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
    expect(route(migrateAtlasHref(current, "/orchestra/atlas")).view).toBe("overview")
  })

  test("explicit versioned links and the reversible legacy escape remain authoritative", () => {
    const legacy = "/orchestra/atlas/explore?experience=1"
    expect(migrateAtlasHref(current, legacy)).toBe(legacy)
    expect(migrateAtlasHref(route(legacy), "/orchestra/atlas/ownership")).toBe("/orchestra/atlas/ownership")
    expect(route(migrateAtlasHref(current, "/orchestra/atlas/explore?experience=2&scope=other")).query).toEqual({
      experience: "2",
      scope: "other",
    })
  })

  test("a restricted-access health link opens Operations and retains the investigation", () => {
    const next = route(migrateAtlasHref(current, "/orchestra/atlas/overview?show=health"))
    expect(next.view).toBe("genesis")
    expect(next.query).toMatchObject({ ...current.query, operationTab: "health", experience: "2" })
    expect(next.query.show).toBeUndefined()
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

  test("screen and revision comparison origins survive a round trip through ownership", () => {
    const source = route(
      "/orchestra/atlas/explore?surface=screens&screenMap=screen-doc&screen=atlas&base=base-sha&head=head-sha&impactScope=packages%2Fa&comparison=report-a",
    )
    const returned = route(investigationHref(route(investigationHref(source, "ownership")), "explore"))
    expect(returned.query).toMatchObject(source.query)
  })
})
