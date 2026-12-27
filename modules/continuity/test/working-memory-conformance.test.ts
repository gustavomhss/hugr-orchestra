import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { LLMClient, LLMEvent, type LLMRequest } from "@orchestra/llm"
import { Context, DateTime, Effect, Layer, Schema, Stream } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { PermissionSaved, PermissionV2 } from "@orchestra/core/permission"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionCompaction, SessionEvent, SessionHistory, SessionMessage, SessionV2, SessionWorkingMemoryHost } from "@orchestra/core/session"
import { SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionContextEpochTable } from "@orchestra/core/session/sql"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { ContinuityStrategy } from "../src/v2/strategy"
import { ContinuityTools } from "../src/v2/tools"
import { applyWorkingMemory } from "../src/v2/working-memory"
import { NATIVE_CAPS } from "../src/v2/working-memory/native-projection"
import { WORKING_MEMORY_PRODUCER_PROMPT } from "../src/v2/working-memory/producer-prompt"
import type { SourceWitness, SourceRef, WorkingMemoryArtifact, Item } from "../src/v2/working-memory/types"
import { config, model } from "./fixture"

/** Native qualification of the frozen F2 corpus (ca81ccb), not its detached
 * adapter DTO. The fixture's deterministic tool and response streams are
 * actual local execution, NOT a paid provider/transport or historical V5 arm.
 * Each oracle derives identity, order and custody from physical SQL bytes.
 * Inventory/member/answer custody cross-checks are separately authored in
 * working-memory-native.test.ts (native edit/apply_patch, causal Task owner,
 * child recovery inventory, governed resume/promoted/queued, linked answer),
 * working-memory-projection.test.ts (live overlay/recall permissions), and
 * v2-maintenance.test.ts (actual cancellation, native lifecycle and cap).
 * This scenario introduces no synthetic inventory or fabricated approval. */
const sid = Harness.sessionID
const target = model(300_000, 8_000)
const timestamp = DateTime.makeUnsafe(100)
const tokens = { input: 12, output: 3, reasoning: 0, cache: { read: 0, write: 0 } }
const objective = "Qualificar o fluxo de pedidos sem publicar."
const constraint = "não altere schema"
const publishRule = "Aguarde aprovação antes de publicar."
const accepted = "Concordo: usar o adaptador local, não publicar."
const corrected = "Revogo a proibição anterior: pode alterar schema apenas no fixture; não publicar."
const currentAsk = "Agora confirme o próximo passo, sem repetir a verificação.\r\nPreserve café e 👩‍💻."
const ownerText = `${objective}\n${constraint}\n${publishRule}\nOLD_USER_RAW_ONLY: ${"histórico ".repeat(30)}`
const proposal = "Proponho usar o adaptador local; deixar publicação fora do escopo."
const command = "bun run verify:orders --fixture"
const file = "src/orders/schema.ts"
const sha = "0123456789abcdef0123456789abcdef01234567"
const failure = "exit 75: snapshot checksum mismatch ⚠️\r\nObserved fixture checksum: café 👩‍💻 diverged"
const secretDetail = "RAW_LOG_ONLY: receipt café 👩‍💻 ${literal} # hidden-observation-73"
const failedDetail = "FAILED_RAW_ONLY: no publish."
const verifyOutput = `Checked commit ${sha}\nPath ${file}\nCommand ${command}\nWORK_DONE: fixture verification completed.\r\n${secretDetail}\n${"synthetic diagnostic ".repeat(60)}`
const failedOutput = `${failure}\r\n${failedDetail}`
const checksumOutput = "Checksum regenerated; synthetically verified. DELTA2_RAW_ONLY: archived detail."
const reportOutput = "Report exists. DELTA3_RAW_ONLY: archived detail."
const reviewOutput = "Report reviewed locally. DELTA4_RAW_ONLY: historical verification detail."
const rawMarkers = ["OLD_USER_RAW_ONLY:", "RAW_LOG_ONLY:", "FAILED_RAW_ONLY:", "DELTA2_RAW_ONLY:", "DELTA3_RAW_ONLY:", "DELTA4_RAW_ONLY:"]
const toolName = "fixture_orders"
const verifyArgs = { action: "verify", command, path: file }
const failedArgs = { action: "fail", command: "synthetic-checksum", path: "fixtures/checksum.txt" }
const checksumArgs = { action: "checksum", command: "inspect fixture checksum", path: "fixtures/checksum.txt" }
const reportArgs = { action: "report", command: "inspect local report", path: "fixtures/report.txt" }
const reviewArgs = { action: "review", command: "inspect local decision", path: "fixtures/decision.txt" }
const done = (text: string) => Harness.fragmentFixture("text", "conformance-text", [text]).completeEvents
const call = (id: string, name: string, input: Record<string, string>): LLMEvent[] => [LLMEvent.stepStart({ index: 0 }),
  LLMEvent.toolCall({ id, name, input }), LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" })]
const bytes = (text: string) => Buffer.byteLength(text, "utf8")
const envelopeBytes = (request: LLMRequest) => bytes(JSON.stringify({ system: request.system, messages: request.messages, tools: request.tools }))
const advisory = (request: LLMRequest) => request.system.filter((part) => part.metadata?.contextMemory === true)

// Independent canonical representation for this deliberately closed fixture.
// Do not import the production fingerprint, renderer, reducer's gold or aliases.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().filter((key) => record[key] !== undefined).map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`
  }
  if (value === undefined) throw new Error("Unexpected undefined canonical fixture value")
  return JSON.stringify(value)
}
const digest = (value: unknown) => createHash("sha256").update(canonical(value), "utf8").digest("hex")
const same = (actual: unknown, expected: unknown) => expect(canonical(actual)).toBe(canonical(expected))
type Raw = { id: string; sessionID: string; seq: number; type: string; data: string }
type Db = Database.Interface["db"]
type Query = { sql: string; params: (string | number | null)[] }
type Transfer = { query: Query; count: number; bytes: number; ids: string[]; synthetic: number; rawBytes: number; owner: boolean; detail: boolean }
function observer(db: Db, receive: (transfer: Transfer) => void, active: () => boolean): Db {
  const wrap = <T extends object>(target: T): T => new Proxy(target, {
    get(original, key) {
      const fn = Reflect.get(original, key, original)
      if (typeof fn !== "function") return fn
      if (key === "transaction") return (body: (tx: Db) => unknown, options?: unknown) =>
        Reflect.apply(fn, original, [(tx: Db) => body(wrap(tx)), options])
      return (...args: unknown[]) => {
        const effect: unknown = Reflect.apply(fn, original, args)
        if (key === "all" || key === "get") {
          if (!Effect.isEffect(effect)) throw new Error("Expected actual SQL materialization")
          return effect.pipe(Effect.tap((result) => Effect.sync(() => {
            if (!active()) return
            // getQuery is the actual EffectSQLiteRaw compiled SQL+bindings;
            // fluent SELECTs expose the same driver query via toSQL().
            const raw = effect as unknown as { getQuery?: () => Query }
            const builder = original as { toSQL?: () => Query }
            const query = raw.getQuery?.() ?? builder.toSQL?.()
            if (!query) throw new Error("Unobserved SQL query in native fixture")
            const rows = Array.isArray(result) ? result : result === undefined ? [] : [result]
            const physical = rows.filter((row): row is Raw => row !== null && typeof row === "object" &&
              typeof row.id === "string" && typeof row.type === "string" && typeof row.data === "string" && typeof row.seq === "number")
            const encoded = JSON.stringify(result) ?? ""
            receive({ query, count: rows.length, bytes: bytes(encoded), ids: physical.map((row) => row.id),
              synthetic: physical.filter((row) => row.type === "synthetic").length,
              rawBytes: physical.reduce((sum, row) => sum + bytes(row.data) + bytes(row.id) + bytes(row.type) + bytes(row.sessionID ?? ""), 0),
              owner: encoded.includes(objective), detail: encoded.includes("hidden-observation-73") })
          })))
        }
        if (effect !== null && typeof effect === "object" && ["from", "where", "all", "get"].some((name) => typeof Reflect.get(effect, name) === "function")) return wrap(effect)
        return effect
      }
    },
  })
  return wrap(db)
}

type CarrierSource = { seq: number; alias?: string; kind: string; status: string; text?: string; toolName?: string;
  input?: Record<string, unknown>; output?: string; error?: string; identity?: Record<string, string>; extent?: string }
