export * as MaestroHookDraftTools from "./hook-draft"

import { Effect, Schema } from "effect"
import type { Location } from "@orchestra/core/location"
import type { PermissionV2 } from "@orchestra/core/permission"
import type { Relay } from "@orchestra/core/relay"
import { Tool } from "@orchestra/core/tool/tool"
import { ToolPermissionFailure } from "@orchestra/core/tool/permission-failure"
import { AuthoringGraph } from "@orchestra/relay/authoring/graph"
import { AuthoringHook } from "@orchestra/relay/authoring/hook"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { ProjectID } from "@orchestra/schema/project-id"
import { RelayAuthoring } from "@orchestra/schema/relay-authoring"
import { MaestroChainTools } from "./chain"
import { MaestroToolGate } from "./gate"

export const name = "archie_draft_hook"

/** Compile with Relay's own hook rules, then create a fresh, inactive editor document. No publication or execution. */
export function tools(input: {
  readonly services: MaestroChainTools.Services
  readonly gate: MaestroToolGate.Gate
  readonly relay: Relay.Interface
  readonly location: Location.Interface
  readonly permission: PermissionV2.Interface
}) {
  return {
    [name]: Tool.make({
      description:
        "Save a new unpublished Relay hook draft in this project for the owner to review in Hooks. Uses the native hook compiler; never publishes, installs or runs checks. Only the upstream seat may draft. Load `archie-hook` for the graph format and rule-authoring guidance.",
      input: Schema.Struct({
        document: Schema.String.annotate({
          description:
            "A native Relay hook editor graph as JSON: name, nodes and connections. No caller-supplied identity or publication metadata is retained.",
        }),
        description: Schema.optional(Schema.String).annotate({
          description: "The intended behavior, scope and reason for this proposed rule.",
        }),
      }),
      output: Schema.String,
      execute: (params, context) =>
        Effect.gen(function* () {
          yield* input.gate(context, "archie", "Drafting a hook requires the upstream seat")
          const session = yield* input.services.store.get(context.sessionID)
          if (!session) return yield* new Tool.Failure({ message: `Session ${context.sessionID} is not available` })
          if (session.projectID === ProjectID.global)
            return yield* new Tool.Failure({ message: "Hooks need a git repository; this folder is not one." })
          if (
            session.projectID !== input.location.project.id ||
            session.location.directory !== input.location.directory ||
            (session.location.workspaceID ?? null) !== (input.location.workspaceID ?? null)
          )
            return yield* MaestroToolGate.hold(
              "HOOK_DRAFT_PROJECT_MISMATCH",
              "The calling Session must belong to this Location.",
            )
          yield* input.permission
            .assert({
              action: name,
              resources: [`project:${session.projectID}`],
              sessionID: context.sessionID,
              agent: context.agent,
              source: { type: "tool", messageID: context.assistantMessageID, callID: context.toolCallID },
            })
            .pipe(
              Effect.mapError(
                (error) =>
                  ToolPermissionFailure.of(error) ?? new Tool.Failure({ message: "Hook drafting was not permitted" }),
              ),
            )
          const document = yield* AuthoringGraph.loads(params.document)
          const graph = yield* AuthoringGraph.validate(document)
          const compiled = yield* AuthoringHook.compile(graph)
          const connections = yield* Schema.decodeUnknownEffect(RelayAuthoring.Connections)(graph.connections ?? {})
          const draft = yield* Effect.scoped(
            Effect.gen(function* () {
              const store = yield* AuthoringStore.open(input.relay.paths.root, session.projectID)
              return yield* store.save({
                body: {
                  name: graph.name,
                  ...(params.description?.trim() ? { description: params.description.trim() } : {}),
                  nodes: compiled.nodes,
                  connections,
                  ...(graph.nodeGroups ? { nodeGroups: graph.nodeGroups } : {}),
                  meta: { relay: { schema: 1, kind: "hook", diagnostics: [] } },
                  isArchived: false,
                  active: false,
                  activeVersionId: null,
                },
              })
            }),
          ).pipe(
            Effect.catchDefect(() =>
              Effect.fail(MaestroToolGate.hold("HOOK_DRAFT_ACQUISITION", "The hook draft could not be stored.")),
            ),
          )
          return JSON.stringify({
            id: draft.id,
            name: draft.name,
            projectID: session.projectID,
            published: false,
            installed: false,
          })
        }).pipe(
          Effect.mapError((error) =>
            error instanceof Tool.Failure ? error : new Tool.Failure({ message: error.message }),
          ),
        ),
    }),
  }
}
