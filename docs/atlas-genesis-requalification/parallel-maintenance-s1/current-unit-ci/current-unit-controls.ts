// Run with Bun from adapter-io/test in Linux Actions only. This is a campaign
// operation recorder, not a fixture producer, policy shortcut or admission path.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs"
import { join, relative, resolve } from "node:path"
import { asHash, id } from "@atlas/kernel"
import { isEvaluationOwnershipManifest } from "@atlas/knowledge"
import { isOwnershipBody, isOwnershipResult } from "../../knowledge/dist/src/ownership/shape.js"
import type { OwnershipQuery, OwnershipRead } from "@atlas/knowledge"
import { composeRuntime } from "../src/compose.js"
import { prepareEvaluationUpdate } from "../src/evaluation-rebuild.js"
import type { EvaluationRebuildPreparation } from "../src/evaluation-rebuild.js"
import type { PreparedEvaluation } from "../src/genesis-evaluation.js"
import { nativeDigest, nativeRecord, nativeReferencePath, validateNativePackage } from "../src/genesis-native-format.js"
import { nativeCasDirectory } from "../src/genesis-native-io.js"
import { observeOwnershipInput } from "../src/ownership-input.js"
import { loadEvaluationAccess } from "../src/ownership-evaluation-policy.js"
import type { OwnershipRecipe } from "../src/ownership-rebuild.js"
import { evaluationRuntimeIdentity } from "../src/evaluation-runtime-identity.js"
import { runGitStrict } from "../src/run-git.js"
import { createDiskStore } from "../src/store.js"

