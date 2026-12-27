import { bytes, Rejected, require, sha } from "./protocol"
import type { Context } from "./witness"
import type { SourceWitness } from "./types"

const line = (value: string) => value.replace(/\s+/gu, " ").trim()
function objectDigest(text: string) {
  if (!/^\s*[\[{]/u.test(text)) return undefined
  let value: unknown
  try { value = JSON.parse(text) } catch { return undefined }
  if (value === null || typeof value !== "object") return undefined
  // An actual structured payload beyond the canonical depth/number contract is not silently dropped.
  try { return sha(value) } catch { throw new Rejected("limit-exceeded") }
}
/** Balanced embedded JSON spans; bounded by the field-size cap. */
function spans(text: string): string[] {
  const result: string[] = []
  const openings: number[] = []
  let quoted = false, escaped = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (escaped) escaped = false
      else if (char === "\\") escaped = true
      else if (char === '"') quoted = false
      continue
    }
    if (char === '"' && openings.length) quoted = true
    else if (char === "{" || char === "[") openings.push(i)
    else if ((char === "}" || char === "]") && openings.length) {
      const start = openings.pop()!
      require(result.length < 256, "limit-exceeded")
      result.push(text.slice(start, i + 1))
    }
  }
  return result
}
/** Bounded literal guard, not semantic classification. Explicit host-known payloads are forbidden
 * even for exact fields. Generic long source blobs remain forbidden except an exact owner sentence. */
export function rawGuard(context: Context, sources: readonly SourceWitness[] = context.host.sources) {
  // Deliberately narrow scalar-collision policy: <=4 normalized UTF-8 bytes only match the
  // complete field. Longer declared raw bodies match complete substrings, in every field.
  // Object/media identity checks are independent of this scalar exception.
  const explicitTiny = new Set<string>(), explicitBodies = new Set<string>()
  const ownerBlobs = new Set<string>(), toolBlobs = new Set<string>(), media = new Set<string>(), objects = new Set<string>()
  function collect(raw: string, kind: "explicit" | "owner" | "tool") {
    const normalized = line(raw)
    if (normalized && bytes(normalized) <= 8192) {
      if (kind === "explicit") (bytes(normalized) <= 4 ? explicitTiny : explicitBodies).add(normalized)
      else if (bytes(raw) >= 512) (kind === "owner" ? ownerBlobs : toolBlobs).add(normalized)
    }
    if (/^data:(?:image\/|application\/pdf)[^,]*,/u.test(raw)) {
      const body = raw.slice(raw.indexOf(",") + 1).replace(/\s/gu, "")
      if (body && body.length <= 8192) media.add(body)
    }
    const digest = objectDigest(raw)
    if (digest) objects.add(digest)
  }
  for (const source of sources) {
    for (const payload of source.payloads ?? []) collect(payload, "explicit")
    if (source.kind === "tool") {
      if (source.identity && Object.keys(source.identity).length) objects.add(sha(source.identity))
      objects.add(sha(source.status === "completed" ? { output: source.output } : { error: source.error }))
      collect(source.output ?? source.error ?? "", "tool")
    } else if (["human", "answer", "delegator"].includes(source.kind)) collect(source.text ?? "", "owner")
  }
  return (value: string, ownerQuote = false) => {
    const normalized = line(value)
    const compact = value.replace(/\s/gu, "")
    require(!explicitTiny.has(normalized) && ![...explicitBodies].some((blob) => normalized.includes(blob)) &&
      ![...toolBlobs].some((blob) => normalized.includes(blob)) &&
      (ownerQuote || ![...ownerBlobs].some((blob) => normalized.includes(blob))) && ![...media].some((body) => compact.includes(body)), "raw-payload")
    if (objects.size && /[\[{]/u.test(value)) for (const candidate of spans(value)) {
      const digest = objectDigest(candidate)
      require(!digest || !objects.has(digest), "raw-payload")
    }
  }
}
