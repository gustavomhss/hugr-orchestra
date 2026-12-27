import { IDENTITY_ARGS, type Boundary, type Coverage, type AliasHighWater, type Caps, type HostWitness, type InventoryEntry, type MessageRole, type SourceRef, type SourceWitness } from "./types"
import { aliasID, bytes, canonical, canonicalEqual, digest, identifier, integer, itemID, keys, record, require, safeLiteral, sequence, sha, unique, utf8 } from "./protocol"

const capLimits: Caps = { producerBytes: 262144, artifactBytes: 2097152, renderBytes: 1048576, sourceBytes: 33554432, sources: 8192, items: 2048, ops: 2048 }
export const ownerSource = (source: SourceWitness, ownerKind: HostWitness["ownerKind"]) =>
  ownerKind === "human" ? source.kind === "human" || source.kind === "answer" : source.kind === "delegator"
export const evidenceSource = (source: Pick<SourceRef, "kind">, context: Context) => source.kind === "tool" ||
  (context.host.ownerKind === "human" ? source.kind === "human" || source.kind === "answer" : source.kind === "delegator")
export const boundarySource = (source: Pick<SourceRef, "messageID" | "seq" | "kind">, boundary: Boundary) =>
  source.messageID === boundary.messageID && source.seq === boundary.seq && (source.kind === "assistant" || source.kind === "tool")