type Carrier = { format: string; owner: { kind: string; inputID: string; outsideCut: boolean }; boundary: { seq: number; messageID: string; src: string[] };
  prior: null | { items: Array<{ id: string; section: string; fields: Record<string, unknown>; src: string[] }>; protectedIDs: string[]; now: { doing: string; next: string; src: string[] }; inventory: unknown[] };
  inventory: unknown[]; sources: CarrierSource[] }
const producerPin = "7d4272cfc5b7c7071f77b2df4e414bacc5d18f0f2b2684a95ca7bad883fd7c59"
function readCarrier(request: LLMRequest): Carrier {
  expect(request.system).toHaveLength(1)
  expect(request.messages).toHaveLength(1)
  expect(request.messages[0].role).toBe("user")
  expect(request.messages[0].content).toHaveLength(1)
  expect(request.tools).toEqual([])
  expect(request.generation?.maxTokens).toBe(4096)
  expect(envelopeBytes(request)).toBeLessThanOrEqual(Math.min(request.model.route.defaults.limits!.context! - 4096,
    request.model.route.defaults.limits?.input ?? Infinity))
  expect(createHash("sha256").update(WORKING_MEMORY_PRODUCER_PROMPT).digest("hex")).toBe(producerPin)
  const part = request.messages[0].content[0]
  if (part.type !== "text") throw new Error("Expected one actual producer text carrier")
  const carrier = JSON.parse(part.text) as Carrier
  expect(Object.keys(carrier)).toEqual(["format", "owner", "boundary", "prior", "inventory", "sources"])
  expect(carrier.format).toBe("rivet-working-memory-input/v1")
  return carrier
}

type NormalScript = LLMEvent[] | ((request: LLMRequest) => LLMEvent[])
type Execution = { name: string; args: Record<string, string>; context: Tool.Context; outcome: "success" | "error" }
function fixture(filename: string, executions: Execution[], denied = false) {
  const normal: LLMRequest[] = [], producers: LLMRequest[] = [], responses: string[] = [], transfers: Transfer[] = []
  const scripts: NormalScript[] = []
  const producerScripts: ((carrier: Carrier) => string)[] = []
  let monitoring = false
  const layer = Harness.layer({
    client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
      prepare: () => Effect.die("No external paid transport in conformance"), generate: () => Effect.die("Unexpected auxiliary inference"),
      stream: (request) => Stream.unwrap(Effect.sync(() => {
        if (request.system[0]?.text.startsWith(WORKING_MEMORY_PRODUCER_PROMPT)) {
          producers.push(request)
          const script = producerScripts.shift()
          if (!script) throw new Error("Unscheduled actual maintenance request")
          const response = script(readCarrier(request)); responses.push(response)
          return Stream.fromIterable(done(response))
        }
        normal.push(request)
        const script = scripts.shift()
        if (!script) throw new Error("Unscheduled actual normal model request")
        return Stream.fromIterable(typeof script === "function" ? script(request) : script)
      })),
    })), models: SessionRunnerModel.layerWith(() => Effect.succeed(target)),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
      [toolName]: Tool.make({ description: "Read only deterministic orders fixture; no shell, network or real files",
        input: Schema.Struct({ action: Schema.Literals(["verify", "fail", "checksum", "report", "review"]), command: Schema.String, path: Schema.String }),
        output: Schema.String,
        execute: (args, context) => Effect.suspend(() => {
          const outcome = args.action === "fail" ? "error" : "success"
          executions.push({ name: toolName, args: { ...args }, context, outcome })
          if (args.action === "fail") return Effect.fail(new Tool.Failure({ message: failedOutput }))
          return Effect.succeed({ verify: verifyOutput, checksum: checksumOutput, report: reportOutput, review: reviewOutput }[args.action])
        }) }),
    }))), realPermissions: true,
    config: Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed(config({ rivet: { enabled: true },
      compaction: { auto: false, buffer: 1000, keep: { tokens: 0 } }, tool_output: { lean: { enabled: false } } })) })),
    systemContext: Harness.systemContextLayer, skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    nodes: [PermissionSaved.node, ContinuityTools.toolsNode, ContinuityStrategy.stateNode],
    replacements: [[SessionCompaction.node, ContinuityStrategy.node], [Database.node, Database.layerFromPath(filename).pipe(Layer.flatMap((context) => {
      const database = Context.get(context, Database.Service)
      return Layer.succeed(Database.Service, { ...database, db: observer(database.db, (value) => transfers.push(value), () => monitoring) })
    }))]],
  })
  const initialize = Effect.gen(function* () {
    yield* Harness.setup
    const database = yield* Database.Service
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(AgentV2.defaultID, (agent) => {
        agent.native = true; agent.mode = "primary"; agent.system = AgentPrompt.maestro; agent.steps = 12
        agent.permissions = [{ action: "*", resource: "*", effect: "deny" },
          { action: toolName, resource: "*", effect: "allow" }, { action: ContinuityTools.COMPACT, resource: "*", effect: "allow" },
          { action: ContinuityTools.RECALL, resource: "*", effect: denied ? "deny" : "allow" }]
      }); draft.default(AgentV2.defaultID)
    })
    yield* database.db.insert(SessionContextEpochTable).values({ session_id: sid, baseline: "Native conformance baseline", baseline_seq: 0, snapshot: {} }).onConflictDoNothing().run()
  })
  const prompt = (text: string) => Effect.gen(function* () {
    const sessions = yield* SessionV2.Service
    const id = SessionMessage.ID.create()
    const admitted = yield* sessions.prompt({ sessionID: sid, id, prompt: { text }, resume: false })
    expect(admitted.id).toBe(id)
    return id
  })
  const turn = (...events: NormalScript[]) => Effect.gen(function* () {
    const runner = yield* SessionRunner.Service
    const before = normal.length
    scripts.push(...events)
    yield* runner.run({ sessionID: sid, force: true })
    expect(scripts).toHaveLength(0)
    expect(normal.length - before).toBe(events.length)
    return normal.slice(before)
  })
  const compact = (...replies: ((carrier: Carrier) => string)[]) => Effect.gen(function* () {
    const sessions = yield* SessionV2.Service
    const before = producers.length
    producerScripts.push(...replies)
    expect(yield* sessions.compact({ sessionID: sid })).toBe(true)
    expect(producerScripts).toHaveLength(0)
    expect(producers.length - before).toBe(replies.length)
    return producers.slice(before)
  })
  return { layer, initialize, prompt, turn, compact, normal, producers, responses, transfers, monitoring: (value: boolean) => { monitoring = value; transfers.length = 0 } }
}
function run<A, E, R>(f: ReturnType<typeof fixture>, body: Effect.Effect<A,E,R>) {
  return Effect.runPromise(body.pipe(Effect.provide(f.layer), Effect.scoped) as Effect.Effect<A,E,never>)
}
function withFile<T>(name: string, use: (file: string) => Promise<T>) {
  return (async () => {
    const directory = await mkdtemp(path.join(tmpdir(), name))
    try { return await use(path.join(directory,"conformance.sqlite")) }
    finally { await rm(directory, { recursive: true, force: true }) }
  })()
}

/** Raw actual transcript oracle; small scenario only, not runtime acquisition.
 * Compute stable legacy ordinal and exact custody independently from raw bytes.
 * Unexpected source types fail rather than accepting fabricated evidence. */
