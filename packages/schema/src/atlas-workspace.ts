import { Schema } from "effect"
import { NonNegativeInt, optional } from "./schema"

const Text = Schema.String.check(Schema.isMaxLength(4096))
export const AtlasWorkspaceKind = Schema.Literals(["investigation", "flow", "screen-map", "proposal"])
export const AtlasWorkspaceSource = Schema.Struct({
  id: Text,
  label: optional(Text),
  kind: optional(Text),
  path: optional(Text),
  revision: optional(Text),
  manifestId: optional(Text),
})
export const AtlasWorkspaceProvenance = Schema.Struct({
  producer: Text,
  author: optional(Text),
  executionId: Text,
})
export const AtlasWorkspaceContent = Schema.Struct({
  kind: AtlasWorkspaceKind,
  payload: Schema.Json,
  sourceRefs: Schema.Array(AtlasWorkspaceSource),
  manifestRefs: Schema.Array(Text),
  normalizedOperation: optional(Schema.Json),
  provenance: AtlasWorkspaceProvenance,
})
export const AtlasWorkspaceArtifact = Schema.Struct({
  ...AtlasWorkspaceContent.fields,
  schemaVersion: Schema.Literal(1),
  projectId: Schema.String,
  accessContextId: Schema.String,
  artifactId: Schema.String,
}).annotate({ identifier: "Atlas.WorkspaceArtifact" })
export interface AtlasWorkspaceArtifact extends Schema.Schema.Type<typeof AtlasWorkspaceArtifact> {}

export const AtlasWorkspaceEntry = Schema.Struct({
  artifactId: Schema.String,
  kind: AtlasWorkspaceKind,
  title: Text,
  updatedAt: Schema.String,
})
export const AtlasWorkspaceIndex = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  projectId: Schema.String,
  revision: NonNegativeInt,
  entries: Schema.Array(AtlasWorkspaceEntry),
}).annotate({ identifier: "Atlas.WorkspaceIndex" })
export interface AtlasWorkspaceIndex extends Schema.Schema.Type<typeof AtlasWorkspaceIndex> {}

export const AtlasWorkspaceSave = Schema.Struct({
  ...AtlasWorkspaceContent.fields,
  title: Text,
  expectedRevision: NonNegativeInt,
}).annotate({ identifier: "Atlas.WorkspaceSave" })
export interface AtlasWorkspaceSave extends Schema.Schema.Type<typeof AtlasWorkspaceSave> {}
export const AtlasWorkspaceLabel = Schema.Struct({ title: Text, expectedRevision: NonNegativeInt })
export interface AtlasWorkspaceLabel extends Schema.Schema.Type<typeof AtlasWorkspaceLabel> {}

const Unsupported = Schema.Struct({ state: Schema.Literal("unsupported"), schemaVersion: Schema.Finite })
export const AtlasWorkspaceListResult = Schema.Union([
  Schema.Struct({ state: Schema.Literal("ok"), revision: NonNegativeInt, entries: Schema.Array(AtlasWorkspaceEntry) }),
  Unsupported,
]).annotate({ identifier: "Atlas.WorkspaceListResult" })
export type AtlasWorkspaceListResult = typeof AtlasWorkspaceListResult.Type
export const AtlasWorkspaceReadResult = Schema.Union([
  Schema.Struct({ state: Schema.Literal("ok"), artifact: AtlasWorkspaceArtifact }),
  Schema.Struct({ state: Schema.Literal("missing"), artifactId: Schema.String }),
  Unsupported,
]).annotate({ identifier: "Atlas.WorkspaceReadResult" })
export type AtlasWorkspaceReadResult = typeof AtlasWorkspaceReadResult.Type
export const AtlasWorkspaceWriteResult = Schema.Union([
  Schema.Struct({ state: Schema.Literal("ok"), artifactId: Schema.String, revision: NonNegativeInt, reconciled: Schema.Boolean }),
  Schema.Struct({ state: Schema.Literal("conflict"), currentRevision: NonNegativeInt, reason: Text }),
  Schema.Struct({ state: Schema.Literal("missing"), artifactId: Schema.String }),
  Unsupported,
]).annotate({ identifier: "Atlas.WorkspaceWriteResult" })
export type AtlasWorkspaceWriteResult = typeof AtlasWorkspaceWriteResult.Type
