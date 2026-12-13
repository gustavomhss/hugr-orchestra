import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { createStore, id } from "@atlas/kernel"
import { OWNERSHIP_ADMISSION_CRITERIA, readOwnership } from "@atlas/knowledge"
import type { EvaluationOwnershipArtifact, EvaluationOwnershipContract, EvaluationOwnershipManifest, EvaluationOwnershipReceipt, EvaluationOwnershipReview, OwnershipEvaluationContext, OwnershipResult } from "@atlas/knowledge"
import type { EvaluationCandidate, PreparedEvaluation } from "../src/genesis-evaluation.js"
import type { EvaluationBinding } from "../src/genesis-evaluation-binding.js"
import { finalizeEvaluationUpdate, prepareEvaluationUpdate } from "../src/evaluation-rebuild.js"
import type { EvaluationRebuildPreparation, EvaluationRebuildRequest, PreparedEvaluationUpdate } from "../src/evaluation-rebuild.js"
import { evaluationRuntimeIdentity } from "../src/evaluation-runtime-identity.js"
import { nativeSha256 } from "../src/genesis-native-io.js"
import { observeOwnershipInput } from "../src/ownership-input.js"
import type { OwnershipRecipe, OwnershipRecipeInput, OwnershipRecipeOutput } from "../src/ownership-rebuild.js"
import { runGit } from "../src/run-git.js"

// FIXTURE ONLY. No campaign decisions, admission, publication, policy, disk CAS or budget writes.
// Extend evaluation-rebuild.test.ts's fixture technique without importing/rerunning its seven tests.
const scope = "fixture-only.v2-maintenance"
const cleanups: (() => void)[] = []
beforeAll(() => {
  if (process.env.GITHUB_ACTIONS !== "true" || process.platform !== "linux")
    throw new Error("Fixture-only controls may execute only in Linux GitHub Actions")
})
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()))

function fixtureText(input: OwnershipRecipeInput, key: string) {
  const bytes = input.bytes.get(key)
  if (bytes === undefined) throw new Error(`fixture-only missing captured bytes: ${key}`)
  return new TextDecoder().decode(bytes)
}

function bodyA(input: OwnershipRecipeInput) {
  return ["fixture-only A", ...(input.lists.get("src/A") ?? []).map((path) => `${path}: ${fixtureText(input, `file:${path}`)}`),
    `intent: ${fixtureText(input, "file:intent-A.md")}`, `recipe: ${fixtureText(input, "file:recipe-A.txt")}`].join("\n")
}

function bodyB(input: OwnershipRecipeInput) {
  return `fixture-only B requires complete A result ${input.dependencies.get("A")}\n${fixtureText(input, "file:recipe-B.txt")}`
}

