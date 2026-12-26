import { Effect } from "effect"
import { isDeepStrictEqual } from "node:util"
import { SessionWorkingMemoryHost as Host, type SessionMessage } from "@orchestra/core/session"
import type { Database } from "@orchestra/core/database/database"
import { ContinuityAliasV2 } from "../alias"
import { IDENTITY_ARGS, type AliasHighWater, type Caps, type SourceRef, type SourceWitness } from "./types"
import { canonical, canonicalEqual, integer, record, require, sha, utf8 } from "./protocol"
import { fingerprintSource, sourceRef } from "./witness"
import { nativeInventoryWitness } from "./native-inventory"

type Db = Database.Query
type Row = Host.Row
type Tool = SessionMessage.AssistantTool
type Ordinal = keyof AliasHighWater

// Parse each bounded physical row once; never repeatedly scan a message's parts.
const rowViews = new WeakMap<Row, { parts: Map<string, unknown>; aliases: ReturnType<typeof ContinuityAliasV2.aliases>; answerParts: Set<string>; text?: string }>()
function view(row: Row) {
  const previous = rowViews.get(row)
  if (previous) return previous
  const raw: unknown = JSON.parse(row.data)
  require(record(raw), "invalid-source")
  const parts = new Map<string, unknown>()
  if (row.decoded.type === "assistant") {
    require(Array.isArray(raw.content) && raw.content.length === row.decoded.content.length, "invalid-source")
    for (const [index, part] of raw.content.entries()) {
      require(record(part) && typeof part.id === "string" && part.id === row.decoded.content[index].id &&
        !parts.has(part.id), "invalid-source")
      parts.set(part.id, part)
    }
  }
  const aliases = ContinuityAliasV2.aliases([row.decoded])
  const result = { parts, aliases, answerParts: new Set(aliases.flatMap((source) =>
    source.alias.startsWith("u") && source.partID !== undefined ? [source.partID] : [])),
    text: aliases.find((source) => source.alias.startsWith("a"))?.text }
  rowViews.set(row, result)
  return result
}
// One physical row hash (unmodified SQLite data text) or canonical uncoerced raw
// JSON content part. The digest is not a substitute for the host's native receipt.
function custody(row: Row, partID?: string) {
  const payload = partID === undefined ? row.data : view(row).parts.get(partID)
  require(payload !== undefined, "invalid-source")
  return sha(["orchestra-working-memory-custody-v1", row.sessionID, row.id, row.seq, row.type, partID ?? null, payload])
}
type WitnessBody = Omit<SourceWitness, "hash" | "custodyDigest" | "sessionID" | "messageID" | "seq">
function witness(row: Row, body: WitnessBody): SourceWitness {
  const source = { ...body, sessionID: row.sessionID, messageID: row.id, seq: row.seq, custodyDigest: custody(row, body.partID) }
  return { ...source, hash: fingerprintSource(source) }
}
const visibleText = (row: Row) => view(row).text
const hasLegacyAnswer = (row: Row, partID: string) => view(row).answerParts.has(partID)
const meta = (row: Row, body: Partial<WitnessBody> = {}) => witness(row, { kind: "other", status: "closed", text: "", ...body })
const rawUser = (row: Row, owner: Host.OwnerReceipt, alias: string) => {
  require(row.decoded.type === "user" && row.decoded.text.trim() && isDeepStrictEqual(row, owner.row), "invalid-source")
  return witness(row, { kind: owner.kind, status: "closed", alias, text: row.decoded.text })
}
function assertClosed(row: Row) {
  const message = row.decoded
  require(message.type !== "shell" || message.time.completed !== undefined, "invalid-host")
  if (message.type !== "assistant") return
  require(message.time.completed !== undefined, "invalid-host")
  require(new Set(message.content.map((part) => part.id)).size === message.content.length &&
    message.content.every((part) => part.type !== "tool" ||
      part.time.completed !== undefined && (part.state.status === "completed" || part.state.status === "error")), "invalid-host")
}

type Receipts = {
  owners: Map<string, Host.OwnerReceipt>
  legacyOwners: Map<string, Host.LegacyOwnerReceipt>
  tools: Map<string, Host.ToolReceipt>
  closures: Map<string, Host.ClosureReceipt>
  providerTools: Map<string, Host.ProviderToolReceipt>
}
export class NativeWitnessReader {
  readonly receipts: Receipts = { owners: new Map(), legacyOwners: new Map(), tools: new Map(), closures: new Map(), providerTools: new Map() }
  readonly storedProjection = new Set<string>()
  readonly inputs = new Map<string, Readonly<Record<string, unknown>>>()
  readonly high: { u: number; a: number; t: number }
  private readonly counted = new Set<string>()

