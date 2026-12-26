export * as ReadTool from "./read"

import { ToolFailure } from "@orchestra/llm"
import path from "node:path"
import { Effect, Layer, Schema } from "effect"
import { makeLocationNode } from "../effect/app-node"
import { FileSystem } from "../filesystem"
import { Image } from "../image"
import { Location } from "../location"
import { LocationMutation } from "../location-mutation"
import { PermissionV2 } from "../permission"
import { SessionSchema } from "../session/schema"
import { SessionStore } from "../session/store"
import { ToolOutputStore } from "../tool-output-store"
import { AbsolutePath } from "../schema"
import { FileReads } from "./file-reads"
import { FrontierRead } from "./frontier-read"
import { ToolPermissionFailure } from "./permission-failure"
import { ReadEvidence } from "./read-evidence"
import { ReadBaselines } from "./read-baselines"
import { ReadChanges } from "./read-changes"
import { ReadSelect } from "./read-select"
import { ReadFormatSelect } from "./read-format-select"
import { ReadFormats } from "./read-formats"
import { ReadFormatOutput } from "./read-format-output"
import { ReadStructure } from "./read-structure"
import { ReadSymbols } from "./read-symbols"
import { ReadReferences } from "./read-references"
import { ReadToolFileSystem } from "./read-filesystem"
import { ToolRegistry } from "./registry"
import { Tool } from "./tool"
import { Tools } from "./tools"

export const name = "read"
const SUPPORTED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"])
const Input = Schema.Struct({
  path: Schema.String.pipe(Schema.optional),
  offset: ReadToolFileSystem.PageInput.fields.offset.annotate({
    description: "The 1-based directory entry or text line offset; use only with path",
  }),
  limit: ReadToolFileSystem.PageInput.fields.limit.annotate({
    description: "Maximum text lines, directory entries or outline entries; use only with path",
  }),
  select: ReadSelect.Input.pipe(Schema.optional).annotate({
    description: "One structural target, outline, since baseline, rows, cells, pages, log tail or Git commit/path. Requires path; no offset.",
  }),
  ref: Schema.String.pipe(Schema.optional).annotate({
    description: "Copy a supplied read reference. Use ref alone; it fixes source, revision, position and maximum budget.",
  }),
})
const ReplayPage = Schema.Struct({
  type: Schema.Literal("retained-page"),
  content: Schema.String,
  encoding: Schema.Literal("json-fragment"),
  representation: Schema.String,
  position: Schema.Number,
  end: Schema.Number,
  total: Schema.Number,
})
const Output = Schema.Union([FileSystem.Content, ReadToolFileSystem.TextPage, ReadToolFileSystem.ListPage, ReplayPage, ReadStructure.Page, ReadChanges.Page, ReadFormatOutput.Page])
const Navigation = Schema.Struct({
  ref: Schema.String.pipe(Schema.optional),
  path: Schema.String.pipe(Schema.optional),
  offset: Schema.Number.pipe(Schema.optional),
})
const Presentation = Schema.Struct({
  body: Output,
  next: Navigation.pipe(Schema.optional),
  notice: Schema.String.pipe(Schema.optional),
  sourceName: Schema.String.pipe(Schema.optional),
  baseline: ReadBaselines.Receipt.pipe(Schema.optional),
})
type Presentation = typeof Presentation.Type

