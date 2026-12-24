export * as Config from "./config"
export { ConfigAgentFile } from "./config/agent-file"

import { makeLocationNode } from "./effect/app-node"
import path from "path"
import { createHash } from "node:crypto"
import { type ParseError, applyEdits, modify, parse, printParseErrorCode, visit } from "jsonc-parser"
import { Context, Effect, Layer, Option, Schema } from "effect"
import { Agent } from "@orchestra/schema/agent"
import { Permission } from "@orchestra/schema/permission"
import { FSUtil } from "./fs-util"
import { Global } from "./global"
import { InstallationVersion } from "./installation/version"
import { Location } from "./location"
import { PackagedSkills } from "./packaged-skills"
import { Policy } from "./policy"
import { AbsolutePath } from "./schema"
import { ConfigAgent } from "./config/agent"
import { ConfigAttachments } from "./config/attachments"
import { ConfigCompaction } from "./config/compaction"
import { ConfigContinuity } from "./config/continuity"
import { ConfigCommand } from "./config/command"
import { ConfigExperimental } from "./config/experimental"
import { ConfigFormatter } from "./config/formatter"
import { ConfigLSP } from "./config/lsp"
import { ConfigMaestro } from "@orchestra/schema/config-maestro"
import { ConfigMCP } from "@orchestra/schema/config-mcp"
import { ConfigPlugin } from "./config/plugin"
import { ConfigProvider } from "./config/provider"
import { ConfigReference } from "./config/reference"
import { ConfigRelay } from "./config/relay"
import { ConfigResearch } from "./config/research"
import { ConfigToolOutput } from "./config/tool-output"
import { ConfigWatcher } from "./config/watcher"
import { ConfigUpgradeSource } from "./config/upgrade/source"
import { ConfigUpgrade } from "./config/upgrade/upgrade"

export class Info extends Schema.Class<Info>("Config.Info")({
  $schema: Schema.optional(Schema.String).annotate({
    description: "JSON schema reference for configuration validation",
  }),
  shell: Schema.String.pipe(Schema.optional).annotate({
    description: "Default shell to use for terminal and shell tool execution",
  }),
  model: Schema.String.pipe(Schema.optional).annotate({
    description: "Default model to use when no session or agent model is selected",
  }),
  default_agent: Schema.String.pipe(Schema.optional).annotate({
    description: "Default primary agent to use when no session agent is selected",
  }),
  permissions: Permission.Ruleset.pipe(Schema.optional).annotate({
    description: "Ordered tool permission rules applied to agent tool use",
  }),
  agents: Schema.Record(Schema.String, ConfigAgent.Info).pipe(Schema.optional).annotate({
    description: "Named built-in agent overrides and custom agent definitions",
  }),
  snapshots: Schema.Boolean.pipe(Schema.optional).annotate({
    description: "Enable snapshots used for undo and revert behavior",
  }),
  watcher: ConfigWatcher.Info.pipe(Schema.optional).annotate({
    description: "Filesystem watcher configuration",
  }),
  formatter: ConfigFormatter.Info.pipe(Schema.optional).annotate({
    description: "Enable built-in formatters or configure formatter overrides",
  }),
  lsp: ConfigLSP.Info.pipe(Schema.optional).annotate({
    description: "Enable built-in language servers or configure server overrides",
  }),
  attachments: ConfigAttachments.Info.pipe(Schema.optional).annotate({
    description: "Attachment processing configuration",
  }),
  tool_output: ConfigToolOutput.Info.pipe(Schema.optional).annotate({
    description: "Tool output truncation thresholds",
  }),
  mcp: ConfigMCP.Info.pipe(Schema.optional).annotate({
    description: "MCP server configuration",
  }),
  trusted_projects: Schema.String.pipe(Schema.Array, Schema.optional).annotate({
    description:
      "Absolute paths of projects (or folders holding projects) whose own config may start local MCP servers. Honored only in the user's global config.",
  }),
  compaction: ConfigCompaction.Info.pipe(Schema.optional).annotate({
    description: "Conversation compaction behavior",
  }),
  rivet: ConfigContinuity.Info.pipe(Schema.optional).annotate({
    description: "Rivet context lifecycle: tool-output masking and background summaries",
  }),
  continuity: ConfigContinuity.Info.pipe(Schema.optional).annotate({
    description: "Legacy alias for rivet context lifecycle settings",
  }),
  skills: Schema.String.pipe(Schema.Array, Schema.optional).annotate({
    description: "Additional paths or URLs to discover skills from",
  }),
  commands: Schema.Record(Schema.String, ConfigCommand.Info).pipe(Schema.optional).annotate({
    description: "Named slash command definitions",
  }),
  instructions: Schema.String.pipe(Schema.Array, Schema.optional).annotate({
    description:
      "Additional local instruction files, relative to the config file that lists them. URLs are not supported. A project config may only name files inside the project.",
  }),
  references: ConfigReference.Info.pipe(Schema.optional).annotate({
    description: "Named local directories or Git repositories available as external context",
  }),
  plugins: ConfigPlugin.Plugins.pipe(Schema.optional).annotate({
    description: "Ordered external plugin packages to load",
  }),
  experimental: ConfigExperimental.Experimental.pipe(Schema.optional),
  relay: ConfigRelay.Info.pipe(Schema.optional).annotate({ description: "Relay workflow and hook engine settings" }),
  research: ConfigResearch.Info.pipe(Schema.optional).annotate({
    description:
      "Resource caps of the discovery seat's research toolkit. A configured value can only lower its built-in cap.",
  }),
  maestro: ConfigMaestro.Info.pipe(Schema.optional).annotate({
    description: "Project-bound static Atlas/Own context for governed Maestro work",
  }),
  providers: Schema.Record(Schema.String, ConfigProvider.Info).pipe(Schema.optional),
}) {}