function fixture(optional = false) {
  const repo = mkdtempSync(join(tmpdir(), "atlas-fixture-only-v2-maintenance-"))
  cleanups.push(() => rmSync(repo, { recursive: true, force: true }))
  const files = {
    "src/A/main.ts": "main-v1\n", "intent-A.md": "intent-v1\n", "recipe-A.txt": "recipe-A-v1\n",
    "recipe-B.txt": "recipe-B-v1\n", "source-C.txt": "independent-v1\n", "recipe-C.txt": "recipe-C-v1\n",
    ...(optional ? { "src/A/optional.ts": "optional-v1\n" } : {}),
  }
  Object.entries(files).forEach(([path, content]) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true })
    writeFileSync(join(repo, path), content)
  })
  runGit(repo, ["init", "-q"])
  runGit(repo, ["add", "."])
  const observe = (key: string) => observeOwnershipInput(repo, key)
  const version = (key: string) => {
    const observed = observe(key)
    if (observed.kind !== "present") throw new Error(`fixture-only expected present input: ${key}`)
    return observed.version
  }
  const current = (key: string) => {
    const observed = observe(key)
    return observed.kind === "present" ? observed.version : undefined
  }
  // This fixture has one flat directory. Identity/absence comes from the real FS/Git observer.
  const listMembers = (dir: string) => readdirSync(join(repo, dir)).map((name) => `${dir}/${name}`).sort()
  const readCapturedBytes = (key: string) => key.startsWith("file:") ? readFileSync(join(repo, key.slice(5))) : undefined
  const keys = ["members:src/A", ...Object.keys(files).map((path) => `file:${path}`)].sort()
  const snapshot: OwnershipRecipeInput = {
    captured: new Map(keys.map((key) => [key, observe(key)])),
    bytes: new Map(Object.keys(files).map((path) => [`file:${path}`, readFileSync(join(repo, path))])),
    lists: new Map([["src/A", listMembers("src/A")]]), dependencies: new Map(),
  }
  const store = createStore(), calls: string[] = [], semanticCalls: string[] = []
  const control: { outputA?: OwnershipRecipeOutput } = {}
  const plan = store.put({ schema: "genesis-evaluation-plan/v1", consumer_ids: ["fixture-only"], consumer_modes: { "fixture-only": "routine" },
    read_limits: { routine: { index_calls: 2, read_calls: 2, body_bytes_total: 4096 } }, maintenance: { synthetic: true },
    isolation: { root: repo, original_root: "/fixture-only-original" } })
  const evaluation = { phase: "evaluation" as const, evaluationPlan: plan, obligationSet: store.put({ purpose: "fixture-only unchanged obligations" }) }
  const contract: EvaluationOwnershipContract = { kind: "ownership-contract", version: 2, evaluation, criteria: [...OWNERSHIP_ADMISSION_CRITERIA] }
  const contractHash = store.put(contract)
  const seed = (key: string, body: string, inputKeys: string[], dependencies: EvaluationCandidate["entries"][number]["dependencies"] = []) => {
    const inputs = [...inputKeys].sort().map((input) => ({ key: input, version: version(input) }))
    const result: OwnershipResult = { kind: "ownership-result", version: 1,
      body: store.put({ kind: "ownership-body", version: 1, bytes: [...new TextEncoder().encode(body)] }),
      authority: { scope, basis: "fixture-only baseline authority" }, validity: "supported", gaps: [], evidence: ["fixture-only; not semantic acceptance"] }
    const entry: EvaluationCandidate["entries"][number] = { key,
      artifact: { kind: "ownership-artifact", version: 1, key, scope, title: `Fixture-only ${key}`, layer: 1,
        need: key === "A" ? "entry" : key === "B" ? "flow" : "component", result: store.put(result), navigation: key === "C" ? ["A"] : [] },
      inputs, dependencies, inputs_id: id({ inputs, dependencies }), contract: contractHash,
      semanticEvidence: [store.put({ purpose: "fixture-only baseline semantic a", key }), store.put({ purpose: "fixture-only baseline semantic b", key })] }
    return { entry, result, body }
  }
  const aKeys = ["members:src/A", ...listMembers("src/A").map((path) => `file:${path}`), "file:intent-A.md", "file:recipe-A.txt"]
  const A = seed("A", bodyA(snapshot), aKeys)
  const B = seed("B", bodyB({ ...snapshot, dependencies: new Map([["A", A.entry.artifact.result]]) }), ["file:recipe-B.txt"], [{ key: "A", result: A.entry.artifact.result }])
  const C = seed("C", fixtureText(snapshot, "file:source-C.txt"), ["file:source-C.txt", "file:recipe-C.txt"])
  const candidate: EvaluationCandidate = {
    kind: "genesis-evaluation-candidate", version: 2, phase: "evaluation", plan_path: "fixture-only-plan.json", runtime_identity: evaluationRuntimeIdentity(), evaluation,
    original_candidate: id({ origin: "fixture-only candidate" }), original_contract: id({ origin: "fixture-only contract" }), repo_root: repo, observed_head: null,
    source_revision: "fixture-only", scope, session: "FIXTURE_ONLY", reference_commit_verification: "external-capture-evidence-required",
    transport: { path: "fixture-only-package.json", sha256: "a".repeat(64), body: id({ purpose: "fixture-only transport" }) }, implementation: {}, references: [],
    observations: keys.map((key) => ({ key, version: version(key) })), entries: [A.entry, B.entry, C.entry],
    roots: { entry: "A", flow: "B", component: "C" }, required_artifact_keys: ["A", "B", "C"],
  }
  const candidateId = store.put(candidate)
  const context: OwnershipEvaluationContext = { evaluation, evaluationCandidate: candidateId, generation: id({ generation: "fixture-only baseline" }) }
  const manifest: EvaluationOwnershipManifest = { kind: "ownership-manifest", version: 2, evaluation, evaluationCandidate: candidateId, generation: context.generation,
    scope, roots: candidate.roots, entries: candidate.entries.map((entry) => {
      const reviews = ["fixture-only-baseline-a", "fixture-only-baseline-b"].map((reviewer) => {
        const review: EvaluationOwnershipReview = { kind: "ownership-review", version: 2, evaluation, evaluationCandidate: candidateId, reviewer,
          contract: contractHash, inputs: entry.inputs_id, result: entry.artifact.result, criteria: [...OWNERSHIP_ADMISSION_CRITERIA], verdict: "pass",
          provenance: "fixture-only baseline record; not an actual campaign judge decision" }
        return store.put(review)
      })
      const receipt: EvaluationOwnershipReceipt = { kind: "ownership-receipt", version: 2, evaluation, evaluationCandidate: candidateId,
        contract: contractHash, inputs: entry.inputs, dependencies: entry.dependencies, reviews }
      const artifact: EvaluationOwnershipArtifact = { ...entry.artifact, version: 2, evaluation, evaluationCandidate: candidateId, receipt: store.put(receipt) }
      return { key: entry.key, artifact: store.put(artifact) }
    }) }
  const prepared: PreparedEvaluation = { schema: "genesis-native-prepared/v2", candidate_id: candidateId, candidate }
  const recipes = new Map<string, OwnershipRecipe>([
    ["A", { key: "A", recipeInputKey: "file:recipe-A.txt", recipeVersion: version("file:recipe-A.txt"), declaredInputs: aKeys,
      mandatoryInputs: ["members:src/A", "file:src/A/main.ts", "file:intent-A.md", "file:recipe-A.txt"], required: [],
      run: (input) => { calls.push("A"); return control.outputA ?? { body: bodyA(input) } } }],
    ["B", { key: "B", recipeInputKey: "file:recipe-B.txt", recipeVersion: version("file:recipe-B.txt"), declaredInputs: ["file:recipe-B.txt"], required: ["A"],
      run: (input) => { calls.push("B"); return { body: bodyB(input) } } }],
    ["C", { key: "C", recipeInputKey: "file:recipe-C.txt", recipeVersion: version("file:recipe-C.txt"), declaredInputs: ["file:source-C.txt", "file:recipe-C.txt"], required: [],
      run: (input) => { calls.push("C"); return { body: fixtureText(input, "file:source-C.txt") } } }],
  ])
  const request: EvaluationRebuildRequest = { store, baseline: prepared, manifest: store.put(manifest), context,
    targetGeneration: id({ generation: "fixture-only target" }), recipes, observe, readCapturedBytes, listMembers,
    semanticEvidence: (key, result) => {
      semanticCalls.push(key)
      return [store.put({ purpose: "fixture-only fresh semantic a", key, result }), store.put({ purpose: "fixture-only fresh semantic b", key, result })]
    } }
  return { repo, store, A, B, C, control, calls, semanticCalls, recipes, request, current, version, manifestJson: JSON.stringify(manifest),
    write: (path: string, content: string) => writeFileSync(join(repo, path), content) }
}

