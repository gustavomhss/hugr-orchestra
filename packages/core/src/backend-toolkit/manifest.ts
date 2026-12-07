export * as BackendToolkitManifest from "./manifest"

import type { Runtime, RuntimeId } from "../toolkit/manifest"
import { ENGINES } from "./packs"
import go from "./runtimes/go"
import java from "./runtimes/java"
import node from "./runtimes/node"
import python from "./runtimes/python"
import rust from "./runtimes/rust"
import { ENTRY_SKILLS } from "./entry-skills.gen"

// Ruling M6-1: every engine is one pack file under `packs/`, listed once in `packs/index.ts`; its id is the key.
export { ENGINES, ENTRY_SKILLS }

export type EngineId = keyof typeof ENGINES

export type { Engine, HostedEngine, NativeEngine, Runtime, RuntimeId } from "../toolkit/manifest"

export const RUNTIMES: Readonly<Record<RuntimeId, Runtime>> = { node, java, python, go, rust }

/** The entry skills a pack's recipe serves. */
export type EntrySkill = (typeof ENTRY_SKILLS)[number]

/** One engine file: its pinned engine data plus where it fits in the backend specialist's work (ruling M6-1). */
export type Pack = import("../toolkit/manifest").Pack<EntrySkill>
