import { Config } from "effect"

export function truthy(key: string) {
  const value = process.env[key]?.toLowerCase()
  return value === "true" || value === "1"
}

const copy = process.env["ORCHESTRA_EXPERIMENTAL_DISABLE_COPY_ON_SELECT"]
const fff = process.env["ORCHESTRA_DISABLE_FFF"]

export type OmniSpawner = "off" | "on" | "strict"

// Set by the CLI build per target (apps/cli/script/build.ts): false where omni ships no addon yet (D-L9).
// Undefined in dev, tests and the desktop bundle, where Omni is on by default.
declare const OMNI_ENABLED: boolean | undefined

const omniWarned = new Set<string>()

/**
 * ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER has three states, so it has its own parser rather than truthy(), and
 * ORCHESTRA_EXPERIMENTAL does not affect it. Unset is on (omni, delegating unsupported options to legacy), "0"
 * or empty selects legacy rollback, "1" is on, "strict" is omni with no delegation. Invalid values fail closed
 * to legacy with one warning. Builds without a native target stay on legacy.
 */
export function omniSpawner(value: string | undefined): OmniSpawner {
  if (value === "" || value === "0") return "off"
  if (typeof OMNI_ENABLED !== "undefined" && !OMNI_ENABLED) {
    if (value !== undefined && !omniWarned.has("")) {
      omniWarned.add("")
      console.warn("ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER is set, but this build has no hugr-fabric for its platform; omni stays off.")
    }
    return "off"
  }
  if (value === undefined || value === "1") return "on"
  if (value === "strict") return "strict"
  if (!omniWarned.has(value)) {
    omniWarned.add(value)
    console.warn(`ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=${JSON.stringify(value)} is not 0, 1 or strict; omni stays off.`)
  }
  return "off"
}

function enabledByExperimental(key: string) {
  return process.env[key] === undefined ? truthy("ORCHESTRA_EXPERIMENTAL") : truthy(key)
}

export type RivetDecisionContext = "off" | "shadow" | "facts"

/** Host-only opt-in. The legacy flag is an alias, not a second activation path.
 * If both are present, disagreement (including empty or invalid values) fails closed. */
export function rivetDecisionContext(value: string | undefined, legacy: string | undefined): RivetDecisionContext {
  if (value !== undefined && legacy !== undefined && value !== legacy) return "off"
  const mode = value ?? legacy
  return mode === "shadow" || mode === "facts" ? mode : "off"
}

const decisionContextMode = () => rivetDecisionContext(process.env.ORCHESTRA_RIVET_DECISION_CONTEXT, process.env.ORCHESTRA_FRONTIER)

