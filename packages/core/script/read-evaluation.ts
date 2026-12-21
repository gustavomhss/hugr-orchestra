import "../test/preload"
import path from "node:path"
import { mkdir, rename } from "node:fs/promises"
import { createHash } from "node:crypto"
import { Effect } from "effect"
import { LLM, LLMClient, Message } from "@orchestra/llm"
import { ReadEvaluationFixture } from "../test/fixture/read-evaluation"
import { adapters } from "../test/fixture/read-evaluation-adapters"
import { ReadEvaluationCases } from "../test/fixture/read-evaluation-cases"
import { ReadEvaluationSurface } from "../test/fixture/read-evaluation-surface"
import { ReadEvaluationConfig } from "../test/fixture/read-evaluation-config"
import { ReadEvaluationBudget } from "../test/fixture/read-evaluation-budget"
import { ReadEvaluationTransport } from "../test/fixture/read-evaluation-transport"
import { ReadEvaluationIntegrity } from "../test/fixture/read-evaluation-integrity"
import { ReadEvaluationDriver } from "../test/fixture/read-evaluation-driver"
import { ReadEvaluationReport } from "../test/fixture/read-evaluation-report"

type Resumption = {
  reason: string
  predecessorRunID: number
  predecessorSourceSha: string
  predecessorArtifactID: number
  predecessorArtifactSHA256: string
  priorReservedUSD: number
  ledgers: { model: string; slug: string; repetition: number; sha256: string; reservedUSD: number }[]
}
type Run = {
  qualifiedSourceSha: string; deterministicRunURL: string; approvedMaximumUSD: number; scope: string;
  extensions: unknown[]; resumption?: Resumption
}
type FrozenAdapter = {
  scenario: Omit<ReadEvaluationCases.Scenario,"files">
  filesBase64: Record<string,string>
  filesSHA256: Record<string,string>
  hash: string
}
const repository = path.resolve(import.meta.dir, "../../..")
const output = path.resolve(process.env.READ_EVAL_OUTPUT ?? path.join(repository, ".read-evaluation"))
const sourceSha = process.env.GITHUB_SHA ?? "UNPINNED"
const [mode, modelSlug, repetitionText, scenarioID, variantText] = process.argv.slice(2)

if (mode === "freeze") await freeze(modelSlug === "--dry")
else if (mode === "timing") await timing(modelSlug ?? "0")
else if (mode === "probe") await probe(modelSlug, repetitionText)
else if (mode === "validate-adapters") await validateAdapters()
else if (mode === "episode") await episode(modelSlug, Number(repetitionText), scenarioID, variantText)
else if (mode === "report") await report()
else throw new Error("Use freeze, timing, probe, episode or report")