function prepared(result: EvaluationRebuildPreparation) {
  expect(result.kind).toBe("prepared-evaluation-update")
  if (result.kind !== "prepared-evaluation-update") throw new Error(`fixture-only preparation refused: ${JSON.stringify(result)}`)
  return result
}

function entry(target: PreparedEvaluationUpdate, key: string) {
  const found = target.prepared.candidate.entries.find((value) => value.key === key)
  if (found === undefined) throw new Error(`fixture-only missing target entry: ${key}`)
  return found
}

// Stage two is supplied only AFTER preparation, with exact target bindings and fixture-only names.
function fixtureBinding(target: PreparedEvaluationUpdate) {
  const requestBytes = new TextEncoder().encode(`fixture-only exact target request ${target.prepared.candidate_id}`)
  const responses = ["a", "b"].map((suffix) => new TextEncoder().encode(`fixture-only response ${suffix} for ${target.prepared.candidate_id}`))
  const binding: EvaluationBinding = { schema: "genesis-evaluation-binding/v1", purpose: "isolated-evaluation-admission", candidate_id: target.prepared.candidate_id,
    reviewers: ["fixture-only-target-a", "fixture-only-target-b"], decisions: ["a", "b"].map((suffix, index) => ({
      reviewer: `fixture-only-target-${suffix}`, decision_id: `sha256:${nativeSha256(responses[index]!)}`, purpose: "isolated-evaluation-admission",
      candidate_id: target.prepared.candidate_id, verdict: "PASS", entries: target.prepared.candidate.entries.map((value) => ({
        key: value.key, contract: value.contract, result: value.artifact.result, inputs: value.inputs_id,
        criteria: OWNERSHIP_ADMISSION_CRITERIA.map((criterion) => ({ id: criterion, verdict: "PASS" })) })),
      request_ref: { payload_path: "fixture-only-request.txt", sha256: nativeSha256(requestBytes) },
      response_ref: { payload_path: `fixture-only-response-${suffix}.txt`, sha256: nativeSha256(responses[index]!) },
    })) }
  return { binding, readReference: (ref: { sha256: string }) => {
    const bytes = [requestBytes, ...responses].find((value) => nativeSha256(value) === ref.sha256)
    if (bytes === undefined) throw new Error("fixture-only unknown reference")
    return bytes
  } }
}

