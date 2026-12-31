import path from "node:path"
import { parseOwnSnapshot } from "@orchestra/atlas-boundary/materialize"
import { guides } from "../../../.orchestra/skills/atlas-usage/area-skills"

export const areas = {
  ...Object.fromEntries(guides.map(({ name, unit }) => [name, unit])),
  "desktop-startup-map": "apps/desktop",
  "cli-service-identity": "apps/cli",
  "core-session-admission": "packages/core",
  "maestro-tool-routing": "modules/maestro/coordination",
  "shared-app-routing": "packages/app-shell",
  "session-transcript-rendering": "packages/session-ui",
  "tui-input-routing": "packages/tui",
  "model-provider-adapters": "packages/llm",
  "api-route-contract": "packages/protocol",
  "http-handler-routing": "packages/server",
  "client-api-generation": "packages/client",
  "relay-acceptance": "modules/relay",
  "genesis-proposal-review": "modules/atlas/packages/genesis",
  "atlas-fact-freshness": "modules/atlas/packages/grounding",
  "atlas-fact-approval": "modules/atlas/packages/knowledge",
  "atlas-memory-scope": "modules/atlas/packages/memory",
  "atlas-own-export": "modules/atlas/packages/adapter-io",
  "atlas-briefing-checks": "modules/atlas/packages/retrieval",
  "atlas-status-fields": "modules/atlas/packages/contracts",
  "atlas-object-identity": "modules/atlas/packages/kernel",
  "atlas-portable-state": "modules/atlas/packages/persist",
  "atlas-dependency-impact": "modules/atlas/packages/index",
  "atlas-doctor-triage": "modules/atlas/packages/cli",
  "atlas-write-verdicts": "modules/atlas/packages/tools",
  "atlas-mcp-routing": "modules/atlas/packages/mcp-server",
  "atlas-integration-stories": "modules/atlas/packages/e2e",
  "atlas-wire-stories": "modules/atlas/packages/e2e-blackbox",
}

/** Compare exact IDs only. Even a matching snapshot still needs the host's live source checks. */
export function inventory(content: string | undefined, expected: Record<string, string> = areas) {
  const entries = Object.entries(expected).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  if (!entries.length) throw new Error("Empty guide inventory")
  const snapshot = content === undefined ? undefined : parseOwnSnapshot(content)
  const units = new Set(snapshot?.units.map((entry) => entry.unit.id))
  const targets = new Set(entries.map(([, unit]) => unit))
  const rows = entries.map(([skill, unit]) => ({
    skill,
    request: { action: "unit", unit },
    status: !snapshot ? "unknown" : units.has(unit) ? "listed" : "unlisted",
  }))
  return {
    verification: "metadata-only",
    snapshot: snapshot ? "parsed" : content === undefined ? "missing" : "invalid",
    sourceRevision: snapshot?.sourceRevision ?? null,
    guides: rows.length,
    listed: snapshot ? rows.filter((row) => row.status === "listed").length : null,
    additionalUnits: snapshot ? [...units].filter((id) => !targets.has(id)).sort() : null,
    rows,
  }
}

if (import.meta.main) {
  const file = Bun.argv[2] ?? path.resolve(import.meta.dir, "../../../OWN-SNAPSHOT.json")
  const content = await Bun.file(file).text().catch((error) => {
    if (error.code !== "ENOENT") throw error
    return undefined
  })
  const report = inventory(content)
  process.stdout.write(JSON.stringify({ file, ...report }, null, 2) + "\n")
  if (report.listed !== report.guides) process.exitCode = 2
}
