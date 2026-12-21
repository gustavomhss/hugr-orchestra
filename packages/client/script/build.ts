import { NodeFileSystem } from "@effect/platform-node"
import { compile, emitEffectImported, emitPromise, write } from "@orchestra/httpapi-codegen"
import { ClientApi, endpointNames, groupNames, omitEndpoints } from "../src/contract"
import { Effect } from "effect"
import { fileURLToPath } from "url"

const contract = compile(ClientApi, { groupNames, endpointNames, omitEndpoints })
const splitGroups = new Set([
  "atlas",
  "models",
  "research",
  "schedules",
  "actionsBindings",
  "actionsOperations",
  "actionsWorkflows",
  "actionsRuns",
  "actionsJobs",
  "actionsPipelines",
  "actionsResources",
  "actionsTransfers",
  "actionsSource",
  "activity",
])

await Effect.runPromise(
  Effect.all(
    [
      write(
        emitPromise(contract, {
          splitGroups,
          outputTypes: {
            "atlas.workspaceImpact": {
              name: "AtlasWorkspaceImpactEncoded",
              import: 'import type { AtlasWorkspaceImpactEncoded } from "../wire"',
            },
            "sessions.events": {
              name: "SessionEventEncoded",
              import: 'import type { SessionEventEncoded } from "../wire"',
            },
            "events.subscribe": {
              name: "OrchestraEventEncoded",
              import: 'import type { OrchestraEventEncoded } from "@orchestra/protocol/groups/event"',
            },
          },
        }),
        fileURLToPath(new URL("../src/generated", import.meta.url)),
      ),
      write(
        emitEffectImported(contract, { module: "../contract", api: "ClientApi" }, { splitGroups }),
        fileURLToPath(new URL("../src/generated-effect", import.meta.url)),
      ),
    ],
    { concurrency: 2, discard: true },
  ).pipe(Effect.provide(NodeFileSystem.layer)),
)
