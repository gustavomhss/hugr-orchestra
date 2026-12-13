import { asHash, id } from "@atlas/kernel"
import type { Hash } from "@atlas/contracts"
import { isEvaluationOwnershipManifest, isEvaluationOwnershipArtifact, isEvaluationOwnershipReceipt } from "@atlas/knowledge"
import type { OwnershipQuery } from "@atlas/knowledge"
import type { StoreApi } from "@atlas/kernel"
import type { EvaluationAccess } from "./ownership-evaluation-policy.js"
import { nativeDigest, nativePath, nativeRecord, nativeReference, nativeReferencePath } from "./genesis-native-format.js"
import { evaluationRuntimeIdentity } from "./evaluation-runtime-identity.js"

/** Admission checks the complete candidate. A governed read may select its required closure only;
 * shared authority, candidate identity and non-entry evidence remain mandatory for every selection. */
export function evaluationManifestRefusal(store: StoreApi, manifestHash: Hash, access: EvaluationAccess, current: (key: string) => string | undefined,
  selection?: Pick<OwnershipQuery, "key" | "need">): string | undefined {
  try {
    const manifest = store.get(manifestHash)
    if (!isEvaluationOwnershipManifest(manifest) || id(manifest) !== manifestHash) return "evaluation-manifest-integrity"
    if (manifest.scope !== access.scope || manifest.evaluationCandidate !== access.context.evaluationCandidate ||
      manifest.generation !== access.context.generation || JSON.stringify(manifest.evaluation) !== JSON.stringify(access.context.evaluation))
      return "evaluation-manifest-authority"
    const candidate = nativeRecord(store.get(access.context.evaluationCandidate), "evaluation candidate")
    if (id(candidate) !== access.context.evaluationCandidate || candidate.kind !== "genesis-evaluation-candidate" || candidate.version !== 2 || candidate.phase !== "evaluation" || candidate.scope !== access.scope || candidate.repo_root !== access.root || JSON.stringify(candidate.evaluation) !== JSON.stringify(access.context.evaluation)) return "evaluation-candidate-identity"
    if (JSON.stringify(candidate.runtime_identity) !== JSON.stringify(evaluationRuntimeIdentity())) return "evaluation-runtime-drift"
    if (JSON.stringify(candidate.roots) !== JSON.stringify(manifest.roots) || !Array.isArray(candidate.entries) || candidate.entries.length !== manifest.entries.length || !Array.isArray(candidate.observations)) return "evaluation-candidate-coverage"
    const expectedEntries = candidate.entries.map((raw) => nativeRecord(raw, "candidate entry"))
    if (expectedEntries.some((entry) => typeof entry.key !== "string" || !Array.isArray(entry.inputs) || !Array.isArray(entry.dependencies)) ||
      new Set(expectedEntries.map((entry) => entry.key)).size !== expectedEntries.length) return "evaluation-candidate-coverage"
    const entries = new Map(expectedEntries.map((entry) => [String(entry.key), entry]))
    if (manifest.entries.some((entry) => !entries.has(entry.key))) return "evaluation-candidate-coverage"
    const declared = new Set<string>()
    const observed = new Map<string, string>()
    for (const raw of candidate.observations) {
      const observation = nativeRecord(raw, "observation")
      if (typeof observation.key !== "string" || typeof observation.version !== "string" || observed.has(observation.key))
        return "evaluation-candidate-coverage"
      observed.set(observation.key, observation.version)
    }
    for (const entry of expectedEntries) for (const raw of entry.inputs as unknown[]) {
      const input = nativeRecord(raw, "candidate input")
      if (typeof input.key !== "string" || typeof input.version !== "string" || observed.get(input.key) !== input.version)
        return "evaluation-candidate-coverage"
      declared.add(input.key)
    }
    const shared = sharedEvaluationInputs(store, candidate, access)
    if ([...shared].some((key) => !observed.has(key))) return "evaluation-candidate-coverage"
    for (const [key, version] of observed)
      if ((selection === undefined || shared.has(key) || !declared.has(key)) && current(key) !== version) return "evaluation-input-drift"
    // Source validity belongs to the selected build closure; navigation does not add dependencies.
    const required = new Set<string>(selection === undefined ? manifest.entries.map((entry) => entry.key) : [])
    if (selection !== undefined) {
      if ((selection.need === undefined) === (selection.key === undefined)) return undefined
      const selected = selection.key ?? manifest.roots[selection.need!]
      if (selected === undefined || !entries.has(selected)) return undefined
      const pending = [selected]
      while (pending.length > 0) {
        const key = pending.pop()!
        if (required.has(key)) continue
        const entry = entries.get(key)
        if (entry === undefined) return "evaluation-entry-missing"
        required.add(key)
        for (const raw of entry.dependencies as unknown[]) {
          const dependency = nativeRecord(raw, "candidate dependency")
          if (typeof dependency.key !== "string") return "evaluation-candidate-coverage"
          pending.push(dependency.key)
        }
      }
    }
    for (const entry of manifest.entries) {
      if (!required.has(entry.key)) continue
      const expected = entries.get(entry.key)!
      const artifact = store.get(entry.artifact), recipe = nativeRecord(expected.artifact, "candidate artifact")
      if (!isEvaluationOwnershipArtifact(artifact) || id(artifact) !== entry.artifact) return "evaluation-artifact-integrity"
      for (const key of ["key", "scope", "title", "layer", "need", "result", "navigation"])
        if (JSON.stringify(artifact[key as keyof typeof artifact]) !== JSON.stringify(recipe[key])) return "evaluation-entry-drift"
      const receipt = store.get(artifact.receipt)
      if (!isEvaluationOwnershipReceipt(receipt) || id(receipt) !== artifact.receipt || receipt.contract !== expected.contract ||
        JSON.stringify(receipt.inputs) !== JSON.stringify(expected.inputs) || JSON.stringify(receipt.dependencies) !== JSON.stringify(expected.dependencies)) return "evaluation-receipt-drift"
      // Historical is a response label here, not permission to bypass the live evaluation binding.
      if (selection !== undefined && receipt.inputs.some((input) => current(input.key) !== input.version)) return "evaluation-input-drift"
    }
    return undefined
  } catch { return "evaluation-binding-unverifiable" }
}

