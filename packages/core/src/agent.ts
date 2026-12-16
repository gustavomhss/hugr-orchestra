export * as AgentV2 from "./agent"

import { makeLocationNode } from "./effect/app-node"
import { Array, Context, Effect, Layer, Types } from "effect"
import { Agent } from "@orchestra/schema/agent"
import type { Permission } from "@orchestra/schema/permission"
import { State } from "./state"

export const ID = Agent.ID
export type ID = typeof ID.Type
export const defaultID = ID.make("maestro")

export const Color = Agent.Color

export const Info = Agent.Info
export type Info = Agent.Info

// Location-only metadata attached by the roster, never decoded from configuration.
export type SeatInstructions = { readonly original: string; readonly working?: string }

export interface Selection {
  readonly instructions?: SeatInstructions
  readonly id: ID
  readonly info: Info | undefined
}

type Data = {
  agents: Map<ID, Types.DeepMutable<Info>>
  instructions: Map<ID, SeatInstructions>
  default?: ID
}

export type Draft = {
  list: () => readonly Info[]
  get: (id: ID) => Info | undefined
  default: (id: ID | undefined) => void
  update: (id: ID, fn: (agent: Types.DeepMutable<Info>) => void) => void
  seatInstructions: (id: ID, value: SeatInstructions) => void
  remove: (id: ID) => void
}

export interface Interface extends State.Transformable<Draft> {
  readonly get: (id: ID) => Effect.Effect<Info | undefined>
  readonly default: () => Effect.Effect<Info | undefined>
  readonly resolve: (id?: ID | string) => Effect.Effect<Info | undefined>
  readonly select: (id?: ID | string) => Effect.Effect<Selection>
  readonly all: () => Effect.Effect<Info[]>
  readonly withPermissions: <A, E, R>(id: ID, use: (rules: Permission.Ruleset) => Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/Agent") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const state = State.create<Data, Draft>({
      initial: () => ({ agents: new Map(), instructions: new Map() }),
      draft: (draft) => ({
        list: () => Array.fromIterable(draft.agents.values()) as Info[],
        get: (id) => draft.agents.get(id),
        default: (id) => {
          draft.default = id
        },
        update: (id, fn) => {
          const current = draft.agents.get(id) ?? (Info.empty(id) as Types.DeepMutable<Info>)
          if (!draft.agents.has(id)) draft.agents.set(id, current)
          fn(current)
          current.id = id
        },
        seatInstructions: (id, value) => { draft.instructions.set(id, value) },
        remove: (id) => {
          draft.instructions.delete(id)
          draft.agents.delete(id)
        },
      }),
    })
    const selection = (id: ID, info: Info | undefined): Selection => {
      const instructions = state.get().instructions.get(id)
      if (instructions && info?.native && info.system === instructions.original) return { id, info, instructions }
      return { id, info }
    }
    const selectable = (agent: Info | undefined) =>
      agent && agent.mode !== "subagent" && !agent.hidden ? agent : undefined
    // Maestro is the default unless configuration names another selectable agent. No other agent becomes the
    // default implicitly, so without Maestro an omitted-agent Session resolves to no agent.
    const selectedDefault = () => {
      const data = state.get()
      const configured = data.default ? selectable(data.agents.get(data.default)) : undefined
      return configured ?? selectable(data.agents.get(defaultID))
    }

    return Service.of({
      transform: state.transform,
      reload: state.reload,
      withPermissions: (id, use) => state.withRead((data) => use(
        data.agents.get(id)?.permissions ?? [{ action: "*", resource: "*", effect: "deny" }],
      )),
      get: Effect.fn("AgentV2.get")(function* (id) {
        return state.get().agents.get(id)
      }),
      default: Effect.fn("AgentV2.default")(function* () {
        return selectedDefault()
      }),
      resolve: Effect.fn("AgentV2.resolve")(function* (id) {
        if (id !== undefined) return state.get().agents.get(ID.make(id))
        return selectedDefault()
      }),
      select: Effect.fn("AgentV2.select")(function* (id) {
        if (id !== undefined) {
          const selected = ID.make(id)
          return selection(selected, state.get().agents.get(selected))
        }
        const info = selectedDefault()
        return selection(info?.id ?? defaultID, info)
      }),
      all: Effect.fn("AgentV2.all")(function* () {
        return Array.fromIterable(state.get().agents.values())
      }),
    })
  }),
)

export const locationLayer = layer

export const node = makeLocationNode({ service: Service, layer, deps: [] })
