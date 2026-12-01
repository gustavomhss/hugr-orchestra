import { ATLAS_BASE, atlasHref, parseAtlasRoute, type AtlasRoute } from "../atlas-route"
import { investigationHref } from "./state"

// Legacy buttons and palette entries remain valid. Internal navigation keeps the investigation frame.
export function migrateAtlasHref(current: AtlasRoute, href: string) {
  if (
    current.query.experience === "1" ||
    !(href === ATLAS_BASE || href.startsWith(`${ATLAS_BASE}/`) || href.startsWith(`${ATLAS_BASE}?`))
  )
    return href
  const parsed = new URL(href, "https://atlas.invalid")
  const target = parseAtlasRoute(parsed.pathname, parsed.search)
  if (target.query.experience === "1") return href
  const patch = {
    ...target.query,
    ...(target.view === "unit" && !target.query.scope ? { scope: target.param } : {}),
    ...(target.view === "how" ? { surface: "flows", flow: target.query.flow ?? "fact-to-context" } : {}),
    ...(target.view === "architecture" ? { surface: "flows", flow: target.query.flow } : {}),
  }
  if (target.query.experience === "2") return atlasHref(target.view, target.param, patch)
  return investigationHref(current, target.view, patch, target.param)
}