async function freeze(dry: boolean) {
  const run = await Bun.file(path.join(repository, "docs/specs/read/evaluation/run.json")).json() as Run
  const allocation = await historicalAllocation(run.resumption)
  if (!dry && (!/^[a-f0-9]{40}$/.test(run.qualifiedSourceSha) || !run.deterministicRunURL.includes("/actions/runs/") ||
    run.approvedMaximumUSD !== ReadEvaluationConfig.settings.totalUSD || sourceSha === "UNPINNED"))
    throw new Error("Freeze requires a qualified product SHA, deterministic Actions receipt and the approved $20 ceiling")
  const adapterFixtures: FrozenAdapter[] = []
  for (const adapter of adapters) {
    const { prepare,files,...scenario } = adapter
    const snapshot = await Effect.runPromise(ReadEvaluationFixture.withFixture(files,({root}) =>
      Effect.gen(function* () {
        if (prepare) yield* prepare(root)
        const captured = yield* Effect.promise(async () => {
          const entries: Record<string,Uint8Array> = {}
          for await (const file of new Bun.Glob("**/*").scan({cwd:root,dot:true,onlyFiles:true})) {
            if (file === "state" || file.startsWith("state/")) continue
            entries[file] = new Uint8Array(await Bun.file(path.join(root,file)).arrayBuffer())
          }
          return entries
        })
        return { scenario,filesBase64:Object.fromEntries(Object.entries(captured).map(([name,bytes]) =>
          [name,Buffer.from(bytes).toString("base64")])),
          filesSHA256:Object.fromEntries(Object.entries(captured).map(([name,bytes]) => [name,hash(bytes)])),
          hash:ReadEvaluationDriver.fixtureHash({ ...scenario,files:captured }) }
      })))
    adapterFixtures.push(snapshot)
  }
  const coreEpisodes = ReadEvaluationConfig.profiles.flatMap((profile) => [0,1,2].flatMap((repetition) =>
    ReadEvaluationCases.scenarios.flatMap((scenario,index) => {
      const order = Array.from({length:3},(_,position) => ReadEvaluationSurface.variants[(position+index+repetition)%3])
      return order.map((variant) => ({id:[profile.slug,repetition,scenario.id,variant].join("-"),
        model:profile.slug,repetition,scenario:scenario.id,variant,condition:repetition === 0 ? "cold" : "warm",kind:"core"}))
    })))
  const adapterEpisodes = ReadEvaluationConfig.profiles.flatMap((profile) => adapters.map((scenario) => ({
    id:[profile.slug,2,scenario.id,"C2"].join("-"),model:profile.slug,repetition:2,scenario:scenario.id,
    variant:"C2",condition:"warm",kind:"adapter",
  })))
  const manifest = await Effect.runPromise(ReadEvaluationFixture.withFixture({}, ({ registry }) =>
    Effect.gen(function* () {
      const materialized = yield* registry.materialize()
      const definitions = Object.fromEntries(ReadEvaluationSurface.variants.map((variant) =>
        [variant, ReadEvaluationSurface.definitions(materialized.definitions, variant)]))
      const normalized = []
      for (const profile of ReadEvaluationConfig.profiles)
        for (const variant of ReadEvaluationSurface.variants)
          for (const scenario of ReadEvaluationCases.scenarios) {
            const prepared = yield* LLMClient.prepare(ReadEvaluationDriver.request(profile, "prepare-only", definitions[variant],
              [Message.user(scenario.prompts[0])]))
            normalized.push({ model: profile.id, variant, scenario: scenario.id, body: prepared.body,
              bytes: Buffer.byteLength(JSON.stringify(prepared.body)) })
          }
      for (const profile of ReadEvaluationConfig.profiles)
        for (const fixture of adapterFixtures) {
          const prepared = yield* LLMClient.prepare(ReadEvaluationDriver.request(profile,"prepare-only",definitions.C2,
            [Message.user(fixture.scenario.prompts[0])]))
          normalized.push({model:profile.id,variant:"C2",scenario:fixture.scenario.id,body:prepared.body,
            bytes:Buffer.byteLength(JSON.stringify(prepared.body))})
        }
      const normalizedProbes = []
      for (const profile of ReadEvaluationConfig.profiles)
        for (const variant of ["common","C0","C1","C2"]) {
          const tools = variant === "common" ? definitions.C2.filter((item) => item.name === "grep") : definitions[variant]
          const prepared = yield* LLMClient.prepare(LLM.updateRequest(ReadEvaluationDriver.request(profile,"prepare-only",tools,
            [Message.user("Reply OK. Do not call a tool.")]),{toolChoice:"none"}))
          normalizedProbes.push({model:profile.id,variant,body:prepared.body,bytes:Buffer.byteLength(JSON.stringify(prepared.body))})
        }
      return {
        version: 1, frozenAt: new Date().toISOString(), sourceSha, ...run,
        settings: ReadEvaluationConfig.settings, allocation, profiles: ReadEvaluationConfig.profiles,
        system: ReadEvaluationConfig.system,
        definitions,
        definitionHashes: Object.fromEntries(ReadEvaluationSurface.variants.map((variant) =>
          [variant, hash(JSON.stringify(definitions[variant]))])),
        normalizedReadDefinitionBytes: Object.fromEntries(normalized.filter((item) => item.scenario === "R01").map((item) =>
          [item.model + ":" + item.variant,nativeReadBytes(item.body)])),
        descriptionWords: Object.fromEntries(ReadEvaluationSurface.variants.map((variant) =>
          [variant, definitions[variant].find((item) => item.name === "read")!.description.trim().split(/\s+/).length])),
        definitionBytes: Object.fromEntries(ReadEvaluationSurface.variants.map((variant) =>
          [variant, Buffer.byteLength(JSON.stringify(definitions[variant].find((item) => item.name === "read")))])),
        normalizedInitialBodies: normalized,
        normalizedProbeBodies: normalizedProbes,
        fixtures: ReadEvaluationCases.scenarios.map((scenario) => ({
          ...scenario, hash: ReadEvaluationDriver.fixtureHash(scenario),
          filesSHA256: Object.fromEntries(Object.entries(scenario.files).map(([name,text]) => [name,hash(text)])),
        })),
        adapterFixtures,
        episodes: [...coreEpisodes,...adapterEpisodes],
        probes: ReadEvaluationConfig.profiles.flatMap((profile) => ["common","C0","C1","C2"].map((variant) =>
          ({ id: profile.slug + "-probe-" + variant, model: profile.slug, repetition: 0, variant }))),
        reachability: {
          C0: { fields: ["path","offset","limit"], discovery: "same grep and source ranges",
            changes: "literal baseline in context plus ordinary reread", recovery: "explicit supplied @read-recovery/ alias to the identical canonical read(ref) operation" },
          C1: { fields: ["path","offset","limit","ref"], discovery: "same grep and source ranges",
            changes: "literal baseline in context plus ordinary reread", recovery: "supplied read reference" },
          C2: { fields: ["path","offset","limit","ref","select"], discovery: "select.outline",
            changes: "select.since with supplied readbase ID", recovery: "supplied read reference",
            selection: "all shipped typed selectors, frozen in the exact definition above" },
        },
        controls: {
          engine: "ToolRegistry.materialize().settle for read and grep; no second product executor",
          C0: "Experimental generous control; published aliases map only references actually supplied in that episode. Same scope, revision, permission, TTL, maximum and canonical settlement. Aliases must be used alone.",
          state: "Fresh Bun process, filesystem, session graph, retention and permissions per episode",
          cache: "rep0 cold; rep1/rep2 same unrelated TypeScript parser prewarm for every variant; provider cache placement none",
          accounting: "Each actual HTTP attempt, including retries, reserves UTF-8 body bytes + 1024 framing tokens and max2048 output at pinned prices. Metered attempts settle to provider cost or labeled token-price calculation; absent usage retains its upper bound. Six independent ledgers use the frozen allocation after historical reservations.",
          probes: "Four per model in repetition0 ledger: grep-only common control then C0/C1/C2 read+grep, identical prompt and tool_choice none. Difference in reported input tokens measures marginal read definition and wrapper.",
          scoring: "Exact hidden JSON answers plus observed successful source evidence. R09 must execute a canonical denied read before restoration. R10 drops all earlier messages and checks actual normalized body before fresh source acquisition.",
          output: "Full normalized provider bodies, sanitized raw SSE, usage, canonical tool results and failures stored; no auth headers or key values.",
        },
        extensions: run.extensions,
      }
    })))
  await writeJSON(path.join(output, "manifest.json"), manifest)
  console.log("READ_EVAL_MANIFEST " + JSON.stringify({
    sourceSha, qualifiedSourceSha: run.qualifiedSourceSha, hash: hash(JSON.stringify(manifest)), allocation,
    coreEpisodes: coreEpisodes.length, adapterEpisodes: adapterEpisodes.length, episodes: manifest.episodes.length, probes: manifest.probes.length,
    canonicalDefinitionBytes: manifest.definitionBytes, normalizedReadDefinitionBytes: manifest.normalizedReadDefinitionBytes, descriptionWords: manifest.descriptionWords, dry,
  }))
}

