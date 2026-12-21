export * as ConfigAgentPlugin from "./agent"

import { define } from "../../plugin/definition"
import path from "path"
import { Effect, Option, Schema } from "effect"
import { AgentV2 } from "../../agent"
import { Config } from "../../config"
import { Location } from "../../location"
import { AbsolutePath } from "../../schema"
import { ConfigTrust } from "../trust"
import { ConfigAgent } from "../agent"
import { ConfigMarkdown } from "../markdown"
import { FSUtil } from "../../fs-util"
import { ModelV2 } from "../../model"
import { ConfigUpgradeAgent } from "../upgrade/agent"
import { ConfigUpgrade } from "../upgrade/upgrade"
import { Global } from "../../global"
import { PermissionV2 } from "../../permission"
import type { LocationMutation } from "../../location-mutation"
import type { ReadTool } from "../../tool/read"
import type { EditTool } from "../../tool/edit"

const legacySources = [
  { pattern: "{agent,agents}/**/*.md", primary: false },
  { pattern: "{mode,modes}/*.md", primary: true },
] as const
const decodeAgent = Schema.decodeUnknownOption(ConfigAgent.Info)
const decodeLegacyAgent = Schema.decodeUnknownOption(ConfigUpgradeAgent.Info)
const decodeConfig = Schema.decodeUnknownOption(Config.Info)
type PathAction =
  | LocationMutation.ExternalDirectoryAuthorization["action"]
  | typeof ReadTool.name
  | typeof EditTool.name
const pathActions = ["external_directory", "read", "edit"] as const satisfies readonly PathAction[]
const agentKeys = new Set([
  "name",
  "model",
  "variant",
  "request",
  "system",
  "description",
  "engine",
  "mode",
  "hidden",
  "color",
  "avatar",
  "steps",
  "disabled",
  "permissions",
  "areas",
])

export const Plugin = define({
  id: "config-agent",
  effect: Effect.fn(function* () {
    const agents = yield* AgentV2.Service
    const config = yield* Config.Service
    const fs = yield* FSUtil.Service
    const global = yield* Global.Service
    const location = Option.getOrUndefined(yield* Effect.serviceOption(Location.Service))
    yield* agents.transform(
      Effect.fn(function* (draft) {
        const entries = yield* config.entries()
        // Config lists `.orchestra` folders once, when the location opens. One created later (by the agent
        // file API) is scanned here too, so reloading agents picks it up without reopening the location.
        const local = location && path.join(location.directory, ".orchestra")
        const late =
          local &&
          !entries.some((entry) => entry.type === "directory" && path.resolve(entry.path) === path.resolve(local))
            ? [new Config.Directory({ type: "directory", path: AbsolutePath.make(local) })]
            : []
        const documents = yield* Effect.forEach([...entries, ...late], (entry) => {
          if (entry.type === "document") return Effect.succeed([entry])
          return Effect.gen(function* () {
            const files = yield* discover(fs, entry.path)
            return yield* Effect.forEach(files, (file) =>
              fs.readFileStringSafe(file.filepath).pipe(
                Effect.map((content) => content && decode(file, content)),
                Effect.catch(() => Effect.succeed(undefined)),
              ),
            ).pipe(
              Effect.map((documents) =>
                documents.filter((document): document is Config.Document => document !== undefined),
              ),
            )
          })
        }).pipe(Effect.map((documents) => documents.flat()))
        const approved = new Set(
          location
            ? ConfigTrust.runnable(documents, global.config, location.directory)
            : documents.filter((document) => ConfigTrust.isUser(global.config, document)),
        )
        const permissions = expandPermissions(
          documents.filter((document) => approved.has(document)).flatMap((document) => document.info.permissions ?? []),
          global.home,
        )
        const configuredDefault = Config.latest(documents.filter((document) => approved.has(document)), "default_agent")
        if (configuredDefault !== undefined) draft.default(AgentV2.ID.make(configuredDefault))
        for (const current of draft.list()) {
          draft.update(current.id, (agent) => agent.permissions.push(...permissions))
        }

        for (const document of documents) {
          const trusted = approved.has(document)
          for (const [id, item] of Object.entries(document.info.agents ?? {})) {
            const agentID = AgentV2.ID.make(id)
            // Every session runs on Maestro, so no configuration source (a JSON document or an agent file) may disable
            // it or take it out of primary mode.
            const maestro = agentID === AgentV2.defaultID
            if (trusted && item.disabled && !maestro) {
              draft.remove(agentID)
              continue
            }

            const exists = draft.get(agentID) !== undefined
            draft.update(agentID, (agent) => {
              if (!exists) agent.permissions.push(...permissions)
              if (trusted && item.model !== undefined) {
                const model = ModelV2.parse(item.model)
                agent.model = { id: model.modelID, providerID: model.providerID, variant: agent.model?.variant }
              }
              if (trusted && item.variant !== undefined && agent.model !== undefined) {
                agent.model.variant = ModelV2.VariantID.make(item.variant)
              }
              if (trusted && item.request !== undefined) {
                Object.assign(agent.request.headers, item.request.headers ?? {})
                Object.assign(agent.request.body, item.request.body ?? {})
              }
              // Maestro's name is fixed: the app and other Sessions address the conductor by it.
              if (item.name !== undefined && !maestro) agent.name = item.name
              if (item.system !== undefined) agent.system = item.system
              if (item.description !== undefined) agent.description = item.description
              if (trusted && item.engine !== undefined) agent.engine = item.engine
              if (trusted && item.mode !== undefined && !maestro) agent.mode = item.mode
              if (trusted && item.hidden !== undefined) agent.hidden = item.hidden
              if (item.color !== undefined) agent.color = item.color
              if (item.avatar !== undefined) agent.avatar = item.avatar
              if (item.steps !== undefined) agent.steps = item.steps
              if (trusted && item.permissions !== undefined) {
                agent.permissions.push(...expandPermissions(item.permissions, global.home))
              }
            })
          }
        }
      }),
    )
  }),
})

