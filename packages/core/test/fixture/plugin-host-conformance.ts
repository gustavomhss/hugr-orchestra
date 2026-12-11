import { LLMClient, LLMEvent, type LLMClientShape, type LLMError } from "@orchestra/llm"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { ModelV2 } from "@orchestra/core/model"
import { PermissionV2 } from "@orchestra/core/permission"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionTable } from "@orchestra/core/session/sql"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { eq } from "drizzle-orm"
import { Effect, Layer, Schema, Stream } from "effect"
import { Harness } from "../session-runner-harness"

export const alpha = "fixture-alpha"
export const beta = "fixture-beta"
export const missing = "fixture-missing"
export const providerA = ProviderV2.ID.make("fixture-provider-a")
export const providerB = ProviderV2.ID.make("fixture-provider-b")
export const refA = ModelV2.Ref.make({ providerID: providerA, id: ModelV2.ID.make("a") })
export const refB = ModelV2.Ref.make({ providerID: providerB, id: ModelV2.ID.make("b") })
export const stateA = "fixtureAlpha"
export const stateB = "fixtureBeta"
export const seatA = AgentV2.ID.make("fixture-seat-a")
export const seatB = AgentV2.ID.make("fixture-seat-b")
export const childSeat = AgentV2.ID.make("fixture-child")

// The same canonical identifier type is used by production and fixture agents.
const engine = (id: NonNullable<AgentV2.Info["engine"]>) => id

export const response = (text: string) => Stream.make(
  LLMEvent.stepStart({ index: 0 }),
  LLMEvent.textStart({ id: "answer" }),
  LLMEvent.textDelta({ id: "answer", text }),
  LLMEvent.textEnd({ id: "answer" }),
  LLMEvent.stepFinish({ index: 0, reason: "stop" }),
)

export type QualificationProfile = ExecutionHost.QualificationProfile
const fixtureProfile: QualificationProfile = {
  documented: ["stream", "cancel", "session-identity", "context-delivery", "resume", "orchestra-tools", "native-tools"],
  qualified: ["stream", "cancel", "session-identity", "context-delivery", "resume", "orchestra-tools", "native-tools"],
}

export function fixture(profiles: Readonly<Record<string, QualificationProfile>> = {}, options?: {
  readonly scriptOwnsState?: boolean
  /** Test composition only; the runner and product composition are not changed. */
  readonly additionalHosts?: readonly ExecutionHost.Interface[]
  readonly negotiated?: Readonly<Record<string, ReadonlyArray<string>>>
}) {
  const turns: { host: string; session: string; users: string[]; prior: unknown }[] = []
  const executions: string[] = []
  const approvals: PermissionV2.AssertInput[] = []
  const denied = new Set<string>()
  let nativeCalls = 0
  let nativeResolves = 0
  let script: ((id: string, turn: ExecutionHost.Turn) => Stream.Stream<LLMEvent, LLMError>) | undefined
  const makeHost = (id: string, stateKey: string, providerID: ProviderV2.ID): ExecutionHost.Interface => ({
    id,
    stateKey,
    providerID,
    capabilities: profiles[id] ?? fixtureProfile,
    ...(options?.negotiated?.[id] !== undefined ? { negotiatedCapabilities: options.negotiated[id] } : {}),
    describeModel: ({ ref }) => Effect.succeed(
      denied.has(id) ? { status: "unavailable", reason: "host-unavailable" } as const :
        ref && ref.providerID !== providerID ? { status: "unsupported", reason: "host-model-unsupported" } as const :
          { status: "ready" } as const,
    ),
    stream: (turn) => Stream.unwrap(Effect.gen(function* () {
      const users = turn.history.flatMap((message) => message.type === "user" ? [message.text] : [])
      const prior = yield* turn.state.get
      turns.push({ host: id, session: turn.session.id, users, prior })
      if (!options?.scriptOwnsState || !script) yield* turn.state.update(() => ({ id, seen: users.length }))
      return script ? script(id, turn) : response(id + ":" + users.at(-1))
    })),
  })
  const hosts = [makeHost(alpha, stateA, providerA), makeHost(beta, stateB, providerB), ...(options?.additionalHosts ?? [])]
  const registry = ExecutionHost.of(hosts)
  const it = Harness.make({
    client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
      prepare: () => Effect.die("Unexpected native preparation"),
      stream: (() => {
        nativeCalls++
        return Stream.die("Unexpected native fallback")
      }) as unknown as LLMClientShape["stream"],
      generate: () => Effect.die("Unexpected native generation"),
    })),
    models: SessionRunnerModel.layerWith(() => Effect.sync(() => {
      nativeResolves++
    }).pipe(Effect.andThen(Effect.die("Unexpected native model resolution")))),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
      echo: Tool.make({
        description: "Echo fixture",
        input: Schema.Struct({ text: Schema.String }),
        output: Schema.Struct({ text: Schema.String }),
        toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
        execute: ({ text }) => Effect.sync(() => {
          executions.push(text)
          return { text }
        }),
      }),
    }))),
    permissions: Layer.mock(PermissionV2.Service, {
      authorize: (input) => Effect.sync(() => approvals.push(input)).pipe(
        Effect.andThen(input.resources.includes("denied")
          ? Effect.fail(new PermissionV2.BlockedError({ rules: [] }))
          : Effect.void),
      ),
    }),
    systemContext: Harness.systemContextLayer,
    skillGuidance: Layer.succeed(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    hosts: Layer.succeed(ExecutionHost.Service, registry),
  })

  const setup = Effect.gen(function* () {
    turns.length = 0
    executions.length = 0
    approvals.length = 0
    denied.clear()
    nativeCalls = nativeResolves = 0
    script = undefined
    yield* Harness.setup
    yield* Harness.insertSession(Harness.otherSessionID)
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(seatA, (agent) => { agent.engine = engine(alpha); agent.mode = "all" })
      draft.update(seatB, (agent) => { agent.engine = engine(beta); agent.mode = "all" })
      draft.update(childSeat, (agent) => { agent.mode = "all" })
    })
    const sessions = yield* SessionV2.Service
    yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seatA })
    yield* sessions.switchAgent({ sessionID: Harness.otherSessionID, agent: seatB })
    yield* Effect.addFinalizer(() => Effect.all([
      sessions.interrupt(Harness.sessionID), sessions.interrupt(Harness.otherSessionID),
    ], { concurrency: "unbounded" }).pipe(Effect.asVoid))
    return { agents, sessions }
  })
  const send = (sessions: SessionV2.Interface, id: SessionV2.ID, text: string) => Effect.gen(function* () {
    yield* sessions.prompt({ sessionID: id, prompt: Prompt.make({ text }), resume: false })
    yield* sessions.resume(id)
  })
  const metadata = (id: SessionV2.ID) => Effect.gen(function* () {
    const { db } = yield* Database.Service
    return (yield* db.select().from(SessionTable).where(eq(SessionTable.id, id)).get().pipe(Effect.orDie))?.metadata
  })
  return {
    it, setup, send, metadata, turns, executions, approvals, denied, hosts, registry, engine,
    setScript: (next: typeof script) => { script = next },
    native: () => ({ calls: nativeCalls, resolves: nativeResolves }),
  }
}
