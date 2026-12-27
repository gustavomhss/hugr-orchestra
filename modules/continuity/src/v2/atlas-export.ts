export * as ContinuityAtlasExport from "./atlas-export"

import { AgentV2 } from "@orchestra/core/agent"
import { Config } from "@orchestra/core/config"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { Location } from "@orchestra/core/location"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { PermissionV2 } from "@orchestra/core/permission"
import { RivetAtlas } from "@orchestra/core/rivet-atlas"
import { SessionCompaction, SessionStore, SessionV2 } from "@orchestra/core/session"
import { Cause, Effect, Layer } from "effect"
import { ContinuityArchive } from "./archive"
import { ContinuityStrategy } from "./strategy"
import { ContinuityMaskingV2 } from "./masking"

/** Reuse the native source Location's actual current agent/config/permissions. No model-controlled port,
 * per-turn acquisition, or additional Atlas reads. The Board host owns the independent source/record proof. */
const layer = Layer.effect(RivetAtlas.Service, Effect.gen(function* () {
  const locations = yield* LocationServiceMap.Service
  const sessions = yield* SessionStore.Service
  const authorize = (request: RivetAtlas.AuthorizationRequest) => {
    const grant = request.grant
    return Effect.gen(function* () {
      if (process.platform === "win32" || !RivetAtlas.granted(grant) || !(yield* request.current)) return false
      const sessionID = SessionV2.ID.make(grant.sessionId)
      const session = yield* sessions.get(sessionID)
      if (!session || session.projectID !== grant.projectId || session.agent !== grant.member || session.parentID ||
          session.revert || session.location.directory !== request.location.directory ||
          session.location.workspaceID !== request.location.workspaceID || (yield* sessions.scope(sessionID))) return false
      const live = yield* Effect.gen(function* () {
        const location = yield* Location.Service
        if (location.project.id !== grant.projectId || location.directory !== request.location.directory ||
            location.workspaceID !== request.location.workspaceID) return false
        const config = yield* Config.Service
        if (!ContinuityStrategy.settings(yield* config.entries()).enabled || !(yield* SessionCompaction.Service).maskedResult)
          return false
        const agents = yield* AgentV2.Service
        const agentID = AgentV2.ID.make(grant.member)
        const agent = yield* agents.get(agentID)
        if (!agent || agent.id !== agentID || !agent.native || agent.hidden || (agent.engine && agent.engine !== "orchestra")) return false
        const configured = [...agent.permissions, ...(yield* sessions.permissions(sessionID))]
        if (PermissionV2.evaluate(ContinuityMaskingV2.RECALL, "*", configured).effect !== "allow") return false
        const permission = yield* PermissionV2.Service
        return (yield* permission.evaluate({ action: ContinuityMaskingV2.RECALL, resources: ["*"], save: [],
          sessionID, agent: agentID })) === "allow"
      }).pipe(Effect.provide(locations.get(request.location)))
      // The independent Board current check above precedes the final actual Location policy assessment.
      // Never await another Board operation after it; the last host flag check is synchronous.
      return live && RivetAtlas.granted(grant)
    }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(false)))
  }
  return RivetAtlas.Service.of({
    authorize,
    export: (request) => ContinuityArchive.exportTo({ ...request, current: authorize(request) }),
  })
}))

export const node = makeGlobalNode({ service: RivetAtlas.Service, layer, deps: [LocationServiceMap.node, SessionStore.node] })
