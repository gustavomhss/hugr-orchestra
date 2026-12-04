import { Schema } from "effect"
import { NonNegativeInt } from "./schema"

const ID = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4096))

// The registry source is a separately captured working-tree text. Its fingerprint
// never claims that the catalogue's Git-index read consumed those working-tree bytes.
export const AtlasScreenMapDocument = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  extractor: Schema.Literal("orchestra-chapter-pages-v1"),
  source: Schema.Struct({
    kind: Schema.Literal("working-tree"),
    path: ID,
    textDigest: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
    content: Schema.String.check(Schema.isMaxLength(1_000_000)),
  }),
  catalogManifestId: ID,
  screens: Schema.Array(
    Schema.Struct({
      id: ID,
      key: ID,
      importPath: ID,
      line: NonNegativeInt,
      componentId: Schema.NullOr(ID),
    }),
  ),
  components: Schema.Array(Schema.Struct({ id: ID, path: ID })),
  coverage: Schema.Struct({
    entries: NonNegativeInt,
    recognized: NonNegativeInt,
    resolved: NonNegativeInt,
    classification: Schema.Literals(["complete", "partial", "unknown"]),
  }),
  gaps: Schema.Array(
    Schema.Struct({
      reason: Schema.Literals([
        "registry-missing",
        "registry-ambiguous",
        "registry-unclosed",
        "lazy-binding",
        "unsupported-entry",
        "duplicate-screen",
        "unresolved-import",
        "ambiguous-import",
      ]),
      line: NonNegativeInt,
      key: Schema.NullOr(Schema.String),
    }),
  ),
}).annotate({ identifier: "Atlas.ScreenMapDocument" })
export type AtlasScreenMapDocument = typeof AtlasScreenMapDocument.Type
