import fs from "node:fs/promises"
import path from "node:path"

// Reviewed orientation only. Never materialize these as Own receipts or grant skill access.
const cards = [
  ["modules/atlas/boundary", "atlas-host-bundles", "Locate the generated Atlas exports used by Orchestra when a host API differs from its source.", "Compare the public boundary entry with the Atlas implementation and rebuild the bundle from source. Direct edits to generated output disappear on regeneration.", "s4/S4-L1-host-boundaries"],
  ["modules/engine-adapters/claude-code", "claude-host-turns", "Trace Claude Code session startup, transcript projection and governed tool availability.", "Follow executable lookup and the SDK session in the Claude host. For a refused governed call, check whether the session loaded maestro-run-governed through the Orchestra skill tool.", "s1/s1.core.session-execution"],
  ["modules/engine-adapters/common", "acp-session-transport", "Diagnose ACP negotiation, session resume or cancellation shared across Plugin Mode adapters.", "Compare the negotiated capabilities and exact session identifier at the transport boundary. For an engine-specific executable or login failure, follow the corresponding adapter.", "s1/s1.core.session-execution"],
  ["modules/engine-adapters/gemini", "gemini-plugin-runtime", "Locate Gemini Plugin Mode startup and native authentication problems.", "The adapter starts the Antigravity CLI (agy) over ACP. Check the executable and its native sign-in before investigating shared session negotiation.", "s1/s1.core.session-execution"],
  ["modules/engine-adapters/glm", "glm-plugin-runtime", "Find the installed runtime and sign-in path for GLM Plugin Mode.", "Follow ZCodeHost from the CLI composition to the pinned standalone ZCode CLI. Check runtime discovery and account state separately from model selection.", "s1/s1.core.session-execution"],
  ["modules/maestro/arsenal", "planning-tool-catalog", "Find the planning operations behind conflict maps, contract freezing and wave scheduling.", "Look up the operation in Arsenal to understand its arguments and output. For a missing or denied operation, trace registration and seat permissions in Maestro coordination.", "s3/s3-l1-maestro"],
  ["native/omni/bindings/node", "omni-node-binding", "Trace the JavaScript entry to Omni native process and terminal execution.", "Inspect the binding entry when the native module fails to load. Orchestra callers use the Core process services. The Core Omni bridge owns the direct import.", "s5/s5.cli.source-l1.adopted"],
  ["native/omni/bindings/node/npm", "omni-platform-packages", "Diagnose a missing platform binary after installing the Omni npm package.", "Check the optional package matching the platform and architecture and compare its version with the JavaScript wrapper. The wrapper distributes the entry point separately from native payloads.", "s5/platform200-a-03"],
  ["native/omni/campaign", "omni-integration-evidence", "Find real binary qualification scenarios for Omni and its Orchestra callers.", "Choose the campaign scenario matching the caller and failure mode. Check the recorded binary and platform before applying a result to another build.", "s5/platform200-maintenance"],
  ["native/omni/crates/hugr-omni", "omni-rust-processes", "Locate native process lifecycle, timeout and terminal behavior in the Omni Rust core.", "Start with the Rust Command options and follow process lifetime through the host. For a message decoding failure, check the protocol crate first.", "s5/s5.cli.source-l1.adopted"],
  ["native/omni/crates/omni-proto", "omni-supervisor-wire", "Trace encoding and decoding of requests between Omni and its supervisor.", "Compare both ends of the internal wire message with the Rust types and codec here. For a decoded request that executes incorrectly, follow the supervisor implementation.", "s5/s5.cli.source-l1.adopted"],
  ["tooling/http-recorder", "http-cassette-replay", "Distinguish recorded HTTP and WebSocket replay from live provider evidence.", "Use the recorder for reproducible request sequences and retries. A passing replay describes the recorded interaction. Confirm current service availability with a separate live check.", "s1/s1.runtime.llm_providers.l1"],
  ["tooling/httpapi-codegen", "httpapi-generator", "Trace how HttpApi contracts become Promise and Effect client source.", "Check the route and schema first. If multiple generated methods share the same defect, inspect the generator here. Regenerate through packages/client and review both outputs.", "s1/s1.api.boundaries"],
  ["apps/storybook", "component-workbench", "Preview a component in isolation or diagnose a missing Storybook example.", "Use the Storybook workbench to reproduce a visual state. Fix the shared component in its library and the example in its story. A standalone preview does not exercise session delivery.", "s2/s2.l1.design-tui"],
  ["apps/web", "browser-platform", "Find browser-only startup, default server selection and web notification behavior.", "Start at src/entry.tsx for the browser Platform and saved server URL. If the same navigation fails on Desktop, follow the shared app shell instead.", "s2/s2.l2.desktop-web"],
  ["modules/app-dock", "dock-app-transport", "Trace an MCP Dock application command from a registered tool to Electron main.", "Start with src/application-tools.ts for registration. Follow the app or Linux workspace hook through its transport to the main process before changing the target application.", "s3/s3-l3-flows"],
  ["modules/atlas", "atlas-knowledge-map", "Find the path from Genesis proposals to Atlas knowledge and agent briefings.", "Genesis proposes candidates. Grounding checks support, Knowledge governs acceptance, and retrieval prepares briefings. For an exported skill, trace the reviewed Own snapshot through adapter-io and retrieval. A proposal alone cannot establish a project rule.", "s4/S4-L1-atlas-engine"],
  ["modules/capability-assets", "capability-provenance", "Trace the origin, adaptation and native tool mapping of a built-in capability.", "Look up the upstream attribution and adapted content here. When a mapped tool is unavailable, check the runtime registration and permissions separately. A data entry cannot register a tool.", "s3/s3-l1-integrations"],
  ["modules/continuity", "transcript-continuity", "Locate transcript aliases, archive search and masking across engines.", "For an archived message, compare the transcript alias and search result with the masked request source. For a live session delivery problem, inspect Core session execution.", "s4/S4-L1-host-boundaries"],
  ["modules/janitor", "storage-growth-reports", "Explain a Janitor storage warning and whether scanning deletes data.", "The scanner reports growth without deleting files or killing processes. Check scheduling and thresholds for warning timing, then the host sink for report delivery.", "s3/s3-l1-integrations"],
  ["modules/rag-studio", "admitted-document-search", "Explain missing documents in RAG Studio word search.", "Check admission and the selected document cut first. Project source is outside this search. Use the project map for code navigation rather than enabling embeddings.", "s4/S4-L1-host-boundaries"],
  ["packages/codemode", "confined-tool-programs", "Explain which tools a JavaScript program can call inside Code Mode.", "The host supplies the callable tools and their schemas. Check the exposed catalog and exact argument shape before changing the program. A tool available to the parent agent need not be available inside the program.", "s1/s1.subslice05.integration.l3"],
  ["packages/effect-drizzle-sqlite", "drizzle-effect-queries", "Trace yieldable Drizzle queries and SQLite transactions in Effect.", "Follow the Drizzle adapter when query builders fail to execute as Effects. For database opening, migration or connection setup, start with the Core database service.", "s1/s1.subslice01.session-state-completion"],
  ["packages/effect-sqlite-node", "node-sqlite-client", "Distinguish the standalone NodeSqliteClient from the Core database connection.", "The standalone client wraps node:sqlite in src/index.ts. Core opens its own client in packages/core/src/database/sqlite.node.ts. Check which one the failing caller imports before editing either.", "s1/s1.subslice01.session-state-completion"],
  ["packages/plugin", "plugin-authoring", "Find the public tool helper and plugin authoring contracts for server and TUI extensions.", "Start here for what a plugin author imports. For a plugin that fails to load or lacks permission, follow the consuming host in Core or TUI.", "s1/s1.core.extensions"],
  ["packages/schema", "shared-wire-shapes", "Decide where to put a browser-safe identity, storage shape or shared codec.", "Put reusable serializable shapes and codecs here. Keep runtime behavior in the owning service and HTTP route declarations in Protocol.", "s1/s1.api.schema-contracts"],
  ["packages/script", "build-metadata", "Locate build version selection, release channels and workspace module resolution.", "Start with src/index.ts for build version and channel. For a workspace lookup failure, compare the module resolver with script/module-registry.json before changing application imports.", "s5/platform200-a-03"],
  ["packages/sdk-next", "embedded-orchestra", "Run the Orchestra HTTP router in process without opening a listening port.", "Use sdk-next to compose Client, Core and Server in memory. Routing still uses the server handlers. Providers, tools and storage can perform I/O even without a network listener.", "s1/s1.api.boundaries"],
  ["packages/ui", "shared-ui-primitives", "Locate shared Solid controls, theme tokens, fonts and reusable component styles.", "For a visual defect shared by multiple screens, isolate the control and its theme here. If only a session message renders incorrectly, follow session-ui before changing the shared control.", "s2/s2.l1.design-tui"],
] as const

