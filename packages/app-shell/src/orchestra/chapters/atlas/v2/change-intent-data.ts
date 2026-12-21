import { Option, Schema } from "effect"
import type { AtlasImpactInclusion, AtlasImpactReport } from "@orchestra/schema/atlas-impact"

export const CHANGE_INTENT_PATH = "docs/specs/atlas-2/execution/change-intent.json"
const Reference = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  path: Schema.String,
  revision: Schema.NullOr(Schema.String),
})
const Declaration = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  kind: Schema.Literal("campaign-intent"),
  campaignId: Schema.String,
  title: Schema.String,
  authority: Schema.Literal("declared-campaign-intent"),
  contractRevision: Schema.String,
  contractCommit: Schema.String,
  purpose: Schema.String,
  references: Schema.Array(Reference),
  workPackages: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      intent: Schema.String,
      scopePrefixes: Schema.Array(Schema.String),
      references: Schema.Array(Reference),
    }),
  ),
})
export type ChangeIntentDeclaration = Schema.Schema.Type<typeof Declaration>
export type ChangeIntentObject = {
  readonly id: string
  readonly kind: AtlasImpactInclusion["subjectKind"]
  readonly path: string
  readonly inclusionIds: readonly string[]
}
export type ChangeIntentAssociation = {
  readonly schemaVersion: 1
  readonly kind: "declared-change-association"
  readonly resultId: string
  readonly source: {
    readonly kind: "working-tree"
    readonly path: string
    readonly textDigest: string
    readonly digestAlgorithm: "sha256-utf8-text-v1"
    readonly content: string
  }
  readonly declaration: ChangeIntentDeclaration
  readonly workPackages: readonly { readonly id: string; readonly objects: readonly ChangeIntentObject[] }[]
}

/** A declaration remains its own captured working-tree source; it never acquires either compared revision. */
export async function associateChangeIntent(
  content: string,
  report: Pick<AtlasImpactReport, "resultId" | "inclusions">,
): Promise<ChangeIntentAssociation | undefined> {
  const declaration = readChangeIntent(content)
  if (!declaration) return
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content))
  return {
    schemaVersion: 1,
    kind: "declared-change-association",
    resultId: report.resultId,
    source: {
      kind: "working-tree",
      path: CHANGE_INTENT_PATH,
      textDigest: [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join(""),
      digestAlgorithm: "sha256-utf8-text-v1",
      content,
    },
    declaration,
    workPackages: declaration.workPackages.map((wp) => ({
      id: wp.id,
      objects: intentObjects(wp.scopePrefixes, report.inclusions),
    })),
  }
}

export function readChangeIntent(content: string): ChangeIntentDeclaration | undefined {
  const value = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.fromJsonString(Declaration))(content))
  if (
    !value ||
    !value.campaignId ||
    !value.title ||
    !value.purpose ||
    !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value.contractCommit)
  )
    return
  if (!value.workPackages.length || new Set(value.workPackages.map((wp) => wp.id)).size !== value.workPackages.length)
    return
  if (
    value.workPackages.some(
      (wp) => !wp.id || !wp.intent || !wp.scopePrefixes.length || wp.scopePrefixes.some((path) => !safePath(path)),
    )
  )
    return
  const references = [...value.references, ...value.workPackages.flatMap((wp) => wp.references)]
  if (
    !references.length ||
    references.some(
      (ref) =>
        !ref.id ||
        !ref.label ||
        !safePath(ref.path) ||
        (ref.revision !== null && !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(ref.revision)),
    )
  )
    return
  return value
}

/** Matches declared scopes against included native objects; this is correspondence, never evidence of intent. */
export function intentObjects(
  prefixes: readonly string[],
  inclusions: AtlasImpactReport["inclusions"],
): readonly ChangeIntentObject[] {
  const objects = new Map<string, ChangeIntentObject & { inclusionIds: string[] }>()
  const evidence = new Map(inclusions.map((inclusion) => [inclusion.id, inclusion]))
  for (const inclusion of inclusions) {
    const path = intentPath(inclusion, evidence)
    if (!path || !prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) continue
    const key = `${inclusion.subjectKind}:${inclusion.subjectRef}`
    const object: ChangeIntentObject & { inclusionIds: string[] } = objects.get(key) ?? {
      id: inclusion.subjectRef,
      kind: inclusion.subjectKind,
      path,
      inclusionIds: [],
    }
    object.inclusionIds.push(inclusion.id)
    objects.set(key, object)
  }
  return [...objects.values()].sort((a, b) => a.path.localeCompare(b.path) || a.id.localeCompare(b.id))
}

/** Historical identities correspond through their recorded evidence chain, never by treating an ID as a file. */
function intentPath(
  inclusion: AtlasImpactInclusion,
  evidence: ReadonlyMap<string, AtlasImpactInclusion>,
): string | undefined {
  const seen = new Set<string>()
  let current = inclusion
  while (!seen.has(current.id)) {
    seen.add(current.id)
    if (current.subjectKind === "code") return current.subjectRef
    if (current.subjectKind === "fact") return current.witness.kind === "fact" ? current.witness.anchor : undefined
    if (current.witness.kind !== "orientation" && current.witness.kind !== "delivery") return
    const via = evidence.get(current.witness.viaInclusionId)
    if (!via || via.revisionSide !== inclusion.revisionSide) return
    current = via
  }
}

function safePath(path: string): boolean {
  return (
    path.length > 0 &&
    !path.includes("\0") &&
    !path.includes("\\") &&
    path.split("/").every((part) => part !== "" && part !== "." && part !== "..")
  )
}
