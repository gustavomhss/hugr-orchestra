import type { HostWitness, IncrementalHostWitness, RetainedValidationInput, SourceWitness, WorkingMemoryArtifact } from "./types"
import { canonicalEqual, keys, record, require } from "./protocol"
import { checkArtifact } from "./artifact"
import { boundaryShape, checkRows, checkWitnessBudget, coverage, coverageShape, hostContext, refShape, selectedContext, sourceRef, validateHost, type Context } from "./witness"
import { exactWitnesses, retainedReferences, validationReferences, visibleReferences, workingMemoryAnchor } from "./retention"

type Prepared = { context: Context; previous?: WorkingMemoryArtifact }
const sameSource = (left: SourceWitness, right: SourceWitness) => canonicalEqual(sourceRef(left), sourceRef(right))
const hostFields = ["sessionID", "inputID", "ownerKind", "boundary", "protectedIDs", "inventory", "caps"]
function checkAnchor(artifact: WorkingMemoryArtifact, anchor: unknown) {
  require(record(artifact) && boundaryShape(artifact.boundary) && coverageShape(artifact.coverage) && artifact.coverage.count > 0 && refShape(artifact.owner) &&
    record(anchor) && keys(anchor, ["sessionID", "inputID", "ownerKind", "owner", "boundary", "coverage", "seal"]) &&
    canonicalEqual(anchor, workingMemoryAnchor(artifact)), "invalid-prior")
}
/** Historical owner, closure and artifact are validated independently of the current live input.
 * Caller must already have checked source fingerprints and the complete bounded witness budget. */
function validatePriorContext(input: RetainedValidationInput): Context {
  const { artifact, priorAnchor, retainedSources, caps } = input
  checkAnchor(artifact, priorAnchor)
  const host = { sessionID: priorAnchor.sessionID, inputID: priorAnchor.inputID, ownerKind: priorAnchor.ownerKind,
    boundary: priorAnchor.boundary, protectedIDs: [], inventory: artifact.inventory, caps }
  validateHost(host)
  require(Array.isArray(artifact.items) && artifact.items.length <= caps.items &&
    Array.isArray(artifact.retired) && artifact.retired.length <= caps.ops &&
    Array.isArray(artifact.proofRefs) && artifact.proofRefs.length <= caps.sources &&
    Array.isArray(artifact.inventory) && artifact.inventory.length <= caps.sources, "limit-exceeded")
  require(canonicalEqual(retainedSources.map(sourceRef), retainedReferences(artifact)), "invalid-evidence")
  const owner = exactWitnesses([artifact.owner], retainedSources)[0]
  const covered = retainedSources.filter((source) => source.seq <= artifact.boundary.seq)
  require(retainedSources.every((source) => source.seq <= artifact.boundary.seq || sameSource(source, owner)), "invalid-prior")
  const visible = exactWitnesses(visibleReferences(artifact), covered)
  const validation = exactWitnesses(validationReferences(artifact), covered)
  const context = selectedContext({ ...host, currentInput: owner.seq > artifact.boundary.seq ? owner : undefined },
    covered, validation, artifact.coverage, visible)
  checkArtifact(artifact, context, true)
  return context
}
export function retainedValidation(input: RetainedValidationInput): Context {
  require(record(input) && keys(input, ["artifact", "priorAnchor", "retainedSources", "caps"]) && Array.isArray(input.retainedSources), "invalid-host")
  checkAnchor(input.artifact, input.priorAnchor)
  const host = { sessionID: input.priorAnchor.sessionID, inputID: input.priorAnchor.inputID, ownerKind: input.priorAnchor.ownerKind,
    boundary: input.priorAnchor.boundary, protectedIDs: [], inventory: input.artifact.inventory, caps: input.caps }
  validateHost(host)
  checkWitnessBudget(input.retainedSources, host)
  return validatePriorContext(input)
}

/** Trust boundary: only the durable adapter proves the prior anchor and complete accepted new cut.
 * A pure hash chain cannot prove omitted database rows, authorization or generation freshness. */
