// These are fixture observation clocks, not delivery/retry/network deadlines.
// Windows run 52202919883 stopped waiting after 3s while the real pending503
// actor was alive and had not committed its paused marker. Keep other cases unchanged.
export function liveDeliveryFixtureTimeouts(mode: string, platform: NodeJS.Platform = process.platform) {
  const recovery = platform === "win32" && (mode === "pending" || mode === "recover")
  return { phase: recovery ? 12_000 : 3_000, release: recovery ? 12_000 : 5_000, idle: recovery ? 12_000 : 5_000 }
}

export function liveDeliveryRecoveryTestTimeout(platform: NodeJS.Platform = process.platform) {
  return platform === "win32" ? 60_000 : 12_000
}