describe("V2 maintenance missing mechanisms — fixture-only Linux CI", () => {
  it("G1 source edit executes A/B while independent C only navigates A", () => {
    const f = fixture()
    expect(f.C.entry.artifact.navigation).toEqual(["A"])
    expect(f.C.entry.dependencies).toEqual([])
    f.write("src/A/main.ts", "main-v2\n")
    const target = prepared(prepareEvaluationUpdate(f.request))
    expect(target.affected).toEqual(["A", "B"])
    expect(target.calls).toEqual(["A", "B"])
    expect(f.calls).toEqual(["A", "B"])
    expect(f.semanticCalls).toEqual(["A", "B"])
    expect(entry(target, "A").artifact.result).not.toBe(f.A.entry.artifact.result)
    expect(entry(target, "B").dependencies).toEqual([{ key: "A", result: entry(target, "A").artifact.result }])
    expect(entry(target, "B").artifact.result).not.toBe(f.B.entry.artifact.result)
    expect(entry(target, "C").artifact.result).toBe(f.C.entry.artifact.result)
    expect(entry(target, "C").inputs_id).toBe(f.C.entry.inputs_id)
    expect(entry(target, "C").semanticEvidence).toEqual(f.C.entry.semanticEvidence)
    const result = finalizeEvaluationUpdate({ store: f.store, target, ...fixtureBinding(target), current: f.current })
    expect(result.kind).toBe("private-evaluation-candidate")
    if (result.kind !== "private-evaluation-candidate") return
    expect(readOwnership(f.store, result.manifest, { scope, key: "C", maxBytes: 4096 }, f.current, result.context))
      .toMatchObject({ kind: "ready", result: f.C.entry.artifact.result, body: f.C.body, navigation: ["A"], dependencies: [] })
    expect(f.calls).toEqual(["A", "B"])
    expect(JSON.stringify(f.store.get(f.request.manifest))).toBe(f.manifestJson)
    expect(id(f.request.baseline.candidate)).toBe(f.request.baseline.candidate_id)
  })

  it.each(["authority", "gaps", "blocked"] as const)("G2 equal-body %s change cannot stop at body equality", (change) => {
    const f = fixture()
    f.write("src/A/main.ts", "source-trigger-v2\n")
    f.control.outputA = { body: f.A.body,
      ...(change === "authority" ? { authorityBasis: "fixture-only changed authority" } : {}),
      ...(change === "gaps" ? { gaps: ["fixture-only newly disclosed gap"] } : {}),
      ...(change === "blocked" ? { validity: "blocked" as const, gaps: ["fixture-only blocked reason"] } : {}),
    }
    const result = prepareEvaluationUpdate(f.request)
    if (change === "blocked") {
      expect(result).toMatchObject({ kind: "hold", reason: "ownership-blocked", evidence: ["A", "fixture-only blocked reason"] })
      expect(f.calls).toEqual(["A"])
      expect(f.semanticCalls).toEqual([])
      expect(JSON.stringify(f.store.get(f.request.manifest))).toBe(f.manifestJson)
      return
    }
    const target = prepared(result)
    expect(target.affected).toEqual(["A", "B"])
    expect(target.calls).toEqual(["A", "B"])
    expect(f.calls).toEqual(["A", "B"])
    expect(f.semanticCalls).toEqual(["A", "B"])
    expect(f.store.get(entry(target, "A").artifact.result)).toMatchObject({ body: f.A.result.body, validity: "supported",
      authority: { scope, basis: change === "authority" ? "fixture-only changed authority" : f.A.result.authority.basis },
      gaps: change === "gaps" ? ["fixture-only newly disclosed gap"] : [] })
    expect(entry(target, "A").artifact.result).not.toBe(f.A.entry.artifact.result)
    expect(entry(target, "B").artifact.result).not.toBe(f.B.entry.artifact.result)
    expect(entry(target, "B").dependencies).toEqual([{ key: "A", result: entry(target, "A").artifact.result }])
    expect(entry(target, "C").artifact.result).toBe(f.C.entry.artifact.result)
  })

  it("G2 receipt refresh with unchanged complete result calls A and stops B", () => {
    const f = fixture()
    f.write("src/A/main.ts", "receipt-only-source-v2\n")
    f.control.outputA = { body: f.A.body }
    const target = prepared(prepareEvaluationUpdate(f.request))
    expect(target.affected).toEqual(["A", "B"])
    expect(target.calls).toEqual(["A"])
    expect(f.calls).toEqual(["A"])
    expect(f.semanticCalls).toEqual([])
    expect(entry(target, "A").inputs_id).not.toBe(f.A.entry.inputs_id)
    expect(entry(target, "A").inputs).toContainEqual({ key: "file:src/A/main.ts", version: f.version("file:src/A/main.ts") })
    expect(entry(target, "B").inputs_id).toBe(f.B.entry.inputs_id)
    expect(target.prepared.candidate.entries.map((value) => value.artifact.result))
      .toEqual([f.A.entry.artifact.result, f.B.entry.artifact.result, f.C.entry.artifact.result])
    expect(entry(target, "A").semanticEvidence).toEqual(f.A.entry.semanticEvidence)
    const result = finalizeEvaluationUpdate({ store: f.store, target, ...fixtureBinding(target), current: f.current })
    expect(result.kind).toBe("private-evaluation-candidate")
    if (result.kind !== "private-evaluation-candidate") return
    // V2 rebinds target wrappers; the immutable BASELINE manifest itself stays intact.
    expect(result.manifest).not.toBe(f.request.manifest)
    expect(JSON.stringify(f.store.get(f.request.manifest))).toBe(f.manifestJson)
    expect(id(f.request.baseline.candidate)).toBe(f.request.baseline.candidate_id)
    expect(readOwnership(f.store, result.manifest, { scope, key: "B", maxBytes: 4096 }, f.current, result.context))
      .toMatchObject({ kind: "ready", result: f.B.entry.artifact.result, body: f.B.body })
    expect(f.calls).toEqual(["A"])
  })

  it.each(["added", "removed"] as const)("G3 real FS/Git optional membership %s rebuilds A/B without dropping inputs", (change) => {
    const f = fixture(change === "removed")
    const before = f.version("members:src/A")
    if (change === "added") f.write("src/A/optional.ts", "optional-v1\n")
    if (change === "removed") rmSync(join(f.repo, "src/A/optional.ts"))
    expect(f.version("members:src/A")).not.toBe(before)
    expect(f.request.observe("file:src/A/optional.ts").kind).toBe(change === "added" ? "present" : "absent")
    const target = prepared(prepareEvaluationUpdate(f.request))
    expect(target.affected).toEqual(["A", "B"])
    expect(target.calls).toEqual(["A", "B"])
    expect(f.calls).toEqual(["A", "B"])
    expect(entry(target, "A").inputs.map((input) => input.key)).toEqual(change === "added"
      ? ["file:intent-A.md", "file:recipe-A.txt", "file:src/A/main.ts", "file:src/A/optional.ts", "members:src/A"]
      : ["file:intent-A.md", "file:recipe-A.txt", "file:src/A/main.ts", "members:src/A"])
    expect(entry(target, "A").artifact.result).not.toBe(f.A.entry.artifact.result)
    expect(entry(target, "B").dependencies).toEqual([{ key: "A", result: entry(target, "A").artifact.result }])
    expect(entry(target, "C").artifact.result).toBe(f.C.entry.artifact.result)
    expect(target.prepared.candidate.observations.some((input) => input.key === "file:src/A/optional.ts")).toBe(change === "added")
  })

  it.each(["intent", "recipe"] as const)("G3 %s edit explicitly affects and executes A/B", (change) => {
    const f = fixture()
    const implementationCalls: string[] = []
    const input = change === "intent" ? "file:intent-A.md" : "file:recipe-A.txt"
    f.write(input.slice(5), `fixture-only ${change}-v2\n`)
    if (change === "recipe") {
      f.recipes.set("A", { ...f.recipes.get("A")!, recipeVersion: f.version(input), run: (captured) => {
        f.calls.push("A")
        implementationCalls.push("fixture-only-new-A")
        return { body: `fixture-only newly bound implementation\n${bodyA(captured)}` }
      } })
    }
    const target = prepared(prepareEvaluationUpdate(f.request))
    expect(target.affected).toEqual(["A", "B"])
    expect(target.calls).toEqual(["A", "B"])
    expect(f.calls).toEqual(["A", "B"])
    expect(implementationCalls).toEqual(change === "recipe" ? ["fixture-only-new-A"] : [])
    expect(entry(target, "A").inputs).toContainEqual({ key: input, version: f.version(input) })
    expect(entry(target, "A").inputs_id).not.toBe(f.A.entry.inputs_id)
    expect(entry(target, "A").artifact.result).not.toBe(f.A.entry.artifact.result)
    expect(entry(target, "B").artifact.result).not.toBe(f.B.entry.artifact.result)
    expect(entry(target, "C").artifact.result).toBe(f.C.entry.artifact.result)
  })

  it("G4 omitting the existing A edge from B.required holds before reuse", () => {
    const f = fixture()
    expect(f.B.entry.dependencies).toEqual([{ key: "A", result: f.A.entry.artifact.result }])
    expect(f.recipes.get("B")!.required).toEqual(["A"])
    f.recipes.set("B", { ...f.recipes.get("B")!, required: [] })
    expect(prepareEvaluationUpdate(f.request)).toMatchObject({ kind: "hold", reason: "ownership-dependency-changed", evidence: ["B"] })
    expect(f.calls).toEqual([])
  })

  it("G4 omitting a real mandatory intent declaration holds before reuse", () => {
    const f = fixture(), recipe = f.recipes.get("A")!
    expect(recipe.mandatoryInputs).toContain("file:intent-A.md")
    expect(f.A.entry.inputs).toContainEqual({ key: "file:intent-A.md", version: f.version("file:intent-A.md") })
    f.recipes.set("A", { ...recipe, declaredInputs: recipe.declaredInputs.filter((key) => key !== "file:intent-A.md"),
      mandatoryInputs: recipe.mandatoryInputs!.filter((key) => key !== "file:intent-A.md") })
    expect(prepareEvaluationUpdate(f.request)).toMatchObject({ kind: "hold", reason: "ownership-input-unavailable", evidence: ["A", "file:intent-A.md", "undeclared-input"] })
    expect(f.calls).toEqual([])
  })
})
