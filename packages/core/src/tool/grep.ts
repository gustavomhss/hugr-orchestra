export * as GrepTool from "./grep"

import { ToolFailure } from "@orchestra/llm"
import { Effect, Layer, Schema } from "effect"
import path from "path"
import { makeLocationNode } from "../effect/app-node"
import { FileSystem } from "../filesystem"
import { Location } from "../location"
import { LocationMutation } from "../location-mutation"
import { PermissionV2 } from "../permission"
import { Ripgrep } from "../ripgrep"
import { RelativePath } from "../schema"
import { ToolRegistry } from "./registry"
import { Tool } from "./tool"
import { Tools } from "./tools"

export const name = "grep"

export const Input = Schema.Struct({
  pattern: FileSystem.GrepInput.fields.pattern.annotate({
    description: "Regex pattern to search for in file contents",
  }),
  path: RelativePath.pipe(Schema.optional).annotate({
    description: "The file or directory to search, relative to the working directory, which is the default",
  }),
  include: FileSystem.GrepInput.fields.include.annotate({
    description: 'File glob to include in the search (for example, "*.js" or "*.{ts,tsx}")',
  }),
  limit: FileSystem.GrepInput.fields.limit.annotate({
    description: "Maximum matches to return",
  }),
})

export const Output = Schema.Array(FileSystem.Match)
type ModelOutput = typeof Output.Encoded

/** Format raw search matches into the familiar concise model output. */
export const toModelOutput = (output: ModelOutput) => {
  const lines = output.length === 0 ? ["No files found"] : [`Found ${output.length} matches`]
  let current = ""
  for (const match of output) {
    if (current !== match.entry.path) {
      if (current) lines.push("")
      current = match.entry.path
      lines.push(`${match.entry.path}:`)
    }
    lines.push(`  Line ${match.line}: ${match.text}`)
  }
  return lines.join("\n")
}

/** Grep leaf that defaults its filesystem root to the active Location. */
const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const ripgrep = yield* Ripgrep.Service
    const location = yield* Location.Service
    const permission = yield* PermissionV2.Service
    const mutation = yield* LocationMutation.Service
    const text = (output: ModelOutput) =>
      toModelOutput(output.map((match) => ({ ...match, entry: { ...match.entry, path: path.resolve(location.directory, match.entry.path) } })))

    yield* tools
      .register({
        [name]: Tool.make({
          description: `Search file contents with a regular expression in ripgrep syntax, such as \`function\\s+\\w+\` or \`TODO|FIXME\`.

- \`path\` is a directory or a single file, such as one a long tool result was saved to; the working directory by default. \`include\` limits the search to file names that match a glob, such as \`*.ts\` or \`*.{ts,tsx}\`.
- Matching is case-sensitive and works line by line; start the pattern with \`(?i)\` to ignore case.
- Hidden files are searched; files and directories excluded by \`.gitignore\` are not.
- The result counts the matches and lists each matching line with its line number, grouped by file. \`limit\` caps the number of matches; without it, every match is listed.`,
          input: Input,
          output: Output,
          toModelOutput: ({ output }) => [{ type: "text", text: text(output) }],
          // Native search results are attested for Lean 2.0; same-named application tools are not.
          modelCapture: ({ output }) => ({
            textIndex: 0,
            observation: { source: "other", command: name, output: text(output), termination: { kind: "exited", code: 0 },
              completeness: "complete", presentation: "unknown" },
          }),
          execute: (input, context) =>
            Effect.gen(function* () {
              // Same boundary as read: a search root outside the Location needs external_directory approval first.
              const requestedPath = input.path ?? "."
              const approved = yield* mutation.resolve({ path: requestedPath, kind: "directory" })
              const external = approved.externalDirectory
              if (external)
                yield* permission.assert({
                  ...LocationMutation.externalDirectoryPermission(external),
                  sessionID: context.sessionID,
                  agent: context.agent,
                  source: { type: "tool", messageID: context.assistantMessageID, callID: context.toolCallID },
                })
              yield* permission.assert({
                action: name,
                resources: [input.pattern],
                save: ["*"],
                metadata: {
                  root: ".",
                  path: input.path,
                  include: input.include,
                  limit: input.limit,
                },
                sessionID: context.sessionID,
                agent: context.agent,
                source: { type: "tool", messageID: context.assistantMessageID, callID: context.toolCallID },
              })
              // Consent can outlive a path alias or its filesystem identity. Refuse a changed target
              // before handing a canonical path to the native search process.
              const current = yield* mutation.resolve({ path: requestedPath, kind: "directory" })
              if (!LocationMutation.sameTarget(approved, current))
                return yield* new ToolFailure({ message: "Search root changed during approval; repeat the search." })
              const requested = path.resolve(location.directory, requestedPath)
              const type = current.identity?.type
              const target = current.canonical
              return yield* ripgrep
                .grep({
                  cwd: type === "Directory" ? target : path.dirname(target),
                  pattern: input.pattern,
                  file: type === "File" ? path.basename(target) : undefined,
                  include: input.include,
                  limit: input.limit ?? Number.MAX_SAFE_INTEGER,
                })
                .pipe(
                  Effect.map((result) =>
                    result.map((match) =>
                      FileSystem.Match.make({
                        ...match,
                        entry: FileSystem.Entry.make({
                          ...match.entry,
                          path: RelativePath.make(
                            path.relative(
                              location.directory,
                              type === "File" ? requested
                                : path.resolve(type === "Directory" ? requested : path.dirname(requested), match.entry.path),
                            ),
                          ),
                        }),
                      }),
                    ),
                  ),
                )
            }).pipe(
              // Ripgrep's reason (missing, still downloading, an invalid pattern) is the actionable part.
              Effect.mapError(
                (error) =>
                  error instanceof ToolFailure ? error : new ToolFailure({
                    message:
                      error instanceof Ripgrep.Error || error instanceof Ripgrep.InvalidPatternError
                        ? `Unable to grep for ${input.pattern}: ${error.message}`
                        : `Unable to grep for ${input.pattern}`,
                  }),
              ),
            ),
        }),
      })
      .pipe(Effect.orDie)
  }),
)

export const node = makeLocationNode({
  name: "tool/grep",
  layer,
  deps: [ToolRegistry.node, Ripgrep.node, Location.node, LocationMutation.node, PermissionV2.node],
})
