import { describe, expect, test } from "bun:test"
import { parseAtlasRoute } from "../atlas-route"
import { enterScope, investigationHref, investigationState, prepareContext, replaceExplorerSelection, selectObject } from "./state"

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

  test("ownership and its return keep the investigation core, not the map-local state", () => {
    const initial = route("/orchestra/atlas/explore?experience=2&scope=packages%2Fa&object=packages%2Fa%2Froute.ts&target=packages%2Fc&mapFilter=route&mapMode=list&impact=packages%2Fb")
    const ownership = route(investigationHref(initial, "ownership", { own: initial.query.object }))
    expect(ownership.query.mapFilter).toBeUndefined()
    expect(ownership.query.mapMode).toBeUndefined()
    const returned = route(investigationHref(ownership, "explore", { object: ownership.query.own }))
    expect(returned.view).toBe("explore")
    expect(returned.query).toMatchObject({
      scope: "packages/a", object: "packages/a/route.ts", target: "packages/c", impact: "packages/b",
    })
    expect(returned.query.mapFilter).toBeUndefined()
    expect(returned.query.mapMode).toBeUndefined()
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
  test("an explicit target survives scope changes before the first preview", () => {
    const initial = route("/orchestra/atlas/explore?scope=A&target=C&object=B")
    const drilled = route(enterScope(initial, "D"))
    expect(investigationState(drilled).preparationTarget).toBe("C")
    expect(drilled.query.prepare).toBeUndefined()
    expect(drilled.query.object).toBeUndefined()
  })

  test("the default target follows scope while an existing preview keeps its original scope", () => {
    const initial = route("/orchestra/atlas/explore?scope=A")
    const prepared = route(prepareContext(initial, "read-a"))
    expect(prepared.query.target).toBeUndefined()
    const drilled = route(enterScope(prepared, "B"))
    expect(investigationState(drilled).preparationTarget).toBe("B")
    expect(drilled.query).toMatchObject({ prepare: "A", preparedRead: "read-a" })
    const reopened = route(prepareContext(drilled, "read-b"))
    expect(reopened.query).toMatchObject({ prepare: "A", preparedRead: "read-a" })
  })

  test("object scans share a history entry only inside the same visible explorer", () => {
    const initial = route("/orchestra/atlas/explore?surface=map&scope=A&target=C&read=read-a")
    expect(replaceExplorerSelection(initial, false)).toBe(false)
    const selected = route(selectObject(initial, "A/file.ts"))
    expect(replaceExplorerSelection(selected, false)).toBe(true)
    const next = route(selectObject(selected, "A/next.ts"))
    expect(replaceExplorerSelection(next, false)).toBe(true)
    expect(next.query).toMatchObject({ scope: "A", target: "C", read: "read-a" })
    expect(replaceExplorerSelection(next, true)).toBe(false)
    expect(replaceExplorerSelection(route(enterScope(next, "B")), false)).toBe(false)
    expect(replaceExplorerSelection(route(investigationHref(next, "queries")), false)).toBe(false)
    expect(replaceExplorerSelection(route(investigationHref(next, "explore", { surface: "knowledge", corpus: "genesis" })), false)).toBe(false)
    expect(replaceExplorerSelection(route(investigationHref(next, "explore", { surface: "changes" })), false)).toBe(false)
  })
})