async function episode(slug: string, repetition: number, scenarioID: string, variantText: string) {
  const key = liveKey()
  const manifest = await frozen()
  const adapter = manifest.adapterFixtures.find((item) => item.scenario.id === scenarioID)
  const scenario = ReadEvaluationCases.scenarios.find((item) => item.id === scenarioID) ??
    (adapter ? { ...adapter.scenario,files:Object.fromEntries(Object.entries(adapter.filesBase64).map(([name,base64]) =>
      [name,new Uint8Array(Buffer.from(base64,"base64"))])) } : undefined)
  if (!scenario || !ReadEvaluationSurface.variants.includes(variantText as ReadEvaluationSurface.Variant))
    throw new Error("Unknown evaluation case or variant")
  const variant = variantText as ReadEvaluationSurface.Variant
  const profile = ReadEvaluationConfig.profile(slug)
  if ((adapter?.hash ?? manifest.fixtures.find((item) => item.id === scenarioID)?.hash) !== ReadEvaluationDriver.fixtureHash(scenario))
    throw new Error("Frozen fixture changed")
  const budget = await ledger(profile, repetition, manifest.allocation.shardUSD)
  const id = [slug,repetition,scenarioID,variant].join("-")
  if (!manifest.episodes.some((item) => item.id === id)) throw new Error("Episode not in frozen matrix")
  const file = path.join(output, "episodes", id + ".json")
  if (await Bun.file(file).exists()) throw new Error("Refusing to repeat a recorded episode")
  const result = await ReadEvaluationDriver.run({
    profile, variant, repetition, scenario, sourceSha, definitionHash: manifest.definitionHashes[variant],
    secret: key, budget, checkpoint: (value) => writeJSON(file, value, key),
  })
  console.log("READ_EVAL_EPISODE " + JSON.stringify(ReadEvaluationDriver.summary(result)))
  if (!result.success) console.log("READ_EVAL_FAILURE " + JSON.stringify({
    id: result.id, status: result.status, answers: result.phaseAnswers, error: result.error,
    calls: result.calls.map((call) => ({ phase: call.phase, name: call.name, input: call.input,
      type: call.result.type, text: ReadEvaluationSurface.resultText(call.result).slice(0,700) })),
  }))
}