export class Document extends Schema.Class<Document>("Config.Document")({
  type: Schema.Literal("document"),
  path: Schema.String.pipe(Schema.optional),
  info: Info,
}) {}

export class Directory extends Schema.Class<Directory>("Config.Directory")({
  type: Schema.Literal("directory"),
  path: AbsolutePath,
}) {}

export type Entry = Document | Directory

export function latest<K extends keyof Info>(entries: readonly Entry[], key: K): Info[K] | undefined {
  return entries
    .filter((entry): entry is Document => entry.type === "document")
    .findLast((entry) => entry.info[key] !== undefined)?.info[key]
}

/** The MCP timeouts, each taken from the latest document that sets it, so a document that only lists servers does not hide them. */
export function mcpTimeout(entries: readonly Entry[]) {
  const timeouts = entries.flatMap((entry) =>
    entry.type === "document" && entry.info.mcp?.timeout ? [entry.info.mcp.timeout] : [],
  )
  if (timeouts.length === 0) return undefined
  return timeouts.reduce((merged, timeout) => ({
    ...merged,
    ...Object.fromEntries(Object.entries(timeout).filter(([, value]) => value !== undefined)),
  }))
}

/** A config file that exists but cannot be parsed or does not match the schema. Never skipped: the user would silently run on defaults. */
export class InvalidError extends Schema.TaggedErrorClass<InvalidError>()("Config.InvalidError", {
  path: Schema.String,
  message: Schema.String,
}) {}

