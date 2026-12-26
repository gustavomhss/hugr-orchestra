import type { AtlasHostPrepareInput } from "@orchestra/schema/atlas-host"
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
  "screenSection",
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

// View-local keys travel only to the view that owns them. The investigation core
// (scope, selection, target, reading, impact and any open preparation) travels
// everywhere; map/screen/flow state stays in Explore, query state in Queries.
const EXPLORE_LOCAL = [
  "surface",
  "screenMap",
  "screen",
  "screenSection",
  "base",
  "head",
  "impactScope",
  "comparison",
  "flow",
  "step",
  "proposal",
  "element",
  "dataContext",
  "mapFilter",
  "mapMode",
  "mapDetail",
  "relation",
] as const
const QUERY_LOCAL = ["saved", "execution", "queryScope", "queryText", "mode", "collection"] as const
const EXPLORE_VIEWS: readonly AtlasViewId[] = ["explore", "unit", "how", "architecture"]
const exploreLocal = new Set<string>(EXPLORE_LOCAL)
const queryLocal = new Set<string>(QUERY_LOCAL)

export function investigationHref(route: AtlasRoute, view: AtlasViewId, patch: AtlasQueryPatch = {}, param = "") {
  const carried = CONTEXT.filter(
    (key) =>
      !(exploreLocal.has(key) && !EXPLORE_VIEWS.includes(view)) &&
      !(queryLocal.has(key) && view !== "queries"),
  )
  return atlasHref(view, param, {
    ...Object.fromEntries(carried.flatMap((key) => (route.query[key] ? [[key, route.query[key]]] : []))),
    experience: "2",
    scope: investigationState(route).scope,
    ...patch,
  })
}

// A new memory origin releases only the resume's active URL binding. Its draft and
// receipt remain recoverable through history. An incoming checkpoint may keep a
// resume only when agent, task and durable event all identify that same origin.
// A recorded operation owns its validated origin; leftover URL fields cannot describe it.
export function memoryResumePatch(
  route: AtlasRoute,
  checkpoint?: { member: string; taskId: string; eventId: string },
  preparation?: AtlasHostPrepareInput,
) {
  const query = route.query
  const origin = query.hostOperation
    ? preparation?.kind === "resume" ? preparation : undefined
    : query.hostKind === "resume"
      ? { mode: query.resumeMode, member: query.resumeMember, taskId: query.resumeTask, eventId: query.resumeEvent }
      : undefined
  if (query.hostOperation && preparation && preparation.kind !== "resume") return {}
  if (!query.hostOperation && !origin) return {}
  if (
    checkpoint && origin &&
    origin.mode !== "current-memory" &&
    origin.member === checkpoint.member &&
    origin.taskId === checkpoint.taskId &&
    origin.eventId === checkpoint.eventId
  )
    return {}
  // An unread historical operation cannot establish that it belongs to the new checkpoint.
  return {
    prepare: undefined,
    preparedRead: undefined,
    preparationOpen: undefined,
    hostKind: undefined,
    hostOperation: undefined,
    resumeMode: undefined,
    resumeMember: undefined,
    resumeTask: undefined,
    resumeEvent: undefined,
    resumeSession: undefined,
  }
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

// Scanning objects is one reading step only while the same Explorer is visible.
// Entering from a query, source, comparison or another scope still creates an origin.
export function replaceExplorerSelection(route: AtlasRoute, panelOpen: boolean) {
  return (
    !panelOpen &&
    ["explore", "unit"].includes(route.view) &&
    (!route.query.surface || route.query.surface === "map") &&
    route.query.corpus !== "genesis" &&
    !!(route.query.object || route.query.relation)
  )
}

export function enterScope(route: AtlasRoute, id: string) {
  return investigationHref(route, "explore", {
    scope: id,
    object: undefined,
    relation: undefined,
    // Presence of target records an explicit choice. The default follows scope.
    target: route.query.target,
    prepare: route.query.prepare,
    preparedRead: route.query.preparedRead,
  })
}

export function prepareContext(route: AtlasRoute, manifestId?: string) {
  const state = investigationState(route)
  return atlasHref(route.view, route.param, {
    ...route.query,
    target: route.query.target,
    prepare: route.query.prepare ?? state.preparationTarget,
    preparedRead: route.query.preparedRead ?? manifestId,
    preparationOpen: "1",
    fact: undefined,
    source: undefined,
  })
}
