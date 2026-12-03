export * as ReadInspection from "./read-inspection"

type Range = { readonly start: number; readonly end: number }
type Coverage = { readonly unit: string; readonly ranges: readonly Range[]; readonly complete: boolean }
type Revision = { readonly kind: "sha256"; readonly digest: string } | { readonly kind: "unverified" }

export interface Receipt {
  readonly source: { readonly canonical: string; readonly resource: string; readonly kind: string }
  readonly revision: Revision
  readonly representation: string
  readonly requested: string
  readonly scope?: Range & { readonly unit: "utf16" }
  readonly acquired: Coverage
  readonly delivered: Coverage & { readonly verified: boolean }
  readonly fragment: Range
  readonly more: boolean
  readonly next?: string
  readonly replay?: string
  readonly baseline?: { readonly id: string; readonly scope: string }
  readonly changes?: {
    readonly baseline: string
    readonly before: string
    readonly after: string
    readonly scope: string
    readonly unchanged: boolean
    readonly missing: boolean
    readonly beforeLength: number
    readonly afterLength: number
  }
  readonly anchors: readonly { readonly kind: string; readonly label: string; readonly start: number; readonly end: number }[]
  readonly omittedAnchors: number
  readonly extraction?: string
  readonly rendering?: Range & { readonly unit: "utf16"; readonly total: number }
  readonly visibleRendering?: readonly Range[]
  readonly git?: { readonly revision: string; readonly object: string; readonly kind: string; readonly path: string }
}

export type State =
  | { readonly kind: "loading" | "failed" | "expired" | "baselineExpired" | "conflict" | "unavailable" }
  | { readonly kind: "receipt"; readonly receipt: Receipt }

/** Inspect only settled metadata. Cached receipts never establish current model-context presence. */
export function inspect(value: unknown, status?: string, error?: string): State {
  if (status === "pending" || status === "running") return { kind: "loading" }
  if (status === "error" || error) {
    if (error && /\b(?:read baseline: expired|baseline expired)\b/i.test(error)) return { kind: "baselineExpired" }
    if (error && /\breference expired\b/i.test(error)) return { kind: "expired" }
    if (error && /source (?:changed since|identity or kind changed)|revision can no longer be verified/i.test(error))
      return { kind: "conflict" }
    return { kind: "failed" }
  }
  if (!record(value) || !record(value.source) || !text(value.source.canonical) || !text(value.source.resource) ||
    !text(value.source.kind) || !revision(value.revision) || !text(value.representation) ||
    !record(value.requested) || !integer(value.requested.offset) || value.requested.offset < 1 ||
    (value.requested.limit !== undefined && (!integer(value.requested.limit) || value.requested.limit < 1)) ||
    !coverage(value.acquired) || !coverage(value.delivered) || typeof value.delivered.verified !== "boolean" ||
    !range(value.fragment) || value.fragment.unit !== "utf16" || typeof value.more !== "boolean" ||
    (value.scope !== undefined && (!range(value.scope) || value.scope.unit !== "utf16")) ||
    (value.rendering !== undefined && !rendering(value.rendering)) ||
    (value.visibleRendering !== undefined && (!range(value.rendering) || !Array.isArray(value.visibleRendering) ||
      value.visibleRendering.length > 4_096 || !value.visibleRendering.every((item) => range(item) &&
        item.start >= (value.rendering as Range).start && item.end <= (value.rendering as Range).end))))
    return { kind: "unavailable" }

  const base = record(value.baseline) && token(value.baseline.id, "readbase_")
    ? { id: value.baseline.id, scope: preview(value.baseline.scope) } : undefined
  const changed = value.changes
  const changes = record(changed) && token(changed.baseline, "readbase_") &&
    revision(changed.before) && changed.before.kind === "sha256" &&
    revision(changed.after) && changed.after.kind === "sha256" &&
    typeof changed.unchanged === "boolean" && typeof changed.missing === "boolean" &&
    integer(changed.beforeLength) && integer(changed.afterLength)
    ? {
        baseline: changed.baseline, before: changed.before.digest, after: changed.after.digest,
        scope: preview(changed.scope), unchanged: changed.unchanged, missing: changed.missing,
        beforeLength: changed.beforeLength, afterLength: changed.afterLength,
      } : undefined
  const anchors = Array.isArray(value.anchors)
    ? value.anchors.slice(0, 64).filter((anchor): anchor is { kind: string; label: string; start: number; end: number } =>
        range(anchor) && text(anchor.kind) && text(anchor.label))
    : []
  const omittedAnchors = Array.isArray(value.anchors) ? Math.max(0, value.anchors.length - 64) : 0
  const git = record(value.git) && text(value.git.revision) && text(value.git.object) &&
    text(value.git.kind) && typeof value.git.path === "string"
    ? { revision: value.git.revision, object: value.git.object, kind: value.git.kind, path: value.git.path } : undefined
  return {
    kind: "receipt",
    receipt: {
      source: { canonical: value.source.canonical, resource: value.source.resource, kind: value.source.kind },
      revision: value.revision, representation: value.representation,
      requested: preview(value.requested), scope: value.scope === undefined ? undefined : {
        unit: "utf16", start: value.scope.start, end: value.scope.end,
      },
      acquired: value.acquired,
      delivered: { ...value.delivered, verified: value.delivered.verified },
      fragment: value.fragment, more: value.more,
      next: record(value.next) && token(value.next.ref, "readref_") ? value.next.ref : undefined,
      replay: record(value.replay) && token(value.replay.ref, "readref_") ? value.replay.ref : undefined,
      baseline: base, changes, anchors, omittedAnchors,
      extraction: typeof value.extraction === "string" ? value.extraction : undefined,
      rendering: value.rendering === undefined ? undefined : {
        unit: "utf16", start: value.rendering.start, end: value.rendering.end, total: value.rendering.total,
      },
      visibleRendering: value.visibleRendering as readonly Range[] | undefined,
      git,
    },
  }
}

