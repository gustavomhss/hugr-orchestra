import type { AtlasModel } from "../atlas-model"
import type { AtlasRoute } from "../atlas-route"

// Shared view props for the v2 workspaces. The v1 lazy view registry that used to
// live here was deleted with its components: nothing imported it.
export type AtlasViewProps = { route: AtlasRoute; model: AtlasModel }
export type AtlasInspectorProps = AtlasViewProps & { factKey: string }
