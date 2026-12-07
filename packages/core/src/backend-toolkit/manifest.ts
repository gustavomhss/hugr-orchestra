export * as BackendToolkitManifest from "./manifest"

import { ENGINES, ENTRY_SKILLS, RUNTIMES } from "../../generated/backend-toolkit/defaults"

// Ruling M6-1: the product owns each pack once; this generated compatibility catalog preserves its key and order.
export { ENGINES, ENTRY_SKILLS, RUNTIMES }

export type EngineId = keyof typeof ENGINES

export type { Engine, HostedEngine, NativeEngine, Runtime, RuntimeId } from "../toolkit/manifest"

/** The entry skills a pack's recipe serves. */
export type EntrySkill = (typeof ENTRY_SKILLS)[number]

/** One engine file: its pinned engine data plus where it fits in the backend specialist's work (ruling M6-1). */
export type Pack = import("../toolkit/manifest").Pack<EntrySkill>
