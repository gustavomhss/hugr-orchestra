export * as TaskGovernance from "./task-governance"

import type { ToolFailure } from "@orchestra/llm"
import type { Permission } from "@orchestra/schema/permission"
import type { PromptInput } from "@orchestra/schema/prompt-input"
import { Context, Effect, Layer, type Schema } from "effect"
import type { AgentV2 } from "../agent"
import { makeLocationNode } from "../effect/app-node"
import type { Location } from "../location"
import type { SessionMessage } from "../session/message"
import type { SessionSchema } from "../session/schema"
import type { FrontierContract } from "../session/frontier-contract"
import type { Tool } from "./tool"

/** Host-native producer identity, not a permission grant. Only actual
 * canonical constructor objects are marked; a same-name later replacement
 * has no witness unless the trusted host deliberately installs one. */
const frontierProducers = new WeakMap<Tool.AnyTool, string>()
export function frontierTools<T extends Readonly<Record<string, Tool.AnyTool>>>(tools: T): T {
  for (const name of ["maestro_record_admission", "maestro_record_plan_revision", "maestro_record_validation"]) {
    const tool = tools[name]
    if (tool) frontierProducers.set(tool, name)
  }
  return tools
}
export function isFrontierTool(name: string, tool: Tool.AnyTool): boolean {
  return frontierProducers.get(tool) === name
}

/** Extra Task input fields. They decode without services, so Task stays an ordinary tool. */
export type InputFields = { readonly [key: string]: Schema.Codec<unknown, unknown, never, never> }

/** What a governance decided for one Task call. Every field is optional; an empty admission is plain Task. */
export interface Admission {
  /** Child Session ID when the caller did not name one with `task_id`; it must be stable across exact retries. */
  readonly childID?: SessionSchema.ID
  /**
   * The child Session's own permission rules, in place of the inherited `TaskTool.inheritedPermissions` (which they
   * must start from, so a child never widens its parent's denies); applied only when they differ from the recorded ones.
   */
  readonly permissions?: Permission.Ruleset
  /** The prompt admitted to the child in place of the caller's `prompt` text. */
  readonly prompt?: PromptInput.Prompt
  /** Admit and wake the child, then return without waiting for its reply. */
  readonly background?: boolean
  /** Opaque value the governance hands itself from `admit` to `settle`. */
  readonly receipt?: unknown
}

export interface Settlement {
  readonly text: string
  readonly structured?: { readonly [key: string]: unknown }
  /** The child ended blocked on a question; read from its result, never from its text. */
  readonly blocked?: boolean
}

export interface RecordedSettlementInput {
  readonly executionSessionID: SessionSchema.ID
  readonly authoritySessionID: SessionSchema.ID
  readonly promptID: SessionMessage.ID
  readonly replyID: SessionMessage.ID
}

/**
 * Decides how Task delegates in one Location. Hooks run inside Task's own checks: they may refuse with a
 * `ToolFailure` or shape the delegation through an `Admission`, but they never replace target, model, depth,
 * placement, or approval checks, and they must not publish Session events of their own.
 */
export interface Interface {
  /** Fields added to Task's input schema, recorded with the call and decoded on every retry. */
  readonly input: InputFields
  /**
   * One line per native seat (id and routing) for callers who do not get Maestro's team list.
   * Absent means no roster.
   */
  readonly roster?: string
  /** Optional read-only closed record snapshot for Frontier; never grants or invokes a tool. */
  readonly frontier?: FrontierContract.FactProvider
  /** Runs once per Task execution after the target is known and before approval or child creation. */
  readonly admit: (input: {
    readonly parent: SessionSchema.Info
    readonly target: AgentV2.Info
    readonly input: { readonly [key: string]: unknown }
    readonly context: Tool.Context
    /** Where the child will work, already checked by Task; absent means this Location. */
    readonly location?: Location.Interface
  }) => Effect.Effect<Admission, ToolFailure>
  /** Runs before every provider turn of a Session, before any pending input is promoted; a failure stops the turn. */
  readonly beforeTurn: (session: SessionSchema.Info) => Effect.Effect<void, ToolFailure>
  /** Turns a foreground child's completed reply into the Task result. */
  readonly settle: (input: {
    readonly child: SessionSchema.Info
    readonly reply: SessionMessage.Assistant
    readonly admission: Admission
    readonly context: Tool.Context
  }) => Effect.Effect<Settlement, ToolFailure>
  /** Host-only settlement of an exact recorded child reply, not an agent-controlled Task call. */
  readonly settleRecorded?: (input: RecordedSettlementInput) => Effect.Effect<Settlement, ToolFailure>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/TaskGovernance") {}

/** Plain Task: no extra input, an empty admission, no turn gate, and the reply's text parts as the result. */
export const allowAll: Interface = {
  input: {},
  admit: () => Effect.succeed({}),
  beforeTurn: () => Effect.void,
  settle: (input) =>
    Effect.succeed({
      text: input.reply.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n"),
    }),
}

export const node = makeLocationNode({ service: Service, layer: Layer.succeed(Service, allowAll), deps: [] })