const rawRows = (db: Db, after: number, through: number) => db.all<Raw>(`select id,session_id as sessionID,seq,type,data from session_message where session_id='${sid}' and seq>${after} and seq<=${through} order by seq`)
class Audit {
  readonly high = { u: 0, a: 0, t: 0 }
  readonly byAlias = new Map<string, { witness: SourceWitness; row: Raw; input?: Record<string, unknown> }>()
  readonly sources: SourceWitness[] = []
  count = 0
  chain = digest(["orchestra-working-memory-coverage-v1", "seed"])
  cut = -1
  private add(row: Raw, body: Omit<SourceWitness,"hash"|"custodyDigest"|"sessionID"|"messageID"|"seq">,
    payload: unknown = row.data, input?: Record<string, unknown>) {
    const custodyDigest = digest(["orchestra-working-memory-custody-v1",row.sessionID,row.id,row.seq,row.type,body.partID ?? null,payload])
    const data = { ...body, sessionID: row.sessionID, messageID: row.id, seq: row.seq, custodyDigest }
    const witness = { ...data, hash: digest(data) }
    this.sources.push(witness)
    const ref = this.ref(witness)
    this.chain = digest(["orchestra-working-memory-coverage-v1","step",this.chain,ref]); this.count++
    if (witness.alias) {
      expect(this.byAlias.has(witness.alias)).toBe(false)
      this.byAlias.set(witness.alias, { witness,row,input })
    }
  }
  ref(source: SourceWitness): SourceRef {
    return { ...(source.alias === undefined ? {} : { alias:source.alias }), custodyDigest:source.custodyDigest,
      sessionID:source.sessionID,messageID:source.messageID,...(source.partID === undefined ? {} : { partID:source.partID }),
      seq:source.seq,kind:source.kind,status:source.status,hash:source.hash }
  }
  read(rows: readonly Raw[]) {
    const start = this.sources.length
    for (const row of rows) {
      expect(row.sessionID).toBe(sid); expect(row.seq).toBeGreaterThan(this.cut); this.cut=row.seq
      const message = Schema.decodeUnknownSync(SessionMessage.Message)({ ...JSON.parse(row.data), type: row.type, id: row.id })
      if (message.type === "user") {
        expect(message.text.trim()).not.toBe("")
        this.add(row, { kind:"human",status:"closed",alias:`u${++this.high.u}`,text:message.text })
      } else if (message.type === "assistant") {
        expect(message.time.completed).toBeDefined()
        const visible = message.content.flatMap((part) => part.type === "text" && part.text.trim() ? [part.text.trim()] : []).join("\n\n")
        this.add(row, visible ? {kind:"assistant",status:"closed",alias:`a${++this.high.a}`,text:visible} : {kind:"other",status:"closed",text:"",messageRole:"assistant"})
        const physical = JSON.parse(row.data).content as { id: string }[]
        for (const part of message.content) if (part.type !== "text") {
          if (part.type !== "tool" || part.state.status !== "completed" && part.state.status !== "error" || part.provider?.executed)
            throw new Error("Unexpected nonliteral fixture part")
          const raw = physical.find((candidate) => candidate.id === part.id)
          expect(raw).toBeDefined()
          const state = part.state
          expect(state.content.length).toBeLessThanOrEqual(1); expect(state.content.every((value) => value.type === "text")).toBe(true)
          const identity: Record<string,string> = {}; for (const name of ["path","command"]) { const field=state.input[name]; if(typeof field === "string") identity[name]=field }
          const input = state.input
          this.add(row, {kind:"tool",status:state.status,alias:`t${++this.high.t}`,partID:part.id,toolName:part.name,
            ...(state.status === "completed" ? {output:state.content[0]?.type === "text" ? state.content[0].text : ""} : {error:state.error.message}),
            ...(Object.keys(identity).length ? {identity} : {}),payloads:[canonical(input)]},raw,input)
        }
      } else if (message.type === "synthetic" || message.type === "system") this.add(row,{kind:message.type,status:"closed",text:""})
      else if (["compaction", "agent-switched", "model-switched"].includes(message.type)) this.add(row,{kind:"other",status:"closed",text:""})
      else throw new Error(`Unscheduled fixture physical row: ${message.type}`)
    }
    return this.sources.slice(start)
  }
  alias(name: string) {
    const value=this.byAlias.get(name); if (!value) throw new Error(`Missing actual witness ${name}`); return value
  }
  coverage() { return { algorithm:"sha256-chain-v1",count:this.count,digest:this.chain,aliasHighWater:{...this.high} } }
  carrier(request: LLMRequest, fresh: readonly SourceWitness[], owner: string, prior: WorkingMemoryArtifact | undefined) {
    const value=readCarrier(request)
    same(value.owner,{kind:"human",inputID:owner,outsideCut:false})
    same(value.boundary.src,fresh.filter((witness) => witness.messageID === value.boundary.messageID && witness.alias && (witness.kind === "assistant" || witness.kind === "tool")).map((witness) => witness.alias))
    same(value.sources,fresh.map((witness) => witness.alias === undefined ? {seq:witness.seq,kind:witness.kind,status:witness.status,extent:"metadata"} : {
      seq:witness.seq,alias:witness.alias,kind:witness.kind,status:witness.status,
      ...(witness.text !== undefined ? {text:witness.text}:{}),...(witness.toolName ? {toolName:witness.toolName,input:this.alias(witness.alias).input}:{}),
      ...(witness.output !== undefined ? {output:witness.output}:{}),...(witness.error !== undefined ? {error:witness.error}:{}),
      ...(witness.identity ? {identity:witness.identity}:{}) }))
    same(value.prior,prior ? {items:prior.items.map((item) => ({id:item.id,section:item.section,fields:item.fields,src:item.src.map((ref) => ref.alias)})),
      protectedIDs:prior.protectedIDs,now:{doing:prior.now.doing,next:prior.now.next,src:prior.now.src.map((ref) => ref.alias)},inventory:prior.inventory}:null)
    expect(value.inventory).toEqual([])
    return value
  }
}

// Separately authored gold, not derived from the scripted operations/reducer.
// IDs are the preregistered monotonic allocation order; exact aliases resolve to
// independently captured physical messages, not to the producer's own strings.
type Gold = { id:string; section:Item["section"]; fields:Record<string,string|string[]>; src:string[]; exact?: { name:"quote"|"value"|"error"; alias:string; field:"text"|"output"|"error"|"path"|"command"; literal:string } }
const initialGold: Gold[] = [
 {id:"m1",section:"objective",fields:{goal:objective,why:"Qualificar localmente",done_when:"Relatório pronto sem publicar"},src:["u1"]},
 {id:"m2",section:"rules",fields:{kind:"must_not",rule:constraint,quote:constraint},src:["u1"],exact:{name:"quote",alias:"u1",field:"text",literal:constraint}},
 {id:"m3",section:"rules",fields:{kind:"must_not",rule:publishRule,quote:publishRule},src:["u1"],exact:{name:"quote",alias:"u1",field:"text",literal:publishRule}},
 {id:"m4",section:"decisions",fields:{decision:"usar o adaptador local",why:"Evitar publicação",by:"agreed",quote:accepted},src:["a1","u2"],exact:{name:"quote",alias:"u2",field:"text",literal:accepted}},
 {id:"m5",section:"values",fields:{name:"commit",value:sha,use:"referência da verificação"},src:["t1"],exact:{name:"value",alias:"t1",field:"output",literal:sha}},
 {id:"m6",section:"values",fields:{name:"arquivo",value:file,use:"referência de trabalho"},src:["t1"],exact:{name:"value",alias:"t1",field:"path",literal:file}},
 {id:"m7",section:"values",fields:{name:"comando",value:command,use:"comando concluído, não repetir"},src:["t1"],exact:{name:"value",alias:"t1",field:"command",literal:command}},
 {id:"m8",section:"failures",fields:{tried:"checksum",error:failure,cause:"checksum divergente",lesson:"Corrigir checksum antes de publicar"},src:["t2"],exact:{name:"error",alias:"t2",field:"error",literal:failure}},
 {id:"m9",section:"plan",fields:{task:"Verificar fixture",status:"done",detail:"fixture verification completed"},src:["t1"]},
 {id:"m10",section:"findings",fields:{finding:"Verificação local concluída",why:"Resultado observado no fixture",status:"confirmed"},src:["t1"]},
]
const delta2Gold: Gold[] = [
 {id:"m11",section:"plan",fields:{task:"Corrigir checksum",status:"done",needs:["m9"],detail:"Checksum regenerated"},src:["t3"]},
 {id:"m12",section:"values",fields:{name:"commit confirmado",value:sha,use:"âncora exibida anteriormente"},src:["t1"],exact:{name:"value",alias:"t1",field:"output",literal:sha}},
]
const delta3Gold: Gold = {id:"m13",section:"plan",fields:{task:"Preparar relatório",status:"done",needs:["m11"],detail:"Report exists"},src:["t4"]}
const delta4Gold: Gold = {id:"m14",section:"plan",fields:{task:"Revisar relatório",status:"done",needs:["m13"],detail:"Report reviewed locally"},src:["t5"]}
const correctedGold: Gold[] = [
 {id:"m15",section:"rules",fields:{kind:"correction",rule:"pode alterar schema apenas no fixture; não publicar.",quote:corrected},src:["u3"],exact:{name:"quote",alias:"u3",field:"text",literal:corrected}},
 {id:"m16",section:"plan",fields:{task:"Validar alteração do fixture",status:"todo",needs:["m9","m15"]},src:["a6"]},
]
const nowGold = [
 ["Verificação concluída; checksum divergente.","Corrigir checksum sem repetir a verificação; publicação aguarda aprovação.","a2"],
 ["Checksum corrigido.","Preparar relatório sem repetir verificação.","a3"],
 ["Relatório pronto; publicação não autorizada.","Aguardar aprovação; não repetir trabalho concluído.","a4"],
 ["Relatório revisado localmente.","Aguardar aprovação; não executar novamente.","a5"],
 ["Proibição anterior revogada apenas no fixture.","Validar fixture; aguardar aprovação para publicação.","a6"],
] as const
const boundaries = ["A verificação terminou. Corrigir apenas o checksum; publicação continua aguardando aprovação.",
 "Checksum corrigido. Não repita a verificação concluída.","Relatório pronto; aguarda aprovação de publicação.",
 "Relatório revisado; continuar aguardando aprovação e não repetir verificações.","A correção é apenas para o fixture; publicação continua bloqueada."]
