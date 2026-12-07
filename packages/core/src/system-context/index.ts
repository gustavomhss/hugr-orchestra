export * as SystemContext from "./index"

export * from "./algebra"
export type SystemContext = import("./algebra").SystemContext

// Public through the system-context entry so product modules need no deep import (R7).
export { SystemContextRegistry } from "./registry"
