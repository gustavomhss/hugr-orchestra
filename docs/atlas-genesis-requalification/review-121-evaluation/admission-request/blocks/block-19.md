# S1-121-E-ADMIT — bloco 19/20

Estado de montagem: PREPARED_NOT_DISPATCHED. Conteúdo idêntico destinado à dupla atual.

## AR-IMPL-READER — Reader: fase, resultado, reviews e inputs — trecho literal

TRECHO LITERAL evaluation-plan-work/r3-evaluation/payload/evaluation-plan-payload/implementation/modules/atlas/packages/knowledge/src/ownership/read.ts, linhas 20–106; fonte SHA256 3489e4b680a53b32bc03456d7bdaea2334a72141ba772189aed561abd5fd3404; trecho 6092 bytes SHA256 821f3c7aca9b1b2b04548205cf3853c1ddda0069c7dcfcc3ae231b32e4eaf072. Não é o arquivo integral; finalização/navegação e helpers restantes não são transmitidos.

BEGIN_LITERAL AR-IMPL-READER
export function readOwnership(
  store: StoreApi,
  manifestRef: Hash,
  query: OwnershipQuery,
  current: (key: string) => string | undefined,
  context?: OwnershipEvaluationContext,
): OwnershipRead {
  if (context !== undefined && !isOwnershipEvaluationContext(context)) return hold("ownership-phase", [manifestRef, "invalid-context"])
  const captured = context === undefined ? undefined : { ...context, evaluation: { ...context.evaluation } }
  const read = resolveOwnership(store, manifestRef, query, current, captured)
  return captured === undefined ? read : { ...read, evaluation: ownershipEvaluationLabel(captured, manifestRef) }
}

