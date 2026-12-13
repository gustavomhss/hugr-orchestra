# Trechos decisivos de R2

Leitura estática. Trechos de código preservados com linhas e pino exatos. Não são resultados de execução.

## Admissão target: linhagem CAS, inputs, geração e store fresco

Fonte: [modules/atlas/packages/adapter-io/src/genesis-evaluation.ts, linhas 112–142](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-evaluation.ts#L112-L142). SHA-256 `f7b9eb3f3163788d11b4f9eace24a361e7e3e7e37f2f6daab816c81d558ed1b0`.

```typescript
export async function admitEvaluationRebuildTarget(repoPath: string, value: unknown, approvalPath: string) {
  const root = nativeRoot(repoPath), store = createDiskStore(nativeCasDirectory(root))
  const record = nativeRecord(value, "target prepared")
  nativeKeys(record, ["schema", "candidate_id", "candidate"], "target prepared")
  if (record.schema !== "genesis-native-prepared/v2") throw new Error("evaluation-target-schema")
  const candidate = nativeRecord(record.candidate, "target candidate")
  if (candidate.kind !== "genesis-evaluation-candidate" || candidate.version !== 2 || candidate.phase !== "evaluation" || candidate.repo_root !== root ||
    record.candidate_id !== id(candidate) || JSON.stringify(store.get(record.candidate_id as Hash)) !== JSON.stringify(candidate) ||
    JSON.stringify(candidate.runtime_identity) !== JSON.stringify(evaluationRuntimeIdentity())) throw new Error("evaluation-target-identity")
  const evaluation = nativeRecord(candidate.evaluation, "target evaluation")
  const plan = nativeRecord(store.get(evaluation.evaluationPlan as Hash), "target plan")
  if (id(plan) !== evaluation.evaluationPlan || plan.schema !== "genesis-evaluation-rebuild-plan/v1") throw new Error("evaluation-target-plan")
  const baseline = nativeRecord(store.get(plan.baseline_candidate as Hash), "baseline candidate")
  const baselineManifest = nativeRecord(store.get(plan.baseline_manifest as Hash), "baseline manifest")
  if (baseline.kind !== "genesis-evaluation-candidate" || baseline.version !== 2 || baseline.phase !== "evaluation" || !isEvaluationOwnershipManifest(baselineManifest) || id(baseline) !== plan.baseline_candidate || id(baselineManifest) !== plan.baseline_manifest || baselineManifest.evaluationCandidate !== plan.baseline_candidate ||
    baseline.original_candidate !== candidate.original_candidate || baseline.original_contract !== candidate.original_contract || baseline.scope !== candidate.scope ||
    nativeRecord(baseline.evaluation, "baseline evaluation").obligationSet !== evaluation.obligationSet || nativeRecord(baseline.evaluation, "baseline evaluation").evaluationPlan !== plan.original_plan ||
    JSON.stringify(candidate.roots) !== JSON.stringify(baseline.roots) || JSON.stringify(candidate.required_artifact_keys) !== JSON.stringify(baseline.required_artifact_keys)) throw new Error("evaluation-target-lineage")
  if (!Array.isArray(candidate.entries) || !Array.isArray(baseline.entries) || candidate.entries.length !== baseline.entries.length) throw new Error("evaluation-target-entry-set")
  for (const raw of candidate.entries) {
    const entry = nativeRecord(raw, "target entry"), prior = baseline.entries.map((x) => nativeRecord(x, "baseline entry")).find((x) => x.key === entry.key)
    if (!prior) throw new Error("evaluation-target-entry-set")
    const artifact = nativeRecord(entry.artifact, "target artifact"), oldArtifact = nativeRecord(prior.artifact, "baseline artifact")
    for (const key of ["key", "scope", "title", "layer", "need", "navigation"]) if (JSON.stringify(artifact[key]) !== JSON.stringify(oldArtifact[key])) throw new Error("evaluation-target-metadata-drift")
  }
  if (!Array.isArray(candidate.observations) || candidate.observations.some((raw) => { const input = nativeRecord(raw, "input"); return typeof input.key !== "string" || ownershipInput(root, input.key) !== input.version })) throw new Error("evaluation-target-source-drift")
  const access = loadEvaluationAccess(root)
  if (access.context.generation !== plan.target_generation) throw new Error("evaluation-target-generation")
  if (store.loadProjection() !== undefined) throw new Error("evaluation-target-needs-fresh-store")
  return finishEvaluationAdmission(root, value as PreparedEvaluation, approvalPath)
}
```

## Admissão governada: binding, reviews e resultado de emissão

Fonte: [modules/atlas/packages/adapter-io/src/genesis-evaluation.ts, linhas 144–186](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-evaluation.ts#L144-L186). SHA-256 `f7b9eb3f3163788d11b4f9eace24a361e7e3e7e37f2f6daab816c81d558ed1b0`.

```typescript
async function finishEvaluationAdmission(repoPath: string, fresh: PreparedEvaluation, approvalPath: string) {
  const access = loadEvaluationAccess(repoPath)
  access.assert("admit")
  if (access.context.evaluationCandidate !== fresh.candidate_id || JSON.stringify(access.context.evaluation) !== JSON.stringify(fresh.candidate.evaluation) || access.scope !== fresh.candidate.scope) throw new Error("evaluation-policy-candidate")
  const root = fresh.candidate.repo_root, store = createDiskStore(nativeCasDirectory(root))
  const approval = JSON.parse(decodeNativeUtf8(readNativeFile(root, approvalPath)))
  const binding = validateEvaluationBinding(approval, fresh)
  const evidence = binding.decisions.map((decision) => [decision.request_ref, decision.response_ref].map((ref) => {
    const bytes = readNativeFile(root, nativeReferencePath(ref))
    if (nativeSha256(bytes) !== ref.sha256) throw new Error("evaluation-decision-reference-drift")
    return nativePut(store, { kind: "ownership-body", version: 1, bytes: Array.from(bytes) })
  }))
  const entries = fresh.candidate.entries.map((entry) => {
    const reviews = binding.decisions.map((decision, index) => {
      const review: EvaluationOwnershipReview = { kind: "ownership-review", version: 2, evaluation: fresh.candidate.evaluation, evaluationCandidate: fresh.candidate_id,
        reviewer: decision.reviewer, contract: entry.contract, inputs: entry.inputs_id, result: entry.artifact.result,
        criteria: [...OWNERSHIP_ADMISSION_CRITERIA], verdict: "pass", provenance: `New isolated admission only: ${decision.decision_id}; request/response ${evidence[index]!.join(" ")}` }
      return nativePut(store, review)
    })
    const receipt: EvaluationOwnershipReceipt = { kind: "ownership-receipt", version: 2, evaluation: fresh.candidate.evaluation, evaluationCandidate: fresh.candidate_id,
      contract: entry.contract, inputs: entry.inputs, dependencies: entry.dependencies, reviews }
    return { key: entry.key, artifact: nativePut(store, { ...entry.artifact, version: 2, evaluation: fresh.candidate.evaluation, evaluationCandidate: fresh.candidate_id, receipt: nativePut(store, receipt) }) }
  })
  const manifest: EvaluationOwnershipManifest = { kind: "ownership-manifest", version: 2, scope: fresh.candidate.scope, entries, roots: fresh.candidate.roots,
    evaluation: fresh.candidate.evaluation, evaluationCandidate: fresh.candidate_id, generation: access.context.generation }
  const ownership = nativePut(store, manifest)
  for (const entry of entries) {
    const result = readOwnership(store, ownership, { scope: manifest.scope, key: entry.key, maxBytes: Number.MAX_SAFE_INTEGER }, (key) => ownershipInput(root, key), access.context)
    if (result.kind === "hold") return { kind: "hold" as const, phase: "evaluation", refusal: result }
  }
  const { composeRuntime } = await import("./compose.js")
  const { deriveGroundingAxes } = await import("./grounding-computer.js")
  const { walkFileTree } = await import("./fs.js")
  const { readScipOrEmpty } = await import("./scip.js")
  const axes = deriveGroundingAxes(walkFileTree(root), readScipOrEmpty(posix.join(root, ".atlas/index.scip"))).axes
  const node: GroundedFact = { kind: "advisory", id: asNodeKey(String(id({ ownership }))), tier: "T2", scope: manifest.scope,
    claimNorm: evaluationOwnershipClaim(manifest.scope, fresh.candidate_id), predicateSlot: "ownership", ownership,
    grounding: { entries: [{ anchor: { kind: "repo", qualifiedPath: axes.spatial.key, subtreeHash: axes.spatial.subtreeHash }, path: "." }] }, freshness: "FRESH", claims: [], authoring: "ADVISORY" }
  const runtime = composeRuntime(root, access), at = id({ kind: "evaluation-admission", candidate: fresh.candidate_id, generation: access.context.generation })
  const check = runtime.check(node, at)
  if (!check.wouldEmit) return { kind: "hold" as const, phase: "evaluation", check }
  access.assert("admit")
  return { kind: "evaluation-admission-attempt" as const, phase: "evaluation", candidate_id: fresh.candidate_id, ownership, generation: access.context.generation, check, emission: runtime.handler.handle("atlas-emit", { node, at }) }
```

## Plano e prepared produzidos pelo rebuild

Fonte: [modules/atlas/packages/adapter-io/src/evaluation-rebuild.ts, linhas 209–228](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/evaluation-rebuild.ts#L209-L228). SHA-256 `1e511bd090ab303f0ee9cb8c69c1d6289a5a5c5cabbe5cd96c56833ad6a52a9e`.

```typescript
  const targetPlan = { consumer_ids: originalPlan.consumer_ids, consumer_modes: originalPlan.consumer_modes,
    read_limits: originalPlan.read_limits, maintenance: originalPlan.maintenance, isolation: { ...originalPlan.isolation, root: targetRepoRoot }, schema: "genesis-evaluation-rebuild-plan/v1", original_plan: baseline.candidate.evaluation.evaluationPlan,
    baseline_candidate: baseline.candidate_id, baseline_manifest: request.manifest, target_generation: request.targetGeneration,
    recipes: recipeSpecs, affected: plan.affected, calls, observations: [...captured].map(([key, value]) => ({ key, ...value })) }
  const evaluation = { ...baseline.candidate.evaluation, evaluationPlan: store.put(targetPlan) }
  const entries = baseline.candidate.entries.map((previous) => {
    const entry = outputs.get(previous.key)!, contract = store.get(previous.contract)
    if (!isEvaluationOwnershipContract(contract)) throw new Error("evaluation-rebuild-contract")
    const targetContract: EvaluationOwnershipContract = { ...contract, evaluation }
    return { ...entry, contract: store.put(targetContract) }
  })
  const used = new Set(entries.flatMap((entry) => entry.inputs.map((input) => input.key)))
  const observations = [...captured].flatMap(([key, value]) => {
    if (value.kind === "present") return [{ key, version: value.version }]
    if (used.has(key) || value.kind === "unavailable") throw new Error(`evaluation-rebuild-unavailable: ${key}`)
    return []
  }).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  const candidate: EvaluationCandidate = { ...baseline.candidate, repo_root: targetRepoRoot, evaluation, entries, observations, runtime_identity: evaluationRuntimeIdentity() }
  const prepared: PreparedEvaluation = { schema: "genesis-native-prepared/v2", candidate_id: store.put(candidate), candidate }
  return { kind: "prepared-evaluation-update", prepared, targetGeneration: request.targetGeneration, affected: plan.affected, calls }
```

## Finalização privada: contrato e validações

Fonte: [modules/atlas/packages/adapter-io/src/evaluation-rebuild.ts, linhas 231–260](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/evaluation-rebuild.ts#L231-L260). SHA-256 `1e511bd090ab303f0ee9cb8c69c1d6289a5a5c5cabbe5cd96c56833ad6a52a9e`.

```typescript
/** Stage 2: new exact decisions → private v2 graph. No policy, projection, admission or publication. */
export function finalizeEvaluationUpdate(request: {
  readonly store: StoreApi
  readonly target: PreparedEvaluationUpdate
  readonly binding: unknown
  readonly current: (key: string) => string | undefined
  readonly readReference: (reference: NativeReference) => Uint8Array
}): OwnershipRefusal | { readonly kind: "private-evaluation-candidate"; readonly prepared: PreparedEvaluation; readonly manifest: Hash; readonly context: OwnershipEvaluationContext } {
  const { store, target } = request, prepared = target.prepared
  const context: OwnershipEvaluationContext = { evaluation: prepared.candidate.evaluation, evaluationCandidate: prepared.candidate_id, generation: target.targetGeneration }
  // No target manifest exists yet. Label intended context without inventing a manifest identity.
  const refuse = (message: string): OwnershipRefusal & { phase: "evaluation"; evaluationCandidate: Hash; generation: Hash } => ({
    kind: "hold", reason: "ownership-review", evidence: [message], phase: "evaluation", evaluationCandidate: prepared.candidate_id, generation: target.targetGeneration })
  try {
  if (prepared.candidate_id !== id(prepared.candidate) || id(store.get(prepared.candidate_id)) !== prepared.candidate_id ||
    JSON.stringify(prepared.candidate.runtime_identity) !== JSON.stringify(evaluationRuntimeIdentity())) return refuse("evaluation-target-integrity")
  const plan = store.get(prepared.candidate.evaluation.evaluationPlan)
  if (!isRecord(plan) || id(plan) !== prepared.candidate.evaluation.evaluationPlan || plan.schema !== "genesis-evaluation-rebuild-plan/v1" || plan.target_generation !== target.targetGeneration)
    return refuse("evaluation-target-plan")
  if (prepared.candidate.observations.some((input) => request.current(input.key) !== input.version)) return refuse("evaluation-target-input-drift")
  const binding = validateEvaluationBinding(request.binding, prepared)
  const evidence = binding.decisions.map((decision) => [decision.request_ref, decision.response_ref].map((reference) => {
    const bytes = request.readReference(reference)
    if (nativeSha256(bytes) !== reference.sha256) throw new Error("evaluation-rebuild-reference-drift")
    return store.put({ kind: "ownership-body", version: 1, bytes: Array.from(bytes) })
  }))
  const entries = prepared.candidate.entries.map((entry) => {
    const reviews = binding.decisions.map((decision, index) => {
      const review: EvaluationOwnershipReview = { kind: "ownership-review", version: 2, evaluation: context.evaluation, evaluationCandidate: prepared.candidate_id,
        reviewer: decision.reviewer, contract: entry.contract, inputs: entry.inputs_id, result: entry.artifact.result, criteria: [...OWNERSHIP_ADMISSION_CRITERIA], verdict: "pass",
```

## Finalização privada: saída sem admissão

Fonte: [modules/atlas/packages/adapter-io/src/evaluation-rebuild.ts, linhas 269–279](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/evaluation-rebuild.ts#L269-L279). SHA-256 `1e511bd090ab303f0ee9cb8c69c1d6289a5a5c5cabbe5cd96c56833ad6a52a9e`.

```typescript
  const manifest: EvaluationOwnershipManifest = { kind: "ownership-manifest", version: 2, evaluation: context.evaluation, evaluationCandidate: prepared.candidate_id,
    generation: context.generation, scope: prepared.candidate.scope, entries, roots: prepared.candidate.roots }
  const manifestHash = store.put(manifest)
  for (const entry of entries) {
    const read = readOwnership(store, manifestHash, { scope: manifest.scope, key: entry.key, maxBytes: Number.MAX_SAFE_INTEGER }, request.current, context)
    if (read.kind === "hold") return read
  }
  if (prepared.candidate.observations.some((input) => request.current(input.key) !== input.version)) return refuse("evaluation-final-input-drift")
  return { kind: "private-evaluation-candidate", prepared, manifest: manifestHash, context }
  } catch (error) {
    return refuse(error instanceof Error ? error.message : "evaluation-finalize-invalid-evidence")
```

## Binding exato e cobertura

Fonte: [modules/atlas/packages/adapter-io/src/genesis-evaluation-binding.ts, linhas 16–49](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-evaluation-binding.ts#L16-L49). SHA-256 `44cd65c861254fb0b349767c69df9a7b9a013b10d0184f1149aa132953b1c9ac`.

```typescript
/** Checks operator-supplied provenance and exact new decisions, not authenticated human identity. */
export function validateEvaluationBinding(value: unknown, prepared: PreparedEvaluation): EvaluationBinding {
  const b = nativeRecord(value, "evaluation binding")
  nativeKeys(b, ["schema", "purpose", "candidate_id", "reviewers", "decisions"], "evaluation binding")
  if (b.schema !== "genesis-evaluation-binding/v1" || b.purpose !== "isolated-evaluation-admission" || b.candidate_id !== prepared.candidate_id) throw new Error("evaluation-binding-identity")
  const reviewers = nativeStrings(b.reviewers, "reviewers")
  if (reviewers.length !== 2 || new Set(reviewers).size !== 2 || !Array.isArray(b.decisions) || b.decisions.length !== 2) throw new Error("evaluation-binding-two-decisions")
  const seen = new Set<string>(), responses = new Set<string>()
  for (const raw of b.decisions) {
    const d = nativeRecord(raw, "decision")
    nativeKeys(d, ["reviewer", "decision_id", "purpose", "candidate_id", "verdict", "entries", "request_ref", "response_ref"], "decision")
    const reviewer = nativeText(d.reviewer, "reviewer")
    if (!reviewers.includes(reviewer) || seen.has(reviewer) || d.purpose !== b.purpose || d.candidate_id !== b.candidate_id || d.verdict !== "PASS") throw new Error("evaluation-binding-decision")
    seen.add(reviewer)
    nativeReference(d.request_ref)
    const response = nativeReference(d.response_ref)
    if (d.decision_id !== `sha256:${response.sha256}` || responses.has(response.sha256)) throw new Error("evaluation-binding-provenance")
    responses.add(response.sha256)
    if (!Array.isArray(d.entries) || d.entries.length !== prepared.candidate.entries.length) throw new Error("evaluation-binding-coverage")
    const keys = new Set<string>()
    for (const rawEntry of d.entries) {
      const e = nativeRecord(rawEntry, "entry")
      nativeKeys(e, ["key", "contract", "result", "inputs", "criteria"], "entry")
      const key = nativeText(e.key, "key"), expected = prepared.candidate.entries.find((x) => x.key === key)
      if (!expected || keys.has(key) || e.contract !== expected.contract || e.result !== expected.artifact.result || e.inputs !== expected.inputs_id) throw new Error("evaluation-binding-entry")
      keys.add(key)
      if (!Array.isArray(e.criteria) || e.criteria.length !== OWNERSHIP_ADMISSION_CRITERIA.length) throw new Error("evaluation-binding-criteria")
      const ids = e.criteria.map((rawCriterion) => {
        const c = nativeRecord(rawCriterion, "criterion")
        nativeKeys(c, ["id", "verdict"], "criterion")
        if (c.verdict !== "PASS") throw new Error("evaluation-binding-criterion-hold")
        return nativeText(c.id, "criterion id")
      })
      if (new Set(ids).size !== ids.length || !OWNERSHIP_ADMISSION_CRITERIA.every((x) => ids.includes(x))) throw new Error("evaluation-binding-criteria")
```

## Inicialização exclusiva com identidade real do host

Fonte: [modules/atlas/packages/adapter-io/src/ownership-evaluation-policy.ts, linhas 130–145](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/ownership-evaluation-policy.ts#L130-L145). SHA-256 `cb59a6c0befa1563d1aa90f858028d2d1bb7f2c7506951c3b4263ec2ca36ffdb`.

```typescript
/** Explicit setup step, never called by prepare/read/admit. Refuses any prior active/staged state. */
export function initializeEvaluationStore(repoPath: string, candidateHash: Hash, generation: Hash): void {
  const root = nativeRoot(repoPath), directory = join(root, ".atlas")
  if (readdirSync(directory).some((name) => name !== "cas")) throw new Error("evaluation-bootstrap-nonempty-state")
  assertIsolatedTree(directory)
  const store = createDiskStore(nativeCasDirectory(root)), candidate = nativeRecord(store.get(candidateHash), "candidate")
  if (id(candidate) !== candidateHash || candidate.kind !== "genesis-evaluation-candidate" || candidate.version !== 2 || candidate.repo_root !== root) throw new Error("evaluation-bootstrap-candidate")
  const evaluation = nativeRecord(candidate.evaluation, "evaluation")
  const plan = nativeRecord(store.get(evaluation.evaluationPlan as Hash), "plan")
  const isolation = nativeRecord(plan.isolation, "isolation")
  if (isolation.root !== root || typeof isolation.original_root !== "string" || isolation.original_root === root || root.startsWith(isolation.original_root + "/") || isolation.original_root.startsWith(root + "/")) throw new Error("evaluation-bootstrap-root")
  nativeDigest(generation, 64, "generation")
  const stat = lstatSync(root)
  const descriptor = { schema: "ownership-evaluation-store/v1", root, device: stat.dev, inode: stat.ino, evaluationPlan: evaluation.evaluationPlan, obligationSet: evaluation.obligationSet,
    evaluationCandidate: candidateHash, generation, scope: candidate.scope, original_root: isolation.original_root, initialized_cas_only: true }
  writeFileSync(join(root, marker), JSON.stringify(descriptor) + "\n", { flag: "wx" })
```

## Ledger persistente e cobrança sem reset

Fonte: [modules/atlas/packages/adapter-io/src/evaluation-read-budget.ts, linhas 13–31](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/evaluation-read-budget.ts#L13-L31). SHA-256 `83183525ba94a45128e777dbe6542151beb70a9db27c03b871dd787eeafb2d83`.

```typescript
/** Finite per-candidate/generation/case ledger. Contention refuses; no uncertain retry or silent reset. */
export function chargeEvaluationRead(root: string, candidate: string, generation: string, consumer: EvaluationReadBudget, operation: "index" | "read" | "body", bytes = 0): void {
  const key = id({ candidate, generation, consumer: consumer.id, mode: consumer.mode })
  const file = join(root, ".atlas", `evaluation-budget-${key}.json`), lock = `${file}.lock`, next = `${file}.next`
  mkdirSync(lock)
  try {
    const value = existsSync(file) ? JSON.parse(decodeNativeUtf8(readEvaluationStateFile(root, `evaluation-budget-${key}.json`))) : { schema: "evaluation-read-budget/v1", candidate, generation, consumer: consumer.id, mode: consumer.mode, index_calls: 0, read_calls: 0, body_bytes_total: 0 }
    const budget = nativeRecord(value, "budget")
    nativeKeys(budget, ["schema", "candidate", "generation", "consumer", "mode", "index_calls", "read_calls", "body_bytes_total"], "budget")
    if (budget.schema !== "evaluation-read-budget/v1" || budget.candidate !== candidate || budget.generation !== generation || budget.consumer !== consumer.id || budget.mode !== consumer.mode) throw new Error("evaluation-budget-identity")
    for (const field of ["index_calls", "read_calls", "body_bytes_total"]) if (!Number.isSafeInteger(budget[field]) || Number(budget[field]) < 0) throw new Error("evaluation-budget-corrupt")
    if (!Number.isSafeInteger(bytes) || bytes < 0) throw new Error("evaluation-budget-bytes")
    const field = operation === "body" ? "body_bytes_total" : `${operation}_calls`
    const amount = Number(budget[field]) + (operation === "body" ? bytes : 1)
    if (amount > consumer.limits[field as keyof EvaluationReadBudget["limits"]]) throw new Error("evaluation-budget-exhausted")
    const updated = { ...budget, [field]: amount }
    writeFileSync(next, JSON.stringify(updated) + "\n", { flag: "wx" })
    renameSync(next, file)
  } finally { rmdirSync(lock) }
```

## CLI nativa: init-store/admit-target/read

Fonte: [modules/atlas/scripts/genesis-evaluation.ts, linhas 22–45](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/scripts/genesis-evaluation.ts#L22-L45). SHA-256 `3f7477b37400c1ffeea550ca0d48b328b16dedcea4deb015ad190128ff63b94c`.

```typescript
  if (mode === "init-store") {
    const prepared = nativeRecord(control(first), "prepared")
    if (prepared.schema !== "genesis-native-prepared/v2") throw new Error("evaluation-prepared-schema")
    initializeEvaluationStore(root, nativeText(prepared.candidate_id, "candidate") as import("@atlas/contracts").Hash, second! as import("@atlas/contracts").Hash)
    console.log(JSON.stringify({ kind: "evaluation-store-initialized", policy: "NOT_CREATED", admission: "NOT_RUN" })); return
  }
  if (mode === "admit" || mode === "admit-target") {
    const result = mode === "admit" ? await admitEvaluation(root, control(first), second!) : await admitEvaluationRebuildTarget(root, control(first), second!)
    console.log(JSON.stringify(result))
    if (result.kind === "hold" || !result.emission.ok || nativeRecord(result.emission.data, "emission").emitted !== true) process.exitCode = 2
    return
  }
  const query = nativeRecord(control(first), "query"), access = loadEvaluationAccess(root)
  const { composeRuntime } = await import("../packages/adapter-io/src/compose.js")
  const runtime = composeRuntime(root, access)
  if (mode === "index") {
    nativeKeys(query, ["scope", "need"], "index query")
    if (!isOwnershipNeed(query.need)) throw new Error("evaluation-query-need")
    const result = runtime.ownership.index(nativeText(query.scope, "scope"), query.need)
    console.log(JSON.stringify(result)); if (result.kind === "hold") process.exitCode = 2
    return
  }
  const result = runtime.ownership.read(validateNativeReadQuery(query))
  console.log(JSON.stringify(result)); if (result.kind === "hold") process.exitCode = 2
```

## Precedente sintético de admissão direta

Fonte: [modules/atlas/packages/adapter-io/test/genesis-evaluation.test.ts, linhas 291–310](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/test/genesis-evaluation.test.ts#L291-L310). SHA-256 `92b719d190479aff00a6fe9355ac5b3ecacd6a3b057951967b3bae6a62c5e722`.

```typescript
    expect(target.kind).toBe("prepared-evaluation-update")
    if (target.kind !== "prepared-evaluation-update") throw new Error("synthetic target preparation failed")
    expect(target.calls).toEqual([])
    cpSync(nativeCasDirectory(root), nativeCasDirectory(targetRoot), { recursive: true })
    initializeEvaluationStore(targetRoot, target.prepared.candidate_id, targetGeneration)
    const twrite = (path: string, value: unknown) => writeFileSync(join(targetRoot, path), typeof value === "string" ? value : JSON.stringify(value))
    const tref = (path: string) => ({ payload_path: path, sha256: nativeSha256(readFileSync(join(targetRoot, path))) })
    twrite(".atlas/policy.json", readFileSync(join(root, ".atlas/policy.json"), "utf8"))
    twrite(".atlas/evaluation-policy.json", { ...operatorPolicy, root: targetRoot, evaluationPlan: target.prepared.candidate.evaluation.evaluationPlan,
      evaluationCandidate: target.prepared.candidate_id, generation: targetGeneration })
    twrite("native/target-request.json", target.prepared)
    twrite("native/target-approval.json", { schema: "genesis-evaluation-binding/v1", purpose: "isolated-evaluation-admission", candidate_id: target.prepared.candidate_id, reviewers,
      decisions: reviewers.map((reviewer, index) => {
        twrite(`native/target-response-${index}.txt`, `SYNTHETIC TARGET ONLY ${reviewer} ${target.prepared.candidate_id}`)
        const response = tref(`native/target-response-${index}.txt`)
        return { reviewer, decision_id: `sha256:${response.sha256}`, purpose: "isolated-evaluation-admission", candidate_id: target.prepared.candidate_id, verdict: "PASS",
          entries: target.prepared.candidate.entries.map((entry) => ({ key: entry.key, contract: entry.contract, result: entry.artifact.result, inputs: entry.inputs_id, criteria: OWNERSHIP_ADMISSION_CRITERIA.map((id) => ({ id, verdict: "PASS" })) })),
          request_ref: tref("native/target-request.json"), response_ref: response }
      }) })
    expect(await admitEvaluationRebuildTarget(targetRoot, target.prepared, "native/target-approval.json")).toMatchObject({ kind: "evaluation-admission-attempt", emission: { ok: true, data: { emitted: true } } })
```
