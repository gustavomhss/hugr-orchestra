export * as ClaudeCodeCatalog from "./catalog"

import { CatalogAvailability } from "@orchestra/core/host/catalog-availability"

/** Compatibility alias for embedders using the original Claude contribution. */
export const layer = CatalogAvailability.layer