const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const reader = yield* ReadToolFileSystem.Service
    const location = yield* Location.Service
    const mutation = yield* LocationMutation.Service
    const image = yield* Image.Service
    const permission = yield* PermissionV2.Service
    const reads = yield* FileReads.Service
    const references = yield* ReadReferences.Service
    const sessions = yield* SessionStore.Service
    const outputs = yield* ToolOutputStore.Service
    const symbols = yield* ReadSymbols.Service
    const formats = yield* ReadFormats.Service

    yield* tools.register({
      [name]: FrontierRead.nativeRead(Tool.make({
        description: [
          "Read files, selections, or one directory.",
          "",
          "- Path-only reads of substantial, well-structured source may return a symbol outline instead of bodies. Use offset:1 to force literal lines; explicit pagination never auto-collapses.",
          "- Use path with optional offset/limit. Offset is a 1-based text line/directory entry; limit caps rendered lines/entries, never pages/cells.",
          "- Select one {symbol:\"name\"}, {heading:\"Title\"}, {pointer:\"/key/0\"}, or {outline:true}. Headings match exactly; JSON Pointer escapes ~0/~1, empty selects root.",
          "- Formats: {rows:{from:1,to:100}} excludes the CSV header; {cells:{sheet:\"Sheet1\",range:\"A1:C10\"}}; {pages:{from:1,to:2}}; {log:{tail:100}}; {git:{revision:\"commit\",path:\"file\"}} with repository-root path. XLSX/PDF start with useful content; outline discovers ranges. Formulas/cache stay separate; PDF extraction does not imply OCR.",
          "- Compare {since:\"readbase_…\"} with the same path; copy the baseline ID. Its retained scope applies; line scopes are positional. Missing/expired baselines require rereading.",
          "- Copy supplied ref alone to continue/recover. Permissions are rechecked; source continuations reject edits, retained recovery preserves old bytes. Pass refs explicitly in same-workspace parent/child Task handoffs; recipient permissions still apply. Receipts do not prove later context presence.",
          "- Select cannot combine with offset. Structural/format sources are bounded to 4 MiB. Ordinary reads never start language servers.",
          "- Relative paths use the working directory; external paths ask. Directories list one level. JPEG/PNG/GIF/WebP attachments support 20 MB. Unsupported encodings/formats fail explicitly."
        ].join("\n"),
        input: Input,
        inputParseOptions: { onExcessProperty: "error" },
        output: Presentation,
        structured: Output,
        toStructuredOutput: ({ output }) => Schema.decodeUnknownSync(Output)(output.body),
        toModelOutput: ({ output }) => project(output).parts,
        execute: (input, context) =>
          Effect.gen(function* () {
            if ((input.path === undefined) === (input.ref === undefined) ||
              (input.ref !== undefined && (input.offset !== undefined || input.limit !== undefined || input.select !== undefined)) ||
              (input.select !== undefined && input.offset !== undefined))
              return yield* Effect.fail(new ToolFailure({
                message: 'Use path with optional offset/limit or one select, or copy a supplied ref alone. Do not combine select with offset.',
              }))
            const owner = { sessionID: context.sessionID, callID: context.toolCallID }
            const validateOwner = (sessionID: string) => Effect.gen(function* () {
              const recipient = yield* sessions.get(context.sessionID)
              const contentOwner = yield* sessions.get(SessionSchema.ID.make(sessionID))
              return !!recipient && !!contentOwner && !recipient.time.archived && !contentOwner.time.archived &&
                SessionStore.matchesLocation(recipient, location) && SessionStore.matchesLocation(contentOwner, location)
            })
            const prepared = input.ref === undefined ? undefined
              : yield* references.resolve(input.ref, context.sessionID, validateOwner)
            const operation = prepared?.operation
            if (operation?.kind === "baseline")
              return yield* new ReadReferences.ReferenceError({ reason: "invalid-operation" })
            const baseline = input.select && "since" in input.select
              ? yield* ReadBaselines.resolve(references, input.select.since, context.sessionID, validateOwner) : undefined
            const requestedPath = operation?.source.resource ?? input.path!
            const source = {
              type: "tool" as const,
              messageID: context.assistantMessageID,
              callID: context.toolCallID,
            }
            const target = yield* mutation.resolve({ path: requestedPath, kind: "directory" })
            if (operation && (target.canonical !== operation.source.canonical || target.resource !== operation.source.resource))
              return yield* new ReadEvidence.RevisionError({ resource: operation.source.resource, reason: "source" })
            if (baseline && (target.canonical !== baseline.operation.source.canonical ||
              target.resource !== baseline.operation.source.resource))
              return yield* new ReadBaselines.BaselineError({ reason: "belongs to another source" })
            const revalidate = (requested: string, approved: LocationMutation.Target) => Effect.gen(function* () {
              const changed = new ReadEvidence.RevisionError({ resource: approved.resource, reason: "source" })
              const resolved = yield* mutation.resolve({ path: requested, kind: "directory" }).pipe(
                Effect.catchTag("LocationMutation.PathError", () => Effect.fail(changed)),
              )
              if (resolved.canonical !== approved.canonical || resolved.resource !== approved.resource ||
                resolved.externalDirectory?.directory !== approved.externalDirectory?.directory ||
                (!approved.identity ? resolved.identity !== approved.identity
                  : !resolved.identity || !LocationMutation.sameIdentity(approved.identity, resolved.identity)))
                return yield* changed
            })
            if (target.externalDirectory) {
              // A retained rendering keeps the external permission boundary of the acquired source.
              const directory = operation?.kind === "retained"
                ? operation.source.kind === "directory" ? operation.source.canonical : path.dirname(operation.source.canonical)
                : target.externalDirectory.directory
              const resource = path.join(directory, "*").replaceAll("\\", "/")
              yield* permission.assert({
                action: target.externalDirectory.action,
                resources: [resource],
                save: [resource],
                sessionID: context.sessionID,
                agent: context.agent,
                source,
              })
            }
            // Replays authorize the original resource before touching retained bytes.
            yield* permission.assert({
              action: name,
              resources: [target.resource],
              save: ["*"],
              sessionID: context.sessionID,
              agent: context.agent,
              source,
            })
            const requestedSelect = operation?.requested.select ?? input.select
            if (requestedSelect && "git" in requestedSelect) {
              const { ReadFormatGit } = yield* Effect.promise(() => import("./read-format-git"))
              yield* Effect.try({
                try: () => ReadFormatGit.permissionPath(target.canonical, requestedSelect.git.path),
                catch: (error) => {
                  if (error instanceof ReadFormats.FormatError) return error
                  throw error
                },
              })
              // Git reads the committed lexical path, never the mutable working-tree symlink target.
              if (requestedSelect.git.path)
                yield* permission.assert({
                  action: name,
                  resources: [target.resource === "." ? requestedSelect.git.path : `${target.resource.replace(/\/$/, "")}/${requestedSelect.git.path}`],
                  save: ["*"],
                  sessionID: context.sessionID, agent: context.agent, source,
                })
            }
            const current = yield* outputs.limits()
            const maximum = operation ? {
              maxLines: Math.min(current.maxLines, operation.maximum.maxLines),
              maxBytes: Math.min(current.maxBytes, operation.maximum.maxBytes),
            } : current
            const authorizeGitStorage = (directory: string) => Effect.gen(function* () {
              const storage = yield* mutation.resolve({ path: directory, kind: "directory" })
              if (storage.canonical !== directory)
                return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "source" })
              if (storage.externalDirectory) {
                const resource = path.join(directory, "*").replaceAll("\\", "/")
                yield* permission.assert({ action: storage.externalDirectory.action, resources: [resource], save: [resource],
                  sessionID: context.sessionID, agent: context.agent, source })
              }
              yield* permission.assert({ action: name, resources: [storage.resource], save: ["*"],
                sessionID: context.sessionID, agent: context.agent, source })
              if (prepared?.shared) yield* references.resolve(prepared.ref, context.sessionID, validateOwner)
              yield* revalidate(directory, storage)
            })
            // Consent can outlive a placement or a grant. Keep both Sessions in place
            // from the post-consent check through acquisition, even for a fresh source page.
            const grant = prepared ?? baseline
            if (grant?.shared) {
              if (!(yield* SessionStore.acquirePlacement(sessions, SessionSchema.ID.make(grant.ownerSessionID), "read")) ||
                !(yield* SessionStore.acquirePlacement(sessions, context.sessionID, "read")))
                return yield* new ReadReferences.ReferenceError({ reason: "unavailable" })
              if (prepared) yield* references.resolve(prepared.ref, context.sessionID, validateOwner)
              if (baseline) yield* ReadBaselines.resolve(references, baseline.ref, context.sessionID, validateOwner)
            }
            const withOwner = (sessionID: string, load: Effect.Effect<string, ReadReferences.ReferenceError>) =>
              Effect.gen(function* () {
                if (!grant?.shared || grant.ownerSessionID !== sessionID || !(yield* validateOwner(sessionID)))
                  return yield* new ReadReferences.ReferenceError({ reason: "unavailable" })
                return yield* load
              })
            yield* revalidate(requestedPath, target)
            if (operation?.kind === "retained") {
              if (operation.source.gitCommonDir) yield* authorizeGitStorage(operation.source.gitCommonDir)
              if (operation.source.gitCommonDir) yield* revalidate(requestedPath, target)
              const retained = yield* references.load(operation.artifact, withOwner)
              yield* revalidate(requestedPath, target)
              const acquisition = yield* Effect.try({
                try: () => ReadEvidence.restore(operation.evidence, retained),
                catch: () => new ReadReferences.ReferenceError({ reason: "invalid-operation" }),
              })
              // A shared outer replay does not grant nested baseline capabilities to its recipient.
              const retainedBaseline = acquisition.baseline
                ? yield* references.resolveBaseline(acquisition.baseline.id, owner.sessionID, validateOwner).pipe(
                    Effect.as(acquisition.baseline),
                    Effect.catchTag("ReadTool.ReferenceError", () => Effect.succeed(undefined)),
                  )
                : undefined
              const fragment = yield* retainedFragment(retained, operation.position, operation.end, maximum, target.resource)
              const nextOperation = operation.next
              const next = fragment.end < operation.end
                ? yield* references.prepare(owner, { ...operation, position: fragment.end })
                : nextOperation ? yield* references.prepare(owner, nextOperation) : undefined
              const presentation: Presentation = {
                body: {
                  type: "retained-page",
                  content: fragment.content,
                  encoding: "json-fragment",
                  representation: operation.representation,
                  position: operation.position,
                  end: fragment.end,
                  total: operation.end,
                },
                ...(next ? { next: { ref: next } } : {}),
                notice: prepared?.shared
                  ? "Shared retained fragment: decode text; concatenate. Embedded IDs keep access/expiry; if unavailable, reread the source path."
                  : "Retained rendering fragment: decode text and concatenate in order.",
              }
              const projected = project(presentation)
              yield* ReadEvidence.stage(owner, {
                acquisition: { ...acquisition, baseline: retainedBaseline },
                projectedText: projected.text,
                bodyStart: projected.bodyStart,
                encoded: true,
                view: { start: operation.position, end: fragment.end },
                maximum,
                nextOperation,
                next,
              })
              return presentation
            }
            const absolute = AbsolutePath.make(target.canonical)
            const type = yield* reader.inspect(absolute, target)
            if (operation && type !== operation.source.kind)
              return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "source" })
            if (baseline) {
              if (type !== "file") return yield* new ReadBaselines.BaselineError({ reason: "requires the original file" })
              const before = yield* references.load(baseline.operation.artifact, withOwner).pipe(
                Effect.mapError((error) => new ReadBaselines.BaselineError({ reason: error.reason })))
              const content = yield* reader.read(absolute, target.resource, {}, maximum, "utf8", undefined, target)
              const observed = ReadToolFileSystem.observation(content)
              if (!("encoding" in content) || content.encoding !== "utf8" || !observed?.acquisition)
                return yield* new ReadToolFileSystem.BinaryFileError({ resource: target.resource })
              const changed = yield* ReadChanges.render({
                id: baseline.ref, baseline: baseline.operation, before, symbols,
                acquisition: { ...observed.acquisition, source: { ...observed.acquisition.source, resource: target.resource } },
              })
              yield* reads.stage({ ...owner, path: target.canonical, digest: observed.digest })
              const comparable = changed.comparison ? yield* ReadBaselines.capture({
                acquisition: changed.acquisition, comparison: changed.comparison,
                representation: baseline.operation.representation, owner, references, maximum,
              }).pipe(Effect.catchTag("ReadTool.ReferenceError", () => Effect.succeed(undefined))) : undefined
              const presentation: Presentation = { body: changed.body, notice: changed.notice, baseline: comparable }
              const projected = project(presentation)
              yield* ReadEvidence.stage(owner, {
                acquisition: { ...changed.acquisition, ...(comparable ? { baseline: comparable } : {}) }, projectedText: projected.text, bodyStart: projected.bodyStart,
                view: { start: 0, end: changed.acquisition.content.length }, maximum,
              })
              return presentation
            }
            const explicitFormat = input.select && ReadFormatSelect.isSelection(input.select)
            if (operation?.kind === "format" || (!operation && (explicitFormat ||
              type === "file" && ReadFormatSelect.accepts(target.resource, input.select)))) {
              if (requestedSelect && "git" in requestedSelect && type !== "directory")
                return yield* new ToolFailure({ message: "Git selection requires a repository-root directory." })
              if (input.offset !== undefined)
                return yield* new ToolFailure({ message: "Offset counts text lines or directory entries. Use explicit rows, cells or pages for this format." })
              const select = operation?.kind === "format" ? operation.select
                : input.select && (ReadFormatSelect.isSelection(input.select) || "outline" in input.select) ? input.select : undefined
              const gitPlacement = select && "git" in select ? yield* formats.gitPlacement(target.canonical, target) : undefined
              const gitCommonDir = gitPlacement?.linked ? gitPlacement.commonDir : undefined
              if (operation && operation.source.gitCommonDir !== gitCommonDir)
                return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "source" })
              if (gitCommonDir) {
                yield* authorizeGitStorage(gitCommonDir)
                yield* revalidate(requestedPath, target)
              }
              const result = yield* formats.read({
                path: target.canonical, canonical: target.canonical, resource: target.resource,
                identity: target.identity, select, gitPlacement,
                expected: operation?.kind === "format" ? operation.expected : undefined,
              })
              if (result.source.canonical !== target.canonical || result.source.kind !== type)
                return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "source" })
              const rendered = yield* ReadFormatOutput.render({
                result, select, operation: operation?.kind === "format" ? operation : undefined,
                limit: input.limit, maximum, owner, references,
              })
              const presentation: Presentation = {
                body: rendered.body, notice: rendered.notice,
                ...(rendered.next ? { next: { ref: rendered.next } } : {}),
              }
              const projected = project(presentation)
              yield* ReadEvidence.stage(owner, {
                acquisition: rendered.acquisition, projectedText: projected.text, bodyStart: projected.bodyStart,
                encoded: rendered.encoded, view: { start: 0, end: rendered.acquisition.content.length },
                maximum, nextOperation: rendered.nextOperation, next: rendered.next,
              })
              return presentation
            }
            if ((input.select !== undefined && !("since" in input.select) && !ReadFormatSelect.isSelection(input.select)) ||
              operation?.kind === "span" || operation?.kind === "outline") {
              if (type !== "file")
                return yield* new ToolFailure({ message: "Structural selection requires a file. Use path alone to list a directory." })
              const content = yield* reader.read(absolute, target.resource, {}, maximum, "utf8", operation?.revision.digest, target)
              const observed = ReadToolFileSystem.observation(content)
              if (!("encoding" in content) || content.encoding !== "utf8" || !observed?.acquisition)
                return yield* new ReadToolFileSystem.BinaryFileError({ resource: target.resource })
              const selected = yield* ReadStructure.render({
                path: target.resource,
                acquisition: {
                  ...observed.acquisition,
                  source: { ...observed.acquisition.source, resource: target.resource },
                },
                select: input.select && !("since" in input.select) && !ReadFormatSelect.isSelection(input.select) ? input.select : undefined,
                operation: operation?.kind === "span" || operation?.kind === "outline" ? operation : undefined,
                limit: input.limit,
                maximum, owner, references, symbols,
              })
              yield* reads.stage({ ...owner, path: target.canonical, digest: observed.digest })
              const comparable = yield* ReadBaselines.capture({
                acquisition: selected.acquisition, sourceText: observed.acquisition.content,
                owner, references, maximum,
              }).pipe(Effect.catchTag("ReadTool.ReferenceError", () => Effect.succeed(undefined)))
              const presentation: Presentation = {
                body: selected.body,
                baseline: comparable,
                notice: selected.notice,
                ...(selected.next ? { next: { ref: selected.next } } : {}),
              }
              const projected = project(presentation)
              yield* ReadEvidence.stage(owner, {
                acquisition: { ...selected.acquisition, ...(comparable ? { baseline: comparable } : {}) },
                projectedText: projected.text,
                bodyStart: projected.bodyStart,
                encoded: selected.encoded,
                view: { start: 0, end: selected.acquisition.content.length },
                maximum,
                nextOperation: selected.nextOperation,
                next: selected.next,
              })
              return presentation
            }
            const page = operation
              ? { offset: operation.offset, limit: operation.limit }
              : { offset: input.offset, limit: input.limit }
            const representation = operation?.representation
            if (operation && type === "file" && representation !== "text-lines" && representation !== "line-chunks")
              return yield* new ReadReferences.ReferenceError({ reason: "invalid-operation" })
            const content = type === "directory"
              ? yield* reader.list(absolute, page, target)
              : yield* reader.read(absolute, target.resource, page, maximum,
                representation === "text-lines" || representation === "line-chunks" ? representation : undefined,
                operation?.revision.digest, target)
            const observed = ReadToolFileSystem.observation(content)
            const acquisition = observed?.acquisition ? {
              ...observed.acquisition,
              source: { ...observed.acquisition.source, resource: target.resource },
            } : undefined
            if (operation) {
              if (!acquisition || acquisition.revision.kind !== "sha256")
                return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "unverified" })
              if (operation.revision.kind !== "sha256" || acquisition.revision.digest !== operation.revision.digest)
                return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "changed" })
              if (acquisition.representation !== operation.representation)
                return yield* new ReadReferences.ReferenceError({ reason: "invalid-operation" })
            }
            if (type === "file" && observed)
              yield* reads.stage({ ...owner, path: target.canonical, digest: observed.digest })
            // Progressive disclosure is a payload choice, not a second tool or a hidden UI.
            // Explicit offsets/limits and continuation refs always retain the literal read contract.
            if (type === "file" && !operation && input.select === undefined &&
              input.offset === undefined && input.limit === undefined &&
              acquisition?.representation === "utf8" && "encoding" in content && content.encoding === "utf8" &&
              /\.(?:ts|tsx|js|jsx|mjs|cjs|py|rs|go)$/i.test(target.resource) &&
              acquisition.content.split(/\r\n|\r|\n/).length >= 180) {
              const indexed = yield* symbols.inspect(target.canonical, acquisition.content)
              if (indexed.complete && indexed.candidates.filter((candidate) => candidate.depth <= 1 &&
                ["function", "method", "class", "constructor"].includes(candidate.symbolKind ?? "")).length >= 3) {
                const selected = yield* ReadStructure.render({
                  path: target.resource, acquisition, select: { outline: true }, maximum,
                  owner, references, symbols, indexed,
                })
                const presentation: Presentation = {
                  body: selected.body,
                  notice: selected.notice + " Automatic outline for a structured source file; " +
                    "read with offset:1 for the literal full file, or use a supplied symbol ref to expand.",
                  ...(selected.next ? { next: { ref: selected.next } } : {}),
                }
                const projected = project(presentation)
                yield* ReadEvidence.stage(owner, {
                  acquisition: selected.acquisition, projectedText: projected.text,
                  bodyStart: projected.bodyStart, encoded: selected.encoded,
                  view: { start: 0, end: selected.acquisition.content.length },
                  maximum, nextOperation: selected.nextOperation, next: selected.next,
                })
                return presentation
              }
            }
            if ("encoding" in content && content.encoding === "base64") {
              if (!SUPPORTED_IMAGE_MIMES.has(content.mime))
                return yield* new ReadToolFileSystem.BinaryFileError({ resource: target.resource })
              return {
                body: yield* image.normalize(target.resource, { ...content, encoding: "base64" }).pipe(
                  Effect.catchTag("Image.ResizerUnavailableError", () => Effect.succeed(content))),
                sourceName: input.path ?? content.name,
              }
            }
            const nextOffset = "next" in content ? content.next : undefined
            const nextOperation: ReadReferences.ContinueOperation | undefined =
              nextOffset !== undefined && acquisition?.revision.kind === "sha256" ? {
                kind: "continue",
                source: acquisition.source,
                revision: acquisition.revision,
                representation: acquisition.representation,
                requested: { offset: nextOffset, limit: page.limit },
                maximum,
                offset: nextOffset,
                limit: page.limit ?? ReadToolFileSystem.MAX_READ_LINES,
              } : undefined
            const next = nextOperation ? yield* references.prepare(owner, nextOperation) : undefined
            const comparable = acquisition ? yield* ReadBaselines.capture({
              acquisition, owner, references, maximum,
            }).pipe(Effect.catchTag("ReadTool.ReferenceError", () => Effect.succeed(undefined))) : undefined
            const presentation: Presentation = {
              body: content,
              baseline: comparable,
              ...(next ? { next: { ref: next } } : nextOffset === undefined ? {} : {
                next: { path: input.path ?? target.resource, offset: nextOffset },
              }),
              ...(nextOffset !== undefined && acquisition?.revision.kind === "unverified"
                ? { notice: "Source revision unverified; a path continuation reads current bytes." } : {}),
            }
            if (acquisition) {
              const projected = project(presentation)
              const candidate = {
                acquisition: { ...acquisition, ...(comparable ? { baseline: comparable } : {}) },
                projectedText: projected.text,
                bodyStart: projected.bodyStart,
                view: { start: 0, end: acquisition.content.length },
                maximum,
                nextOperation,
                next,
              }
              yield* ReadEvidence.stage(owner, candidate)
              if (!operation && input.path !== undefined && input.ref === undefined && input.select === undefined &&
                input.offset === undefined && input.limit === undefined)
                yield* FrontierRead.stage(candidate, target, location.directory, input.path)
            }
            return presentation
          }).pipe(
            Effect.scoped,
            Effect.mapError((error) => {
              if (error instanceof ToolFailure) return error
              if (input.select && "since" in input.select &&
                error._tag === "PlatformError" && error.reason._tag === "NotFound")
                return new ToolFailure({ message: new ReadBaselines.BaselineError({
                  reason: "current source is missing; no live file revision is available",
                }).message })
              const refusal = ToolPermissionFailure.of(error)
              if (refusal) return refusal
              if (input.ref !== undefined && error instanceof ReadToolFileSystem.PathKindError)
                return new ToolFailure({ message: new ReadReferences.ReferenceError({ reason: "invalid-operation" }).message })
              const actionable =
                error instanceof ReadToolFileSystem.BinaryFileError ||
                error instanceof ReadToolFileSystem.MediaIngestLimitError ||
                error instanceof ReadToolFileSystem.ReadAcquisitionLimitError ||
                error instanceof ReadToolFileSystem.ReadOutputBudgetError ||
                error instanceof ReadToolFileSystem.ReadSelectionLimitError ||
                error instanceof ReadToolFileSystem.MalformedUtf8Error ||
                error instanceof ReadToolFileSystem.OffsetOutOfRangeError ||
                error instanceof ReadToolFileSystem.PathKindError ||
                error instanceof ReadReferences.ReferenceError ||
                error instanceof ReadBaselines.BaselineError ||
                error instanceof ReadFormats.FormatError ||
                error instanceof ReadEvidence.RevisionError ||
                error instanceof Image.DecodeError ||
                error instanceof Image.SizeError
              return new ToolFailure({ message: actionable ? error.message
                : input.ref !== undefined ? new ReadReferences.ReferenceError({ reason: "unavailable" }).message
                : "Unable to read " + input.path })
            }),
          ),
      })),
    }).pipe(Effect.orDie)
  }),
)