export const Flag = {
  /** Explicit single task-attempt host consent; not a project setting or model-supplied input. */
  get ORCHESTRA_RIVET_ATLAS_CONTEXT(): string | undefined {
    return process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
  },
  // Independent of the global experimental toggle; read live on every access.
  get ORCHESTRA_RIVET_DECISION_CONTEXT(): RivetDecisionContext {
    return decisionContextMode()
  },
  // Historical host flag; same resolver and conflict behavior as the canonical getter.
  get ORCHESTRA_FRONTIER(): RivetDecisionContext {
    return decisionContextMode()
  },
  // Terminal epic (docs/specs/terminal). Both stay opt-in and read the environment on each use, so a test can flip them.
  // Agent terminal: the bash tool's foreground command runs in a visible PTY tab. Stays off until a real session with a
  // model has been checked end to end; the unit and tool-level tests already pass.
  get ORCHESTRA_AGENT_TERMINAL() {
    return truthy("ORCHESTRA_AGENT_TERMINAL")
  },
  // Shell integration (OSC 133 marks, OSC 7 cwd) for terminals started from the UI. Stays off because it replaces a
  // user's own bash DEBUG trap instead of chaining it.
  get ORCHESTRA_SHELL_INTEGRATION() {
    return truthy("ORCHESTRA_SHELL_INTEGRATION")
  },
  OTEL_EXPORTER_OTLP_ENDPOINT: process.env["OTEL_EXPORTER_OTLP_ENDPOINT"],
  OTEL_EXPORTER_OTLP_HEADERS: process.env["OTEL_EXPORTER_OTLP_HEADERS"],
  OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: process.env["OTEL_EXPORTER_OTLP_TRACES_ENDPOINT"],
  OTEL_EXPORTER_OTLP_TRACES_HEADERS: process.env["OTEL_EXPORTER_OTLP_TRACES_HEADERS"],

  ORCHESTRA_GIT_BASH_PATH: process.env["ORCHESTRA_GIT_BASH_PATH"],
  ORCHESTRA_DISABLE_AUTOUPDATE: truthy("ORCHESTRA_DISABLE_AUTOUPDATE"),
  ORCHESTRA_DISABLE_TERMINAL_TITLE: truthy("ORCHESTRA_DISABLE_TERMINAL_TITLE"),
  ORCHESTRA_SHOW_TTFD: truthy("ORCHESTRA_SHOW_TTFD"),
  ORCHESTRA_DISABLE_MODELS_FETCH: truthy("ORCHESTRA_DISABLE_MODELS_FETCH"),
  ORCHESTRA_DISABLE_MOUSE: truthy("ORCHESTRA_DISABLE_MOUSE"),
  ORCHESTRA_DISABLE_FFF: fff === undefined ? process.platform === "win32" : truthy("ORCHESTRA_DISABLE_FFF"),

  // Experimental
  ORCHESTRA_EXPERIMENTAL_FILEWATCHER: Config.boolean("ORCHESTRA_EXPERIMENTAL_FILEWATCHER").pipe(
    Config.withDefault(false),
  ),
  ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: Config.boolean("ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER").pipe(
    Config.withDefault(false),
  ),
  ORCHESTRA_EXPERIMENTAL_DISABLE_COPY_ON_SELECT:
    copy === undefined ? process.platform === "win32" : truthy("ORCHESTRA_EXPERIMENTAL_DISABLE_COPY_ON_SELECT"),
  ORCHESTRA_MODELS_URL: process.env["ORCHESTRA_MODELS_URL"],
  ORCHESTRA_MODELS_PATH: process.env["ORCHESTRA_MODELS_PATH"],
  ORCHESTRA_DB: process.env["ORCHESTRA_DB"],
  ORCHESTRA_ACTIVITY_EXTERNAL_CACHES: process.env["ORCHESTRA_ACTIVITY_EXTERNAL_CACHES"],
  get ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES() {
    return process.env["ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES"]
  },

  // Evaluated at access time (not module load) because tests, the CLI, and
  // external tooling set these env vars at runtime.
  // Stops automatic compaction before a turn, whatever config.compaction.auto says.
  get ORCHESTRA_DISABLE_AUTOCOMPACT() {
    return truthy("ORCHESTRA_DISABLE_AUTOCOMPACT")
  },
  get ORCHESTRA_DISABLE_PROJECT_CONFIG() {
    return truthy("ORCHESTRA_DISABLE_PROJECT_CONFIG")
  },
  get ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER() {
    return omniSpawner(process.env["ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER"])
  },
  get ORCHESTRA_EXPERIMENTAL_OXFMT() {
    return enabledByExperimental("ORCHESTRA_EXPERIMENTAL_OXFMT")
  },
  get ORCHESTRA_ATLAS_GENESIS_CONFIG() {
    return process.env["ORCHESTRA_ATLAS_GENESIS_CONFIG"]
  },
  get ORCHESTRA_CONFIG_DIR() {
    return process.env["ORCHESTRA_CONFIG_DIR"]
  },
  // Dev and branch builds read integration credentials from the release
  // database (<data>/orchestra.db) read-only when their own database has none
  // for an integration. "0"/"false" disables it; "1"/"true" forces it on even
  // with ORCHESTRA_DB=":memory:". Unset means on, except for ":memory:".
  get ORCHESTRA_INHERIT_CREDENTIALS() {
    if (process.env["ORCHESTRA_INHERIT_CREDENTIALS"] === undefined) return undefined
    return truthy("ORCHESTRA_INHERIT_CREDENTIALS")
  },
  // A key file for the stored-credential cipher, used instead of the OS keychain. Tests point it at a temp file so
  // they never touch the real keychain.
  get ORCHESTRA_CREDENTIAL_KEY_FILE() {
    return process.env["ORCHESTRA_CREDENTIAL_KEY_FILE"]
  },
  get ORCHESTRA_CLIENT() {
    return process.env["ORCHESTRA_CLIENT"] ?? "cli"
  },
}