export function boundaryShape(value: unknown): value is Boundary {
  return record(value) && keys(value, ["messageID", "seq"]) && identifier(value.messageID) && sequence(value.seq)
}
export function sourceRef(source: SourceWitness): SourceRef {
  const coordinates = { custodyDigest: source.custodyDigest, sessionID: source.sessionID, messageID: source.messageID,
    ...(source.partID === undefined ? {} : { partID: source.partID }), seq: source.seq, kind: source.kind, status: source.status, hash: source.hash }
  require(source.alias === undefined || source.reservedAlias === undefined, "invalid-source")
  if (source.reservedAnswerAlias !== undefined) {
    require(source.reservedAnswerAlias.startsWith("u") && source.partID !== undefined, "invalid-source")
    if (source.alias !== undefined) {
      require(source.alias.startsWith("t") && source.kind === "tool" && source.status === "completed", "invalid-source")
      return { alias: source.alias, reservedAnswerAlias: source.reservedAnswerAlias, ...coordinates,
        partID: source.partID, kind: source.kind, status: source.status }
    }
    require(source.reservedAlias !== undefined && source.reservedAlias.startsWith("t") && source.kind === "other" && source.status === "closed", "invalid-source")
    return { reservedAlias: source.reservedAlias, reservedAnswerAlias: source.reservedAnswerAlias, ...coordinates,
      partID: source.partID, kind: source.kind, status: source.status }
  }
  if (source.reservedAlias !== undefined) return { reservedAlias: source.reservedAlias, ...coordinates }
  return { ...(source.alias === undefined ? {} : { alias: source.alias }), ...coordinates }
}
/** Host computes this over exact raw fields *and* canonical ownership metadata. No Unicode normalization. */
export function fingerprintSource(source: Omit<SourceWitness, "hash">) {
  const { alias, reservedAlias, reservedAnswerAlias, custodyDigest, sessionID, messageID, partID, seq, kind, status, text, output, error, identity, payloads, messageRole, toolName, answerOf, answerText, mutationPaths, delegation } = source
  return sha({ alias, reservedAlias, reservedAnswerAlias, custodyDigest, sessionID, messageID, partID, seq, kind, status, text, output, error, identity, payloads, messageRole, toolName, answerOf, answerText, mutationPaths, delegation })
}
function sourceShape(source: unknown, sessionID: string): source is SourceWitness {
  if (!record(source) || !keys(source, ["sessionID", "messageID", "seq", "kind", "status", "hash", "custodyDigest"],
    ["alias", "reservedAlias", "reservedAnswerAlias", "partID", "text", "output", "error", "identity", "payloads", "messageRole", "toolName", "answerOf", "answerText", "mutationPaths", "delegation"]) || source.sessionID !== sessionID || typeof source.kind !== "string" || !identifier(source.messageID) ||
    !sequence(source.seq) || !digest(source.hash) || !digest(source.custodyDigest) ||
    (source.reservedAlias !== undefined && (source.alias !== undefined || !aliasID(source.reservedAlias))) || (source.partID !== undefined && !identifier(source.partID)) || !answerReservation(source)) return false
  if (source.payloads !== undefined && (!Array.isArray(source.payloads) || source.payloads.length > 128 || !source.payloads.every(utf8))) return false
  if (source.kind === "tool") {
    if (!aliasID(source.alias) || !source.alias.startsWith("t") || !identifier(source.partID) || !identifier(source.toolName) ||
      source.text !== undefined || source.messageRole !== undefined || source.answerOf !== undefined ||
      !(source.status === "completed" && utf8(source.output) && source.error === undefined ||
        source.status === "error" && utf8(source.error) && source.output === undefined) ||
      !(source.identity === undefined || record(source.identity) && keys(source.identity, [], IDENTITY_ARGS) && Object.values(source.identity).every(utf8))) return false
    if (source.reservedAnswerAlias !== undefined && (source.toolName !== "question" || source.answerText !== undefined)) return false
    if (source.answerText !== undefined && !(source.status === "completed" && source.toolName === "question" && utf8(source.answerText) && source.answerText.trim())) return false
    if (source.mutationPaths !== undefined && !(source.status === "completed" && ["edit", "write", "apply_patch"].includes(source.toolName) &&
      Array.isArray(source.mutationPaths) && source.mutationPaths.length > 0 && source.mutationPaths.length <= 128 && unique(source.mutationPaths) &&
      source.mutationPaths.every((path) => safeLiteral(path) && bytes(path) <= 1024))) return false
    return source.delegation === undefined || source.status === "completed" && source.toolName === "task" && record(source.delegation) &&
      keys(source.delegation, ["taskID", "member"]) && identifier(source.delegation.taskID) && safeLiteral(source.delegation.member) && bytes(source.delegation.member) <= 160
  }
  if (source.output !== undefined || source.error !== undefined || source.identity !== undefined || source.toolName !== undefined ||
    source.answerText !== undefined || source.mutationPaths !== undefined || source.delegation !== undefined || source.status !== "closed" || !utf8(source.text)) return false
  if (["human", "answer", "delegator", "assistant"].includes(String(source.kind))) {
    if (source.messageRole !== undefined || !source.text.trim() || !aliasID(source.alias) || !source.alias.startsWith(source.kind === "assistant" ? "a" : "u")) return false
    return source.kind === "answer" ? identifier(source.partID) && aliasID(source.answerOf) && source.answerOf.startsWith("t") :
      source.answerOf === undefined && (source.kind === "assistant" || source.partID === undefined)
  }
  if (source.reservedAnswerAlias !== undefined && source.messageRole !== "assistant") return false
  return ["system", "synthetic", "other"].includes(String(source.kind)) && source.alias === undefined && source.answerOf === undefined &&
    (source.messageRole === undefined || source.kind !== "system" && identifier(source.partID) && typeof source.messageRole === "string" &&
      ["human", "delegator", "assistant", "system", "synthetic", "other"].includes(String(source.messageRole)) ||
      source.kind === "other" && source.messageRole === "assistant" && source.partID === undefined &&
      source.reservedAlias === undefined && source.reservedAnswerAlias === undefined && source.text === "" && source.payloads === undefined)
}
function messageRole(source: SourceWitness): MessageRole {
  return source.kind === "tool" || source.kind === "answer" ? "assistant" : source.messageRole ?? source.kind
}
function sourceBytes(source: SourceWitness) {
  return bytes(source.text ?? "") + bytes(source.output ?? "") + bytes(source.error ?? "") +
    Object.values(source.identity ?? {}).reduce((sum, value) => sum + bytes(value), 0) +
    (source.payloads ?? []).reduce((sum, value) => sum + bytes(value), 0) + bytes(source.answerText ?? "") +
    (source.mutationPaths ?? []).reduce((sum, value) => sum + bytes(value), 0) + bytes(source.delegation?.member ?? "")
}
const physicalKey = (source: Pick<SourceRef, "messageID" | "partID">) => canonical([source.messageID, source.partID ?? null])
const directSource = (source: SourceWitness) => source.partID === undefined && (source.kind === "human" || source.kind === "delegator")
export const questionPair = (tool: SourceWitness, answer: SourceWitness) => tool.kind === "tool" && tool.toolName === "question" && tool.status === "completed" &&
  answer.kind === "answer" && tool.alias === answer.answerOf && tool.messageID === answer.messageID && tool.seq === answer.seq && tool.partID === answer.partID &&
  tool.answerText !== undefined && tool.answerText === answer.text && tool.custodyDigest === answer.custodyDigest