export interface Interface {
  /** Returns location config documents and supplemental directories from lowest to highest priority. */
  readonly entries: () => Effect.Effect<Entry[]>
  /** Returns packaged roots already admitted during required location initialization. */
  readonly packagedSkills?: () => Effect.Effect<readonly string[]>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/Config") {}

const readConfigText = Effect.fnUntraced(function* (filepath: string) {
  const fs = yield* FSUtil.Service
  return yield* fs.readFileStringSafe(filepath)
    .pipe(Effect.mapError(() => new InvalidError({ path: filepath, message: `Could not read ${filepath}` })))
})

export const readDocument = Effect.fn("Config.readDocument")(function* (filepath: string) {
  return yield* decodeDocument(filepath, yield* readConfigText(filepath))
})

const decodeDocument = Effect.fnUntraced(function* (filepath: string, text: string | undefined) {
  if (!text) return
  const decodeOptions = { errors: "all", onExcessProperty: "ignore", propertyOrder: "original" } as const
  const strictOptions = { ...decodeOptions, onExcessProperty: "error" } as const
  const decodeInfo = Schema.decodeUnknownEffect(Info, decodeOptions)
  const decodeOldInfo = Schema.decodeUnknownEffect(ConfigUpgradeSource.Info, decodeOptions)
  const decodeOldInfoStrict = Schema.decodeUnknownEffect(ConfigUpgradeSource.Info, strictOptions)

  const errors: ParseError[] = []
  const input: unknown = parse(text, errors, { allowTrailingComma: true })
  if (errors.length)
    return yield* new InvalidError({
      path: filepath,
      message: `${filepath}: ${errors.map((error) => `${printParseErrorCode(error.error)} at offset ${error.offset}`).join(", ")}`,
    })

  const objects: Set<string>[] = []
  const duplicates: number[] = []
  visit(text, {
    onObjectBegin: () => { objects.push(new Set()) },
    onObjectProperty: (key, offset) => {
      const keys = objects[objects.length - 1]!
      if (keys.has(key)) duplicates.push(offset)
      keys.add(key)
    },
    onObjectEnd: () => { objects.pop() },
  }, { allowTrailingComma: true })
  if (duplicates.length) return yield* new InvalidError({
    path: filepath, message: `${filepath}: duplicate configuration properties at offsets ${duplicates.join(", ")}`,
  })

  // Retired sharing settings are not effective access controls. Preserve compatibility without logging values.
  const retired = ["share", "enterprise"].filter((key) =>
    typeof input === "object" && input !== null && Object.hasOwn(input, key))
  if (retired.length) yield* Effect.logWarning("Retired configuration properties have no effect", { path: filepath, properties: retired })
  const currentInput = retired.length && typeof input === "object" && input !== null
    ? Object.fromEntries(Object.entries(input).filter(([key]) => !retired.includes(key)))
    : input
  const legacy = ConfigUpgrade.needsUpgrade(input)
  const legacyInput = legacy && typeof currentInput === "object" && currentInput !== null && "permissions" in currentInput
    ? Object.fromEntries(Object.entries(currentInput).filter(([key]) => key !== "permissions"))
    : currentInput
  const info = yield* (
    legacy
      ? decodeOldInfo(legacyInput).pipe(
          Effect.flatMap((oldInfo) =>
            decodeOldInfoStrict(legacyInput).pipe(
              Effect.map(() => ConfigUpgrade.migrate(oldInfo)),
              Effect.mapError(() => new InvalidError({
                path: filepath,
                message: `${filepath}: unrecognized legacy configuration property; validate against the legacy configuration schema`,
              })),
            ),
          ),
          // Settings write current `permissions` into a file that may still hold old keys; the old-format decode drops them.
          Effect.flatMap((info) => Effect.gen(function* () {
            const current = typeof input === "object" && input !== null && "permissions" in input
              ? yield* Schema.decodeUnknownEffect(Permission.Ruleset, strictOptions)(input.permissions) : []
            const rules = [...(info.permissions ?? []), ...current]
            return yield* decodeInfo({ ...info, permissions: rules.length ? rules : undefined })
          })),
        )
      : decodeInfo(currentInput)
  ).pipe(Effect.mapError((error) => error instanceof InvalidError
    ? error
    : new InvalidError({ path: filepath, message: `${filepath}: ${error.message}` })))
  if (!legacy && Option.isNone(yield* Schema.decodeUnknownEffect(Info, strictOptions)(currentInput).pipe(Effect.option)))
    return yield* new InvalidError({
      path: filepath, message: `${filepath}: unrecognized configuration property; validate against the current configuration schema`,
    })
  const remote = info.instructions?.find((entry) => /^[a-z][a-z0-9+.-]*:\/\//i.test(entry))
  if (remote !== undefined)
    return yield* new InvalidError({
      path: filepath,
      message: `${filepath}: instructions must be local file paths; remote URLs are not supported (${remote})`,
    })
  return new Document({ type: "document", path: filepath, info })
})

const makeLayer = (protectedDirectories: ReadonlySet<string> = new Set()) => Layer.effect(
  Service,
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const global = yield* Global.Service
    // Required admission must fail before recoverable plugin boot can swallow packaging defects.
    const packagedSkills = yield* Effect.promise(() =>
      PackagedSkills.materialize({ cache: global.cache, version: InstallationVersion }),
    )
    const location = yield* Location.Service
    const policy = yield* Policy.Service
    const names = ["orchestra.json", "orchestra.jsonc"]
    const loadFile = (filepath: string) => readDocument(filepath).pipe(Effect.provideService(FSUtil.Service, fs))

    const globalDirectory = AbsolutePath.make(global.config)
    const loadDirectory = Effect.fnUntraced(function* (directory: AbsolutePath) {
      const documents = yield* Effect.forEach(names, (name) => {
        const file = path.join(directory, name)
        return readConfigText(file).pipe(Effect.provideService(FSUtil.Service, fs), Effect.map((text) => ({ file, text })))
      })
      // Cache the digest of the exact bytes to be decoded, never file metadata.
      const signature = directory === globalDirectory
        ? createHash("sha256").update(JSON.stringify(documents)).digest("hex")
        : undefined
      const cached = signature === undefined ? undefined : directoryCache.get(directory)
      if (cached && cached.signature === signature) return cached.value
      const configs = [
        ...(yield* Effect.forEach(documents, (document) => decodeDocument(document.file, document.text))).filter(
          (config): config is Document => config !== undefined,
        ),
        new Directory({ type: "directory", path: directory }),
      ]
      if (signature !== undefined) directoryCache.set(directory, { signature, value: configs })
      return configs
    })

    const locationIsGlobal = path.resolve(location.directory) === path.resolve(global.config)
    // Read configuration once when this location opens. Later calls reuse these
    // values until the location is reopened.
    // An authenticated custody registration permits native artifacts, not traversal of protected project config.
    const protectedLocation = protectedDirectories.has(location.directory)
    const discovered = locationIsGlobal || protectedLocation
      ? []
      : yield* fs
          .up({
            targets: [".orchestra", ...names.toReversed()],
            start: location.directory,
            stop: location.project.directory,
          })
          .pipe(Effect.orDie)
    const directories = [
      globalDirectory,
      ...discovered
        .filter((item) => path.basename(item) === ".orchestra")
        .toReversed()
        .map((directory) => AbsolutePath.make(directory)),
    ]
    // A config closer to the opened directory should win over one higher up.
    // Search starts nearby, so reverse the results before applying them.
    const directPaths = discovered.filter((item) => path.basename(item) !== ".orchestra").toReversed()
    const direct = yield* Effect.forEach(directPaths, loadFile).pipe(
      Effect.orDie,
      Effect.map((configs) => configs.filter((config): config is Document => config !== undefined)),
    )
    const supplementary = yield* Effect.forEach(directories, loadDirectory).pipe(Effect.orDie)
    // Apply general settings first and more specific settings last:
    // global config, project files, then `.orchestra` files.
    const configs = [...(supplementary[0] ?? []), ...direct, ...supplementary.slice(1).flat()]
    // Rules use the opposite order so a user-global rule can override a
    // repository rule. Statement order inside each file stays unchanged.
    const loadPolicies = (configs: ReadonlyArray<Document | Directory>) =>
      policy.load(
        configs
          .filter((config): config is Document => config.type === "document")
          .toReversed()
          .flatMap((config) => config.info.experimental?.policies ?? []),
      )
    yield* loadPolicies(configs)

    return Service.of({
      packagedSkills: () => Effect.succeed(packagedSkills),
      entries: Effect.fn("Config.entries")(function* () {
        // Global documents are read again so a settings write (`updateGlobal`) reaches the next agent or catalog
        // reload without reopening the location; project documents keep the snapshot taken at open.
        // Policies reload with them, so a disabled provider leaves the catalog on its next reload.
        const globals = yield* loadDirectory(globalDirectory).pipe(Effect.orDie)
        const configs = [...globals, ...direct, ...supplementary.slice(1).flat()]
        yield* loadPolicies(configs)
        return configs
      }),
    })
  }),
)