const UNIT = "/tmp/genesis-current-unit-0aad3fcda615"
const PLAN_SHA = "85f520672c7bf59e25f9dea010d4a4bb0cbd141db20056a73206c10059747d32"
const EXPECTED_INPUTS_SHA = "69be4c6d7c518843f75b1c5b61a8bdc215e76500fde51ed1c7dc9935d9d3948f"
const C = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
const SDK = "s1.api.sdk-composition", SURFACE = "s1.api.surface-disposition", DOMAINS = "s1.subslice04.domains", SESSION = "s1.api.session-contract"
const README = "packages/sdk-next/README.md", CHANGED_INPUT = `file:${README}`
const EXPECTED_KEYS = ["s1.api.boundaries", "s1.api.client-projection", "s1.api.codegen", "s1.api.schema-contracts", SDK, "s1.api.server-edge", SESSION, "s1.api.stream-contract", SURFACE, DOMAINS]
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
type FileRef = { path: string; sha256: string }
type Config = {
  schema: "genesis.current-unit-control-input/v1"
  baseline_is_disposable_ci_restoration: true
  prepared: FileRef; admission: FileRef; case_plan: FileRef; expected_inputs: FileRef
  baseline_root: string; target_root: string; output: string
  candidate_id: string; manifest: string; generation: string; target_generation: string
  readme_original_sha256: string; omitted_input_key: string
}
type ReadAttempt = OwnershipRead | { kind: "host-error"; error: string }
type Row = { control: string; observation: string; expected: string; met: boolean | null; actual: unknown }
const rows: Row[] = [], failures: string[] = []
let output: string | undefined
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n"
function save(name: string, value: unknown) {
  assert(output); writeFileSync(join(output, name), json(value), { flag: "wx" })
}
function record(row: Row) {
  rows.push(row); save(`${String(rows.length).padStart(2, "0")}-${row.control}-${row.observation}.json`, row)
  if (row.met === false && row.control !== "CURRENT-M5") failures.push(`${row.control}/${row.observation}`)
}
function readChecked(ref: FileRef): Buffer {
  const bytes = readFileSync(ref.path); assert.equal(sha(bytes), ref.sha256, `Input drift: ${ref.path}`); return bytes
}
function sameSet(actual: readonly string[], expected: readonly string[]) { return JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort()) }
function inventory(root: string, mutablePolicyAndBudgets = false): Record<string, string> {
  const found: Record<string, string> = {}
  function walk(dir: string) {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name), rel = relative(root, path), stat = lstatSync(path)
      if (mutablePolicyAndBudgets && (rel === ".atlas/evaluation-policy.json" || /^\.atlas\/evaluation-budget-[0-9a-f]{64}\.json$/.test(rel))) continue
      assert(!stat.isSymbolicLink(), `No aliases in inventory: ${rel}`)
      if (stat.isDirectory()) walk(path)
      else { assert(stat.isFile()); found[rel] = sha(readFileSync(path)) }
    }
  }
  walk(root); return found
}
function main() {
  assert(process.env.GITHUB_ACTIONS === "true" && process.platform === "linux", "Linux GitHub Actions only")
  assert.equal(process.env.ATLAS_ACTOR, "/root", "Explicit coordinator actor required")
  const configPath = process.argv[2]; assert(configPath && process.argv.length === 3)
  const rawConfig = readFileSync(configPath)
  assert.equal(sha(rawConfig), process.env.GENESIS_CURRENT_CONFIG_SHA256, "Frozen config hash required")
  const cfg = JSON.parse(rawConfig.toString("utf8")) as Config
  assert.equal(cfg.schema, "genesis.current-unit-control-input/v1")
  assert.equal(cfg.baseline_is_disposable_ci_restoration, true)
  assert.equal(cfg.baseline_root, `${UNIT}/baseline`); assert.equal(cfg.target_root, `${UNIT}/target`)
  const root = cfg.baseline_root, targetRoot = cfg.target_root
  assert.equal(realpathSync(root), root); assert.equal(resolve(cfg.output), cfg.output)
  const head = runGitStrict(root, ["rev-parse", "HEAD"])
  assert(!head.truncated && head.stderr === "" && head.stdout.trim() === C, "Actual materialized Git head differs")
  assert(!cfg.output.startsWith(`${UNIT}/`) && !existsSync(cfg.output), "Fresh output outside materializations")
  output = cfg.output; mkdirSync(output, { recursive: true })
  save("input-config-original.json", cfg)
  assert.equal(cfg.case_plan.sha256, PLAN_SHA)
  const controlPlan = nativeRecord(JSON.parse(readChecked(cfg.case_plan).toString("utf8")), "case plan")
  assert.equal(controlPlan.evaluation_root, root); assert.equal(controlPlan.target_root, targetRoot)
  assert.equal(cfg.expected_inputs.sha256, EXPECTED_INPUTS_SHA)
  const expectedInputs = nativeRecord(JSON.parse(readChecked(cfg.expected_inputs).toString("utf8")), "expected inputs")
  assert.equal(expectedInputs.omitted_input_key, cfg.omitted_input_key); assert.equal(expectedInputs.changed_input_key, CHANGED_INPUT)
  assert.deepEqual(expectedInputs.direct_readers, [SDK, SURFACE]); assert.deepEqual(expectedInputs.required_dependents, [DOMAINS])
  const beforeRuntime = evaluationRuntimeIdentity()
  const prepared = JSON.parse(readChecked(cfg.prepared).toString("utf8")) as PreparedEvaluation
  assert.equal(prepared.schema, "genesis-native-prepared/v2"); assert.equal(prepared.candidate_id, id(prepared.candidate))
  assert.equal(prepared.candidate_id, cfg.candidate_id); assert.equal(prepared.candidate.repo_root, root)
  assert.equal(prepared.candidate.source_revision, C); assert.equal(prepared.candidate.observed_head, C)
  assert.equal(prepared.candidate.scope, "orchestra.s1"); assert.deepEqual(prepared.candidate.runtime_identity, beforeRuntime)
  assert(sameSet(prepared.candidate.entries.map(e => e.key), EXPECTED_KEYS))
  const admission = nativeRecord(JSON.parse(readChecked(cfg.admission).toString("utf8")), "admission")
  assert.equal(admission.kind, "evaluation-admission-attempt"); assert.equal(admission.candidate_id, cfg.candidate_id)
  assert.equal(admission.ownership, cfg.manifest); assert.equal(admission.generation, cfg.generation)
  assert.equal(nativeRecord(admission.emission, "emission").ok, true)
  assert.equal(nativeRecord(nativeRecord(admission.emission, "emission").data, "emission data").emitted, true)
  const manifestHash = asHash(nativeDigest(cfg.manifest, 64, "manifest")), generation = asHash(nativeDigest(cfg.generation, 64, "generation"))
  const targetGeneration = asHash(nativeDigest(cfg.target_generation, 64, "target generation")); assert.notEqual(targetGeneration, generation)
  const store = createDiskStore(nativeCasDirectory(root)), manifest = store.get(manifestHash)
  assert(isEvaluationOwnershipManifest(manifest)); assert.equal(id(manifest), manifestHash)
  assert.equal(manifest.evaluationCandidate, prepared.candidate_id); assert.equal(manifest.generation, generation)
  assert.deepEqual(manifest.roots, prepared.candidate.roots)
  const packRaw = readFileSync(join(root, prepared.candidate.transport.path)); assert.equal(sha(packRaw), prepared.candidate.transport.sha256)
  const pack = validateNativePackage(JSON.parse(packRaw.toString("utf8")))
  assert(sameSet(pack.artifacts.filter(a => a.input_keys.includes(CHANGED_INPUT)).map(a => a.key), [SDK, SURFACE]))
  const readme = readFileSync(join(root, README)); assert.equal(sha(readme), cfg.readme_original_sha256)
  const edited = Buffer.concat([readme, Buffer.from("\n")])
  assert(!existsSync(targetRoot), "Target is created once, never overwritten")
  const originalPolicy = readFileSync(join(root, ".atlas/evaluation-policy.json"))
  const immutableBefore = inventory(root, true); save("baseline-before.json", immutableBefore)
  const existingBudgets = readdirSync(join(root, ".atlas")).filter(n => /^evaluation-budget-/.test(n))
  save("budgets-before.json", Object.fromEntries(existingBudgets.map(n => [n, JSON.parse(readFileSync(join(root, ".atlas", n), "utf8"))])))
  const plan = nativeRecord(store.get(prepared.candidate.evaluation.evaluationPlan), "native evaluation plan")
  const caseIds = nativeRecord(controlPlan, "case plan").consumer_cases
  assert(Array.isArray(caseIds))
  const allowed = new Set(caseIds.map(x => String(nativeRecord(x, "case").id)))
  let nativeReadAttempts = 0, nativePreparationAttempts = 0, semanticRequests = 0, recipeCalls: string[] = []
  const cumulativeRecipeCalls: string[] = []
  function policy(consumer?: string) {
    if (consumer !== undefined) {
      assert(allowed.has(consumer) && Array.isArray(plan.consumer_ids) && plan.consumer_ids.includes(consumer))
      assert.equal(nativeRecord(plan.consumer_modes, "modes")[consumer], "deep")
      assert.deepEqual(nativeRecord(plan.read_limits, "limits").deep, { index_calls: 2, read_calls: 3, body_bytes_total: 100000 })
    }
    writeFileSync(join(root, ".atlas/evaluation-policy.json"), json({ schema: "ownership-evaluation-policy/v1", root,
      evaluationPlan: prepared.candidate.evaluation.evaluationPlan, obligationSet: prepared.candidate.evaluation.obligationSet, evaluationCandidate: prepared.candidate_id, generation,
      scope: prepared.candidate.scope, actor: "/root", operations: consumer === undefined ? ["evaluation-maintenance"] : ["read", "index"],
      consumer: consumer === undefined ? null : { id: consumer, mode: "deep" } }))
  }
  function read(consumer: string, query: OwnershipQuery): ReadAttempt {
    policy(consumer); nativeReadAttempts++
    try { return composeRuntime(root, loadEvaluationAccess(root)).ownership.read(query) }
    catch (error) { return { kind: "host-error", error: error instanceof Error ? error.message : String(error) } }
  }
  const query = (key: string, historical = false): OwnershipQuery => ({ scope: prepared.candidate.scope, key, ...(historical ? { historical: true as const } : {}), maxBytes: 100000 })
  function members(host: string, dir: string): string[] {
    const r = runGitStrict(host, ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", `:(literal)${dir}`])
    assert(!r.truncated && r.stderr === "" && (r.stdout === "" || r.stdout.endsWith("\0")))
    return [...new Set(r.stdout === "" ? [] : r.stdout.split("\0").slice(0, -1))].filter(path => {
      assert(path.startsWith(`${dir}/`) && !path.split("/").some(p => p === ".." || p === "." || p === "") && !path.includes("\\") && !path.includes("\n") && !path.includes("\r"))
      if (!existsSync(join(host, path))) return false
      const stat = lstatSync(join(host, path)); assert(stat.isFile() && !stat.isSymbolicLink()); return true
    }).sort()
  }
  function registry(): Map<string, OwnershipRecipe> {
    return new Map(prepared.candidate.entries.map(entry => {
      const source = pack.artifacts.find(a => a.key === entry.key); assert(source)
      const recipeInputKey = `file:${nativeReferencePath(source.recipe_ref)}`
      const recipeInput = entry.inputs.find(i => i.key === recipeInputKey); assert(recipeInput, `Recipe input not declared: ${entry.key}`)
      const result = store.get(entry.artifact.result); assert(isOwnershipResult(result)); assert.equal(id(result), entry.artifact.result)
      const body = store.get(result.body); assert(isOwnershipBody(body)); assert.equal(id(body), result.body)
      const recipe: OwnershipRecipe = { key: entry.key, recipeInputKey, recipeVersion: recipeInput.version,
        declaredInputs: entry.inputs.map(i => i.key), mandatoryInputs: entry.inputs.map(i => i.key), required: entry.dependencies.map(d => d.key),
        run(snapshot) {
          recipeCalls.push(entry.key); cumulativeRecipeCalls.push(entry.key)
          // This fixed reuse adapter is valid only for the pre-reviewed one-LF case.
          // It does not execute a model or claim to implement arbitrary future recipes.
          assert([SDK, SURFACE].includes(entry.key))
          assert(Buffer.from(snapshot.bytes.get(CHANGED_INPUT) ?? []).equals(edited))
          for (const observation of prepared.candidate.observations) {
            const current = snapshot.captured.get(observation.key)
            assert(current?.kind === "present")
            if (observation.key !== CHANGED_INPUT) assert.equal(current.version, observation.version)
          }
          return { body: new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(body.bytes)), authorityBasis: result.authority.basis,
            validity: result.validity, gaps: result.gaps, evidence: result.evidence }
        } }
      return [entry.key, recipe]
    }))
  }
  function prepare(host: string, recipes: ReadonlyMap<string, OwnershipRecipe>, target = false): EvaluationRebuildPreparation {
    policy(); const access = loadEvaluationAccess(root); access.assert("evaluation-maintenance")
    recipeCalls = []; semanticRequests = 0
    nativePreparationAttempts++
    return prepareEvaluationUpdate({ store: target ? createDiskStore(nativeCasDirectory(targetRoot)) : store, baseline: prepared, manifest: manifestHash,
      context: access.context, targetGeneration, ...(target ? { targetRepoRoot: targetRoot } : {}), recipes,
      observe: key => observeOwnershipInput(host, key), readCapturedBytes: key => key.startsWith("file:") ? new Uint8Array(readFileSync(join(host, key.slice(5)))) : undefined,
      listMembers: dir => members(host, dir), semanticEvidence: () => { semanticRequests++; return undefined } })
  }
  function preparationRecord(control: string, actual: EvaluationRebuildPreparation, met: boolean, expected: string) {
    record({ control, observation: "preparation", expected, met, actual: { result: actual, recipe_calls_observed: [...recipeCalls], semantic_evidence_requests: semanticRequests } })
  }
  try {
    const baselineRead = read("MAINT-BASELINE", query(DOMAINS))
    record({ control: "CURRENT-M0", observation: "baseline-read", expected: "Exact current Domains body via governed door", met: baselineRead.kind === "ready" && baselineRead.result === prepared.candidate.entries.find(e => e.key === DOMAINS)!.artifact.result, actual: baselineRead })
    const noop = prepare(root, registry())
    preparationRecord("CURRENT-M0", noop, noop.kind === "evaluation-reuse" && noop.calls.length === 0 && noop.affected.length === 0 && recipeCalls.length === 0, "evaluation-reuse; no affected entries or recipe calls")
    const omittedEdge = registry(), domainsRecipe = omittedEdge.get(DOMAINS)!; assert(domainsRecipe.required.includes(SDK))
    omittedEdge.set(DOMAINS, { ...domainsRecipe, required: domainsRecipe.required.filter(k => k !== SDK) })
    const edge = prepare(root, omittedEdge)
    preparationRecord("CURRENT-M2", edge, edge.kind === "hold" && edge.reason === "ownership-dependency-changed" && edge.evidence.includes(DOMAINS) && recipeCalls.length === 0, "Real existing SDK edge omission: ownership-dependency-changed; zero recipe calls")
    const omittedInput = registry(), domain = omittedInput.get(DOMAINS)!, domainSource = pack.artifacts.find(a => a.key === DOMAINS)!
    const omitted = `file:${nativeReferencePath(domainSource.producer_request_ref)}`
    assert.equal(omitted, cfg.omitted_input_key); assert(domain.declaredInputs.includes(omitted)); assert.notEqual(omitted, domain.recipeInputKey)
    assert(!domain.declaredInputs.some(k => k.startsWith("members:") && omitted.slice(5).startsWith(`${k.slice(8)}/`)))
    omittedInput.set(DOMAINS, { ...domain, declaredInputs: domain.declaredInputs.filter(k => k !== omitted), mandatoryInputs: domain.mandatoryInputs!.filter(k => k !== omitted) })
    const missing = prepare(root, omittedInput)
    preparationRecord("CURRENT-M3", missing, missing.kind === "hold" && missing.reason === "ownership-input-unavailable" && missing.evidence.includes("undeclared-input") && missing.evidence.includes(omitted) && recipeCalls.length === 0, "Real producer-request declaration omission: undeclared-input; zero recipe calls")
    cpSync(root, targetRoot, { recursive: true, filter: path => path !== join(root, ".atlas") })
    mkdirSync(join(targetRoot, ".atlas")); cpSync(nativeCasDirectory(root), nativeCasDirectory(targetRoot), { recursive: true })
    const targetReadme = join(targetRoot, README)
    const linkTarget = join(output!, "symlink-target-original.bin"); writeFileSync(linkTarget, readme, { flag: "wx" })
    try {
      unlinkSync(targetReadme); symlinkSync(linkTarget, targetReadme)
      assert.equal(observeOwnershipInput(targetRoot, CHANGED_INPUT).kind, "unavailable")
      const unavailable = prepare(targetRoot, registry(), true)
      preparationRecord("CURRENT-M4", unavailable, unavailable.kind === "hold" && recipeCalls.length === 0, "Real symlink makes source unavailable; HOLD before recipe invocation")
    } finally { unlinkSync(targetReadme); writeFileSync(targetReadme, readme, { flag: "wx" }) }
    writeFileSync(targetReadme, edited)
    const update = prepare(targetRoot, registry(), true)
    preparationRecord("CURRENT-M1", update, update.kind === "prepared-evaluation-update" && sameSet(update.affected, [SDK, SURFACE, DOMAINS]) && sameSet(update.calls, [SDK, SURFACE]) && sameSet(recipeCalls, [SDK, SURFACE]) && semanticRequests === 0,
      "Affected SDK, surface, Domains; only SDK/surface recipes run; no new semantic evidence")
    if (update.kind === "prepared-evaluation-update") {
      const changedResults = update.prepared.candidate.entries.filter(e => e.artifact.result !== prepared.candidate.entries.find(b => b.key === e.key)!.artifact.result).map(e => e.key)
      const changedInputs = update.prepared.candidate.observations.filter(i => i.version !== prepared.candidate.observations.find(b => b.key === i.key)?.version).map(i => i.key)
      const observationKeysEqual = sameSet(update.prepared.candidate.observations.map(i => i.key), prepared.candidate.observations.map(i => i.key))
      const changedEntryInputs = update.prepared.candidate.entries.filter(e => e.inputs_id !== prepared.candidate.entries.find(b => b.key === e.key)!.inputs_id).map(e => e.key)
      record({ control: "CURRENT-M1", observation: "identity-preservation", expected: "All ten results equal; only README observation and SDK/surface input bindings change; new private target plan", met: changedResults.length === 0 && observationKeysEqual && sameSet(changedInputs, [CHANGED_INPUT]) && sameSet(changedEntryInputs, [SDK, SURFACE]) && update.prepared.candidate.evaluation.evaluationPlan !== prepared.candidate.evaluation.evaluationPlan,
        actual: { changed_results: changedResults, changed_inputs: changedInputs, observation_keys_equal: observationKeysEqual, changed_entry_inputs: changedEntryInputs, target_candidate: update.prepared.candidate_id, target_generation: update.targetGeneration, target_plan: update.prepared.candidate.evaluation.evaluationPlan } })
      save("target-update.json", update); save("target-prepared.json", update.prepared)
    }
    record({ control: "CURRENT-M6", observation: "private-target-only", expected: "No serving state before new independent exact admission decisions", met: readdirSync(join(targetRoot, ".atlas")).every(n => n === "cas"), actual: { atlas_entries: readdirSync(join(targetRoot, ".atlas")), admission: "NOT_RUN", finalization: "NOT_RUN", new_decisions: "NOT_REQUESTED_BY_THIS_INVOKER" } })
    const intactSdk = read("MAINT-BASELINE", query(SDK)), intactSession = read("MAINT-INDEPENDENT", query(SESSION))
    record({ control: "CURRENT-M5-ADDITIONAL", observation: "separate-intact-baseline", expected: "Original valid materialization stays readable while separately staged target differs; not a replacement for M5-v1", met: intactSdk.kind === "ready" && intactSession.kind === "ready", actual: { sdk: intactSdk, session: intactSession, target_has_one_lf_change: readFileSync(targetReadme).equals(edited), distinct_roots: [root, targetRoot] } })
    try {
      // Temporary fault in the disposable CI baseline, restored before any exit.
      writeFileSync(join(root, README), edited)
      const sdk = read("MAINT-STALE", query(SDK)), domains = read("MAINT-STALE", query(DOMAINS)), independent = read("MAINT-INDEPENDENT", query(SESSION)), historical = read("MAINT-HISTORICAL", query(SDK, true))
      record({ control: "CURRENT-M5", observation: "original-expectation", expected: "SDK/Domain current HOLD, same-candidate independent Session READY, historical old SDK READY with historical label", met: sdk.kind === "hold" && domains.kind === "hold" && independent.kind === "ready" && historical.kind === "ready" && historical.historical,
        actual: { sdk, domains, independent, historical, interpretation: "Preserve original expectation. R's documented evaluation attachment checks every candidate input before selection; any mismatch is for coordinator/pair reconciliation, not an inferred runtime defect or a PASS." } })
    } finally { writeFileSync(join(root, README), readme) }
    const restoredHistorical = read("MAINT-HISTORICAL", query(SDK, true))
    record({ control: "CURRENT-M5-ADDITIONAL", observation: "compatible-checkpoint-historical", expected: "Explicit historical label on restored compatible checkpoint; no stale-history acceptance claim", met: restoredHistorical.kind === "ready" && restoredHistorical.historical, actual: restoredHistorical })
    const wrongScope = read("MAINT-NEGATIVE", { ...query(DOMAINS), scope: "orchestra.not-authorized" })
    record({ control: "CURRENT-M7", observation: "wrong-scope", expected: "Governed scope refusal", met: wrongScope.kind === "hold" && wrongScope.reason === "ownership-scope", actual: wrongScope })
    const required = manifest.entries.find(e => e.key === DOMAINS)!; const casPath = join(nativeCasDirectory(root), required.artifact.slice(0, 2), required.artifact)
    const casBytes = readFileSync(casPath)
    try {
      unlinkSync(casPath)
      const absentArtifact = read("MAINT-NEGATIVE", query(DOMAINS))
      record({ control: "CURRENT-M7", observation: "required-artifact-missing", expected: "Actual missing required CAS object rejected at governed entry", met: absentArtifact.kind === "hold", actual: { removed_artifact: required.artifact, response: absentArtifact } })
    } finally { writeFileSync(casPath, casBytes, { flag: "wx" }) }
    policy("MAINT-NEGATIVE"); const validPolicy = readFileSync(join(root, ".atlas/evaluation-policy.json"))
    try {
      const malformed = nativeRecord(JSON.parse(validPolicy.toString("utf8")), "policy"); malformed.generation = "0".repeat(64)
      writeFileSync(join(root, ".atlas/evaluation-policy.json"), json(malformed)); nativeReadAttempts++
      let actual: unknown, rejected = false
      try { actual = composeRuntime(root, loadEvaluationAccess(root)).ownership.read(query(DOMAINS)) }
      catch (error) { rejected = true; actual = { kind: "host-error", error: error instanceof Error ? error.message : String(error) } }
      record({ control: "CURRENT-M7", observation: "invalid-generation-policy", expected: "Mismatched generation policy rejected before consumer authority; not a fabricated bad-generation manifest", met: rejected, actual })
    } finally { writeFileSync(join(root, ".atlas/evaluation-policy.json"), validPolicy) }
    const projections = readdirSync(join(root, ".atlas")).filter(n => /^projection(?:\.\d+)?\.json$/.test(n)).map(name => ({ name, bytes: readFileSync(join(root, ".atlas", name)) }))
    assert(projections.length > 0)
    try {
      // Corrupt every projection fallback, not merely the non-authoritative mirror.
      for (const p of projections) writeFileSync(join(root, ".atlas", p.name), "{invalid-projection\n")
      const corrupt = read("MAINT-NEGATIVE", query(DOMAINS))
      record({ control: "CURRENT-M7", observation: "shared-projection-corrupt", expected: "All authoritative/fallback projection files invalid: governed read refused", met: corrupt.kind !== "ready", actual: { corrupted_files: projections.map(p => p.name), response: corrupt } })
    } finally { for (const p of projections) writeFileSync(join(root, ".atlas", p.name), p.bytes) }
    const recovered = read("MAINT-RECOVERY", query(DOMAINS))
    record({ control: "CURRENT-M7", observation: "checkpoint-restored", expected: "Restored exact checkpoint readable; counters are retained", met: recovered.kind === "ready" && recovered.result === prepared.candidate.entries.find(e => e.key === DOMAINS)!.artifact.result, actual: recovered })
  } finally {
    writeFileSync(join(root, README), readme)
    writeFileSync(join(root, ".atlas/evaluation-policy.json"), originalPolicy)
    const after = inventory(root, true); save("baseline-after.json", after)
    record({ control: "PRESERVATION", observation: "baseline-byte-identity", expected: "Original baseline files unchanged except recorded policy/cumulative budgets", met: JSON.stringify(after) === JSON.stringify(immutableBefore), actual: { before_sha256: sha(Buffer.from(json(immutableBefore))), after_sha256: sha(Buffer.from(json(after))), source_readme_sha256: sha(readFileSync(join(root, README))) } })
    const budgetNames = readdirSync(join(root, ".atlas")).filter(n => /^evaluation-budget-[0-9a-f]{64}\.json$/.test(n))
    save("budgets-after.json", Object.fromEntries(budgetNames.map(n => [n, JSON.parse(readFileSync(join(root, ".atlas", n), "utf8"))])))
    const afterRuntime = evaluationRuntimeIdentity(); save("runtime-identity.json", { before: beforeRuntime, after: afterRuntime })
    record({ control: "PRESERVATION", observation: "runtime-identity", expected: "Frozen runtime execution tree unchanged", met: JSON.stringify(beforeRuntime) === JSON.stringify(afterRuntime), actual: { unchanged: JSON.stringify(beforeRuntime) === JSON.stringify(afterRuntime) } })
    save("summary.json", { schema: "genesis.current-unit-controls/v1", candidate: cfg.candidate_id, manifest: cfg.manifest, generation: cfg.generation,
      control_plan_sha256: PLAN_SHA, expected_inputs_sha256: EXPECTED_INPUTS_SHA, run_id: process.env.GITHUB_RUN_ID, run_attempt: process.env.GITHUB_RUN_ATTEMPT,
      native_read_attempts: nativeReadAttempts, native_preparation_attempts: nativePreparationAttempts, recipe_adapter_calls: cumulativeRecipeCalls,
      target_prepared_preserved: existsSync(join(output!, "target-prepared.json")), observations: rows.map(({ control, observation, met }) => ({ control, observation, met })),
      unexpected_control_failures: failures, frozen_m5_expectation: rows.find(r => r.control === "CURRENT-M5")?.met === false ? "NOT_MET_RECONCILIATION_REQUIRED" : "SEE_ACTUAL_RESULT",
      new_semantic_reviews: 0, model_recipe_calls: 0, target_admission: "PENDING_TWO_REAL_EXACT_DECISIONS_AND_NATIVE_ADMISSION",
      maintenance_acceptance: "NOT_CLAIMED", original_closed_cases_rerun: false, automatic_retry: false,
      limits: ["Single-process observations; no claim of a concurrent reader/writer experiment.", "This invocation prepares a private target only; admission, durable restart and target governed reads are subsequent real operations.", "M5-v1 is preserved and is not passed by the additional distinct-materialization observations."] })
  }
  if (failures.length) process.exitCode = 2
  console.log(json({ output, observations: rows.length, unexpected_control_failures: failures, maintenance_acceptance: "NOT_CLAIMED", target_admission: "PENDING" }))
}
try { main() } catch (error) {
  if (output) save("fatal-error.json", { kind: "operation-error", error: error instanceof Error ? error.stack : String(error), observations_recorded: rows.length })
  console.error(error); process.exitCode = 1
}