async function probe(slug: string, variantText: string) {
  const key = liveKey()
  const manifest = await frozen()
  if (!["common","C0","C1","C2"].includes(variantText)) throw new Error("Invalid definition probe")
  const variant = variantText as ReadEvaluationDriver.Probe["variant"]
  const profile = ReadEvaluationConfig.profile(slug)
  const budget = await ledger(profile,0,manifest.allocation.shardUSD)
  const id = slug + "-probe-" + variant
  const file = path.join(output,"probes",id + ".json")
  if (await Bun.file(file).exists()) throw new Error("Refusing to repeat a recorded definition probe")
  await ReadEvaluationDriver.probe({
    profile,variant,sourceSha,secret:key,budget,
    ...(variant === "common" ? {} : {definitionHash:manifest.definitionHashes[variant]}),
    checkpoint: async (result) => {
      await writeJSON(file,result,key)
      console.log("READ_EVAL_PROBE " + JSON.stringify({id,model:profile.id,variant,status:result.status,
        inputTokens:result.inputTokens,outputTokens:result.outputTokens,
        costUSD:result.attempts.reduce((sum,item) => sum + (item.charge?.charged ?? 0),0),error:result.error}))
    },
  })
}

async function validateAdapters() {
  const manifest = await frozen()
  const checks = []
  const calls: Record<string,unknown> = {
    A01:{path:"renewal.xlsx",select:{cells:{sheet:"Renewals",range:"A4:D4"}}},
    A02:{path:"memo.pdf",select:{pages:{from:3,to:3}}},
    A03:{path:"records.csv",select:{rows:{from:3,to:3}}},
    A04:{path:"service.log",select:{log:{tail:5}}},
    A05:{path:"ledger-repo",select:{git:{revision:"approved-review",path:"release.txt"}}},
  }
  for (const frozen of manifest.adapterFixtures) {
    const scenario: ReadEvaluationCases.Scenario = { ...frozen.scenario,
      files:Object.fromEntries(Object.entries(frozen.filesBase64).map(([name,value]) =>
        [name,new Uint8Array(Buffer.from(value,"base64"))])) }
    if (ReadEvaluationDriver.fixtureHash(scenario) !== frozen.hash) throw new Error("Frozen adapter byte round-trip changed")
    const checked = await Effect.runPromise(ReadEvaluationFixture.withFixture(scenario.files,({root,call}) =>
      Effect.gen(function* () {
        const outcomes = []
        for (let phase = 0; phase < scenario.prompts.length; phase++) {
          if (phase > 0 && scenario.rotation) {
            yield* Effect.promise(() => rename(path.join(root,scenario.rotation!.path),path.join(root,scenario.rotation!.rotated)))
            yield* Effect.promise(() => Bun.write(path.join(root,scenario.rotation!.path),scenario.rotation!.text))
          }
          const result = yield* call("read",calls[scenario.id],scenario.id + "-" + phase)
          if (result.result.type === "error") throw new Error("Frozen adapter read failed: " + ReadEvaluationSurface.resultText(result.result))
          const native = result.output?.structured
          const receipt = native !== null && typeof native === "object" && "read" in native ? native.read : undefined
          const integrity = yield* Effect.promise(() => ReadEvaluationIntegrity.inspect({
            scenario,root,phase,callID:scenario.id + "-" + phase,receipt,native,result:result.result,
            artifacts:new Set(result.outputPaths ?? []),
          }))
          if (integrity.violations.length) throw new Error(JSON.stringify(integrity.violations))
          const text = ReadEvaluationSurface.resultText(result.result)
          const markers = phase === scenario.prompts.length-1 ? scenario.evidence : scenario.initialEvidence
          if (!(markers ?? []).every((marker) => text.includes(marker))) throw new Error("Frozen adapter evidence missing: " + scenario.id)
          outcomes.push({phase,checked:integrity.checked,bytes:Buffer.byteLength(text)})
        }
        return outcomes
      })))
    checks.push({id:scenario.id,hash:frozen.hash,checks:checked})
  }
  await writeJSON(path.join(output,"adapter-validation.json"),{sourceSha,checks})
  console.log("READ_EVAL_ADAPTER_VALIDATION " + JSON.stringify({sourceSha,checks}))
}