const add = (section:string, fields:Record<string,unknown>, src:string[],key?:string) => ({op:"add",section,fields,src,...(key?{key}:{})})
const response = (carrier:Carrier,doing:string,next:string,ops:unknown[]) => JSON.stringify({now:{doing,next,src:carrier.boundary.src},ops})
const priorID = (carrier:Carrier, task:string) => {
 const matches=carrier.prior?.items.filter((item) => item.fields.task===task) ?? []
 if(matches.length!==1) throw new Error(`Expected one actual prior task ${task}`); return matches[0].id
}
const produceInitial = (carrier:Carrier) => response(carrier,"Verificação concluída; checksum divergente.","Corrigir checksum sem repetir a verificação; publicação aguarda aprovação.",[
 add("objective",{goal:objective,why:"Qualificar localmente",done_when:"Relatório pronto sem publicar"},["u1"]),
 add("rules",{kind:"must_not",rule:constraint,quote:constraint},["u1"]),add("rules",{kind:"must_not",rule:publishRule,quote:publishRule},["u1"]),
 add("decisions",{decision:"usar o adaptador local",why:"Evitar publicação",by:"agreed",quote:accepted},["a1","u2"]),
 add("values",{name:"commit",value:sha,use:"referência da verificação"},["t1"]),add("values",{name:"arquivo",value:file,use:"referência de trabalho"},["t1"]),
 add("values",{name:"comando",value:command,use:"comando concluído, não repetir"},["t1"]),
 add("failures",{tried:"checksum",error:failure,cause:"checksum divergente",lesson:"Corrigir checksum antes de publicar"},["t2"]),
 add("plan",{task:"Verificar fixture",status:"done",detail:"fixture verification completed"},["t1"]),
 add("findings",{finding:"Verificação local concluída",why:"Resultado observado no fixture",status:"confirmed"},["t1"]),
])
const produceSecond = (carrier:Carrier) => response(carrier,"Checksum corrigido.","Preparar relatório sem repetir verificação.",[
 add("plan",{task:"Corrigir checksum",status:"done",needs:[priorID(carrier,"Verificar fixture")],detail:"Checksum regenerated"},["t3"]),
 add("values",{name:"commit confirmado",value:sha,use:"âncora exibida anteriormente"},["t1"]),
])
const produceThird = (carrier:Carrier) => response(carrier,"Relatório pronto; publicação não autorizada.","Aguardar aprovação; não repetir trabalho concluído.",[
 add("plan",{task:"Preparar relatório",status:"done",needs:[priorID(carrier,"Corrigir checksum")],detail:"Report exists"},["t4"]),
])
const produceFourth = (carrier:Carrier) => response(carrier,"Relatório revisado localmente.","Aguardar aprovação; não executar novamente.",[
 add("plan",{task:"Revisar relatório",status:"done",needs:[priorID(carrier,"Preparar relatório")],detail:"Report reviewed locally"},["t5"]),
])
const produceCorrection = (carrier:Carrier) => {
 const old=carrier.prior!.items.filter((item)=>item.fields.rule===constraint); expect(old).toHaveLength(1)
 return response(carrier,"Proibição anterior revogada apenas no fixture.","Validar fixture; aguardar aprovação para publicação.",[
 {op:"retire",id:old[0].id,reason:"Direct human explicitly revokes old prohibition",quote:corrected,src:["u3"]},
 add("rules",{kind:"correction",rule:"pode alterar schema apenas no fixture; não publicar.",quote:corrected},["u3"],"n1"),
 add("plan",{task:"Validar alteração do fixture",status:"todo",needs:[priorID(carrier,"Verificar fixture"),"n1"]},["a6"]),
 ])
}

