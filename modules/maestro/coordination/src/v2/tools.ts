export * as MaestroToolsV2 from "./tools"

import { Context,Effect, Layer } from "effect"
import { HttpClient } from "effect/unstable/http"
import { AgentV2 } from "@orchestra/core/agent"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { makeLocationNode } from "@orchestra/core/effect/app-node"
import { LayerNodePlatform } from "@orchestra/core/effect/app-node-platform"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import { GitCli } from "@orchestra/core/git-cli"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { PermissionV2 } from "@orchestra/core/permission"
import { Relay } from "@orchestra/core/relay"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { AppProcess } from "@orchestra/core/process"
import { ResearchAllowance } from "@orchestra/core/research/allowance"
import { ResearchRecords } from "@orchestra/core/research/records"
import { ResearchSeatTools } from "@orchestra/core/research/seat-tools"
import { ReviewTools } from "@orchestra/core/review/tools"
import { ReviewCodeBinary } from "@orchestra/core/review/code-binary"
import { Ripgrep } from "@orchestra/core/ripgrep"
import { SessionStore } from "@orchestra/core/session"
import { SkillV2 } from "@orchestra/core/skill"
import { ApplicationTools } from "@orchestra/core/tool/application-tools"
import { ReadToolFileSystem } from "@orchestra/core/tool/read-filesystem"
import { MaestroArsenal } from "@orchestra/core/tool/maestro-arsenal"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tools } from "@orchestra/core/tool/tools"
import { Tool } from "@orchestra/core/tool/tool"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import type { ProjectID } from "@orchestra/schema/project-id"
import { ArsenalObservations } from "../arsenal-observations"
import { GovernanceBackgroundV2 } from "./governance/background"
import { GovernanceRecordsV2 } from "./governance/records"
import { WorkflowAdmissionV2 } from "./governance/workflow-admission"
import { MaestroSeats } from "./seats-service"
import { MaestroAdmissionTools } from "./tools/admission"
import { MaestroApprovalTools } from "./tools/approval"
import { MaestroAtlasMemoryTools } from "./tools/atlas-memory"
import { MaestroToolGate } from "./tools/gate"
import { MaestroPlanningTools } from "./tools/planning"
import { MaestroResearchTools } from "./tools/research"
import { MaestroResultTools } from "./tools/result"
import { MaestroReviewTools } from "./tools/review"
import { MaestroReviewCheckTools } from "./tools/review-checks"
import { MaestroReviewEvidenceTools } from "./tools/review-engagement-evidence"
import { MaestroWorkflowDraftTools } from "./tools/workflow-draft"
import { MaestroHookDraftTools } from "./tools/hook-draft"
import { MaestroModernizationTools } from "./tools/modernization"
import { MaestroSkillEvaluationTools } from "./tools/skill-evaluate"
import { MaestroWorkflowTools } from "./tools/workflows"
import { WorkflowArmV2 } from "./workflow/arm"
import { WorkflowRelayV2 } from "./workflow/relay"

/**
 * Maestro's native tools in every Location. Visibility stays with the rules `v2/seats.ts` gives every agent; each tool
 * also checks its caller itself. The Arsenal registers here only where the application has not bound it already: a
 * host that binds it as an application tool installs its runtime guard and governance observations there, and a
 * Location registration would shadow them. Without that host binding, governance audit, usage and status read the
 * actual host Session observations here, behind the same Session read permission the earlier runtime asks.
 */
