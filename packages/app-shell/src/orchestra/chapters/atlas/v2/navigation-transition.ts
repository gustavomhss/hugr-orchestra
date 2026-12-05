import { ATLAS_BASE, atlasExploreQuery, atlasHref, parseAtlasRoute, type AtlasRoute } from "../atlas-route"
import { investigationHref } from "./state"

// Legacy buttons and palette entries remain valid. Internal navigation keeps the investigation frame.
export function migrateAtlasHref(current: AtlasRoute, href: string) {
  if (!(href === ATLAS_BASE || href.startsWith(`${ATLAS_BASE}/`) || href.startsWith(`${ATLAS_BASE}?`))) return href
  const parsed = new URL(href, "https://atlas.invalid")
  if ((parsed.pathname === ATLAS_BASE || parsed.pathname === `${ATLAS_BASE}/`) && !parsed.search)
    return atlasHref("explore", "", { experience: "2", surface: "knowledge", corpus: "genesis" })
  const target = parseAtlasRoute(parsed.pathname, parsed.search)
  const legacyMap = target.view === "explore" && ["map", "list"].includes(target.query.view)
  const health = target.view === "overview" && target.query.show === "health"
  const view = health ? "genesis" : target.view
  const patch = {
    ...target.query,
    experience: "2",
    ...(legacyMap ? atlasExploreQuery(target.query.view === "list" ? "list" : "map") : {}),
    ...(health ? { operationTab: "health", show: undefined } : {}),
    ...(target.view === "unit" && !target.query.scope ? { scope: target.param } : {}),
    ...(target.view === "how" ? { surface: "flows", flow: target.query.flow ?? "fact-to-context" } : {}),
    ...(target.view === "architecture" ? { surface: "flows", flow: target.query.flow } : {}),
  }
  if (target.query.experience === "1" || target.query.experience === "2") return atlasHref(view, target.param, patch)
  return investigationHref(current, view, patch, target.param)
}