/** The settings the app writes into the user's global config document. */
export interface GlobalPatch {
  readonly model?: string
  /** The shell `!` commands, the bash tool and terminals use. */
  readonly shell?: string
  readonly agents?: Readonly<Record<string, { readonly engine?: Agent.EngineID }>>
  /** The whole list of disabled providers, kept as exact `provider.use` deny policies. Replaces the previous list. */
  readonly disabledProviders?: ReadonlyArray<string>
  /** Custom providers by ID, each replacing any previous definition of that ID. */
  readonly providers?: Readonly<Record<string, unknown>>
  /** The whole ordered list of tool permission rules. Replaces the previous list. */
  readonly permissions?: Permission.Ruleset
  /** The whole list of approved project paths. Replaces the previous list. */
  readonly trustedProjects?: ReadonlyArray<string>
}

/**
 * Merges settings into the global config document, editing the highest-priority existing file in place so
 * comments and unrelated keys survive. Readers see the change on their next `entries()` call.
 */
export const updateGlobal = Effect.fn("Config.updateGlobal")(function* (patch: GlobalPatch) {
  const fs = yield* FSUtil.Service
  const target = yield* globalDocument()
  const leaves = (value: unknown, at: string[]): [string[], unknown][] =>
    value !== null && typeof value === "object"
      ? Object.entries(value).flatMap(([key, item]) => leaves(item, [...at, key]))
      : value === undefined
        ? []
        : [[at, value]]
  const text = target.text?.trim() ? target.text : "{}"
  const next = [
    ...leaves({ model: patch.model, shell: patch.shell, agents: patch.agents }, []),
    ...(patch.disabledProviders === undefined ? [] : providerEdits(text, patch.disabledProviders)),
    ...Object.entries(patch.providers ?? {}).map(([id, value]): [string[], unknown] => [["providers", id], value]),
    // Written whole: `leaves` would edit array indices, and a shorter list must drop the old tail.
    ...(patch.permissions === undefined ? [] : [[["permissions"], [...patch.permissions]] as [string[], unknown]]),
    ...(patch.trustedProjects === undefined
      ? []
      : [[["trusted_projects"], [...patch.trustedProjects]] as [string[], unknown]]),
  ].reduce(
    (text, [at, value]) =>
      applyEdits(text, modify(text, at, value, { formattingOptions: { insertSpaces: true, tabSize: 2 } })),
    text,
  )
  yield* fs.makeDirectory(path.dirname(target.file), { recursive: true }).pipe(Effect.orDie)
  yield* fs.writeAtomic(target.file, next).pipe(Effect.orDie)
  globalCache.delete(path.dirname(target.file))
  directoryCache.delete(path.dirname(target.file))
})