async function timing(sample: string) {
  const source = Array.from({ length: 200 }, (_, index) =>
    "export function timing" + index + "() { return " + index + " }\n").join("")
  const started = performance.now()
  const result = await Effect.runPromise(ReadEvaluationFixture.withFixture({ "timing.ts": source },
    ({ call, controls }) => Effect.gen(function* () {
      const setupMs = performance.now() - started
      const ordinaryStarted = performance.now()
      const ordinary = yield* call("read", { path: "timing.ts", limit: 1 }, "ordinary")
      if (ordinary.result.type === "error") throw new Error("Ordinary timing read failed")
      const ordinaryMs = performance.now() - ordinaryStarted
      const structural = []
      for (let index = 0; index < 6; index++) {
        const mark = performance.now()
        const selected = yield* call("read", { path: "timing.ts", select: { symbol: "timing198" } }, "structural-" + index)
        if (selected.result.type === "error" || !ReadEvaluationSurface.resultText(selected.result).includes("return 198"))
          throw new Error("Structural timing selection failed")
        structural.push(performance.now() - mark)
      }
      return { sample, sourceSha, setupMs, ordinaryMs, coldToolMs: structural[0], warmToolMs: structural.slice(1),
        parser: controls.parser, sourceBytes: Buffer.byteLength(source),
        parserColdMs: controls.parser[0]?.milliseconds, parserWarmMs: controls.parser.slice(1).map((item) => item.milliseconds),
        condition: "Fresh process, actual registry read and tree-sitter fallback; no active LSP snapshot and no server start" }
    })))
  await writeJSON(path.join(output,"timing","sample-" + sample + ".json"),result)
  console.log("READ_EVAL_TIMING " + JSON.stringify(result))
}