const directInput = (source: SourceWitness, host: Omit<HostWitness, "sources">) => source.messageID === host.inputID && source.partID === undefined &&
  (host.ownerKind === "human" ? source.kind === "human" : source.kind === "delegator")
export type Context = {
  readonly host: HostWitness
  readonly sources: ReadonlyMap<string, SourceWitness>
  readonly witnesses: ReadonlyMap<string, SourceWitness>
  readonly covered: readonly SourceWitness[]
  readonly owner: SourceWitness
  readonly coverage: Coverage
}
const allocatedAlias = (source: Pick<SourceRef, "alias" | "reservedAlias">) => source.alias ?? source.reservedAlias
const allocatedAliases = (source: Pick<SourceRef, "alias" | "reservedAlias" | "reservedAnswerAlias">) => [allocatedAlias(source), source.reservedAnswerAlias].filter((alias): alias is string => alias !== undefined)
const answerReservation = (source: Record<string, unknown>) => source.reservedAnswerAlias === undefined ||
  aliasID(source.reservedAnswerAlias) && source.reservedAnswerAlias.startsWith("u") && identifier(source.partID) &&
  (source.kind === "tool" && source.status === "completed" && aliasID(source.alias) && source.alias.startsWith("t") ||
    source.kind === "other" && source.status === "closed" && aliasID(source.reservedAlias) && source.reservedAlias.startsWith("t"))
const aliasKind = (alias: string) => alias[0] as keyof AliasHighWater
const aliasNumber = (alias: string) => Number(alias.slice(1))

export function coverageShape(value: unknown): value is Coverage {
  return record(value) && keys(value, ["algorithm", "count", "digest", "aliasHighWater"]) &&
    value.algorithm === "sha256-chain-v1" && integer(value.count) && digest(value.digest) &&
    record(value.aliasHighWater) && keys(value.aliasHighWater, ["u", "a", "t"]) && Object.values(value.aliasHighWater).every(integer)
}
/** Fixed domain-separated seed and ordered fold; neither this digest nor high water proves DB completeness. */
export function coverage(sources: readonly SourceWitness[], prior?: Coverage): Coverage {
  require(prior === undefined || coverageShape(prior), "invalid-coverage")
  let digest = prior?.digest ?? sha(["orchestra-working-memory-coverage-v1", "seed"])
  let count = prior?.count ?? 0
  const aliasHighWater = { ...(prior?.aliasHighWater ?? { u: 0, a: 0, t: 0 }) }
  for (const source of sources) {
    for (const alias of allocatedAliases(source)) {
      require(aliasID(alias) && aliasNumber(alias) > aliasHighWater[aliasKind(alias)], "invalid-source")
      aliasHighWater[aliasKind(alias)] = aliasNumber(alias)
    }
    require(count < Number.MAX_SAFE_INTEGER, "limit-exceeded")
    count++
    digest = sha(["orchestra-working-memory-coverage-v1", "step", digest, sourceRef(source)])
  }
  return { algorithm: "sha256-chain-v1", count, digest, aliasHighWater }
}

