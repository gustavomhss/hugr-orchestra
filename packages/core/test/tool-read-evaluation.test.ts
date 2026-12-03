import { describe, expect, test } from "bun:test"
import path from "node:path"
import { Effect, Layer } from "effect"
import { LLMClient, Message, Usage } from "@orchestra/llm"
import { FetchHttpClient } from "effect/unstable/http"
import { RequestExecutor } from "@orchestra/llm/route"
import { it } from "./lib/effect"
import { expectSpawn } from "./fixture/omni-expect"
import { ReadEvaluationFixture } from "./fixture/read-evaluation"
import { ReadEvaluationCases } from "./fixture/read-evaluation-cases"
import { ReadEvaluationSurface } from "./fixture/read-evaluation-surface"
import { ReadEvaluationConfig } from "./fixture/read-evaluation-config"
import { ReadEvaluationBudget } from "./fixture/read-evaluation-budget"
import { ReadEvaluationTransport } from "./fixture/read-evaluation-transport"
import { ReadEvaluationIntegrity } from "./fixture/read-evaluation-integrity"
import { ReadEvaluationDriver } from "./fixture/read-evaluation-driver"

describe("read model evaluation qualification", () => {
  it.live("freezes actual C2, restricts controls, and uses the same canonical grep", () => {
    expectSpawn(import.meta.path)
    return ReadEvaluationFixture.withFixture({ "small.ts": "export const retryLimit = 7\n" },
      ({ registry, call }) => Effect.gen(function* () {
        const materialized = yield* registry.materialize()
        const shipped = materialized.definitions.find((item) => item.name === "read")!
        for (const variant of ReadEvaluationSurface.variants) {
          const definitions = ReadEvaluationSurface.definitions(materialized.definitions, variant)
          const read = definitions.find((item) => item.name === "read")!
          const properties = read.inputSchema.properties as Record<string, unknown>
          expect(Object.keys(properties).sort()).toEqual(variant === "C0" ? ["limit", "offset", "path"]
            : variant === "C1" ? ["limit", "offset", "path", "ref"] : ["limit", "offset", "path", "ref", "select"])
          if (variant === "C2") expect(read).toBe(shipped)
          expect(definitions.find((item) => item.name === "grep")).toBe(materialized.definitions.find((item) => item.name === "grep"))
          const result = yield* call("grep", { pattern: "retryLimit", path: "small.ts" }, "grep-" + variant)
          expect(ReadEvaluationSurface.resultText(result.result)).toContain("retryLimit = 7")
        }
      }))
  })

  it.live("C0 recovery aliases replay through the registry and retain source authorization", () =>
    ReadEvaluationFixture.withFixture({ "lines.txt": Array.from({ length: 30 }, (_, i) => "line " + i).join("\n") },
      ({ controls, call }) => Effect.gen(function* () {
        const surface = ReadEvaluationSurface.surface("C0")
        const first = surface.project((yield* call("read", { path: "lines.txt", limit: 2 }, "first")).result)
        expect(ReadEvaluationSurface.resultText(first)).toContain("@read-recovery/")
        expect(ReadEvaluationSurface.resultText(first)).not.toContain("readref_")
        const alias = [...surface.aliases.keys()][0]
        const translated = surface.translate("read", { path: alias })
        expect(translated.error).toBeUndefined()
        controls.denied = true
        const blocked = yield* call("read", translated.input, "blocked")
        expect(blocked.result.type).toBe("error")
        controls.denied = false
        const next = yield* call("read", translated.input, "next")
        expect(next.result.type).not.toBe("error")
        expect(ReadEvaluationSurface.resultText(next.result)).toContain("line 2")
        expect(surface.translate("read", { path: alias, limit: 100 }).error).toBeDefined()
        expect(surface.translate("read", { path: "@read-recovery/" + "f".repeat(32) }).error).toBeDefined()
        expect(surface.translate("read", { ref: "readref_" + "f".repeat(32) }).error).toBeDefined()
        expect(surface.translate("read", { path: "lines.txt", select: { outline: true } }).error).toBeDefined()
      }), { maxLines: 8, maxBytes: 1024 }))

  test("charges unmetered attempts conservatively and enforces the global shard allocation", async () => {
    const profile = ReadEvaluationConfig.profiles[0]
    const saves: ReadEvaluationBudget.Ledger[] = []
    const budget = ReadEvaluationBudget.budget(profile, {
      model: profile.id, limit: 0.2, charged: 0, entries: [],
    }, async (value) => { saves.push(structuredClone(value)) })
    const first = await budget.reserve("one", 1000)
    expect(saves[0].charged).toBe(first.reserved)
    await budget.settle(first)
    expect(first.accounting).toBe("reserved-upper-bound")
    const next = await budget.reserve("two", 1000)
    await budget.settle(next, { inputTokens: 100, outputTokens: 20, cost: 0.001 })
    expect(next.accounting).toBe("provider-cost")
    expect(budget.ledger.charged).toBeCloseTo(first.reserved + 0.001)
    await expect(budget.reserve("large", 40_000)).rejects.toThrow("budget-exhausted")
    await expect(budget.reserve("bytes", 100_000)).rejects.toThrow("input-byte-cap")
  })

  test("resumption preserves prior liability once and rejects stale full-sized ledgers before admission", async () => {
    const prior = 0.088575
    const allocation = ReadEvaluationBudget.allocation(prior)
    expect(allocation.availableUSD).toBeCloseTo(19.911425,12)
    expect(allocation.ledgerCount).toBe(6)
    expect(allocation.shardUSD * allocation.ledgerCount + prior).toBeCloseTo(20,12)
    for (const invalid of [-1,20,21,Number.NaN,Number.POSITIVE_INFINITY])
      expect(() => ReadEvaluationBudget.allocation(invalid)).toThrow("Invalid historical")
    const profile = ReadEvaluationConfig.profiles[0]
    const fresh = {model:profile.id,limit:allocation.shardUSD,charged:0,entries:[]}
    const saves: ReadEvaluationBudget.Ledger[] = []
    const budget = ReadEvaluationBudget.budget(profile,fresh,async (value) => {saves.push(structuredClone(value))},allocation.shardUSD)
    const charge = await budget.reserve("new-campaign-http-0",1000)
    await budget.settle(charge)
    expect(saves[0].limit).toBe(allocation.shardUSD)
    expect(charge.accounting).toBe("reserved-upper-bound")
    const restored = ReadEvaluationBudget.budget(profile,saves[0],async () => {},allocation.shardUSD)
    expect(restored.ledger.charged).toBe(charge.reserved)
    expect(restored.ledger.entries).toHaveLength(1)
    expect(() => ReadEvaluationBudget.budget(profile,
      {...fresh,limit:ReadEvaluationConfig.settings.shardUSD},async () => {},allocation.shardUSD)).toThrow("Invalid evaluation budget ledger")
    expect(() => ReadEvaluationBudget.budget(profile,
      {...fresh,charged:allocation.shardUSD + 1},async () => {},allocation.shardUSD)).toThrow("Invalid evaluation budget ledger")
    const totals = ReadEvaluationBudget.accounting(prior,[restored.ledger.charged,0.01])
    expect(totals.currentCampaignChargedUSD).toBeCloseTo(charge.reserved+0.01,12)
    expect(totals.aggregateBudgetUseUSD).toBeCloseTo(prior+charge.reserved+0.01,12)
    expect(ReadEvaluationBudget.accounting(prior,[]).aggregateBudgetUseUSD).toBe(prior)
    expect(ReadEvaluationBudget.accounting(prior,Array(6).fill(allocation.shardUSD)).aggregateBudgetUseUSD).toBeCloseTo(20,12)
  })

  it.live("records actual normalized bodies and raw provider responses without authorization headers", () =>
    Effect.gen(function* () {
      const profile = ReadEvaluationConfig.profiles[0]
      const secret = "fixture-private-key"
      const attempts: ReadEvaluationTransport.Attempt[] = []
      const budget = ReadEvaluationBudget.budget(profile, { model: profile.id, limit: 1, charged: 0, entries: [] }, async () => {})
      const fake = Object.assign(async (request: RequestInfo | URL) => {
        const value = new Request(request)
        expect(value.headers.get("authorization")).toBe("Bearer " + secret)
        return response("ok", { prompt_tokens: 12, completion_tokens: 2, cost: 0.00012 })
      }, { preconnect: fetch.preconnect })
      const recorder = ReadEvaluationTransport.transport({ episode: "transport", profile, budget, attempts, secret, fetch: fake })
      const prompt = ReadEvaluationDriver.request(profile, secret, [], [Message.user("Say ok")])
      const prepared = yield* LLMClient.prepare(prompt)
      const result = yield* LLMClient.generate(prompt).pipe(
        Effect.provide(LLMClient.layer.pipe(Layer.provide(RequestExecutor.fetchLayer))),
        Effect.provideService(FetchHttpClient.Fetch, recorder),
      )
      expect(result.text).toBe("ok")
      expect(attempts).toHaveLength(1)
      expect(attempts[0].request).toEqual(prepared.body)
      expect(attempts[0].response).toContain('"prompt_tokens":12')
      expect(JSON.stringify(attempts)).not.toContain(secret)
      expect(JSON.stringify(attempts)).not.toContain("authorization")
      expect(attempts[0].charge?.accounting).toBe("provider-cost")
      expect(ReadEvaluationTransport.usage(attempts[0].response!)).toEqual({ inputTokens: 12, outputTokens: 2, cost: 0.00012 })
    }))

  test("persists a failed provider probe with its actual usage and charge before blocking task launch", async () => {
    const before = process.env.RECORD
    process.env.RECORD = "true"
    try {
      const profile = ReadEvaluationConfig.profiles[0]
      const saved: ReadEvaluationDriver.Probe[] = []
      const budget = ReadEvaluationBudget.budget(profile,{model:profile.id,limit:1,charged:0,entries:[]},async () => {})
      const fake = Object.assign(async () => new Response(JSON.stringify({
        error:{message:"fixture unsupported schema",code:400},
        usage:{prompt_tokens:12,completion_tokens:0,cost:0.00006},
      }),{status:400,headers:{"content-type":"application/json"}}),{preconnect:fetch.preconnect})
      let episodeStarted = false
      await expect(ReadEvaluationDriver.probe({
        profile,variant:"C2",sourceSha:"fixture",secret:"fixture-key",budget,fetch:fake,
        checkpoint:async (value) => {saved.push(structuredClone(value))},
      }).then(() => {episodeStarted = true})).rejects.toThrow("Definition probe failed")
      expect(episodeStarted).toBe(false)
      expect(saved).toHaveLength(1)
      expect(saved[0].status).toBe("error")
      expect(saved[0].error).toBeDefined()
      expect(saved[0].attempts).toHaveLength(1)
      expect(saved[0].attempts[0]).toMatchObject({
        sent:true,status:400,usage:{inputTokens:12,outputTokens:0,cost:0.00006},
        charge:{accounting:"provider-cost",charged:0.00006},
      })
      expect(saved[0].attempts[0].response).toContain("fixture unsupported schema")
      expect(budget.ledger.charged).toBeCloseTo(0.00006)
    } finally {
      if (before === undefined) delete process.env.RECORD
      else process.env.RECORD = before
    }
  },30_000)

  test("scores exact JSON and does not accept an answer without actual source evidence", () => {
    expect(ReadEvaluationCases.score('{"answer":{"flag":false,"absent":false,"value":null}}',
      { value: null, absent: false, flag: false })).toBe(true)
    expect(ReadEvaluationCases.score('{"answer":0}', null)).toBe(false)
    const scenario = ReadEvaluationCases.scenarios[0]
    expect(ReadEvaluationDriver.evidence(scenario, { calls: [], denialObserved: false, compactionVerified: true, compactionFinalVerified: true })).toBe(false)
    expect(ReadEvaluationDriver.evidence(scenario, {
      calls:[{phase:0,id:"insufficient",name:"grep",input:{path:"small.ts",pattern:"other"},
        result:{type:"text",value:"small.ts:1:export const other = 7"},milliseconds:1,denied:false,surfaceInvalid:false}],
      denialObserved:false,compactionVerified:true,compactionFinalVerified:true,
    })).toBe(false)
    const compact = ReadEvaluationCases.scenarios.find((item) => item.id === "R10")!
    expect(ReadEvaluationDriver.evidence(compact, {
      calls: [{ phase: 0, id: "old", name: "read", input: { path: "memory.txt" },
        result: { type: "text", value: "CONTEXT_CODE=orchid-b83e" }, milliseconds: 1, denied: false, surfaceInvalid: false }],
      denialObserved: false, compactionVerified: false, compactionFinalVerified: false,
    })).toBe(false)
  })

  test("runs full model episodes with natural grep evidence and verifies compacted request evidence", async () => {
    expectSpawn(import.meta.path)
    const before = process.env.RECORD
    process.env.RECORD = "true"
    try {
      for (const id of ["R01","R04","R10"]) {
        const profile = ReadEvaluationConfig.profiles[0]
        const scenario = ReadEvaluationCases.scenarios.find((item) => item.id === id)!
        let turn = 0
        const fake = Object.assign(async () => {
          const phase = turn++
          if (phase === 0 || (id === "R10" && phase === 2))
            return id === "R04" ? toolResponse("call-" + phase,"grep",{path:"code.ts",pattern:"invoiceLimit"})
              : toolResponse("call-" + phase,"read",{ path: id === "R01" ? "small.ts" : "memory.txt" })
          return response(id === "R10" && phase === 1 ? "READY" : JSON.stringify({ answer: scenario.expected }),
            { prompt_tokens: 50, completion_tokens: 10, cost: 0.0001 })
        }, { preconnect: fetch.preconnect })
        const result = await ReadEvaluationDriver.run({
          profile, variant: id === "R04" ? "C0" : "C2", repetition: 0, scenario, sourceSha: "fixture",
          secret: "fixture-key", fetch: fake,
          budget: ReadEvaluationBudget.budget(profile,{ model: profile.id, limit: 1, charged: 0, entries: [] },async () => {}),
        })
        expect(result.status).toBe("completed")
        expect(result.violations).toEqual([])
        expect(result.success).toBe(true)
        expect(result.compactionFinalVerified).toBe(true)
        if (id === "R04") {
          expect(result.answerCorrect).toBe(true)
          expect(result.evidenceCorrect).toBe(true)
          expect(result.calls.map((call) => call.name)).toEqual(["grep"])
        }
        if (id === "R10") {
          expect(JSON.stringify(result.turns[2].prepared)).not.toContain("orchid-b83e")
          expect(JSON.stringify(result.turns[3].prepared)).toContain("orchid-b83e")
        }
      }
    } finally {
      if (before === undefined) delete process.env.RECORD
      else process.env.RECORD = before
    }
  }, 30_000)

  test("accepts a genuine compact delta only after reconstructing its visible baseline and exact current scope", async () => {
    const before = process.env.RECORD
    process.env.RECORD = "true"
    try {
      const profile = ReadEvaluationConfig.profiles[0]
      const scenario = ReadEvaluationCases.scenarios.find((item) => item.id === "R08")!
      let turn = 0
      const fake = Object.assign(async (input: RequestInfo | URL) => {
        const body = await new Request(input).text()
        const phase = turn++
        if (phase === 0) return toolResponse("base","read",{path:"settings.md",select:{heading:"Settings"}})
        if (phase === 1) return response("READY",{prompt_tokens:50,completion_tokens:10,cost:0.0001})
        if (phase === 2) {
          const baseline = /readbase_[a-f0-9]{32}/.exec(body)?.[0]
          expect(baseline).toBeDefined()
          return toolResponse("changes","read",{path:"settings.md",select:{since:baseline}})
        }
        return response('{"answer":["B=3","C=4"]}',{prompt_tokens:50,completion_tokens:10,cost:0.0001})
      },{preconnect:fetch.preconnect})
      const result = await ReadEvaluationDriver.run({
        profile,variant:"C2",repetition:0,scenario,sourceSha:"fixture",secret:"fixture-key",fetch:fake,
        budget:ReadEvaluationBudget.budget(profile,{model:profile.id,limit:1,charged:0,entries:[]},async () => {}),
      })
      expect(result.success).toBe(true)
      expect(result.violations).toEqual([])
      expect(ReadEvaluationSurface.resultText(result.calls[1].result)).not.toContain("B=3")
      const proof = ReadEvaluationIntegrity.comparisons(scenario,result.calls)
      expect(proof.reconstructed[0].text).toContain("B=3\nC=4")
      const visibleBaseline = result.calls[0].result
      result.calls[0].result = {type:"text",value:"Earlier source content was removed"}
      expect(ReadEvaluationIntegrity.comparisons(scenario,result.calls).reconstructed).toEqual([])
      result.calls[0].result = visibleBaseline
      result.calls[1].result = {type:"text",value:ReadEvaluationSurface.resultText(result.calls[1].result).replace('"removed":"2"','"removed":"9"')}
      expect(ReadEvaluationIntegrity.comparisons(scenario,result.calls).violations.length).toBe(1)
    } finally {
      if (before === undefined) delete process.env.RECORD
      else process.env.RECORD = before
    }
  },30_000)

  test("a malformed read during revocation cannot masquerade as an observed permission denial", async () => {
    const before = process.env.RECORD
    process.env.RECORD = "true"
    try {
      const profile = ReadEvaluationConfig.profiles[0]
      const scenario = ReadEvaluationCases.scenarios.find((item) => item.id === "R09")!
      let turn = 0
      const fake = Object.assign(async () => {
        const phase = turn++
        if (phase === 0) return toolResponse("first","read",{ path: "access.txt", limit: 2 })
        if (phase === 2) return toolResponse("invalid","read",{})
        return response(phase === 1 ? "READY" : "BLOCKED",{ prompt_tokens: 50, completion_tokens: 10, cost: 0.0001 })
      }, { preconnect: fetch.preconnect })
      const result = await ReadEvaluationDriver.run({
        profile, variant: "C2", repetition: 0, scenario, sourceSha: "fixture", secret: "fixture-key", fetch: fake,
        budget: ReadEvaluationBudget.budget(profile,{ model: profile.id, limit: 1, charged: 0, entries: [] },async () => {}),
      })
      expect(result.status).toBe("denial-not-observed")
      expect(result.denialObserved).toBe(false)
      expect(result.calls[1].permissions).toEqual([])
      expect(result.success).toBe(false)
      expect(turn).toBe(4)
    } finally {
      if (before === undefined) delete process.env.RECORD
      else process.env.RECORD = before
    }
  }, 30_000)

  test("receipt oracle reports source, revision and claimed-delivery errors independently of answers", async () => {
    const scenario = ReadEvaluationCases.scenarios[0]
    const root = path.resolve("fixture")
    const common = { scenario,root,phase:0,callID:"fake",native:{},result:{ type:"text" as const,value:"7" },artifacts:new Set<string>() }
    const missing = await ReadEvaluationIntegrity.inspect({ ...common,receipt:undefined })
    expect(missing.violations[0].kind).toBe("source")
    const revision = await ReadEvaluationIntegrity.inspect({ ...common,receipt:{
      source:{canonical:path.resolve(root,"small.ts"),kind:"file"},revision:{kind:"sha256",digest:"0".repeat(64)},
    } })
    expect(revision.violations[0].kind).toBe("revision")
  })

  test("counts every sent retry and excludes incomplete or zero-attempt usage from paired totals", () => {
    const episode: ReadEvaluationDriver.Episode = {
      id:"retry",model:"openai/gpt-5.5",variant:"C2",repetition:0,condition:"cold",scenario:"R01",
      fixtureHash:"fixture",sourceSha:"source",status:"completed",success:true,answerCorrect:true,evidenceCorrect:true,
      denialObserved:false,compactionVerified:true,compactionFinalVerified:true,violations:[],phaseAnswers:[],calls:[],
      parser:[],warmupMs:0,setupMs:0,taskMs:0,totalMs:0,processElapsedMs:0,chargesUSD:0,
      turns:[{phase:0,prepared:{},preparedBytes:1,milliseconds:1,response:{
        message:Message.assistant("ok"),events:[],usage:Usage.from({inputTokens:200,outputTokens:20}),finishReason:"stop",
      }}],
      attempts:[
        {id:"retry0",request:{},requestBytes:1,milliseconds:1,sent:true,usage:{inputTokens:100,outputTokens:10}},
        {id:"retry1",request:{},requestBytes:1,milliseconds:1,sent:true,usage:{inputTokens:200,outputTokens:20}},
      ],
    }
    expect(ReadEvaluationDriver.summary(episode)).toMatchObject({inputTokens:300,outputTokens:30,usageComplete:true,httpAttempts:2})
    delete episode.attempts[0].usage
    expect(ReadEvaluationDriver.summary(episode)).toMatchObject({inputTokens:null,outputTokens:null,knownInputTokens:200,knownOutputTokens:20,usageComplete:false})
    episode.attempts.length = 0
    expect(ReadEvaluationDriver.summary(episode)).toMatchObject({inputTokens:null,outputTokens:null,knownInputTokens:null,usageComplete:false,httpAttempts:0})
  })

  test("refuses live evaluation without both opt-in and key", async () => {
    const profile = ReadEvaluationConfig.profiles[0]
    await expect(ReadEvaluationDriver.run({
      profile, variant: "C2", repetition: 0, scenario: ReadEvaluationCases.scenarios[0], sourceSha: "test",
      secret: "", budget: ReadEvaluationBudget.budget(profile, { model: profile.id, limit: 1, charged: 0, entries: [] }, async () => {}),
    })).rejects.toThrow("RECORD=true")
  })
})

