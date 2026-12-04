import { describe, expect, test } from "bun:test"
import { parseAtlasRoute } from "../atlas-route"
import { enterScope, investigationHref, investigationState, prepareContext, selectObject } from "./state"

const route = (href: string) => {
  const url = new URL(href, "http://atlas.test")
  return parseAtlasRoute(url.pathname, url.search)
}

describe("Atlas investigation context", () => {
  test("selecting B in scope A preserves target C, impact origin and reading", () => {
    const initial = route("/orchestra/atlas/explore?experience=2&scope=A&target=C&impact=origin&read=read-1&revision=rev-1")
    const selected = route(selectObject(initial, "B"))
    expect(investigationState(selected)).toEqual({
      scope: "A", selectedId: "B", preparationTarget: "C", impactOrigin: "origin", manifestId: "read-1", revision: "rev-1",
    })
    expect(investigationState(route(selectObject(selected, undefined))).preparationTarget).toBe("C")
  })

  test("ownership and its return keep selection, filter, presentation and preparation target", () => {
    const initial = route("/orchestra/atlas/explore?experience=2&scope=packages%2Fa&object=packages%2Fa%2Froute.ts&target=packages%2Fc&mapFilter=route&mapMode=list&impact=packages%2Fb")
    const ownership = route(investigationHref(initial, "ownership", { own: initial.query.object }))
    const returned = route(investigationHref(ownership, "explore", { object: ownership.query.own }))
    expect(returned.view).toBe("explore")
    expect(returned.query).toMatchObject({
      scope: "packages/a", object: "packages/a/route.ts", target: "packages/c", mapFilter: "route", mapMode: "list", impact: "packages/b",
    })
  })

  test("a prepared draft survives drilling into another scope without retargeting", () => {
    const initial = route("/orchestra/atlas/explore?experience=2&scope=A&target=C&object=B")
    const prepared = route(prepareContext(initial, "read-original"))
    const drilled = route(enterScope(prepared, "D"))
    expect(drilled.query).toMatchObject({ scope: "D", target: "C", prepare: "C", preparedRead: "read-original" })
    const ownership = route(investigationHref(drilled, "ownership", { own: "B" }))
    expect(ownership.query).toMatchObject({ scope: "D", target: "C", prepare: "C", preparedRead: "read-original" })
    const reopened = route(prepareContext(ownership, "read-new"))
    expect(reopened.query).toMatchObject({ prepare: "C", preparedRead: "read-original", preparationOpen: "1" })
  })
})
