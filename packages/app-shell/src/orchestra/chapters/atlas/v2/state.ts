import { atlasHref, type AtlasQueryPatch, type AtlasRoute, type AtlasViewId } from "../atlas-route"

// Investigation context is URL-owned. A selected object is never an implicit scope or work target.
const CONTEXT = [
  "experience",
  "investigation",
  "saved",
  "execution",
  "queryScope",
  "queryText",
  "mode",
  "collection",
  "scope",
  "read",
  "revision",
  "target",
  "impact",
  "object",
  "mapFilter",
  "mapMode",
  "mapDetail",
  "relation",
  "prepare",
  "preparedRead",
  "preparationOpen",
  "hostKind",
  "resumeMode",
  "resumeMember",
  "resumeTask",
  "resumeEvent",
  "resumeSession",
  "surface",
  "screenMap",
  "screen",
  "base",
  "head",
  "impactScope",
  "comparison",
  "flow",
  "step",
  "proposal",
  "element",
  "dataContext",
  "hostOperation",
  "operationTab",
] as const

export function investigationState(route: AtlasRoute) {
  const scope = route.query.scope ?? (route.view === "unit" ? route.param : undefined) ?? "."
  return {
    scope,
    selectedId: route.query.object,
    impactOrigin: route.query.impact,
    preparationTarget: route.query.target ?? scope,
    manifestId: route.query.read,
    revision: route.query.revision,
  }
}

export function investigationHref(route: AtlasRoute, view: AtlasViewId, patch: AtlasQueryPatch = {}, param = "") {
  return atlasHref(view, param, {
    ...Object.fromEntries(CONTEXT.flatMap((key) => (route.query[key] ? [[key, route.query[key]]] : []))),
    experience: "2",
    scope: investigationState(route).scope,
    ...patch,
  })
}

export function selectObject(route: AtlasRoute, id: string | undefined) {
  return atlasHref(route.view, route.param, {
    ...route.query,
    object: id,
    relation: undefined,
    fact: undefined,
    source: undefined,
    preparationOpen: undefined,
  })
}

export function enterScope(route: AtlasRoute, id: string) {
  const state = investigationState(route)
  return investigationHref(route, "explore", {
    scope: id,
    object: undefined,
    relation: undefined,
    target: route.query.prepare ? state.preparationTarget : id,
    prepare: route.query.prepare,
    preparedRead: route.query.preparedRead,
  })
}

export function prepareContext(route: AtlasRoute, manifestId?: string) {
  const state = investigationState(route)
  return atlasHref(route.view, route.param, {
    ...route.query,
    target: state.preparationTarget,
    prepare: route.query.prepare ?? state.preparationTarget,
    preparedRead: route.query.preparedRead ?? manifestId,
    preparationOpen: "1",
    fact: undefined,
    source: undefined,
  })
}
