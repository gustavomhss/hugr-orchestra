// Compiled CLI only: load hugr-fabric before the command graph, so a binary shipped without its addon and supervisor
// fails at once, unless the invocation cannot spawn (--version, --help, db path; see omni-preflight.ts). Omni.locate() resolves them (HUGR_FABRIC_*, next to the binary, then ../omni for the desktop's CLI).
// OMNI_ENABLED=false (a target without an omni build) and the flag off stay lazy.
import { DesktopExpectedCLIVersionEnv, InstallationVersion } from "@orchestra/core/installation/version"
import { desktopOwnedServePort, needsOmni } from "./omni-preflight"

declare const OMNI_ENABLED: boolean | undefined

async function main(args: string[]) {
  const entered = { ms: Math.round(performance.now()), epochMs: Date.now() }
  const expectedVersion = process.env[DesktopExpectedCLIVersionEnv]
  if (expectedVersion !== undefined) {
    delete process.env[DesktopExpectedCLIVersionEnv]
    // Refuse a mismatched desktop CLI before the command graph can open the database.
    if (args[0] !== "serve" || expectedVersion !== InstallationVersion) {
      console.error(
        args[0] === "serve"
          ? "Owned CLI executable version differs from its manifest"
          : "Desktop CLI version expectation is only valid for serve",
      )
      process.exitCode = 1
      return
    }
  }

  // The version is embedded at build time, so standalone probes do not need the command graph.
  if (args.length === 1 && args[0] === "--version") {
    console.log(InstallationVersion)
    return
  }

  const desktopPort = process.platform === "darwin" && expectedVersion !== undefined ? desktopOwnedServePort(args) : undefined
  const trace = desktopPort !== undefined && process.env.ORCHESTRA_DESKTOP_STARTUP_TRACE === "1"
    ? (phase: string, stamp = { ms: Math.round(performance.now()), epochMs: Date.now() }) => {
        const cpu = process.cpuUsage()
        console.log("orchestra-desktop-startup " + JSON.stringify({ phase, ...stamp, cpuUserUs: cpu.user, cpuSystemUs: cpu.system }))
      }
    : undefined
  if (trace) {
    delete process.env.ORCHESTRA_DESKTOP_STARTUP_TRACE
    trace("bun-entry", entered)
  }

  if (
    typeof OMNI_ENABLED !== "undefined" &&
    OMNI_ENABLED &&
    needsOmni(args) &&
    (process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER === undefined ||
      process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER === "1" ||
      process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER === "strict")
  ) {
    try {
      const { Omni } = await import("@orchestra/core/omni")
      await Omni.load()
      trace?.("omni-ready")
    } catch (error) {
      console.error(
        `hugr-fabric CLI preflight failed: ${error instanceof Error ? error.message : String(error)}\nReinstall this CLI with its addon and supervisor, or set HUGR_FABRIC_ADDON and HUGR_FABRIC_SUPERVISOR to matching files.`,
      )
      process.exit(1)
    }
  } else trace?.("omni-skipped")

  if (desktopPort !== undefined) {
    const { runDesktopOwnedServe } = await import("./commands/handlers/serve-runtime")
    trace?.("serve-runtime-imported")
    runDesktopOwnedServe(desktopPort, trace)
    return
  }

  await import("./index")
}

await main(process.argv.slice(2))