function resolveOwnership(
  store: StoreApi,
  manifestRef: Hash,
  query: OwnershipQuery,
  current: (key: string) => string | undefined,
  context: OwnershipEvaluationContext | undefined,
): OwnershipRead {
  const manifest = load(store, manifestRef, (value): value is OwnershipManifest | EvaluationOwnershipManifest =>
    context === undefined ? isOwnershipManifest(value) : isEvaluationOwnershipManifest(value))
  if ("kind" in manifest) return manifest
  if (context !== undefined && (manifest.value.version !== 2 ||
    !sameOwnershipEvaluation(manifest.value.evaluation, context.evaluation) ||
    manifest.value.evaluationCandidate !== context.evaluationCandidate || manifest.value.generation !== context.generation))
    return hold("ownership-phase", [manifestRef])
  if (query.scope !== manifest.value.scope) return hold("ownership-scope", [query.scope])
  if (!Number.isSafeInteger(query.maxBytes) || query.maxBytes < 1) return hold("ownership-limit", [])
  if ((query.need === undefined) === (query.key === undefined) ||
    (query.need !== undefined && !isOwnershipNeed(query.need))) return hold("ownership-selection", [])
  const selected = query.key ?? manifest.value.roots[query.need!]
  if (!selected) return hold("ownership-selection", [query.need ?? ""])
  const entries = new Map(manifest.value.entries.map((entry) => [entry.key, entry.artifact]))
  if (context !== undefined && !entries.has(selected)) return hold("ownership-selection", [selected])
  const visiting = new Set<string>()
  type Checked = { artifact: OwnershipArtifact | EvaluationOwnershipArtifact; result: OwnershipResult; ref: Hash; body: string; dependencies: OwnershipReceipt["dependencies"] }
  const checked = new Map<string, Checked>()

  const inspect = (key: string): Checked | OwnershipRefusal => {
    const ref = entries.get(key)
    if (!ref) return hold("ownership-missing", [key])
    const artifact = load(store, ref, (value): value is OwnershipArtifact | EvaluationOwnershipArtifact =>
      context === undefined ? isOwnershipArtifact(value) : isEvaluationOwnershipArtifact(value))
    if ("kind" in artifact) return artifact
    if (context !== undefined && (artifact.value.version !== 2 ||
      !sameOwnershipEvaluation(artifact.value.evaluation, context.evaluation) ||
      artifact.value.evaluationCandidate !== context.evaluationCandidate)) return hold("ownership-phase", [key, ref])
    if (artifact.value.key !== key || artifact.value.scope !== query.scope) return hold("ownership-scope", [key])
    const result = load(store, artifact.value.result, isOwnershipResult)
    if ("kind" in result) return result
    if (result.value.authority.scope !== query.scope) return hold("ownership-scope", [key])
    if (result.value.validity !== "supported") return hold("ownership-blocked", [key, ...result.value.gaps])
    const receipt = load(store, artifact.value.receipt, (value): value is OwnershipReceipt | EvaluationOwnershipReceipt =>
      context === undefined ? isOwnershipReceipt(value) : isEvaluationOwnershipReceipt(value))
    if ("kind" in receipt) return receipt
    if (context !== undefined && (receipt.value.version !== 2 ||
      !sameOwnershipEvaluation(receipt.value.evaluation, context.evaluation) ||
      receipt.value.evaluationCandidate !== context.evaluationCandidate)) return hold("ownership-phase", [key, artifact.value.receipt])
    const contract = load(store, receipt.value.contract, (value): value is OwnershipContract | EvaluationOwnershipContract =>
      context === undefined ? isOwnershipContract(value) : isEvaluationOwnershipContract(value))
    if ("kind" in contract) return contract
    if (context !== undefined && (contract.value.version !== 2 ||
      !sameOwnershipEvaluation(contract.value.evaluation, context.evaluation))) return hold("ownership-phase", [key, receipt.value.contract])
    const inputHash = id({ inputs: receipt.value.inputs, dependencies: receipt.value.dependencies })
    const reviewers = new Set<string>()
    for (const reviewRef of receipt.value.reviews) {
      const review = load(store, reviewRef, (value): value is OwnershipReview | EvaluationOwnershipReview =>
        context === undefined ? isOwnershipReview(value) : isEvaluationOwnershipReview(value))
      if ("kind" in review) return review
      if (context !== undefined && (review.value.version !== 2 ||
        !sameOwnershipEvaluation(review.value.evaluation, context.evaluation) ||
        review.value.evaluationCandidate !== context.evaluationCandidate)) return hold("ownership-phase", [key, reviewRef])
      if (review.value.verdict !== "pass" || review.value.contract !== receipt.value.contract ||
        review.value.inputs !== inputHash || review.value.result !== artifact.value.result ||
        reviewers.has(review.value.reviewer) || review.value.criteria.length !== contract.value.criteria.length ||
        !contract.value.criteria.every((criterion) => review.value.criteria.includes(criterion))) return hold("ownership-review", [key, reviewRef])
      reviewers.add(review.value.reviewer)
    }
    if (!query.historical) {
      for (const input of receipt.value.inputs) {
        const version = current(input.key)
        if (version === undefined) return hold("ownership-input-unavailable", [key, input.key])
        if (version !== input.version) return hold("ownership-input-changed", [key, input.key])
      }
    }
    const body = load(store, result.value.body, isOwnershipBody)

END_LITERAL AR-IMPL-READER

## AR-RESPONSE — Schema da resposta independente; nenhuma célula preenchida

SCHEMA NOVO DE PEDIDO, não decisão nem binding. Ordem das nove entradas e dos quatro critérios acompanha AR-BINDINGS/AR-CRITERIA. PASS agregado não pode coexistir com uma célula HOLD/FIX_FIRST. REQUEST_EVIDENCE é ramo próprio. O significado de hashes continua sendo identidade, não leitura ou aprovação.

```json
{"$schema":"https://json-schema.org/draft/2020-12/schema","title":"Independent authored ADMIT response, not a runtime binding","$defs":{"criterion":{"type":"object","additionalProperties":false,"required":["id","verdict","reason","evidence_anchors"],"properties":{"id":{"enum":["ADMIT-EXACT-TRANSFORM","ADMIT-SOURCE-BINDINGS","ADMIT-SEMANTIC-SCOPE","ADMIT-ISOLATED-PLAN"]},"verdict":{"enum":["PASS","HOLD","FIX_FIRST"]},"reason":{"type":"string","minLength":1},"evidence_anchors":{"type":"array","items":{"type":"string"}}}},"entry":{"type":"object","additionalProperties":false,"required":["key","contract","result","inputs_id","criteria","semantic_scope_and_limits"],"properties":{"key":{"type":"string"},"contract":{"type":"string"},"result":{"type":"string"},"inputs_id":{"type":"string"},"semantic_scope_and_limits":{"type":"string","minLength":1},"criteria":{"type":"array","minItems":4,"maxItems":4,"prefixItems":[{"allOf":[{"$ref":"#/$defs/criterion"},{"properties":{"id":{"const":"ADMIT-EXACT-TRANSFORM"}}}]},{"allOf":[{"$ref":"#/$defs/criterion"},{"properties":{"id":{"const":"ADMIT-SOURCE-BINDINGS"}}}]},{"allOf":[{"$ref":"#/$defs/criterion"},{"properties":{"id":{"const":"ADMIT-SEMANTIC-SCOPE"}}}]},{"allOf":[{"$ref":"#/$defs/criterion"},{"properties":{"id":{"const":"ADMIT-ISOLATED-PLAN"}}}]}]}}},"evidence_request":{"type":"object","additionalProperties":false,"required":["key","criterion_id","missing_evidence","why_needed"],"properties":{"key":{"enum":["s1.api.boundaries","s1.api.client-projection","s1.api.codegen","s1.api.schema-contracts","s1.api.sdk-composition","s1.api.server-edge","s1.api.session-contract","s1.api.stream-contract","s1.api.surface-disposition","ALL"]},"criterion_id":{"enum":["ADMIT-EXACT-TRANSFORM","ADMIT-SOURCE-BINDINGS","ADMIT-SEMANTIC-SCOPE","ADMIT-ISOLATED-PLAN","ALL"]},"missing_evidence":{"type":"string","minLength":1},"why_needed":{"type":"string","minLength":1}}}},"oneOf":[{"type":"object","additionalProperties":false,"properties":{"schema":{"const":"s1-evaluation-admission-review/v1"},"reviewer":{"enum":["/root/gene10_custodian/review121_j1","/root/gene10_custodian/review121_j2"]},"candidate_id":{"const":"5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"},"purpose":{"const":"isolated-evaluation-admission"},"scope_and_limits":{"type":"string","minLength":1},"response_mode":{"const":"DECISION"},"verdict":{"enum":["PASS","HOLD","FIX_FIRST"]},"entries":{"type":"array","minItems":9,"maxItems":9,"prefixItems":[{"allOf":[{"$ref":"#/$defs/entry"},{"properties":{"key":{"const":"s1.api.boundaries"},"contract":{"const":"c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"},"result":{"const":"d4dccaaa5054fe6fd867a98a938fa305e131d4f96ef771800adc2b08e4e07a78"},"inputs_id":{"const":"35656cc46ac604db622d35ae57970b256dc84a00dda5f0da4e9ccb937e831535"}}}]},{"allOf":[{"$ref":"#/$defs/entry"},{"properties":{"key":{"const":"s1.api.client-projection"},"contract":{"const":"c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"},"result":{"const":"22698c411e2f200afe3a20efe6ad8b06eda8d0389beae031437d77bc67572866"},"inputs_id":{"const":"f7626c9528744b4d1dd077f515c0efe6bdff783a9143b2e210f30952904f2675"}}}]},{"allOf":[{"$ref":"#/$defs/entry"},{"properties":{"key":{"const":"s1.api.codegen"},"contract":{"const":"c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"},"result":{"const":"dd4be8f9d67921f641dad261c56235946511cabe119bb3df340b893088cb71ca"},"inputs_id":{"const":"c4886957bca6164b057cd113402b4526a34b7376b96ea89fbc7fe4e6c452bdf6"}}}]},{"allOf":[{"$ref":"#/$defs/entry"},{"properties":{"key":{"const":"s1.api.schema-contracts"},"contract":{"const":"c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"},"result":{"const":"364844d4dd48d4e6bbb0f7a4fd4184001c5c02884823b2a8c19fbac69e08de98"},"inputs_id":{"const":"758754392685cd0fff6501e2d0292cc79e7831a7844566946e6a8c2c97e39d25"}}}]},{"allOf":[{"$ref":"#/$defs/entry"},{"properties":{"key":{"const":"s1.api.sdk-composition"},"contract":{"const":"c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"},"result":{"const":"d60b57ef6a6dc2905083f2b68d15c7bf7df21391313e5ef03e40ef42c33305f9"},"inputs_id":{"const":"84d057478f3e8c74ac536d9474013c17b19c48d4759774f780902417924fdc64"}}}]},{"allOf":[{"$ref":"#/$defs/entry"},{"properties":{"key":{"const":"s1.api.server-edge"},"contract":{"const":"c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"},"result":{"const":"c5838c48330c76ddc5bf046332f11ae78e1f600589b3a2d135e9fea81a3275c8"},"inputs_id":{"const":"46cc55e8a179d931692d8e15d87fac8f3fb37f44748d2d059522ee0f5876728e"}}}]},{"allOf":[{"$ref":"#/$defs/entry"},{"properties":{"key":{"const":"s1.api.session-contract"},"contract":{"const":"c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"},"result":{"const":"d92c0bea9269754a61d79b24a18e0e007d736106b8ac5f30d04cf2bedeca6a21"},"inputs_id":{"const":"b032417c042f415197d1bfc86c68ebe4a7d61f05dff979abb67501bb94ab0507"}}}]},{"allOf":[{"$ref":"#/$defs/entry"},{"properties":{"key":{"const":"s1.api.stream-contract"},"contract":{"const":"c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"},"result":{"const":"8ed1ded434810323493c13a74ce990cceacd44028b356c79340af701f7927951"},"inputs_id":{"const":"7e92cbbba858d7aae6899a732396e5ec655fa1641caf74220448aadebbb06fbc"}}}]},{"allOf":[{"$ref":"#/$defs/entry"},{"properties":{"key":{"const":"s1.api.surface-disposition"},"contract":{"const":"c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"},"result":{"const":"83c091d16504aa7812696f64d417d707402fe9f93f1d26e13bdb001b923caf3b"},"inputs_id":{"const":"ade52b151711a4b207992177dd58ac6dd00d7c30c11cdda91cf9da38f90e7add"}}}]}]},"requests_for_evidence":{"type":"array","items":{"$ref":"#/$defs/evidence_request"}}},"required":["schema","reviewer","candidate_id","purpose","scope_and_limits","response_mode","verdict","entries","requests_for_evidence"]},{"type":"object","additionalProperties":false,"properties":{"schema":{"const":"s1-evaluation-admission-review/v1"},"reviewer":{"enum":["/root/gene10_custodian/review121_j1","/root/gene10_custodian/review121_j2"]},"candidate_id":{"const":"5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"},"purpose":{"const":"isolated-evaluation-admission"},"scope_and_limits":{"type":"string","minLength":1},"response_mode":{"const":"REQUEST_EVIDENCE"},"requests_for_evidence":{"type":"array","minItems":1,"items":{"$ref":"#/$defs/evidence_request"}}},"required":["schema","reviewer","candidate_id","purpose","scope_and_limits","response_mode","requests_for_evidence"]}]}
```