async function report() {
  const manifest = await frozen()
  const episodes: ReadEvaluationDriver.Episode[] = []
  for await (const file of new Bun.Glob("episodes/*.json").scan(output))
    episodes.push(await Bun.file(path.join(output,file)).json() as ReadEvaluationDriver.Episode)
  const probes: { model: string; variant: string; inputTokens?: number; status: string }[] = []
  for await (const file of new Bun.Glob("probes/*.json").scan(output))
    probes.push(await Bun.file(path.join(output,file)).json())
  const ledgers: ReadEvaluationBudget.Ledger[] = []
  for await (const file of new Bun.Glob("ledgers/*.json").scan(output))
    ledgers.push(await Bun.file(path.join(output,file)).json())
  const summary = ReadEvaluationReport.report(episodes.filter((episode) => episode.scenario.startsWith("R")))
  const adapterRows = episodes.filter((episode) => episode.scenario.startsWith("A")).map(ReadEvaluationDriver.summary)
  const adapterQualification = { expectedEpisodes:10,recordedEpisodes:adapterRows.length,
    complete:adapterRows.length === 10 && adapterRows.every((row) => row.status !== "running"),
    successful:adapterRows.filter((row) => row.success).length, rows:adapterRows,
    violations:adapterRows.flatMap((row) => row.violations.map((violation) => ({episode:row.id,...violation}))) }
  const accounting = ReadEvaluationConfig.profiles.map((model) => {
    const common = probes.find((probe) => probe.model === model.id && probe.variant === "common")?.inputTokens
    const counts = Object.fromEntries(ReadEvaluationSurface.variants.map((variant) => {
      const measured = probes.find((probe) => probe.model === model.id && probe.variant === variant)?.inputTokens
      return [variant, common === undefined || measured === undefined ? null : measured - common]
    }))
    return { model: model.id, commonInputTokens: common, marginalReadInputTokens: counts,
      C2ToC0: typeof counts.C0 === "number" && counts.C0 > 0 && typeof counts.C2 === "number" ? counts.C2 / counts.C0 : null }
  })
  const budgetUse = ReadEvaluationBudget.accounting(manifest.allocation.priorReservedUSD,ledgers.map((item) => item.charged))
  const budgetLedgerErrors = ledgers.flatMap((item) => {
    try {
      const profile = ReadEvaluationConfig.profiles.find((profile) => profile.id === item.model)
      if (!profile) throw new Error("Unknown ledger model")
      ReadEvaluationBudget.budget(profile,item,async () => {},manifest.allocation.shardUSD)
      return []
    } catch (error) { return [error instanceof Error ? error.message : "Invalid evaluation ledger"] }
  })
  const result = { ...summary, adapterQualification, accountingProbes: probes, marginalDefinitionAccounting: accounting,
    budgetUSD: budgetUse.ceilingUSD, currentCampaignMaximumUSD: budgetUse.availableUSD,
    effectiveShardMaximumUSD: budgetUse.shardUSD, historicalReservedUSD: budgetUse.priorReservedUSD,
    currentCampaignChargedUSD: budgetUse.currentCampaignChargedUSD, aggregateBudgetUseUSD: budgetUse.aggregateBudgetUseUSD,
    chargedUSD: budgetUse.aggregateBudgetUseUSD, ledgerCount: ledgers.length, budgetLedgerErrors,
    predecessor: manifest.resumption ?? null,
    budgetAccounting: "Budget use combines historical reservations and current metered or reserved charges; it is not necessarily observed provider billing." }
  await writeJSON(path.join(output,"summary.json"),result)
  console.log("READ_EVAL_SUMMARY " + JSON.stringify({ ...result, rows: undefined }))
  if (!result.complete || !adapterQualification.complete || result.accountingProbes.length !== 8 ||
    result.accountingProbes.some((probe) => probe.status !== "completed") ||
    result.chargedUSD > result.budgetUSD + 1e-8 || result.budgetLedgerErrors.length ||
    ledgers.length > manifest.allocation.ledgerCount || result.receiptViolations.length ||
    result.detectedPermissionLeaks.length || result.basicRegressions.length || adapterQualification.violations.length)
    process.exitCode = 1
}

async function frozen() {
  const manifest = await Bun.file(path.join(output,"manifest.json")).json() as {
    sourceSha: string; definitionHashes: Record<string,string>;
    fixtures: { id: string; hash: string }[]; episodes: { id: string }[];
    adapterFixtures: FrozenAdapter[]; allocation: ReturnType<typeof ReadEvaluationBudget.allocation>; resumption?: Resumption
  }
  if (manifest.sourceSha !== sourceSha) throw new Error("Frozen manifest belongs to another source")
  const allocation = ReadEvaluationBudget.allocation(manifest.resumption?.priorReservedUSD ?? 0)
  if (JSON.stringify(manifest.allocation) !== JSON.stringify(allocation)) throw new Error("Frozen evaluation allocation changed")
  return manifest
}