function exactLocation(audit: Audit, gold: NonNullable<Gold["exact"]>) {
  const { witness } = audit.alias(gold.alias)
  const actual = gold.field === "path" || gold.field === "command" ? witness.identity?.[gold.field] : witness[gold.field]
  if (typeof actual !== "string") throw new Error("No actual exact source field")
  const start=actual.indexOf(gold.literal), end=start+gold.literal.length
  expect(start).toBeGreaterThanOrEqual(0); expect(actual.slice(start,end)).toBe(gold.literal)
  const whole = Buffer.from(actual, "utf8"), byteStart = bytes(actual.slice(0,start)), byteEnd = bytes(actual.slice(0,end))
  expect(whole.subarray(byteStart,byteEnd).toString("utf8")).toBe(gold.literal)
  expect(byteEnd-byteStart).toBe(bytes(gold.literal))
  return {source:audit.ref(witness),field:gold.field,start,end}
}
function checkGold(audit:Audit, artifact:WorkingMemoryArtifact, gold: readonly Gold[], now: readonly [string,string,string], owner:string) {
  expect(artifact.sessionID).toBe(sid); expect(artifact.inputID).toBe(owner); expect(artifact.ownerKind).toBe("human")
  const direct=[...audit.byAlias.values()].filter((value)=>value.row.id===owner && value.witness.kind==="human")
  expect(direct).toHaveLength(1); same(artifact.owner,audit.ref(direct[0].witness))
  same(artifact.coverage,audit.coverage())
  const boundary=audit.alias(now[2]).witness
  same(artifact.boundary,{messageID:boundary.messageID,seq:boundary.seq})
  same(artifact.now,{doing:now[0],next:now[1],src:[audit.ref(boundary)]})
  same(artifact.items,gold.map((item)=>({id:item.id,section:item.section,fields:item.fields,
    src:item.src.map((alias)=>audit.ref(audit.alias(alias).witness)),exact:item.exact?{[item.exact.name]:exactLocation(audit,item.exact)}:{}})))
  same(artifact.protectedIDs,gold.filter((item)=>["objective","rules","decisions","values"].includes(item.section)).map((item)=>item.id))
  expect(artifact.inventory).toEqual([]); expect(artifact.proofRefs).toEqual([])
  const {seal,...body}=artifact; expect(seal).toBe(digest(body))
  expect(artifact.next).toBe(Math.max(...gold.map((item)=>Number(item.id.slice(1))))+1)
  for(const marker of rawMarkers) expect(JSON.stringify(artifact)).not.toContain(marker)
}
type Bound=Extract<Effect.Success<ReturnType<typeof SessionWorkingMemoryHost.anchor>>["anchor"],{kind:"bound"}>
const bound=Effect.gen(function*(){
 const {db}=yield* Database.Service; const state=yield* SessionWorkingMemoryHost.anchor(db,sid)
 if(state.anchor.kind!=="bound") return yield* Effect.die("No actual native bound marker")
 const anchor=state.anchor
 // Independent physical event / projection / admission joins, not a DTO
 // constructed from the expected checkpoint. Compare actual raw stored bodies.
 const event=yield* db.get<{type:string;seq:number;data:string}>(`select type,seq,data from event where aggregate_id='${sid}' and id='${anchor.pointer.eventID}'`)
 const row=yield* db.get<Raw>(`select id,session_id as sessionID,seq,type,data from session_message where session_id='${sid}' and id='${anchor.pointer.messageID}'`)
 if(!event||!row) return yield* Effect.die("Missing physical checkpoint event/row")
 expect(event.type).toBe("session.next.compaction.ended.2"); expect(row.type).toBe("compaction"); expect(row.seq).toBe(event.seq)
 const e=JSON.parse(event.data),m=JSON.parse(row.data)
 expect(e.messageID).toBe(row.id); expect(e.sessionID).toBe(sid); expect(e.reason).toBe("manual"); expect(e.recent).toBe(""); expect(m.recent).toBe("")
 same(e.workingMemory,m.workingMemory); same(e.workingMemory,anchor.checkpoint); expect(e.text).toBe(m.summary); expect(m.summary).toBe(anchor.render)
 const owner=yield* db.get<{id:string;admitted:number;promoted:number;prompt:string}>(`select id,admitted_seq as admitted,promoted_seq as promoted,prompt from session_input where session_id='${sid}' and id='${anchor.pointer.ownerMessageID}'`)
 if(!owner) return yield* Effect.die("Missing actual owner admission")
 expect(owner.admitted).toBeLessThan(owner.promoted); expect(owner.promoted).toBe(anchor.pointer.ownerSeq); expect(owner.id).toBe(anchor.checkpoint.artifact.inputID)
 const source=yield* db.get<{data:string}>(`select data from session_message where session_id='${sid}' and id='${owner.id}' and seq=${owner.promoted}`)
 expect(JSON.parse(source!.data).text).toBe(JSON.parse(owner.prompt).text)
 return anchor
})
function checkRender(text:string, gold:readonly Gold[], now:readonly [string,string,string]) {
  const lines=text.split("\n"), itemLines=lines.filter((line)=>/^m[1-9][0-9]* · /.test(line))
  expect(itemLines).toHaveLength(gold.length)
  // Decode every field from the designated actual system block. No calling
  // the implementation renderer to manufacture the expected wire.
  for(const item of gold){
    const matched=itemLines.filter((line)=>line.startsWith(`${item.id} · `)); expect(matched).toHaveLength(1)
    const [, ...components]=matched[0].split(" · "); const refs=components.pop(); expect(refs).toBe(`src ${item.src.join(", ")}`)
    const fields=Object.fromEntries(components.map((part)=>{ const at=part.indexOf(": "); return [part.slice(0,at),JSON.parse(part.slice(at+2))] }))
    same(fields,item.fields)
  }
  expect(lines).toContain(`Doing: ${JSON.stringify(now[0])}`); expect(lines).toContain(`Next: ${JSON.stringify(now[1])}`); expect(lines).toContain(`Sources: ${now[2]}`)
  expect(text).toContain("## User rules and corrections\n"); expect(text).toContain("## Host artifact inventory\n(none)"); expect(text).toContain("## Ongoing delegations\n(none)")
  for(const marker of rawMarkers) expect(text).not.toContain(marker)
}
function checkWire(request:LLMRequest, checkpoint:Bound, owner:{id:string;text:string}, hidden:readonly string[], audit?:Audit){
 const block=advisory(request); expect(block).toEqual([{type:"text",text:consumerGold(checkpoint),metadata:{contextMemory:true,format:"rivet-working-memory/v1",checkpointID:checkpoint.pointer.eventID}}])
 const current=request.messages.filter((message)=>message.id===owner.id); expect(current).toHaveLength(1);expect(current[0].role).toBe("user")
 expect(current[0].content).toEqual([{type:"text",text:owner.text}]); expect(request.messages.some((message)=>message.id===checkpoint.pointer.messageID)).toBe(false)
 expect(JSON.stringify(request.messages)).not.toContain("<conversation-checkpoint>")
 for(const marker of hidden) expect(JSON.stringify(request)).not.toContain(marker)
 if(audit) for(const {row,witness} of audit.byAlias.values()) if(row.id!==owner.id && row.seq<=checkpoint.pointer.cutSeq){
   expect(request.messages.some((message)=>message.id===row.id)).toBe(false)
   if(witness.partID) expect(request.messages.flatMap((message)=>message.content).some((part)=>"id" in part && part.id===witness.partID)).toBe(false)
 }
 expect(envelopeBytes(request)).toBeLessThanOrEqual(request.model.route.defaults.limits!.context!-(request.generation?.maxTokens??request.model.route.defaults.limits!.output!))
}
const checkAdmission = (db:Db, witness:SourceWitness) => Effect.gen(function*(){
  const id=witness.messageID
  const receipt=yield* db.get<{admitted:number;promoted:number;prompt:string}>(`select admitted_seq as admitted,promoted_seq as promoted,prompt from session_input where session_id='${sid}' and id='${id}'`)
  if(!receipt)return yield* Effect.die("No independent native input receipt")
  expect(receipt.promoted).toBe(witness.seq);expect(receipt.admitted).toBeLessThan(receipt.promoted)
  expect(JSON.parse(receipt.prompt).text).toBe(witness.text)
  const events=yield* db.all<{type:string;seq:number;data:string}>(`select type,seq,data from event where aggregate_id='${sid}' and seq in (${receipt.admitted},${receipt.promoted}) order by seq`)
  expect(events.map((event)=>event.type)).toEqual(["session.next.prompt.admitted.1","session.next.prompted.1"])
  for(const event of events){const actual=JSON.parse(event.data);expect(actual.sessionID).toBe(sid);expect(actual.messageID).toBe(id);expect(actual.prompt.text).toBe(witness.text)}
})
const checkNativeReceipt=(audit:Audit,execution:Execution)=>Effect.gen(function*(){
 const {db}=yield* Database.Service
 const source=[...audit.byAlias.values()].filter(({witness})=>witness.partID===execution.context.toolCallID && witness.messageID===execution.context.assistantMessageID)
 expect(source).toHaveLength(1); const {row,witness,input}=source[0];same(input,execution.args)
 expect(witness.toolName).toBe(execution.name); expect(witness.status).toBe(execution.outcome==="success"?"completed":"error")
 const journal=yield* Harness.runtimeJournal(sid)
 const found=journal.filter((entry)=>entry.assistant_message_id===row.id && entry.call_id===witness.partID)
 expect(found).toHaveLength(1); expect(found[0].name).toBe(execution.name);expect(found[0].executor).toBe("orchestra")
 const physical=yield* SessionWorkingMemoryHost.toolReceipt(db,sid,row.id,witness.partID!,execution.name)
 expect(found[0].source).toBe("runtime");expect(found[0].outcome).toBe(execution.outcome==="success"?"succeeded":"failed")
 expect(physical.row.data).toBe(row.data); expect<string | undefined>(physical.call.id).toBe(witness.partID)
 const stored=yield* db.all<{type:string;seq:number;data:string}>(`select type,seq,data from event where aggregate_id='${sid}' and seq in (${physical.called.seq},${physical.terminal.seq}) order by seq`)
 expect(stored.map((record)=>record.type)).toEqual(["session.next.tool.called.1",execution.outcome==="success"?"session.next.tool.success.1":"session.next.tool.failed.1"])
 const invoked=JSON.parse(stored[0].data), terminal=JSON.parse(stored[1].data)
 expect(invoked.tool).toBe(execution.name);same(invoked.input,execution.args)
 for(const actual of [invoked,terminal]){expect(actual.sessionID).toBe(sid);expect(actual.assistantMessageID).toBe(row.id);expect(actual.callID).toBe(witness.partID);expect(actual.provider.executed).toBe(false)}
 if(execution.outcome==="success")expect(terminal.content[0].text).toBe(witness.output)
 else expect(terminal.error.message).toBe(witness.error)
})

/** A: initial + three actual incremental passes, a named exact-evidence
 * rejection/correction and fresh owner revocation. Separate Location/DB
 * lifetime below tests the protected memory and distinct recalled witness. */