export function prepareIncremental(host: IncrementalHostWitness, prior?: WorkingMemoryArtifact): Prepared {
  require(record(host) && keys(host, [...hostFields, "retainedSources", "newSources"], ["priorAnchor", "currentInput"]) &&
    Array.isArray(host.newSources) && Array.isArray(host.retainedSources), "invalid-host")
  validateHost(host)
  const common = { sessionID: host.sessionID, inputID: host.inputID, ownerKind: host.ownerKind, boundary: host.boundary,
    protectedIDs: host.protectedIDs, inventory: host.inventory, caps: host.caps, currentInput: host.currentInput }
  const old = host.retainedSources
  const fresh = host.newSources
  // Bound cost before hashing or exact ref comparison. The sole possible overlap is the previous
  // post-cut owner, now promoted into the prefix (or still the current input).
  require(old.length + fresh.length <= host.caps.sources + 1, "limit-exceeded")
  if (prior) {
    checkAnchor(prior, host.priorAnchor)
    require(prior.boundary.seq < host.boundary.seq && prior.sessionID === host.sessionID && prior.ownerKind === host.ownerKind, "invalid-prior")
  }
  const outside = prior && old.find((source) => source.alias === prior.owner.alias && source.seq > prior.boundary.seq)
  const all = [...old]
  for (const row of [...fresh, ...(host.currentInput ? [host.currentInput] : [])]) {
    if (outside && (row.alias ?? row.reservedAlias) === outside.alias) {
      require(sameSource(outside, row), "invalid-prior")
      // Both copies must pass raw fingerprint validation, although the budget counts one witness.
      checkWitnessBudget([row], host)
      continue
    }
    all.push(row)
  }
  checkWitnessBudget(all, host)
  if (!prior) {
    require(host.priorAnchor === undefined && old.length === 0, "invalid-prior")
    return { context: selectedContext(common, fresh, fresh, coverage(fresh)) }
  }
  const previousContext = validatePriorContext({ artifact: prior, priorAnchor: host.priorAnchor!,
    retainedSources: old, caps: host.caps })
  const priorOwner = previousContext.owner
  const oldCovered = previousContext.covered
  const oldVisible = previousContext.host.sources

  // Same exact old external owner, if this cut crosses it; nothing can synthesize a replacement.
  if (priorOwner.seq > prior.boundary.seq && priorOwner.seq <= host.boundary.seq)
    require(fresh.some((row) => sameSource(row, priorOwner)), "invalid-prior")
  checkRows(fresh, host.boundary, prior.boundary.seq)
  const receipt = coverage(fresh, prior.coverage)
  const context = selectedContext(common, [...oldCovered, ...fresh], [...oldVisible, ...fresh], receipt)
  // An external owner not yet in the chain cannot be forgotten (nor can its reserved alias be
  // recycled). Wait for the complete cut to cover it before admitting a different owner.
  if (priorOwner.seq > host.boundary.seq) require(receipt.aliasHighWater.u < Number(priorOwner.alias!.slice(1)) &&
    sameSource(context.owner, priorOwner), "invalid-prior")
  require((context.owner.seq > priorOwner.seq &&
    Number(context.owner.alias!.slice(1)) > Number(priorOwner.alias!.slice(1))) || sameSource(context.owner, priorOwner), "invalid-prior")
  // A previously invisible historic mutation cannot be conjured into inventory from a guessed
  // old alias. Only carry prior live inventory, or acquire via a new witnessed receipt.
  for (const entry of host.inventory) {
    const source = context.sources.get(entry.src)
    require(source, "invalid-inventory")
    if (source.seq <= prior.boundary.seq) require(prior.inventory.some((oldEntry) =>
      oldEntry.src === entry.src && (entry.kind === "artifact" ? oldEntry.kind === "artifact" && oldEntry.path === entry.path :
        oldEntry.kind === "delegation" && oldEntry.taskID === entry.taskID && oldEntry.member === entry.member)), "invalid-inventory")
  }
  return { context, previous: structuredClone(prior) }
}
/** Full reference uses the exact same bounded operation/validation context. The full prefix is
 * checked only to derive the independent chain and reconstruct the exact old witness request. */
export function prepareReference(host: HostWitness, prior?: WorkingMemoryArtifact): Prepared {
  const full = hostContext(host, prior !== undefined)
  if (!prior) return { context: full }
  require(record(prior) && boundaryShape(prior.boundary) && coverageShape(prior.coverage), "invalid-prior")
  const prefix = host.sources.filter((source) => source.seq <= prior.boundary.seq)
  require(prefix.at(-1)?.seq === prior.boundary.seq && prefix.at(-1)?.messageID === prior.boundary.messageID &&
    canonicalEqual(prior.coverage, coverage(prefix)), "invalid-coverage")
  const old = exactWitnesses(retainedReferences(prior), [...host.sources, ...(host.currentInput ? [host.currentInput] : [])])
  const { sources, ...common } = host
  const prepared = prepareIncremental({ ...common, retainedSources: old, newSources: sources.slice(prefix.length), priorAnchor: workingMemoryAnchor(prior) }, prior)
  require(sameSource(prepared.context.owner, full.owner) && canonicalEqual(prepared.context.coverage, full.coverage), "invalid-coverage")
  return prepared
}
/** Standalone reference validation has the actual full chain, but the same exact active evidence
 * closure rather than pretending deleted historical payloads are producer-visible forever. */
export function referenceValidation(artifact: WorkingMemoryArtifact, host: HostWitness): Context {
  const full = hostContext(host, true)
  const rows = exactWitnesses(retainedReferences(artifact), [...host.sources, ...(host.currentInput ? [host.currentInput] : [])])
  const covered = rows.filter((source) => source.seq <= host.boundary.seq)
  const visible = exactWitnesses(visibleReferences(artifact), covered)
  const validation = exactWitnesses(validationReferences(artifact), covered)
  checkWitnessBudget(rows, host)
  const selected = selectedContext(host, covered, validation, full.coverage, visible)
  require(sameSource(selected.owner, full.owner), "invalid-prior")
  return selected
}
