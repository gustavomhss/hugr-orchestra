import { directedRetirement, retirementKey } from "./evidence"
import { bytes, require } from "./protocol"
import { boundarySource } from "./witness"
import type { IncrementalHostWitness, WorkingMemoryArtifact } from "./types"

/** The producer receives one bounded data-only carrier, not the proof closure. */
export function nativeCarrier(host: IncrementalHostWitness, prior: WorkingMemoryArtifact | undefined,
  inputs: ReadonlyMap<string, Readonly<Record<string, unknown>>>, storedProjection: ReadonlySet<string>) {
  const src = (refs: readonly { alias?: string }[]) => refs.flatMap((ref) => ref.alias ? [ref.alias] : [])
  const boundary = host.newSources.filter((source) => source.alias && boundarySource(source, host.boundary))
  require(boundary.length > 0, "invalid-now")
  const carrier = JSON.stringify({
    format: "rivet-working-memory-input/v1",
    owner: { kind: host.ownerKind, inputID: host.inputID, outsideCut: host.currentInput !== undefined },
    boundary: { ...host.boundary, src: src(boundary) },
    prior: prior === undefined ? null : {
      items: prior.items.map((item) => ({ id: item.id, section: item.section, fields: item.fields, src: src(item.src) })),
      protectedIDs: prior.protectedIDs,
      ...(prior.items.some(directedRetirement) ? { retirementKey: retirementKey(prior) } : {}),
      now: { doing: prior.now.doing, next: prior.now.next, src: src(prior.now.src) },
      inventory: prior.inventory,
    },
    inventory: host.inventory,
    sources: host.newSources.map((source) => source.alias === undefined ? {
      seq: source.seq, kind: source.kind, status: source.status, extent: "metadata",
    } : {
      seq: source.seq, alias: source.alias, kind: source.kind, status: source.status,
      ...(source.text !== undefined ? { text: source.text } : {}),
      ...(source.toolName !== undefined ? { toolName: source.toolName, input: inputs.get(source.alias) } : {}),
      ...(source.output !== undefined ? { output: source.output } : {}),
      ...(source.error !== undefined ? { error: source.error } : {}),
      ...(source.identity !== undefined ? { identity: source.identity } : {}),
      ...(source.answerOf !== undefined ? { answerOf: source.answerOf } : {}),
      ...(source.answerText !== undefined ? { answerText: source.answerText } : {}),
      ...(storedProjection.has(source.alias) ? { extent: "stored-projection" } : {}),
    }),
  })
  require(bytes(carrier) <= host.caps.producerBytes, "limit-exceeded")
  return carrier
}