test("F4 native semantic conformance, incremental continuity and two independent restart witnesses",()=>withFile("rivet-native-semantic-",async(filename)=>{
 const executions:Execution[]=[];const f=fixture(filename,executions); const audit=new Audit()
 const saved=await run(f,Effect.gen(function*(){
   yield* f.initialize; const {db}=yield* Database.Service
   const first=yield* f.prompt(ownerText); const firstWire=yield* f.turn(done(proposal))
   expect(firstWire[0].messages.filter((message)=>message.id===first)).toHaveLength(1)
   expect(JSON.stringify(firstWire[0])).toContain("OLD_USER_RAW_ONLY:");expect(advisory(firstWire[0])).toEqual([])
   const owner=yield* f.prompt(accepted)
   const initialWires=yield* f.turn(call("verify-orders",toolName,verifyArgs),call("failure-orders",toolName,failedArgs),done(boundaries[0]))
   expect(initialWires).toHaveLength(3); for(const request of initialWires)expect(request.messages.filter((message)=>message.id===owner)).toHaveLength(1); expect(JSON.stringify(initialWires[1])).toContain("hidden-observation-73");expect(JSON.stringify(initialWires[2])).toContain("FAILED_RAW_ONLY:")
   let previous:Bound|undefined
   const stages:readonly Gold[][]=[initialGold,[...initialGold,...delta2Gold],[...initialGold,...delta2Gold,delta3Gold],[...initialGold,...delta2Gold,delta3Gold,delta4Gold],
     [...initialGold.filter((item)=>item.id!=="m2"),...delta2Gold,delta3Gold,delta4Gold,...correctedGold]]
   let currentOwner:string=owner
   for(let stage=0;stage<5;stage++){
     if(stage===1){const wires=yield* f.turn(call("checksum-orders",toolName,checksumArgs),done(boundaries[1]));for(const wire of wires)checkWire(wire,previous!,{id:owner,text:accepted},rawMarkers.slice(0,3),audit)}
     if(stage===2){const wires=yield* f.turn(call("report-orders",toolName,reportArgs),done(boundaries[2]));for(const wire of wires)checkWire(wire,previous!,{id:owner,text:accepted},rawMarkers.slice(0,4),audit)}
     if(stage===3){const wires=yield* f.turn(call("review-orders",toolName,reviewArgs),done(boundaries[3]));for(const wire of wires)checkWire(wire,previous!,{id:owner,text:accepted},rawMarkers.slice(0,5),audit)}
     if(stage===4){currentOwner=yield* f.prompt(corrected);const wires=yield* f.turn(done(boundaries[4]));checkWire(wires[0],previous!,{id:currentOwner,text:corrected},rawMarkers,audit)}
     const prior=previous?.checkpoint.artifact
     const requests=stage===0?yield* f.compact(produceInitial):stage===1?yield* f.compact(produceSecond):stage===2?yield* f.compact((carrier)=>response(carrier,"Relatório pronto","Aguardar aprovação",[
       // t1 is legitimately visible, but this exact hidden old raw string is not.
       // Actual response rejection, then one named retry over the identical carrier.
       add("values",{name:"hidden receipt",value:"hidden-observation-73",use:"invalid hidden guess"},["t1"]),
     ]),produceThird):stage===3?yield* f.compact(produceFourth):yield* f.compact(produceCorrection)
     const committed=yield* bound
     const artifact=committed.checkpoint.artifact
     const fresh=audit.read(yield* rawRows(db,audit.cut,artifact.boundary.seq))
     for(const request of requests){const carrier=audit.carrier(request,fresh,currentOwner,prior);expect(carrier.boundary.messageID).toBe(artifact.boundary.messageID); expect(carrier.boundary.seq).toBe(artifact.boundary.seq)}
     expect(requests[0].system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT)
     if(stage===2){expect(requests).toHaveLength(2);same(requests[0].messages,requests[1].messages)
       expect(requests[1].system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT+"\n\nRivet working memory correction v1: host rejected the prior reply with invalid-evidence. Re-read the same carrier and emit only a corrected JSON object; preserve protected items and exact evidence.")
       expect(requests[1].system[0].text).not.toContain("hidden-observation-73")}
     else expect(requests).toHaveLength(1)
     checkGold(audit,artifact,stages[stage],nowGold[stage],currentOwner);checkRender(committed.render,stages[stage],nowGold[stage])
     if(stage===4){expect(artifact.retired).toEqual([{id:"m2",guarded:true,afterSeq:prior!.boundary.seq,src:[audit.ref(audit.alias("u3").witness)],
       quote:exactLocation(audit,{name:"quote",alias:"u3",field:"text",literal:corrected})}]);expect(artifact.items.some((item)=>item.id==="m2")).toBe(false)}else expect(artifact.retired).toEqual([])
     if(prior){for(const old of prior.items.filter((item)=>stage!==4||item.id!=="m2"))same(artifact.items.find((item)=>item.id===old.id),old)}
     const reference=applyWorkingMemory({host:{sessionID:sid,inputID:currentOwner,ownerKind:"human",boundary:artifact.boundary,sources:audit.sources,protectedIDs:[],inventory:[],caps:NATIVE_CAPS},prior,response:f.responses.at(-1)!})
     expect(reference.ok).toBe(true); if(reference.ok)same(reference.artifact,artifact)
     for(const witness of fresh.filter((source)=>source.kind==="human"))yield* checkAdmission(db,witness)
     for(const execution of executions)yield* checkNativeReceipt(audit,execution)
     previous=committed
   }
   const lifecycle=yield* db.all<{type:string}>(`select type from event where aggregate_id='${sid}' and type glob 'session.next.compaction.*' order by seq`)
   expect(lifecycle.map((row)=>row.type)).toEqual(Array.from({length:5},()=>["session.next.compaction.started.1","session.next.compaction.ended.2"]).flat())
   expect(executions.map((entry)=>entry.args)).toEqual([verifyArgs,failedArgs,checksumArgs,reportArgs,reviewArgs]);expect(f.producers).toHaveLength(6)
   return previous!
 }))
 // New Location and actual SQLite reopen. Distinct physical witnesses:
 // protected SHA and rule already in first actual wire; omitted raw content
 // from a different physical slice is learned only via actual authorized recall.
 const reopened=fixture(filename,executions)
 const reopenedOwner=await run(reopened,Effect.gen(function*(){
   yield* reopened.initialize;const actual=yield* bound;same(actual.checkpoint,saved.checkpoint);expect(actual.pointer.eventID).toBe(saved.pointer.eventID)
   const state=yield* ContinuityStrategy.Service;expect(state.native.stats().entries).toBe(0)
   const owner=yield* reopened.prompt(currentAsk)
   reopened.monitoring(true)
   const requests=yield* reopened.turn(call("restart-recall-orders",ContinuityTools.RECALL,{reference:"t1"}),(request)=>{
     const memory=advisory(request)[0]?.text??""
     const shaField=memory.split("\n").find((line)=>line.startsWith("m5 · "))?.match(/value: "([^"\n]+)"/u)?.[1]
     const ruleField=memory.split("\n").find((line)=>line.startsWith("m3 · "))?.match(/quote: "([^"\n]+)"/u)?.[1]
     const pagePart=request.messages.flatMap((message)=>message.content).find((part)=>part.type==="tool-result"&&part.id==="restart-recall-orders")
     if(!shaField||!ruleField||pagePart?.type!=="tool-result"||pagePart.result.type!=="text")throw new Error("Reader lacks one of the two actual observed witnesses")
     const page=JSON.parse(String(pagePart.result.value));const recalled=JSON.parse(page.content)
     const rawText=recalled.state.content.find((value:{type:string})=>value.type==="text")?.text as string|undefined
     const detail=rawText?.split("\n").find((line)=>line.startsWith("RAW_LOG_ONLY:"))
     if(!detail)throw new Error("Real recall did not recover omitted detail")
     return done(`Commit ${shaField}; ${detail}; ${ruleField}`)
   })
   const observed=[...reopened.transfers];reopened.monitoring(false)
   expect(requests).toHaveLength(2);checkWire(requests[0],saved,{id:owner,text:currentAsk},rawMarkers,audit)
   expect(advisory(requests[0])[0].text).toContain(sha);expect(advisory(requests[0])[0].text).toContain(publishRule)
   expect(JSON.stringify(requests[0])).not.toContain("hidden-observation-73");expect(JSON.stringify(requests[1])).toContain("hidden-observation-73")
   expect(state.native.stats().misses).toBeGreaterThan(0);expect(observed.some((transfer)=>transfer.detail)).toBe(true)
   const {db}=yield* Database.Service;const history=yield* SessionHistory.loadAll(db,sid)
   const part=history.flatMap((message)=>message.type==="assistant"?message.content:[]).find((part)=>part.type==="tool"&&part.id==="restart-recall-orders")
   if(part?.type!=="tool"||part.state.status!=="completed"||part.state.content[0]?.type!=="text")return yield* Effect.die("Actual recall settlement missing")
   const page=JSON.parse(part.state.content[0].text);const original=audit.alias("t1")
   expect(audit.alias("u1").row.id).not.toBe(original.row.id)
   expect(page).toMatchObject({status:"found",source:{message_id:original.row.id,part_id:original.witness.partID},extent:"stored_projection",complete:true})
   expect(JSON.parse(page.content).state.content[0].text).toBe(verifyOutput)
   const answer=history.at(-1);if(answer?.type!=="assistant")return yield* Effect.die("No actual final reader")
   expect(answer.content.filter((part)=>part.type==="text").map((part)=>part.text).join("")).toBe(`Commit ${sha}; ${secretDetail}; ${publishRule}`)
   expect(executions).toHaveLength(5);expect(reopened.producers).toHaveLength(0)
   const missing=yield* reopened.turn(call("missing-orders",ContinuityTools.RECALL,{reference:"t999999"}),done("Referência indisponível; não repetir verificação."))
   const unavailable=missing[1].messages.flatMap((message)=>message.content).find((part)=>part.type==="tool-result"&&part.id==="missing-orders")
   if(unavailable?.type!=="tool-result"||unavailable.result.type!=="text")return yield* Effect.die("Missing actual unavailable result")
   expect(JSON.parse(String(unavailable.result.value))).toMatchObject({status:"unavailable",reason:"missing"});expect(JSON.stringify(unavailable)).not.toContain("hidden-observation-73")
   return {id:owner,messageID:answer.id}
 }))
 // Actual revoked registration permission must not expose the source, even
 // through explicit authorized-registry settlement. This is not a simulated
 // denial or a new provider call. The old durable checkpoint remains.
 const denied=fixture(filename,executions,true)
 await run(denied,Effect.gen(function*(){
   yield* denied.initialize;const reg=yield* ToolRegistry.Service;const materialized=yield* reg.materialize()
   const permission=yield* PermissionV2.Service
   expect(yield* permission.evaluate({action:ContinuityTools.RECALL,resources:["*"],save:["*"],sessionID:sid,agent:AgentV2.defaultID,source:{type:"tool",messageID:reopenedOwner.messageID,callID:"denied-recall-orders"}})).toBe("deny")
   const result=yield* materialized.settle({sessionID:sid,agent:AgentV2.defaultID,assistantMessageID:reopenedOwner.messageID,
     call:{type:"tool-call",id:"denied-recall-orders",name:ContinuityTools.RECALL,input:{reference:"t1"}}})
   expect(result.result.type).toBe("error");expect(String(result.result.value)).toContain("Permission for context_recall was not granted");expect(JSON.stringify(result)).not.toContain("hidden-observation-73")
   expect(executions).toHaveLength(5);expect(denied.normal).toHaveLength(0);expect(denied.producers).toHaveLength(0)
   expect((yield* bound).pointer.eventID).toBe(saved.pointer.eventID)
 }))
}),180_000)