/**
 * The settings `updateGlobal` writes, read back from the global config document. The decoded result is
 * cached per config directory and keyed by the selected file and a digest of the text being decoded;
 * metadata alone cannot identify an external edit. `updateGlobal` drops the entry. Callers get their own copy.
 */
export const readGlobal = Effect.fn("Config.readGlobal")(function* () {
  const directory = (yield* Global.Service).config
  const document = yield* globalDocument()
  const signature = createHash("sha256")
    .update(document.text ?? "{}")
    .digest("hex")
  const cached = globalCache.get(directory)
  if (cached?.file === document.file && cached.signature === signature) return structuredClone(cached.value)
  const value = readGlobalDocument(document.text ?? "{}")
  globalCache.set(directory, { file: document.file, signature, value })
  return structuredClone(value)
})

type GlobalSettings = ReturnType<typeof readGlobalDocument>
const globalCache = new Map<string, { file: string; signature: string; value: GlobalSettings }>()
const directoryCache = new Map<string, { signature: string; value: Array<Document | Directory> }>()

function readGlobalDocument(text: string) {
  const document = settings(text)
  return {
    ...(typeof document.model === "string" ? { model: document.model } : {}),
    ...(typeof document.shell === "string" ? { shell: document.shell } : {}),
    // The per-agent engines `updateGlobal` writes; the app reads them back to show the Maestro engine it saved.
    agents: Object.fromEntries(
      Object.entries(document.agents).flatMap(([id, agent]): [string, { engine: Agent.EngineID }][] => {
        const engine = agent !== null && typeof agent === "object" ? (agent as { engine?: unknown }).engine : undefined
        return Schema.is(Agent.EngineID)(engine) ? [[id, { engine }]] : []
      }),
    ) as Record<string, { engine: Agent.EngineID }>,
    disabledProviders: [
      ...new Set([
        ...document.policies.filter(providerDenial).map((item) => item.resource),
        ...document.disabled.filter((item): item is string => typeof item === "string"),
      ]),
    ],
    // In the document's order: a later matching rule wins, so reordering would change what the rules decide.
    permissions: document.permissions.flatMap((item) => Option.toArray(decodeRule(item))),
    trustedProjects: document.trustedProjects.filter((item): item is string => typeof item === "string"),
  }
}