const marker = "<!-- Generated by .orchestra/skills/atlas-usage/area-skills.ts -->"
export const guides = cards.map(([unit, name, description, answer, source]) => ({
  unit, name,
  text: `---
name: ${name}
description: ${JSON.stringify(description)}
---
${marker}
# ${unit}

${answer} For orientation, stop here.

For current evidence use \`atlas_context\` with \`${JSON.stringify({ action: "unit", unit })}\`. If held, report what remains unverified.

[Genesis context](../../../modules/atlas/docs/genesis-maintenance/documents/${source}.md) · [Package guide](../../../${unit}/README.md)
`,
}))

export async function syncGuides(project: string, write: boolean) {
  const orchestra = path.join(project, ".orchestra")
  const root = path.join(orchestra, "skills")
  for (const dir of [orchestra, root]) {
    if (!(await fs.lstat(dir)).isDirectory()) throw new Error(`Unexpected skill directory: ${dir}`)
  }
  for (const guide of guides) {
    if (!/^[a-z0-9-]+$/.test(guide.name)) throw new Error(`Invalid skill name: ${guide.name}`)
    const dir = path.join(root, guide.name)
    const file = path.join(dir, "SKILL.md")
    const stat = await inspect(dir)
    if (stat && !stat.isDirectory()) throw new Error(`Unexpected skill directory: ${dir}`)
    const existing = await inspect(file)
    if (existing) {
      if (!existing.isFile() || existing.nlink !== 1) throw new Error(`Unexpected file: ${file}`)
      const current = (await fs.readFile(file, "utf8")).replaceAll("\r\n", "\n")
      if (current === guide.text) continue
      if (current.split("\n")[4] !== marker) throw new Error(`Handwritten skill: ${guide.name}`)
    }
    if (!write) throw new Error(`Missing or stale skill: ${guide.name}`)
    if (!stat) await fs.mkdir(dir)
    if (!existing) await fs.writeFile(file, guide.text, { flag: "wx" })
    else {
      const temp = await fs.mkdtemp(path.join(dir, ".refresh-"))
      try {
        const next = path.join(temp, "next")
        await fs.writeFile(next, guide.text, { flag: "wx" })
        await fs.rename(next, file)
      } finally {
        await fs.rm(temp, { recursive: true, force: true })
      }
    }
  }
}

function inspect(file: string) {
  return fs.lstat(file).catch((error) => {
    if (error.code !== "ENOENT") throw error
  })
}

if (import.meta.main) {
  const write = Bun.argv[2] === "--write"
  await syncGuides(path.resolve(import.meta.dir, "../../.."), write)
  process.stdout.write(`${guides.length} generated project skills ${write ? "synchronized" : "checked"}\n`)
}