function project(presentation: typeof Presentation.Encoded) {
  const body = presentation.body
  if ("encoding" in body && body.encoding === "base64")
    return {
      parts: [
        { type: "text" as const, text: "Image read successfully" },
        { type: "file" as const, data: body.content, mime: body.mime, name: presentation.sourceName },
      ],
      text: "Image read successfully",
      bodyStart: 0,
    }
  const retained = "type" in body && body.type === "retained-page"
  const encoded = "encoding" in body && body.encoding === "json-fragment"
  const representation = !retained && "representation" in body && body.representation === "line-chunks"
    ? "JSONL source fragments: concatenate each record's decoded text in order." : ""
  const continuation = !presentation.next ? ""
    : presentation.next.ref
      ? "Continue reading: read(" + JSON.stringify({ ref: presentation.next.ref }) + ")"
      : "Continue reading source: read(" + JSON.stringify({
        path: presentation.next.path, offset: presentation.next.offset,
      }) + ")"
  const baseline = presentation.baseline ? "Baseline " + ReadBaselines.label(presentation.baseline.scope) + ": " + presentation.baseline.id : ""
  const notes = [presentation.notice, representation, baseline, continuation].filter(Boolean).join(" ")
  const header = Buffer.byteLength(notes, "utf8") <= 255 ? notes
    : [representation, baseline, continuation || presentation.notice].filter(Boolean).join(" ")
  const content = "entries" in body ? ReadEvidence.directoryText(body.entries)
    : encoded ? JSON.stringify({ text: body.content }) : body.content
  const text = header ? header + "\n" + content : content
  return { parts: [{ type: "text" as const, text }], text, bodyStart: header ? header.length + 1 : 0 }
}

