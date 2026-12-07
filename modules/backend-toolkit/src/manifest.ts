import type { NativeEngine } from "@orchestra/core/toolkit/manifest"

export type { Engine, HostedEngine, NativeEngine, Pack, Runtime, RuntimeId } from "@orchestra/core/toolkit/manifest"

// The product needs the artifact shape, not a new Core private-leaf export.
export type Artifact = NativeEngine["targets"][keyof NativeEngine["targets"]]["artifact"]
