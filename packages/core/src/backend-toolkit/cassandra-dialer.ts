export * as BackendToolkitCassandraDialer from "./cassandra-dialer"

import { createHash } from "crypto"
import { PinnedArtifact } from "../pinned-artifact"
import { DIALER } from "../../generated/backend-toolkit/compatibility"

export const { BEFORE, AFTER, HOOK, SOURCE } = DIALER

export function patch(source: Uint8Array) {
  if (createHash("sha256").update(source).digest("hex") !== BEFORE)
    throw new PinnedArtifact.Failed({ cause: "compatibility:cassandra-dialer:generator-source-hash-mismatch" })
  const patched = Buffer.from(Buffer.from(source).toString("utf8")
    .replace(DIALER.REPLACEMENTS[0][0], DIALER.REPLACEMENTS[0][1])
    .replace(DIALER.REPLACEMENTS[1][0], DIALER.REPLACEMENTS[1][1])
    .replace(DIALER.REPLACEMENTS[2][0], DIALER.REPLACEMENTS[2][1])
    .replace(DIALER.REPLACEMENTS[3][0], DIALER.REPLACEMENTS[3][1])
    .replace(DIALER.REPLACEMENTS[4][0], DIALER.REPLACEMENTS[4][1])
    .replace(DIALER.REPLACEMENTS[5][0], DIALER.REPLACEMENTS[5][1])
    .replace(DIALER.REPLACEMENTS[6][0], DIALER.REPLACEMENTS[6][1]) + SOURCE)
  const hash = createHash("sha256").update(patched).digest("hex")
  if (hash !== AFTER)
    throw new PinnedArtifact.Failed({ cause: "compatibility:cassandra-dialer:patched-generator-source-hash-mismatch" })
  return patched
}
