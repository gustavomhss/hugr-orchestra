// Compiled CLI only: load hugr-omni before the command graph, so a binary shipped without its addon and supervisor
// fails at once, unless the invocation cannot spawn (--version, --help, db path; see omni-preflight.ts). Omni.locate() resolves them (HUGR_OMNI_*, next to the binary, then ../omni for the desktop's CLI).
// OMNI_ENABLED=false (a target without an omni build) and the flag off stay lazy.
import { InstallationVersion } from "@orchestra/core/installation/version"
import { needsOmni } from "./omni-preflight"

declare const OMNI_ENABLED: boolean | undefined

async function main(args: string[]) {
  // Desktop probes the installed artifact before serving. The version is embedded at build time.
  if (args.length === 1 && args[0] === "--version") {
    console.log(InstallationVersion)
    return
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
    } catch (error) {
      console.error(
        `hugr-omni CLI preflight failed: ${error instanceof Error ? error.message : String(error)}\nReinstall this CLI with its addon and supervisor, or set HUGR_OMNI_ADDON and HUGR_OMNI_SUPERVISOR to matching files.`,
      )
      process.exit(1)
    }
  }

  await import("./index")
}

await main(process.argv.slice(2))