/** JSON transport keeps CR/LF recoverable even when the current budget allows just one payload line. */
function retainedFragment(
  text: string,
  position: number,
  end: number,
  limits: { maxLines: number; maxBytes: number },
  resource: string,
) {
  return Effect.gen(function* () {
    if (limits.maxLines < 2 || limits.maxBytes < 512)
      return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource, ...limits })
    const maximum = limits.maxBytes - Math.min(256, Math.floor(limits.maxBytes / 2))
    let bytes = Buffer.byteLength(JSON.stringify({ text: "" }), "utf8")
    let length = 0
    for (const char of text.slice(position, end)) {
      const size = Buffer.byteLength(JSON.stringify(char), "utf8") - 2
      if (bytes + size > maximum) break
      bytes += size
      length += char.length
    }
    if (length === 0 && position < end)
      return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource, ...limits })
    return { content: text.slice(position, position + length), end: position + length }
  })
}

export const node = makeLocationNode({
  name: "tool/read",
  layer,
  deps: [
    ToolRegistry.node, ReadToolFileSystem.node, LocationMutation.node, Image.node,
    PermissionV2.node, FileReads.node, ReadReferences.node, ToolOutputStore.node, ReadSymbols.node, ReadFormats.node,
    Location.node, SessionStore.node,
  ],
})