const decodeRule = Schema.decodeUnknownOption(Permission.Rule)

const globalDocument = Effect.fnUntraced(function* () {
  const fs = yield* FSUtil.Service
  const global = yield* Global.Service
  // `orchestra.jsonc` loads after `orchestra.json`, so it wins when both exist.
  const files = yield* Effect.forEach(["orchestra.jsonc", "orchestra.json"], (name) => {
    const file = path.join(global.config, name)
    return fs.readFileStringSafe(file).pipe(Effect.map((text) => ({ file, text })))
  }).pipe(Effect.orDie)
  return (
    files.find((item) => item.text !== undefined) ?? {
      file: path.join(global.config, "orchestra.json"),
      text: undefined,
    }
  )
})

// Disabled providers own the exact `provider.use` denials; other statements, such as an allowlist's `*` denial, stay.
// A legacy `disabled_providers` list is rewritten too, since the config upgrade appends it after every policy.
function providerEdits(text: string, disabled: ReadonlyArray<string>): [string[], unknown][] {
  const document = settings(text)
  return [
    [
      ["experimental", "policies"],
      [
        ...document.policies.filter((item) => !providerDenial(item)),
        ...disabled.map((id) => ({ action: "provider.use", effect: "deny", resource: id })),
      ],
    ],
    ...(document.hasDisabled ? [[["disabled_providers"], [...disabled]] as [string[], unknown]] : []),
  ]
}

function settings(text: string) {
  const document: unknown = parse(text)
  const record = (value: unknown): Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  const root = record(document)
  const policies = record(root.experimental).policies
  return {
    model: root.model,
    shell: root.shell,
    agents: record(root.agents),
    policies: Array.isArray(policies) ? policies.map(record) : [],
    disabled: Array.isArray(root.disabled_providers) ? root.disabled_providers : [],
    hasDisabled: "disabled_providers" in root,
    permissions: Array.isArray(root.permissions) ? root.permissions : [],
    trustedProjects: Array.isArray(root.trusted_projects) ? root.trusted_projects : [],
  }
}

function providerDenial(
  item: Record<string, unknown>,
): item is { action: "provider.use"; effect: "deny"; resource: string } {
  return (
    item.action === "provider.use" &&
    item.effect === "deny" &&
    typeof item.resource === "string" &&
    item.resource !== "*"
  )
}

const layer = makeLayer()
export const locationLayer = layer.pipe(Layer.provideMerge(Policy.locationLayer))

/** Only a trusted host may supply directories authenticated by its private custody broker. */
export const makeNode = (protectedDirectories: ReadonlySet<string> = new Set()) => makeLocationNode({
  service: Service,
  layer: makeLayer(protectedDirectories),
  deps: [FSUtil.node, Global.node, Location.node, Policy.node],
})
export const node = makeNode()
