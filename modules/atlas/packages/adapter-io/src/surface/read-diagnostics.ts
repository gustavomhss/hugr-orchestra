import { channel } from "node:diagnostics_channel"

// Subscribed only by the isolated Linux Actions diagnostic host. The channel name crosses the bundled Atlas boundary.
export const atlasReadDiagnostics = channel("orchestra.atlas.r36.snapshot")

export function timeRead<T>(stage: string, read: () => T): T {
  if (!atlasReadDiagnostics.hasSubscribers) return read()
  const started = performance.now()
  try {
    return read()
  } finally {
    atlasReadDiagnostics.publish({ stage, ms: performance.now() - started })
  }
}