/** Authority evidence remains shared even when a recipe also declares its path as a local input.
 * Rebuild plans retain the original plan's references; expected live versions come from this exact
 * candidate's captured observations, not from a reconstructed serialization of the source files. */
function sharedEvaluationInputs(store: StoreApi, candidate: Record<string, unknown>, access: EvaluationAccess): ReadonlySet<string> {
  const shared = new Set([`file:${nativePath(candidate.plan_path)}`])
  const addReference = (value: unknown) => shared.add(`file:${nativeReferencePath(nativeReference(value))}`)
  const pending = [access.context.evaluation.evaluationPlan]
  const visited = new Set<Hash>()
  while (pending.length > 0) {
    const hash = pending.pop()!
    if (visited.has(hash)) throw new Error("evaluation-plan-lineage-cycle")
    visited.add(hash)
    const plan = nativeRecord(store.get(hash), "evaluation authority plan")
    if (id(plan) !== hash) throw new Error("evaluation-plan-integrity")
    if (plan.schema === "genesis-evaluation-rebuild-plan/v1") {
      pending.push(asHash(nativeDigest(plan.original_plan, 64, "original_plan")))
      continue
    }
    if (plan.schema !== "genesis-evaluation-plan/v1" || !Array.isArray(plan.entries)) throw new Error("evaluation-plan-version")
    addReference(plan.original_prepared)
    addReference(plan.obligations)
    for (const raw of plan.entries) {
      const entry = nativeRecord(raw, "evaluation authority entry")
      if (!Array.isArray(entry.semantic_refs) || entry.semantic_refs.length < 2) throw new Error("evaluation-semantic-evidence")
      for (const reference of entry.semantic_refs) addReference(reference)
    }
    for (const path of Object.keys(nativeRecord(plan.implementation, "evaluation implementation"))) shared.add(`file:${nativePath(path)}`)
  }
  const obligations = nativeRecord(store.get(access.context.evaluation.obligationSet), "evaluation obligations")
  if (id(obligations) !== access.context.evaluation.obligationSet || obligations.schema !== "genesis-obligation-set/v1")
    throw new Error("evaluation-obligations")
  for (const name of ["normative_refs", "oracle_refs"]) {
    const references = obligations[name]
    if (!Array.isArray(references) || references.length === 0) throw new Error("evaluation-final-evidence-refs")
    for (const reference of references) addReference(reference)
  }
  return shared
}