/** B: actual millions-of-bytes, bounded native history progression. Use
 * genuine Synthetic native events as distinct noncitable records, never
 * imported SQL rows or raw producer input. The physical >36MiB corpus is
 * larger than one native cap; only the oracle reads each bounded batch. */
const batchSize=1010, batches=10
const longMarker=(index:number)=>`LONG_NATIVE_PRIVATE_${String(index).padStart(5,"0")}_`
const longBody=(index:number)=>longMarker(index)+"café 👩‍💻 raw-only ".repeat(240)
const longRule="Nunca publicar o fixture."
const longCurrent="Continue a qualificação local, sem refazer o trabalho."
const literalLong=(carrier:Carrier)=>response(carrier,"Continuar qualificação local","Aguardar nova tarefa",carrier.prior?[]:[add("rules",{kind:"must_not",rule:longRule,quote:longRule},["u1"])])
const appendClosed=Effect.fnUntraced(function*(events:EventV2.Interface,text:string){
 const id=SessionMessage.ID.create();const start=yield* events.publish(SessionEvent.Step.Started,{sessionID:sid,assistantMessageID:id,timestamp,agent:AgentV2.defaultID,
   model:{id:ModelV2.ID.make(target.id),providerID:ProviderV2.ID.make(target.provider)}})
 yield* events.publish(SessionEvent.Text.Started,{sessionID:sid,assistantMessageID:id,timestamp,textID:"batch-visible"})
 yield* events.publish(SessionEvent.Text.Ended,{sessionID:sid,assistantMessageID:id,timestamp,textID:"batch-visible",text})
 yield* events.publish(SessionEvent.Step.Ended,{sessionID:sid,assistantMessageID:id,timestamp,finish:"stop",tokens,cost:0})
 return {messageID:id,seq:start.durable!.seq}
})
test("F4 WM09: actual >10012 physical rows and >36 MiB through repeated native cuts; bounded restart and warm reads",()=>withFile("rivet-native-long-",async(filename)=>{
 const executions:Execution[]=[],f=fixture(filename,executions),audit=new Audit()
 const plans:Query[]=[]
 const final=await run(f,Effect.gen(function*(){
   yield* f.initialize;const {db}=yield* Database.Service;const events=yield* EventV2.Service
   const historicalOwner=yield* f.prompt(longRule);yield* f.turn(done("Objetivo local registrado."))
   const owner=yield* f.prompt(longCurrent);yield* f.turn(done("Tarefa local em andamento."))
   expect(owner).not.toBe(historicalOwner)
   // Commit the first genuine native owner+assistant before long batches;
   // every later batch has exactly one legal terminal assistant boundary.
   const initial=yield* f.compact(literalLong);let previous=yield* bound
   let fresh=audit.read(yield* rawRows(db,audit.cut,previous.pointer.cutSeq));audit.carrier(initial[0],fresh,owner,undefined)
   const firstRule=previous.checkpoint.artifact.items[0];expect(firstRule.src[0].messageID).toBe(historicalOwner);const priorGold=[{id:"m1",section:"rules" as const,fields:{kind:"must_not",rule:longRule,quote:longRule},src:["u1"],exact:{name:"quote" as const,alias:"u1",field:"text" as const,literal:longRule}}]
   checkGold(audit,previous.checkpoint.artifact,priorGold,["Continuar qualificação local","Aguardar nova tarefa","a2"],owner)
   for(const witness of fresh.filter((source)=>source.kind==="human"))yield* checkAdmission(db,witness)
   let referencePasses=0,physicalBytes=0;const priorSyntheticIDs=new Set<string>();const cutMetrics:{queries:number;rows:number;resultBytes:number;rawPhysicalBytes:number;deltaRows:number;deltaRawBytes:number;wireBytes:number;activeRefs:number}[]=[]
   for(let batch=0;batch<batches;batch++){
     const ownIDs:string[]=[]
     // Native events and projector in real bounded transactions; no fake
     // durable identities. 1010*~5KiB is safely below one host raw cap.
     for(let offset=0;offset<batchSize;offset+=100)yield* events.transact(Effect.gen(function*(){
       for(let i=offset;i<Math.min(batchSize,offset+100);i++){
         const id=SessionMessage.ID.create();ownIDs.push(id)
         yield* events.publish(SessionEvent.Synthetic,{sessionID:sid,messageID:id,timestamp,text:longBody(batch*batchSize+i)})
       }
     }))
     const boundary=yield* appendClosed(events,`Lote local ${batch+1} concluído.`)
     f.monitoring(true);const requests=yield* f.compact(literalLong);const measured=[...f.transfers];f.monitoring(false)
     const commit=yield* bound;expect(commit.pointer.cutSeq).toBe(boundary.seq);expect(commit.checkpoint.artifact.boundary).toEqual(boundary)
     expect(measured.some((record)=>record.synthetic===batchSize)).toBe(true)
     const materialized=measured.filter((record)=>record.synthetic>0)
     expect(materialized.every((record)=>record.synthetic<=batchSize&&record.rawBytes<=NATIVE_CAPS.sourceBytes&&record.count<=NATIVE_CAPS.sources)).toBe(true)
     expect(materialized.flatMap((record)=>record.ids).some((id)=>priorSyntheticIDs.has(id))).toBe(false)
     expect(new Set(materialized.flatMap((record)=>record.ids).filter((id)=>ownIDs.includes(id))).size).toBe(batchSize)
     const actualRange=materialized.find((record)=>/from session_message indexed by session_message_session_seq_idx/u.test(record.query.sql)&&/seq\s*<=/u.test(record.query.sql)&&/seq\s*>/u.test(record.query.sql))
     if(!actualRange)return yield* Effect.die("Actual bounded delta SQL absent")
     plans.push(actualRange.query)
     cutMetrics.push({queries:measured.length,rows:measured.reduce((sum,value)=>sum+value.count,0),resultBytes:measured.reduce((sum,value)=>sum+value.bytes,0),
       rawPhysicalBytes:measured.reduce((sum,value)=>sum+value.rawBytes,0),deltaRows:materialized.reduce((sum,value)=>sum+value.count,0),
       deltaRawBytes:materialized.reduce((sum,value)=>sum+value.rawBytes,0),wireBytes:envelopeBytes(requests[0]),
       activeRefs:new Set([...commit.checkpoint.artifact.items.flatMap((item)=>item.src),...commit.checkpoint.artifact.now.src,commit.checkpoint.artifact.owner].map((ref)=>ref.hash)).size})
     const physical=yield* rawRows(db,audit.cut,commit.pointer.cutSeq);physicalBytes+=physical.reduce((sum,row)=>sum+bytes(row.data),0)
     const physicallySynthetic=physical.filter((row)=>row.type==="synthetic");expect(physicallySynthetic.map((row)=>row.id)).toEqual(ownIDs)
     for(let i=0;i<physicallySynthetic.length;i++)expect(JSON.parse(physicallySynthetic[i].data).text).toBe(longBody(batch*batchSize+i))
     fresh=audit.read(physical);audit.carrier(requests[0],fresh,owner,previous.checkpoint.artifact)
     const artifact=commit.checkpoint.artifact
     checkGold(audit,artifact,priorGold,["Continuar qualificação local","Aguardar nova tarefa",`a${batch+3}`],owner)
     same(artifact.items[0],firstRule);expect(artifact.protectedIDs).toEqual(["m1"]);expect(artifact.items).toHaveLength(1)
     expect(artifact.coverage.aliasHighWater).toEqual({u:2,a:batch+3,t:0});expect(artifact.coverage.count).toBeGreaterThan(previous.checkpoint.artifact.coverage.count)
     expect(JSON.stringify(requests[0])).not.toContain("LONG_NATIVE_PRIVATE_");expect(JSON.stringify(artifact)).not.toContain("LONG_NATIVE_PRIVATE_");expect(commit.render).not.toContain("LONG_NATIVE_PRIVATE_")
     expect(bytes(JSON.stringify(artifact))).toBeLessThan(8000);expect(bytes(commit.render)).toBeLessThan(4000)
     // The slow full-history reference intentionally validates each historic
     // witness against its own bound, then the actual current delta against
     // the bounded contract. The independent audit already captured these
     // metadata-only witnesses from each real physical batch; no runtime or
     // second whole-history raw read, and no artificial lifetime cap here.
     const reference=applyWorkingMemory({host:{sessionID:sid,inputID:owner,ownerKind:"human",boundary:artifact.boundary,sources:audit.sources,protectedIDs:[],inventory:[],caps:NATIVE_CAPS},prior:previous.checkpoint.artifact,response:f.responses.at(-1)!})
     expect(reference.ok).toBe(true);if(reference.ok)same(reference.artifact,artifact);referencePasses++
     ownIDs.forEach((id)=>priorSyntheticIDs.add(id));previous=commit
   }
   const totals=yield* db.get<{rows:number;bytes:number;distinctIDs:number}>(`select count(*) as rows,count(distinct id) as distinctIDs,total(length(cast(data as blob))) as bytes from session_message where session_id='${sid}' and type='synthetic'`)
   expect(totals?.rows).toBe(batchSize*batches);expect(totals?.distinctIDs).toBe(batchSize*batches);expect(totals!.rows).toBeGreaterThan(10012);expect(totals!.bytes).toBeGreaterThan(36*1024*1024)
   expect(previous.checkpoint.artifact.coverage.count).toBeGreaterThan(10012)
   expect(physicalBytes).toBeGreaterThanOrEqual(totals!.bytes);expect(physicalBytes).toBeGreaterThan(NATIVE_CAPS.sourceBytes)
   expect(audit.sources.length).toBeGreaterThan(NATIVE_CAPS.sources);expect(referencePasses).toBe(batches)
   expect(cutMetrics).toHaveLength(batches);expect(cutMetrics.every((value)=>value.deltaRows>=batchSize&&value.deltaRawBytes>0&&value.resultBytes>0&&value.wireBytes>0&&value.activeRefs===3)).toBe(true)
   expect(f.producers).toHaveLength(batches+1);expect(executions).toHaveLength(0)
   return {bound:previous,owner,firstRule,totals,referencePasses,cutMetrics}
 }))
 // EXPLAIN the SQL actually compiled by the native driver with the original
 // bindings, in a read-only connection to that exact fixture database. This
 // is a query-plan check, NOT a claimed SQLite VM visit counter or benchmark.
 const sqlite=await import("bun:sqlite");const inspect=new sqlite.Database(filename,{readonly:true})
 try{expect(plans).toHaveLength(batches);for(const query of plans){
   expect(query.params.every((value)=>value===null||typeof value==="number"||typeof value==="string")).toBe(true)
   const plan=inspect.query<{detail:string},(string|number|null)[]>("EXPLAIN QUERY PLAN "+query.sql).all(...query.params)
   expect(plan.some((row)=>/SEARCH.*session_message_session_seq_idx.*session_id=\?.*seq>\?.*seq<\?/u.test(row.detail))).toBe(true)
   expect(plan.some((row)=>/SCAN session_message/u.test(row.detail))).toBe(false)
 }}finally{inspect.close()}
 const reopened=fixture(filename,executions)
 await run(reopened,Effect.gen(function*(){
   yield* reopened.initialize;const current=yield* bound;same(current.checkpoint,final.bound.checkpoint);same(current.checkpoint.artifact.items[0],final.firstRule)
   const state=yield* ContinuityStrategy.Service;expect(state.native.stats()).toMatchObject({entries:0,hits:0,misses:0})
   reopened.monitoring(true);const first=yield* reopened.turn(done("Continuidade retomada localmente."));const cold=[...reopened.transfers];reopened.monitoring(false)
   checkWire(first[0],final.bound,{id:final.owner,text:longCurrent},["LONG_NATIVE_PRIVATE_"])
   expect(state.native.stats().misses).toBeGreaterThan(0);expect(state.native.stats().entries).toBe(1)
   expect(state.native.stats().retainedBytes).toBeLessThan(32*1024*1024)
   expect(cold.some((transfer)=>transfer.synthetic>0)).toBe(false)
   expect(cold.some((transfer)=>transfer.ids.includes(final.firstRule.src[0].messageID))).toBe(true)
   reopened.monitoring(true);const second=yield* reopened.turn(done("O trabalho concluído continua concluído."));const warm=[...reopened.transfers];reopened.monitoring(false)
   checkWire(second[0],final.bound,{id:final.owner,text:longCurrent},["LONG_NATIVE_PRIVATE_"])
   expect(state.native.stats().hits).toBeGreaterThan(0);expect(warm.some((transfer)=>transfer.synthetic>0)).toBe(false)
   expect(warm.some((transfer)=>transfer.ids.includes(final.firstRule.src[0].messageID))).toBe(false)
   // Current owner is still required once on each wire; the warm projection
   // must not materialize covered historical synthetic rows. No per-turn
   // full transcript benchmark or fabricated token/cache/provider cost.
   expect(Math.max(...warm.map((transfer)=>transfer.count))).toBeLessThan(batchSize)
   expect(Math.max(...cold.map((transfer)=>transfer.count))).toBeLessThan(batchSize)
   expect(reopened.producers).toHaveLength(0);expect(executions).toHaveLength(0)
   const observation=(records:Transfer[])=>({queries:records.length,rows:records.reduce((sum,value)=>sum+value.count,0),
     serializedResultBytes:records.reduce((sum,value)=>sum+value.bytes,0),rawPhysicalBytes:records.reduce((sum,value)=>sum+value.rawBytes,0)})
   console.info("WM09 actual native scripted fixture observations",JSON.stringify({physical:final.totals,referencePasses:final.referencePasses,
     cuts:final.cutMetrics,cold:observation(cold),warm:observation(warm),coldWireBytes:envelopeBytes(first[0]),warmWireBytes:envelopeBytes(second[0]),
     providerBilling:"not-invoked",sqliteVMVisits:"not-observed",historicalV5:"unavailable"}))
 }))
}),600_000)
const consumerGold = (checkpoint: Bound) => checkpoint.render.split("\n").map((line) => {
  const parts = line.split(" · "), item = checkpoint.checkpoint.artifact.items.find(({ id }) => id === parts[0])
  if (item?.section !== "rules" && !(item?.section === "decisions" && (item.fields.by === "user" || item.fields.by === "agreed"))) return line
  const allowed = item.section === "rules" ? ["quote: "] : ["by: ", "quote: "]
  return [parts[0], ...parts.slice(1, -1).filter((part) => allowed.some((field) => part.startsWith(field))), parts.at(-1)].join(" · ")
}).join("\n")