  constructor(readonly db: Db, readonly capture: Host.Capture, readonly budget: Host.ReadBudget, readonly caps: Caps, high?: AliasHighWater) {
    this.high = { ...(high ?? { u: 0, a: 0, t: 0 }) }
  }
  private next(kind: Ordinal) {
    require(integer(this.high[kind]) && this.high[kind] < Number.MAX_SAFE_INTEGER, "limit-exceeded")
    return kind + ++this.high[kind]
  }
  private add(rows: SourceWitness[], value: SourceWitness) {
    this.counted.add(value.hash)
    require(this.counted.size <= this.caps.sources, "limit-exceeded")
    rows.push(value)
  }
  private closure(row: Row) {
    const r = this
    return Effect.gen(function* () {
      assertClosed(row)
      if (row.seq < 0 || row.decoded.type !== "assistant" && row.decoded.type !== "shell") return
      const receipt = r.receipts.closures.get(row.id) ?? (yield* Host.closureReceipt(r.db, row.sessionID, row.id, r.budget))
      require(isDeepStrictEqual(row, receipt.row), "invalid-source")
      r.receipts.closures.set(row.id, receipt)
    })
  }
  private owner(row: Row) {
    const r = this
    return Effect.gen(function* () {
      if (row.id === r.capture.current.id) return r.capture.current
      const previous = r.receipts.owners.get(row.id)
      if (previous) return previous
      const result = yield* Host.ownerReceipt(r.db, row.sessionID, row.id, r.budget)
      r.receipts.owners.set(row.id, result)
      return result
    })
  }
  private user(row: Row, alias: string) {
    const r = this
    return Effect.gen(function* () {
      if (row.seq < 0) return meta(row, { reservedAlias: alias })
      const actual = yield* r.owner(row).pipe(Effect.catch((error) => error.reason === "invalid-owner"
        ? Effect.succeed(undefined) : Effect.fail(error)))
      if (actual) return rawUser(row, actual, alias)
      const prior = r.receipts.legacyOwners.get(row.id) ?? (yield* Host.opaqueLegacyOwner(r.db, row.sessionID, row.id, r.budget))
      require(isDeepStrictEqual(row, prior.row), "invalid-source")
      r.receipts.legacyOwners.set(row.id, prior)
      return meta(row, { reservedAlias: alias })
    })
  }
  private tool(row: Row, part: Tool) {
    const r = this
    return Effect.gen(function* () {
      const key = canonical([row.id, part.id])
      const previous = r.receipts.tools.get(key)
      const receipt = previous ?? (yield* Host.toolReceipt(r.db, row.sessionID, row.id, part.id, part.name, r.budget))
      require(isDeepStrictEqual(row, receipt.row) && isDeepStrictEqual(part, receipt.call), "invalid-source")
      r.receipts.tools.set(key, receipt)
      return receipt
    })
  }
  private toolSources(row: Row, part: Tool, alias: string, answerAlias?: string) {
    const r = this
    return Effect.gen(function* () {
      require(part.state.status === "completed" || part.state.status === "error", "invalid-host")
      const reserved = () => [meta(row, { messageRole: "assistant", partID: part.id, reservedAlias: alias,
        ...(answerAlias ? { reservedAnswerAlias: answerAlias } : {}) })]
      if (row.seq < 0) return reserved()
      if (part.provider?.executed === true) {
        const key = canonical([row.id, part.id])
        const receipt = r.receipts.providerTools.get(key) ?? (yield* Host.providerToolReceipt(r.db, row.sessionID, row.id, part.id, part.name, r.budget))
        require(isDeepStrictEqual(row, receipt.row) && isDeepStrictEqual(part, receipt.call), "invalid-source")
        r.receipts.providerTools.set(key, receipt)
        return reserved()
      }
      const receipt = yield* r.tool(row, part)
      const state = part.state
      // For native mutation and Task settlements, malformed typed output is a
      // refusal even if the display content would be noncitable.
      const inventory = nativeInventoryWitness(receipt)
      // No fabricated concatenation, media decoding or partial content. The actual
      // raw input must itself be a bounded canonical JSON object and stays behind rawGuard.
      if (state.content.length > 1 || state.content.some((content) => content.type !== "text") ||
        state.status === "completed" && !!state.attachments?.length) {
        require(inventory.mutationPaths === undefined && inventory.delegation === undefined, "invalid-inventory")
        return reserved()
      }
      const input = canonical(state.input)
      const identity = Object.fromEntries(IDENTITY_ARGS.flatMap((key) =>
        utf8(state.input[key]) ? [[key, state.input[key]]] : [])) as SourceWitness["identity"]
      const answerText = receipt.answer?.answers[0]?.[0]
      require(answerText === undefined || answerAlias !== undefined, "invalid-source")
      const tool = witness(row, { kind: "tool", status: state.status, alias, partID: part.id, toolName: part.name,
        ...(state.status === "completed" ? { output: state.content[0]?.type === "text" ? state.content[0].text : "" } :
          { error: state.error.message }),
        ...(identity && Object.keys(identity).length ? { identity } : {}), payloads: [input],
        ...inventory, ...(answerText !== undefined ? { answerText } :
          answerAlias !== undefined ? { reservedAnswerAlias: answerAlias } : {}) })
      r.inputs.set(alias, state.input)
      if (state.status === "completed" && !!state.outputPaths?.length || state.metadata?.lean !== undefined)
        r.storedProjection.add(alias)
      return answerText !== undefined ? [tool, witness(row, { kind: "answer", status: "closed", alias: answerAlias!,
        answerOf: alias, text: answerText, partID: part.id })] : [tool]
    })
  }
  fresh(row: Row) {
    const r = this
    return Effect.gen(function* () {
      yield* r.closure(row)
      const message = row.decoded
      const result: SourceWitness[] = []
      if (message.type === "user") {
        r.add(result, message.text.trim() ? yield* r.user(row, r.next("u")) : meta(row))
      } else if (message.type === "assistant") {
        require(message.content.length <= r.caps.sources, "limit-exceeded")
        const text = visibleText(row)
        r.add(result, text ? witness(row, { kind: "assistant", status: "closed", alias: r.next("a"), text }) :
          meta(row, { messageRole: "assistant" }))
        for (const part of message.content) {
          if (part.type === "text") continue // already bound in the physical row hash
          if (part.type === "tool") {
            const alias = r.next("t")
            const answerAlias = hasLegacyAnswer(row, part.id) ? r.next("u") : undefined
            for (const value of yield* r.toolSources(row, part, alias, answerAlias)) r.add(result, value)
          } else r.add(result, meta(row, { messageRole: "assistant", partID: part.id }))
        }
      } else {
        r.add(result, message.type === "system" || message.type === "synthetic"
          ? witness(row, { kind: message.type, status: "closed", text: "" }) : meta(row))
      }
      return result
    })
  }
  retained(row: Row, refs: readonly SourceRef[]) {
    const r = this
    return Effect.gen(function* () {
      yield* r.closure(row)
      require(refs.every((ref) => ref.messageID === row.id && ref.sessionID === row.sessionID && ref.seq === row.seq), "invalid-source")
      const result: SourceWitness[] = []
      require(row.decoded.type !== "assistant" || row.decoded.content.length <= r.caps.sources, "limit-exceeded")
      const decodedParts = row.decoded.type === "assistant" ? new Map(row.decoded.content.map((part) => [part.id, part])) : undefined
      const processed = new Set<string>()
      const byPart = new Map<string, SourceRef[]>()
      for (const ref of refs) if (ref.partID !== undefined) {
        const group = byPart.get(ref.partID) ?? []
        group.push(ref)
        byPart.set(ref.partID, group)
      }
      for (const ref of refs) {
        require(ref.alias, "invalid-source")
        if (processed.has(ref.alias)) continue
        if (ref.kind === "human" || ref.kind === "delegator") {
          r.add(result, rawUser(row, yield* r.owner(row), ref.alias))
        } else if (ref.kind === "assistant") {
          const text = visibleText(row)
          require(row.decoded.type === "assistant" && ref.partID === undefined && text, "invalid-source")
          r.add(result, witness(row, { kind: "assistant", status: "closed", alias: ref.alias, text }))
        } else if (ref.kind === "tool" || ref.kind === "answer") {
          require(row.decoded.type === "assistant" && ref.partID, "invalid-source")
          const part = decodedParts?.get(ref.partID)
          const pair = byPart.get(ref.partID) ?? []
          const tool = pair.find((entry) => entry.kind === "tool")
          const answer = pair.find((entry) => entry.kind === "answer")
          require(part?.type === "tool" && tool?.alias && pair.length === (answer ? 2 : 1), "invalid-source")
          const legacyAnswer = hasLegacyAnswer(row, part.id)
          const answerAlias = answer?.alias ?? tool.reservedAnswerAlias
          require(legacyAnswer === (answerAlias !== undefined), "invalid-source")
          for (const source of yield* r.toolSources(row, part, tool.alias, answerAlias)) {
            require(source.alias, "invalid-source")
            processed.add(source.alias)
            r.add(result, source)
          }
        } else require(false, "invalid-source")
        processed.add(ref.alias)
      }
      const found = new Map(result.map((source) => [source.alias, source]))
      return refs.map((ref) => {
        const source = found.get(ref.alias)
        require(source && canonicalEqual(sourceRef(source), ref), "invalid-source")
        return source
      })
    })
  }
  /** Suffix is not producer evidence; count legacy uN only, never copy its raw. */
  outsideOwner(rows: readonly Row[]) {
    const current = this.capture.current
    let owner: SourceWitness | undefined
    for (const row of rows) {
      require(row.decoded.type !== "assistant" || row.decoded.content.length <= this.caps.sources, "limit-exceeded")
      for (const source of view(row).aliases) {
        if (!source.alias.startsWith("u")) continue
        const alias = this.next("u")
        if (row.id === current.id && source.partID === undefined) owner = rawUser(row, current, alias)
      }
    }
    require(owner && rows.at(-1)?.id === current.id, "invalid-host")
    return owner
  }
}
