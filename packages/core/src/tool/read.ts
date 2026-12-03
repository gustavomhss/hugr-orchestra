export * as ReadTool from "./read"

import { ToolFailure } from "@orchestra/llm"
import { Effect, Layer, Schema } from "effect"
import { makeLocationNode } from "../effect/app-node"
import { FileSystem } from "../filesystem"
import { Image } from "../image"
import { LocationMutation } from "../location-mutation"
import { PermissionV2 } from "../permission"
import { ToolOutputStore } from "../tool-output-store"
import { AbsolutePath } from "../schema"
import { FileReads } from "./file-reads"
import { ToolPermissionFailure } from "./permission-failure"
import { ReadToolFileSystem } from "./read-filesystem"
import { ToolRegistry } from "./registry"
import { Tool } from "./tool"
import { Tools } from "./tools"

export const name = "read"
const SUPPORTED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"])
const LocationInput = Schema.Struct({
  path: Schema.String,
  offset: ReadToolFileSystem.PageInput.fields.offset.annotate({
    description: "The 1-based directory entry or text line offset to start reading from",
  }),
  limit: ReadToolFileSystem.PageInput.fields.limit.annotate({
    description: "The maximum number of directory entries or text lines to read",
  }),
})
const Input = LocationInput
const Output = Schema.Union([FileSystem.Content, ReadToolFileSystem.TextPage, ReadToolFileSystem.ListPage])

const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const reader = yield* ReadToolFileSystem.Service
    const mutation = yield* LocationMutation.Service
    const image = yield* Image.Service
    const permission = yield* PermissionV2.Service
    const reads = yield* FileReads.Service
    const outputs = yield* ToolOutputStore.Service

    yield* tools
      .register({
        [name]: Tool.make({
          description: `Read file content, or list one directory.

- Relative paths resolve from the working directory; external paths ask the owner first.
- Small UTF-8 files return whole within the output budget. Paged reads use 1-based source-line offset/limit, normally within 2000 lines and 50 KB. Follow the supplied continuation. Budgets too small for recoverable pagination are refused.
- Long source lines use labeled JSONL fragments when needed: concatenate each record's decoded text in order. This preserves Unicode and original line endings. A single source line over 4 MB is refused.
- The final output budget may retain the full response in a managed file. Read that path with offset/limit to recover it.
- Directories list one level, directories first, with a trailing path separator. Offset/limit count entries.
- JPEG, PNG, GIF and WebP images up to 20 MB return as attachments. Other binary formats and non-UTF-8 text are refused.
- Successful reads track source bytes up to 4 MB for the whole-file overwrite guard; larger files retain the existing untracked policy.`,
          input: Input,
          output: Output,
          toModelOutput: ({ input, output }) => {
            if ("encoding" in output) {
              if (output.encoding === "utf8") return [{ type: "text", text: output.content }]
              if (output.encoding !== "base64" || !SUPPORTED_IMAGE_MIMES.has(output.mime)) return []
              return [
                { type: "text", text: "Image read successfully" },
                { type: "file", data: output.content, mime: output.mime, name: input.path },
              ]
            }
            const representation = "representation" in output && output.representation === "line-chunks"
              ? "JSONL source fragments: concatenate each record's decoded text in order."
              : ""
            const continuation = output.next === undefined
              ? ""
              : `Continue reading source: read(${JSON.stringify({ path: input.path, offset: output.next })})`
            // Half the minimum paginated byte budget remains available for metadata, including this newline.
            const notes = [representation, continuation].filter(Boolean).join(" ")
            const header = Buffer.byteLength(notes, "utf8") <= 255
              ? notes
              : [representation, `Continue reading source at offset ${output.next} using the same path.`].filter(Boolean).join(" ")
            const content = "entries" in output
              ? output.entries.map((entry) => /[\u0000-\u001f\u007f]/.test(entry.path) ? JSON.stringify(entry.path) : entry.path).join("\n") || "(no entries in this page)"
              : output.content
            return [{ type: "text", text: header ? `${header}\n${content}` : content }]
          },
          execute: (input, context) => {
            return Effect.gen(function* () {
              const source = {
                type: "tool" as const,
                messageID: context.assistantMessageID,
                callID: context.toolCallID,
              }
              const target = yield* mutation.resolve({ path: input.path, kind: "directory" })
              const external = target.externalDirectory
              if (external)
                yield* permission.assert({
                  ...LocationMutation.externalDirectoryPermission(external),
                  sessionID: context.sessionID,
                  agent: context.agent,
                  source,
                })
              const resource = target.resource
              const absolute = AbsolutePath.make(target.canonical)
              const type = yield* reader.inspect(absolute)
              yield* permission.assert({
                action: name,
                resources: [resource],
                save: ["*"],
                sessionID: context.sessionID,
                agent: context.agent,
                source,
              })
              if (type === "directory")
                return yield* reader.list(absolute, { offset: input.offset, limit: input.limit })
              const limits = yield* outputs.limits()
              const content = yield* reader.read(absolute, resource, {
                offset: input.offset,
                limit: input.limit,
              }, limits)
              const observation = ReadToolFileSystem.observation(content)
              if (observation)
                yield* reads.stage({
                  sessionID: context.sessionID,
                  callID: context.toolCallID,
                  path: target.canonical,
                  digest: observation.digest,
                })
              if ("encoding" in content && content.encoding === "base64" && SUPPORTED_IMAGE_MIMES.has(content.mime)) {
                return yield* image
                  .normalize(resource, { ...content, encoding: "base64" })
                  .pipe(Effect.catchTag("Image.ResizerUnavailableError", () => Effect.succeed(content)))
              }
              if ("encoding" in content && content.encoding === "base64")
                return yield* Effect.fail(new ReadToolFileSystem.BinaryFileError({ resource }))
              return content
            }).pipe(
              Effect.mapError((error) => {
                const refusal = ToolPermissionFailure.of(error)
                if (refusal) return refusal
                const message =
                  error instanceof ReadToolFileSystem.BinaryFileError ||
                  error instanceof ReadToolFileSystem.MediaIngestLimitError ||
                  error instanceof ReadToolFileSystem.ReadAcquisitionLimitError ||
                  error instanceof ReadToolFileSystem.ReadOutputBudgetError ||
                  error instanceof ReadToolFileSystem.MalformedUtf8Error ||
                  error instanceof ReadToolFileSystem.OffsetOutOfRangeError ||
                  error instanceof ReadToolFileSystem.PathKindError ||
                  error instanceof Image.DecodeError ||
                  error instanceof Image.SizeError
                    ? error.message
                    : `Unable to read ${input.path}`
                return new ToolFailure({ message })
              }),
            )
          },
        }),
      })
      .pipe(Effect.orDie)
  }),
)

export const node = makeLocationNode({
  name: "tool/read",
  layer,
  deps: [ToolRegistry.node, ReadToolFileSystem.node, LocationMutation.node, Image.node, PermissionV2.node, FileReads.node, ToolOutputStore.node],
})
