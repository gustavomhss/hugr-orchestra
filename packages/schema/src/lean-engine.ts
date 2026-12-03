export * as LeanEngine from "./lean-engine"

export const legacy = "hugr-lean@0.2.0:4e46ae0534937bdf" as const
/** Lossless 0.2.0 engine; its saved decisions stay decodable after the 0.4.0 upgrade. */
export const lossless = "hugr-lean@0.2.0:369206cd0a468904" as const
/** Historical engine stamps for saved decisions. */
const v040 = "hugr-lean@0.4.0:5ff983c58aa056d8" as const
const v041 = "hugr-lean@0.4.1:c950d03e77a86190" as const
const v050 = "hugr-lean@0.5.0:0fef86eb7c39edcd" as const
/** Parent updates this only after verifying the immutable package artifact (sha256 prefix). */
export const current = "hugr-lean@0.5.1:9d4c77f97db1f567" as const
export type ID = typeof legacy | typeof lossless | typeof v040 | typeof v041 | typeof v050 | typeof current
export const accepted: readonly string[] = Object.freeze([legacy, lossless, v040, v041, v050, current])