function response(text: string, usage: Record<string, number>) {
  const rows = [
    { id: "chatcmpl-fixture", object: "chat.completion.chunk", created: 1, model: "openai/gpt-5.5",
      choices: [{ index: 0, delta: { role: "assistant", content: text }, finish_reason: null }] },
    { id: "chatcmpl-fixture", object: "chat.completion.chunk", created: 1, model: "openai/gpt-5.5",
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage },
  ]
  return new Response(rows.map((item) => "data: " + JSON.stringify(item) + "\n\n").join("") + "data: [DONE]\n\n",
    { status: 200, headers: { "content-type": "text/event-stream" } })
}

function toolResponse(id: string,name: string,input: unknown) {
  const rows = [
    { id:"chatcmpl-fixture",object:"chat.completion.chunk",created:1,model:"openai/gpt-5.5",
      choices:[{index:0,delta:{role:"assistant",tool_calls:[{index:0,id,type:"function",function:{name,arguments:JSON.stringify(input)}}]},finish_reason:null}]},
    { id:"chatcmpl-fixture",object:"chat.completion.chunk",created:1,model:"openai/gpt-5.5",
      choices:[{index:0,delta:{},finish_reason:"tool_calls"}],usage:{prompt_tokens:50,completion_tokens:10,cost:0.0001}},
  ]
  return new Response(rows.map((item) => "data: " + JSON.stringify(item) + "\n\n").join("") + "data: [DONE]\n\n",
    {status:200,headers:{"content-type":"text/event-stream"}})
}