export function validateHost(host: Omit<HostWitness, "sources">) {
  require(record(host) && identifier(host.sessionID) && identifier(host.inputID) &&
    ["human", "delegator"].includes(host.ownerKind) && boundaryShape(host.boundary) &&
    Array.isArray(host.protectedIDs) && host.protectedIDs.every(itemID) && unique(host.protectedIDs) &&
    Array.isArray(host.inventory) && record(host.caps) && keys(host.caps, Object.keys(capLimits)), "invalid-host")
  for (const key of Object.keys(capLimits) as (keyof Caps)[]) require(integer(host.caps[key]) && host.caps[key] > 0 && host.caps[key] <= capLimits[key], "limit-exceeded")
  require(host.protectedIDs.length <= host.caps.items && host.inventory.length <= host.caps.sources, "limit-exceeded")
}
export function checkWitnessBudget(sources: readonly SourceWitness[], host: Omit<HostWitness, "sources">) {
  require(sources.length <= host.caps.sources, "limit-exceeded")
  let total = 0
  for (const source of sources) {
    require(sourceShape(source, host.sessionID), "invalid-source")
    total += sourceBytes(source)
    require(total <= host.caps.sourceBytes, "limit-exceeded")
    require(fingerprintSource(source) === source.hash, "invalid-source")
  }
}
/** Validate selected physical rows; the caller separately proves every row in the complete new cut. */
export function checkRows(rows: readonly SourceWitness[], boundary: Boundary, after: number | null = null) {
  require(rows.length > 0, "invalid-coverage")
  const aliases = new Map<string, number>()
  const messages = new Map<string, { seq: number; role: MessageRole }>()
  const physical = new Map<string, SourceWitness[]>()
  let previous: SourceWitness | undefined
  for (const source of rows) {
    const group = messages.get(source.messageID)
    const role = messageRole(source)
    require(!group || group.seq === source.seq && group.role === role, "invalid-source")
    messages.set(source.messageID, { seq: source.seq, role })
    const siblings = physical.get(physicalKey(source)) ?? []
    require(!siblings.length || siblings.length === 1 && questionPair(siblings[0], source), "invalid-source")
    physical.set(physicalKey(source), [...siblings, source])
    require((after === null || source.seq > after) && source.seq <= boundary.seq && (!previous || source.seq > previous.seq ||
      source.seq === previous.seq && source.messageID === previous.messageID), "invalid-coverage")
    for (const alias of allocatedAliases(source)) {
      const kind = aliasKind(alias)
      require(aliasNumber(alias) > (aliases.get(kind) ?? 0), "invalid-source")
      aliases.set(kind, aliasNumber(alias))
    }
    previous = source
  }
  require(previous?.seq === boundary.seq && previous.messageID === boundary.messageID, "invalid-coverage")
  for (const source of rows) {
    if (source.kind === "answer" || source.answerText !== undefined) require(physical.get(physicalKey(source))?.length === 2, "invalid-source")
  }
}
export function selectedContext(host: Omit<HostWitness, "sources">, covered: readonly SourceWitness[], visible: readonly SourceWitness[], receipt: Coverage,
  rawVisible: readonly SourceWitness[] = visible): Context {
  // Callers already bounded and fingerprinted every supplied witness.
  require(coverageShape(receipt) && receipt.count >= covered.length, "invalid-coverage")
  checkRows(covered, host.boundary)
  const witnesses = new Map<string, SourceWitness>()
  for (const source of covered) {
    if (source.alias !== undefined) witnesses.set(source.alias, source)
    for (const alias of allocatedAliases(source)) require(aliasNumber(alias) <= receipt.aliasHighWater[aliasKind(alias)], "invalid-coverage")
  }
  const aliases = new Map(visible.flatMap((source) => source.alias === undefined ? [] : [[source.alias, source] as const]))
  const coveredOwner = covered.findLast(directSource)
  if (host.currentInput !== undefined) {
    const source = host.currentInput
    require(directInput(source, host) && source.seq > host.boundary.seq &&
      !covered.some((row) => row.messageID === source.messageID) &&
      aliasNumber(source.alias!) > receipt.aliasHighWater.u, "invalid-host")
    return { host: { ...host, sources: rawVisible }, sources: aliases, witnesses, covered, owner: source, coverage: receipt }
  }
  require(coveredOwner && directInput(coveredOwner, host), "invalid-host")
  return { host: { ...host, sources: rawVisible }, sources: aliases, witnesses, covered, owner: coveredOwner, coverage: receipt }
}
/** Slow whole-history reference oracle only. When comparing a bounded delta against full history,
 * validate each historic row's custody and exact order without applying a cumulative window cap. */
