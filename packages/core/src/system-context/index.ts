export * as SystemContext from "./index"

// Catalog projection is a runner detail, not part of the public context algebra.
export {
  DuplicateKeyError,
  InitializationBlocked,
  Key,
  Snapshot,
  SourceSnapshot,
  combine,
  empty,
  initialize,
  make,
  reconcile,
  replace,
  unavailable,
  type Generation,
  type ReconcileResult,
  type ReplacementBlocked,
  type ReplacementReady,
  type ReplacementResult,
  type Source,
  type Unavailable,
  type Updated,
} from "./algebra"
export type SystemContext = import("./algebra").SystemContext

// Public through the system-context entry so product modules need no deep import (R7).
export { SystemContextRegistry } from "./registry"