/** Preserve disjoint ranges; an omitted middle must never become a continuous range in the card. */
export function ranges(value: readonly Range[]) {
  return value.map((item) => "[" + item.start + ", " + item.end + ")").join(", ")
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}

function text(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 16_384
}

function range(value: unknown): value is Range & Record<string, unknown> {
  return record(value) && integer(value.start) && integer(value.end) && value.start <= value.end
}

function rendering(value: unknown): value is Range & { readonly unit: "utf16"; readonly total: number } {
  return range(value) && value.unit === "utf16" && integer(value.total) && value.total >= value.end
}

function coverage(value: unknown): value is Coverage & Record<string, unknown> {
  return record(value) && text(value.unit) && Array.isArray(value.ranges) &&
    value.ranges.length <= 4_096 && value.ranges.every(range) && typeof value.complete === "boolean"
}

function revision(value: unknown): value is Revision {
  return record(value) && (value.kind === "unverified" ||
    (value.kind === "sha256" && typeof value.digest === "string" && /^[a-f0-9]{64}$/.test(value.digest)))
}

function token(value: unknown, prefix: string): value is string {
  return typeof value === "string" && value.startsWith(prefix) && /^[a-f0-9]{32}$/.test(value.slice(prefix.length))
}

/** The card renders metadata as text, with bounded depth even for malformed cyclic host data. */
function preview(value: unknown, depth = 0): string {
  if (value === null || value === undefined) return "null"
  if (typeof value === "string") return JSON.stringify(value.length > 4_096 ? value.slice(0, 4_096) + "…" : value)
  if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return String(value)
  if (depth >= 6) return "…"
  if (Array.isArray(value))
    return "[" + value.slice(0, 32).map((item) => preview(item, depth + 1)).join(", ") + (value.length > 32 ? ", …" : "") + "]"
  if (record(value)) {
    const entries = Object.entries(value)
    return "{" + entries.slice(0, 32).map(([key, item]) => JSON.stringify(key) + ": " + preview(item, depth + 1)).join(", ") +
      (entries.length > 32 ? ", …" : "") + "}"
  }
  return "null"
}