function expandPermissions(rules: PermissionV2.Ruleset, home: string): PermissionV2.Ruleset {
  // Expand only resources tools resolve as filesystem paths. Bash resources are raw shell text:
  // rewriting `$HOME/private/**` would miss `$HOME/private/key`, and safe expansion needs shell-aware parsing.
  return rules.map((rule) =>
    isPathAction(rule.action) ? { ...rule, resource: expandHome(rule.resource, home) } : rule,
  )
}

function isPathAction(action: string): action is PathAction {
  return pathActions.some((item) => item === action)
}

function expandHome(resource: string, home: string) {
  if (resource.startsWith("~/")) return home + resource.slice(1)
  if (resource === "~") return home
  if (resource === "$HOME") return home
  if (resource.startsWith("$HOME/")) return home + resource.slice(5)
  if (resource.startsWith("$HOME\\")) return home + resource.slice(5)
  return resource
}

function discover(fs: FSUtil.Interface, directory: string) {
  return Effect.forEach(legacySources, (source) =>
    fs
      .glob(source.pattern, { cwd: directory, absolute: true, dot: true, symlink: true })
      .pipe(
        Effect.map((files) => files.toSorted().map((filepath) => ({ directory, filepath, primary: source.primary }))),
      ),
  ).pipe(
    Effect.map((files) => files.flat()),
    Effect.catch(() => Effect.succeed([])),
  )
}

function decode(file: { directory: string; filepath: string; primary: boolean }, content: string) {
  const markdown = ConfigMarkdown.parseOption(content)
  if (!markdown) return
  const name = path
    .relative(file.directory, file.filepath)
    .replaceAll("\\", "/")
    .replace(/^(agent|agents|mode|modes)\//, "")
    .replace(/\.md$/, "")
  // A file without a body overrides other fields only; it keeps the agent's built-in instructions.
  const body = markdown.content.trim()
  const legacy = Object.keys(markdown.data).some((key) => !agentKeys.has(key))
  const agent = Option.getOrUndefined(
    legacy
      ? Option.map(
          decodeLegacyAgent(
            { ...markdown.data, ...(body ? { prompt: body } : {}) },
            { errors: "all", propertyOrder: "original" },
          ),
          ConfigUpgrade.migrateAgent,
        )
      : decodeAgent({ ...markdown.data, ...(body ? { system: body } : {}) }, { errors: "all", propertyOrder: "original" }),
  )
  if (!agent) return
  const info = Option.getOrUndefined(
    decodeConfig({
      agents: { [name]: file.primary ? { ...agent, mode: "primary" } : agent },
    }),
  )
  if (!info) return
  return new Config.Document({ type: "document", path: file.filepath, info })
}