export class ReviewRuntime extends Context.Service<ReviewRuntime,ReturnType<typeof MaestroReviewTools.runtime>>()("@orchestra/maestro/tools/ReviewRuntime"){}
const layer = Layer.effect(ReviewRuntime,
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const agents = yield* AgentV2.Service
    const seats = yield* MaestroSeats.Service
    const database = yield* Database.Service
    const global = yield* Global.Service
    const events = yield* EventV2.Service
    const store = yield* SessionStore.Service
    const applications = yield* ApplicationTools.Service
    const permission = yield* PermissionV2.Service
    const location = yield* Location.Service
    const observations = yield* ArsenalObservations.Service
    const gate = MaestroToolGate.make(agents, seats)
    const git = yield* GitCli.Service
    // The roster loads lazily (see `seats.ts`); where it cannot load no agent is the research seat.
    const roster = yield* Effect.tryPromise(() => import("../roster")).pipe(Effect.option)
    const canonical = (id: string): string => (roster._tag === "Some" ? roster.value.canonicalMemberId(id) : id)
    const services = {
      db: database.db,
      store,
      events,
      atlas: {
        config: yield* Config.Service,
        git,
        fs: yield* FSUtil.Service,
        skills: yield* SkillV2.Service,
      },
    }
    const relay = yield* Relay.Service
    // The Location's published workflows as a plan revision and the catalog read them.
    const publication = (placement: { readonly projectID: ProjectID }) =>
      WorkflowRelayV2.publication(relay, placement, { store, seats, atlas: services.atlas })
    const review=MaestroReviewTools.runtime({services,database,global,gate,permission,sessions:yield* GovernanceBackgroundV2.Sessions,execution:yield* MaestroReviewTools.Execution,processes:yield* AppProcess.Service})
    yield* tools
      .register({
        ...TaskGovernance.frontierTools(MaestroAdmissionTools.tools({ db: database.db, events, store, gate })),
        ...MaestroApprovalTools.tools({
          services,
          gate,
          // The earlier runtime's presentation of a workflow plan: its publication still materializes the approved bytes and its
          // upstream author still attributes it.
          verifyWorkflow: (session, planRevisionID) =>
            Effect.gen(function* () {
              const revision = yield* GovernanceRecordsV2.readWorkflowRevision(database.db, planRevisionID)
              const port = yield* publication(session)
              yield* RelayWorkflowBinding.revalidate(port, revision.workflowBinding)
              yield* WorkflowAdmissionV2.upstream(services, revision)
            }).pipe(
              Effect.catchTag("RelayWorkflow.Held", (held) =>
                Effect.fail(MaestroToolGate.hold(held.reason, held.detail ?? held.reason)),
              ),
            ),
        }),
        ...TaskGovernance.frontierTools(MaestroPlanningTools.tools({ services, gate, publication })),
        ...TaskGovernance.frontierTools(review.toolset),
        ...MaestroReviewCheckTools.tools({ gate, permission, processes: yield* AppProcess.Service }),
        ...MaestroReviewEvidenceTools.tools({ gate, permission, store, database, global, fs: services.atlas.fs }),
        ...MaestroResultTools.tools({ gate }),
        ...MaestroWorkflowTools.tools({ services, gate, publication }),
        ...MaestroWorkflowDraftTools.tools({ services, gate, relay, publication }),
        ...MaestroHookDraftTools.tools({ services, gate, relay, location, permission }),
        ...MaestroModernizationTools.tools({ services, gate, permission, location }),
        ...MaestroSkillEvaluationTools.tools({ gate, permission, store, database, location,
          execution: yield* MaestroReviewTools.Execution }),
        ...MaestroAtlasMemoryTools.tools({ agents, seats, permission, git, location }),
        ...MaestroResearchTools.tools({
          db: database.db,
          store,
          events,
          canonical,
          allowances: yield* ResearchAllowance.Service,
          location,
          records: yield* ResearchRecords.Service,
          permission,
          mutation: yield* LocationMutation.Service,
          reader: yield* ReadToolFileSystem.Service,
          database,
          gate,
          fs: services.atlas.fs,
          processes: yield* AppProcess.Service,
          ripgrep: yield* Ripgrep.RipgrepBinary.Service,
          reviewRipgrep: yield* ReviewCodeBinary.Service,
          git,
          config: services.atlas.config,
          http: yield* HttpClient.HttpClient,
        }),
        ...ReviewTools.tools({ gate, permission, processes: yield* AppProcess.Service }),
      })
      .pipe(Effect.orDie)
    yield* MaestroResearchTools.warm({
      config: services.atlas.config,
      processes: yield* AppProcess.Service,
      seat: seats.has(ResearchSeatTools.SEAT),
      worktree: location.project.directory,
    })
    if (applications.entries().has(MaestroArsenal.names.catalog)) return review
    yield* MaestroArsenal.registerScoped({
      ...WorkflowArmV2.hooks({
        database,
        observations,
        placement: { directory: location.directory, projectID: location.project.id },
        relay,
        permission,
      }),
      nativeMaestro: (agent) => Effect.succeed(agent === AgentV2.defaultID),
      nativeUpstream: (agent) => Effect.succeed(agent === "archie" && seats.has("archie")),
      observeGovernance: (context, operation) =>
        permission
          .assert({
            action: "read",
            resources: [`session:${context.sessionID}`],
            sessionID: context.sessionID,
            agent: context.agent,
            source: { type: "tool", messageID: context.assistantMessageID, callID: context.toolCallID },
          })
          .pipe(
            Effect.mapError((error) => new Tool.Failure({ message: "Arsenal governance was not permitted", error })),
            Effect.andThen(
              observations.read({
                sessionID: context.sessionID,
                operation,
                placement: { directory: location.directory, projectID: location.project.id },
              }),
            ),
          ),
    }).pipe(Effect.orDie)
    return review
  }),
)

export const node = makeLocationNode({
  service: ReviewRuntime,
  layer,
  deps: [
    ToolRegistry.node,
    ToolRegistry.toolsNode,
    AgentV2.node,
    MaestroSeats.node,
    Database.node,
    EventV2.node,
    Location.node,
    SessionStore.node,
    ApplicationTools.node,
    Global.node,
    FSUtil.node,
    LocationMutation.node,
    PermissionV2.node,
    Relay.node,
    ToolOutputStore.node,
    Config.node,
    GitCli.node,
    SkillV2.node,
    GovernanceBackgroundV2.sessionsNode,
    MaestroReviewTools.executionNode,
    ArsenalObservations.node,
    ResearchAllowance.node,
    ResearchRecords.node,
    ReadToolFileSystem.node,
    AppProcess.node,
    Ripgrep.RipgrepBinary.node,
    ReviewCodeBinary.node,
    LayerNodePlatform.httpClient,
  ],
})
