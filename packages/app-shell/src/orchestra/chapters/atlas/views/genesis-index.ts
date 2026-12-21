import { Schema } from "effect"
import type { AtlasOutput } from "../atlas-types"

type GenesisKnowledge = Extract<AtlasOutput<"genesisKnowledge">, { kind: "knowledge" }>
type GenesisDocument = GenesisKnowledge["documents"][number]

const excerpt = Schema.Struct({
  start_line: Schema.Int.check(Schema.isGreaterThan(0)),
  end_line: Schema.Int.check(Schema.isGreaterThan(0)),
  quote: Schema.String,
})
const record = Schema.Struct({
  path: Schema.String,
  git_blob_sha: Schema.String,
  evidence: Schema.Array(excerpt),
  behavior: Schema.Array(Schema.String),
  contracts: Schema.Array(Schema.String),
  failures_or_limits: Schema.Array(Schema.String),
})
const candidates = Schema.Array(Schema.Struct({ candidate: Schema.Unknown }))
const records = Schema.decodeUnknownOption(Schema.Array(Schema.Unknown))
const decodeRecord = Schema.decodeUnknownOption(record)
const packet = Schema.decodeUnknownOption(
  Schema.Union([Schema.Struct({ records: candidates }), Schema.Struct({ patched_records: candidates })]),
)
const decodeJSON = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)

const observationKinds = ["behavior", "contracts", "failures_or_limits"] as const
type Observation = { id: string; kind: (typeof observationKinds)[number]; text: string }

function indexDocument(document: GenesisDocument) {
  const parsed = decodeJSON(document.text)
  const raw = parsed._tag === "Some" ? parsed.value : undefined
  const array = records(raw)
  const patch = array._tag === "None" ? packet(raw) : undefined
  const values =
    array._tag === "Some"
      ? array.value
      : patch?._tag === "Some"
        ? ("records" in patch.value ? patch.value.records : patch.value.patched_records).map((item) => item.candidate)
        : []
  const sources = values.flatMap((value, index) => {
    const result = decodeRecord(value)
    if (result._tag === "None") return []
    const source = result.value
    const observations = observationKinds.flatMap((kind) =>
      source[kind].flatMap((text, position): Observation[] =>
        text.trim() ? [{ id: `${kind}.${position + 1}`, kind, text }] : [],
      ),
    )
    return [
      {
        path: source.path,
        git_blob_sha: source.git_blob_sha,
        evidence: source.evidence.filter((item) => item.end_line >= item.start_line),
        id: String(index + 1),
        observations,
      },
    ]
  })
  const blocks =
    parsed._tag === "None"
      ? [...document.text.matchAll(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$|^#{2,6}[ \t]+(.+?)[ \t]*$/gm)]
      : []
  const sections = blocks.filter((block) => block[2] !== undefined)
  let search: string | undefined
  return {
    document,
    sources,
    sections: sections.map((section, index) => ({
      id: String(index + 1),
      title: section[2],
      text: document.text.slice(section.index + section[0].length, sections[index + 1]?.index).trim(),
    })),
    get search() {
      return (search ??= [
        document.title,
        document.key,
        document.scope,
        document.text,
        ...document.inputs.map((input) => input.key),
        ...sources.flatMap((source) => [source.path, ...source.observations.map((observation) => observation.text)]),
      ]
        .join("\n")
        .toLowerCase())
    },
  }
}

export function indexGenesis(documents: GenesisKnowledge["documents"]) {
  const indexed = documents.map(indexDocument)
  const documentsByScope = new Map<string, typeof indexed>()
  for (const item of indexed) {
    const scope = documentsByScope.get(item.document.scope)
    if (scope) scope.push(item)
    else documentsByScope.set(item.document.scope, [item])
  }
  return {
    documentsByScope,
    indexed,
    observations: indexed.reduce(
      (count, document) => count + document.sources.reduce((sum, source) => sum + source.observations.length, 0),
      0,
    ),
  }
}

export type IndexedGenesis = ReturnType<typeof indexGenesis>
export type IndexedGenesisDocument = IndexedGenesis["indexed"][number]