export function hostContext(host: HostWitness, compareHistory = false): Context {
  require(record(host) && keys(host, ["sessionID", "inputID", "ownerKind", "boundary", "sources", "protectedIDs", "inventory", "caps"], ["currentInput"]) &&
    Array.isArray(host.sources), "invalid-host")
  validateHost(host)
  if (compareHistory) {
    const historic = { ...host, caps: { ...host.caps, sourceBytes: capLimits.sourceBytes } }
    for (const source of host.sources) checkWitnessBudget([source], historic)
    if (host.currentInput) checkWitnessBudget([host.currentInput], historic)
  } else checkWitnessBudget([...host.sources, ...(host.currentInput ? [host.currentInput] : [])], host)
  return selectedContext(host, host.sources, host.sources, coverage(host.sources))
}
export function refs(aliases: readonly string[], context: Context): SourceRef[] {
  return aliases.map((alias) => {
    const source = context.sources.get(alias)
    require(source, "invalid-source")
    return sourceRef(source)
  })
}
export function refShape(ref: unknown): ref is SourceRef {
  return record(ref) && keys(ref, ["sessionID", "messageID", "seq", "kind", "status", "hash", "custodyDigest"], ["alias", "partID", "reservedAlias", "reservedAnswerAlias"]) &&
    identifier(ref.sessionID) && identifier(ref.messageID) && sequence(ref.seq) && digest(ref.hash) && digest(ref.custodyDigest) &&
    (ref.reservedAlias === undefined || ref.alias === undefined && aliasID(ref.reservedAlias)) &&
    (ref.alias === undefined || aliasID(ref.alias)) && (ref.partID === undefined || identifier(ref.partID)) && answerReservation(ref)
}
/** Canonical exact locator union. Same alias with incompatible bytes is never a duplicate. */
export function canonicalRefs(refs: readonly SourceRef[]): SourceRef[] {
  const byAlias = new Map<string, SourceRef>()
  for (const ref of refs) {
    require(refShape(ref) && aliasID(ref.alias), "invalid-evidence")
    const existing = byAlias.get(ref.alias)
    require(!existing || canonicalEqual(existing, ref), "invalid-evidence")
    byAlias.set(ref.alias, ref)
  }
  return [...byAlias.values()].sort((left, right) => left.seq - right.seq ||
    (left.alias![0] < right.alias![0] ? -1 : left.alias![0] > right.alias![0] ? 1 : Number(left.alias!.slice(1)) - Number(right.alias!.slice(1))))
}
export function resolveRef(ref: SourceRef, context: Context): SourceWitness {
  require(refShape(ref) && aliasID(ref.alias), "invalid-evidence")
  const source = context.sources.get(ref.alias)
  require(source && canonicalEqual(ref, sourceRef(source)), "invalid-evidence")
  return source
}
export function validRefs(refs: readonly SourceRef[], context: Context) {
  require(Array.isArray(refs) && refs.length > 0 && refs.length <= context.sources.size, "invalid-evidence")
  const sources = refs.map((ref) => resolveRef(ref, context))
  require(unique(sources.map((source) => source.alias)) && canonicalEqual(refs, canonicalRefs(refs)), "invalid-evidence")
  return sources
}
export function inventory(entries: readonly InventoryEntry[], context: Context): InventoryEntry[] {
  require(Array.isArray(entries) && entries.length <= context.host.caps.sources, "invalid-inventory")
  const seen = new Set<string>()
  const latestMutation = new Map<string, string>()
  const latestLaunch = new Map<string, string>()
  for (const source of context.sources.values()) {
    for (const path of source.mutationPaths ?? []) latestMutation.set(path, source.alias!)
    if (source.delegation) latestLaunch.set(source.delegation.taskID, source.alias!)
  }
  const typedEntries: readonly InventoryEntry[] = entries
  return typedEntries.map((entry) => {
    require(record(entry) && aliasID(entry.src), "invalid-inventory")
    const source = context.sources.get(entry.src)
    require(source?.kind === "tool" && source.status === "completed", "invalid-inventory")
    if (entry.kind === "artifact") {
      // The host derives typed actual mutation receipts, never free-form tool-output assertions.
      require(keys(entry, ["kind", "path", "src"]) && safeLiteral(entry.path) && latestMutation.get(entry.path) === entry.src, "invalid-inventory")
      const key = `artifact:${entry.path}`
      require(!seen.has(key), "invalid-inventory")
      seen.add(key)
      return { kind: "artifact", path: entry.path, src: entry.src }
    }
    require(entry.kind === "delegation" && keys(entry, ["kind", "taskID", "member", "status", "src"]) &&
      identifier(entry.taskID) && safeLiteral(entry.member) && source.delegation?.taskID === entry.taskID &&
      source.delegation.member === entry.member && latestLaunch.get(entry.taskID) === entry.src && ["queued", "running", "waiting", "unknown"].includes(entry.status), "invalid-inventory")
    const key = `delegation:${entry.taskID}`
    require(!seen.has(key), "invalid-inventory")
    seen.add(key)
    return { kind: "delegation", taskID: entry.taskID, member: entry.member, status: entry.status, src: entry.src }
  })
}