async function ledger(profile: ReadEvaluationConfig.Profile,repetition: number,maximum: number) {
  const file = path.join(output,"ledgers",profile.slug + "-" + repetition + ".json")
  const initial: ReadEvaluationBudget.Ledger = await Bun.file(file).exists() ? await Bun.file(file).json()
    : { model: profile.id, limit: maximum, charged: 0, entries: [] }
  return ReadEvaluationBudget.budget(profile,initial,(value) => writeJSON(file,value),maximum)
}

async function historicalAllocation(resumption?: Resumption) {
  const allocation = ReadEvaluationBudget.allocation(resumption?.priorReservedUSD ?? 0)
  if (!resumption) return allocation
  if (!Number.isSafeInteger(resumption.predecessorRunID) || resumption.predecessorRunID <= 0 ||
    !Number.isSafeInteger(resumption.predecessorArtifactID) || resumption.predecessorArtifactID <= 0 ||
    !/^[a-f0-9]{40}$/.test(resumption.predecessorSourceSha) ||
    !/^[a-f0-9]{64}$/.test(resumption.predecessorArtifactSHA256) || !resumption.ledgers.length)
    throw new Error("Invalid evaluation predecessor")
  const root = path.join(repository,"docs/specs/read/evaluation","run-" + resumption.predecessorRunID)
  if (hash(new Uint8Array(await Bun.file(path.join(root,"complete.zip")).arrayBuffer())) !== resumption.predecessorArtifactSHA256)
    throw new Error("Evaluation predecessor artifact changed")
  const seen = new Set<string>()
  let reserved = 0
  for (const item of resumption.ledgers) {
    const profile = ReadEvaluationConfig.profile(item.slug)
    const id = item.slug + "-" + item.repetition
    if (profile.id !== item.model || !Number.isInteger(item.repetition) || item.repetition < 0 ||
      item.repetition >= ReadEvaluationConfig.settings.repetitions || seen.has(id)) throw new Error("Invalid predecessor ledger identity")
    seen.add(id)
    const text = await Bun.file(path.join(root,"ledgers",id + ".json")).text()
    if (hash(text) !== item.sha256) throw new Error("Evaluation predecessor ledger changed")
    const ledger = JSON.parse(text) as ReadEvaluationBudget.Ledger
    ReadEvaluationBudget.budget(profile,ledger,async () => {})
    if (!Number.isFinite(item.reservedUSD) || Math.abs(ledger.charged-item.reservedUSD) > 1e-9)
      throw new Error("Evaluation predecessor reservation changed")
    reserved += ledger.charged
  }
  if (Math.abs(reserved-allocation.priorReservedUSD) > 1e-9) throw new Error("Evaluation predecessor total changed")
  return allocation
}

function liveKey() {
  if (process.env.RECORD !== "true" || !process.env.OPENROUTER_API_KEY)
    throw new Error("Live evaluation requires RECORD=true and OPENROUTER_API_KEY")
  return process.env.OPENROUTER_API_KEY
}

async function writeJSON(file: string,value: unknown,secret = "") {
  await mkdir(path.dirname(file),{recursive:true})
  await Bun.write(file + ".tmp",ReadEvaluationTransport.redact(JSON.stringify(value,null,2) + "\n",secret))
  await rename(file + ".tmp",file)
}
function hash(value: string | Uint8Array) { return createHash("sha256").update(value).digest("hex") }

function nativeReadBytes(body: unknown) {
  if (!body || typeof body !== "object" || !("tools" in body)) throw new Error("Normalized provider request omitted tools")
  const tools = body.tools
  if (!Array.isArray(tools)) throw new Error("Normalized provider request omitted tools")
  const read = tools.find((value: unknown) => {
    if (!value || typeof value !== "object" || !("function" in value)) return false
    const fn = value.function
    return fn !== null && typeof fn === "object" && "name" in fn && fn.name === "read"
  })
  if (!read) throw new Error("Normalized provider request omitted read definition")
  return Buffer.byteLength(JSON.stringify(read))
}
