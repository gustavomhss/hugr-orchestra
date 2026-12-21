import type { AtlasImpactOrientation, AtlasImpactWitness } from "./types-impact.js"
import type { AtlasReadArtifact, AtlasReadManifest } from "./types-read.js"

/** Internal frozen sources, captured before the detached revision is removed. */
export interface ImpactOrientationSource {
  readonly value: Omit<AtlasImpactOrientation, "id" | "manifestId" | "revisionSide">
  readonly refs: readonly {
    readonly kind: "code" | "fact" | "own-pack"
    readonly id: string
    readonly version: string | null
    readonly relation: Extract<AtlasImpactWitness, { readonly kind: "orientation" }>["relation"]
    /** Only a typed structural directory/repo anchor covers descendants. */
    readonly descendants?: boolean
  }[]
}

export interface ImpactOrientationCapture {
  readonly sources: readonly ImpactOrientationSource[]
  readonly artifacts: readonly AtlasReadArtifact[]
  readonly scanned: number
  readonly partial: boolean
  readonly unreadable: boolean
  readonly limitations: readonly string[]
  readonly ownership?: AtlasReadManifest["ownership"]
  readonly memory?: AtlasReadManifest["memory"]
}
