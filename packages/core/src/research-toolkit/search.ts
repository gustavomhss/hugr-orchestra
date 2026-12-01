export * as CodeSearch from "./search"

import { Effect, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AppProcess } from "../process"
import { RipgrepBinary } from "../ripgrep/binary"
import type { CodeIndex } from "./code-index/types"

// J3.1-J3.3: lexical search on the bundled ripgrep, through the same AppProcess and RipgrepBinary services as
// Ripgrep.Service (no new spawn site). The host builds the argv; the model supplies only values.

export class Failure extends Schema.TaggedErrorClass<Failure>()("CodeSearch.Failure", {
  reason: Schema.Literals(["pattern_invalid", "index_unavailable", "search_failed"]),
  message: Schema.String,
}) {}

export interface Options {
  readonly cwd: string
  readonly signal?: AbortSignal
  /** HEAD of the worktree, from Git.history.head; the caller owns it so search spawns nothing but ripgrep. */
  readonly commit?: string
  /** Resolves the index symbol containing a line; absent while no index exists. */
  readonly enclosing?: (path: string, line: number) => Effect.Effect<CodeIndex.SymbolRef | undefined>
}

const DEFAULT_LIMIT = 50
const MAX_TEXT = 300
// Capture ceiling for rg's JSON stream; hitting it is reported as an incomplete search, never as a clean zero.
const MAX_STDOUT = 8 * 1024 * 1024
const globs = (paths: ReadonlyArray<string> = []) => [
  "--glob=!**/.git/**",
  ...paths.map((glob) => `--glob=${glob.replace(/^(?:\.[\\/])+/u, "")}`),
]

/** `binaries` lists matching paths with binary search enabled, including paths only partly searched by the main pass. */
export const argv = (input: CodeIndex.SearchInput, binaries = false) => {
  const limit = (input.limit ?? DEFAULT_LIMIT) + (input.offset ?? 0) + 1
  const mode = input.mode ?? "literal"
  return [
    "--no-config", "--no-messages", "--hidden", "--no-require-git",
    ...(binaries
      ? ["--files-with-matches", "--binary", "--null"]
      : [
          "--json", "--stats",
          // Stable order: offset pages must not shift between calls.
          "--sort=path",
          // At most this many hits can ever be returned from one file, so a larger count is wasted output.
          `--max-count=${limit}`,
        ]),
    ...(mode === "regex" ? [] : ["--fixed-strings"]),
    ...(mode === "identifier" ? ["--word-regexp"] : []),
    input.caseSensitive === false ? "--ignore-case" : "--case-sensitive",
    ...(input.context && !binaries ? [`--context=${input.context}`] : []),
    ...globs(input.paths),
    // -e keeps a pattern that starts with "-" from being read as an option; the explicit root stops rg reading stdin.
    "-e", input.pattern, "--", ".",
  ]
}

/** The same path selection as lexical search, with a complete NUL-framed set or an explicit failure. */
export const files = (paths: ReadonlyArray<string>, options: Pick<Options, "cwd" | "signal">) =>
  Effect.gen(function* () {
    const process = yield* AppProcess.Service
    const binary = yield* RipgrepBinary.Service
    const command = yield* binary.filepath.pipe(
      Effect.mapError((cause) => new Failure({ reason: "index_unavailable", message: cause.message })),
    )
    const result = yield* process.run(ChildProcess.make(command, [
      "--no-config", "--no-messages", "--hidden", "--no-require-git",
      "--files", "--null", "--sort=path", ...globs(paths), "--", ".",
    ], { cwd: options.cwd, extendEnv: true, stdin: "ignore" }), {
      maxOutputBytes: MAX_STDOUT,
      maxErrorBytes: 8 * 1024,
      signal: options.signal,
    }).pipe(Effect.mapError((cause) => new Failure({ reason: "search_failed", message: cause.message })))
    if (result.exitCode !== 0 && result.exitCode !== 1)
      return yield* new Failure({ reason: "search_failed", message: result.stderr.toString("utf8").trim() || `ripgrep exited ${result.exitCode}` })
    if (result.stdoutTruncated || result.stderrTruncated || result.outputTruncated)
      return yield* new Failure({ reason: "search_failed", message: "ripgrep path selection exceeded its output ceiling" })
    return yield* Effect.try({
      try: () => {
        const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(result.stdout)
        if (!text) return new Set<string>()
        if (!text.endsWith("\0")) throw new Error("incomplete path selection")
        return new Set(text.slice(0, -1).split("\0").map((row) => {
          const file = normalize(row)
          if (!file || file.startsWith("/") || /^[a-z]:/i.test(file) ||
            file.split("/").some((part) => !part || part === "." || part === ".." || part.toLowerCase() === ".git"))
            throw new Error("invalid selected path")
          return file
        }))
      },
      catch: () => new Failure({ reason: "search_failed", message: "ripgrep path selection is not a complete relative UTF-8 file list" }),
    })
  })

export const run = (input: CodeIndex.SearchInput, options: Options) =>
  Effect.gen(function* () {
    const started = Date.now()
    const process = yield* AppProcess.Service
    const binary = yield* RipgrepBinary.Service
    const command = yield* binary.filepath.pipe(
      Effect.mapError((cause) => new Failure({ reason: "index_unavailable", message: cause.message })),
    )
    const result = yield* process
      .run(ChildProcess.make(command, argv(input), { cwd: options.cwd, extendEnv: true, stdin: "ignore" }), {
        maxOutputBytes: MAX_STDOUT,
        maxErrorBytes: 8 * 1024,
        signal: options.signal,
      })
      .pipe(Effect.mapError((cause) => new Failure({ reason: "search_failed", message: cause.message })))
    const stderr = result.stderr.toString("utf8").trim()
    if (result.exitCode === 2 && /regex parse error|error parsing regex/.test(stderr))
      return yield* new Failure({ reason: "pattern_invalid", message: stderr })
    // Exit 2 with some output is a partial search (unreadable files); it is reported as incomplete below.
    if (result.exitCode > 2) return yield* new Failure({ reason: "search_failed", message: stderr || `ripgrep exited ${result.exitCode}` })

    // A matching binary can be omitted or emit matches before detection. The second pass finds matching paths.
    const binaryPass = yield* process
      .run(ChildProcess.make(command, argv(input, true), { cwd: options.cwd, extendEnv: true, stdin: "ignore" }), {
        maxOutputBytes: MAX_STDOUT,
        maxErrorBytes: 8 * 1024,
        signal: options.signal,
      })
      .pipe(Effect.mapError((cause) => new Failure({ reason: "search_failed", message: cause.message })))

    if (binaryPass.exitCode !== 0 && binaryPass.exitCode !== 1) {
      const detail = binaryPass.stderr.toString("utf8").trim()
      return yield* new Failure({
        reason: "search_failed",
        message: `ripgrep binary coverage probe exited ${binaryPass.exitCode}${detail ? `: ${detail}` : ""}`,
      })
    }
    const binaryIncomplete = binaryPass.stdoutTruncated || binaryPass.stderrTruncated || (binaryPass.outputTruncated ?? false)
    const parsed = parse(result.stdout.toString("utf8"), input.context ?? 0)
    const seen = new Set(parsed.matches.map((match) => match.path))
    // With an uncertified probe this is only a lower bound: matching files known to have stopped at a binary offset.
    const unresolved = new Set([...parsed.binaries].filter((file) => seen.has(file)))
    if (!binaryIncomplete) {
      const binaryFiles = yield* Effect.try({
        try: () => {
          const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(binaryPass.stdout)
          if (!text) return new Set<string>()
          if (!text.endsWith("\0")) throw new Error("incomplete binary path list")
          return new Set(text.slice(0, -1).split("\0").map((row) => {
            if (!row) throw new Error("empty binary path")
            return normalize(row)
          }))
        },
        catch: () => new Failure({
          reason: "search_failed",
          message: "ripgrep binary coverage probe returned invalid NUL-framed UTF-8 paths",
        }),
      })
      for (const file of binaryFiles) if (!seen.has(file)) unresolved.add(file)
    }
    const offset = input.offset ?? 0
    const limit = input.limit ?? DEFAULT_LIMIT
    const page = parsed.matches.slice(offset, offset + limit)
    const more = parsed.matches.length > offset + limit
    const matches: ReadonlyArray<CodeIndex.SearchMatch> = options.enclosing
      ? yield* Effect.forEach(page, (match) =>
          options.enclosing!(match.path, match.line).pipe(
            Effect.map((enclosing) => (enclosing ? { ...match, enclosing } : match)),
          ),
        )
      : page
    const incomplete = result.exitCode === 2 || result.stdoutTruncated || (result.outputTruncated ?? false)
    return {
      matches,
      ...(more ? { next: offset + limit } : {}),
      basis: {
        basis: { commit: options.commit ?? "unversioned", shards: [] },
        execution: { op: "code_search", ms: Date.now() - started },
        coverage: {
          documents: parsed.searched,
          skipped: [
            ...(incomplete
              ? [{ path: ".", reason: result.exitCode === 2 ? "ripgrep could not read some paths" : "output ceiling reached" }]
              : []),
            ...(binaryIncomplete ? [{ path: ".", reason: "ripgrep binary coverage output ceiling reached" }] : []),
          ],
          languagesMissing: [],
          opaqueSites: 0,
          // Absence is claimable only from a search that ran to its end; a page cut by limit does not count.
          complete: !incomplete && !more && !binaryIncomplete && unresolved.size === 0,
          ignoreRespected: true,
          binariesSkipped: unresolved.size,
        },
        freshness: "fresh" as const,
        bounds: { limit, truncated: more },
      },
    } satisfies CodeIndex.SearchResult
  })

// The subset of ripgrep's JSON message stream this adapter reads.
type Row = {
  type: string
  data: {
    path?: { text?: string }
    line_number?: number
    lines?: { text?: string; bytes?: string }
    submatches?: Array<{ start: number; end: number }>
    stats?: { searches: number }
    binary_offset?: number | null
  }
}

function parse(stdout: string, context: number) {
  const matches: Array<{ path: string; line: number; text: string; before?: string[]; after?: string[] }> = []
  const binaries = new Set<string>()
  let searched = 0
  // Context lines of the file being read, kept until the next match claims them as "before".
  let pending: Array<{ line: number; text: string }> = []
  let last: (typeof matches)[number] | undefined
  let file = ""
  for (const row of stdout.split("\n")) {
    if (!row) continue
    const event = JSON.parse(row) as Row
    if (event.type === "summary") searched = event.data.stats?.searches ?? 0
    if (event.type === "end") {
      const path = event.data.path?.text
      const offset = event.data.binary_offset
      if (path && typeof offset === "number" && Number.isSafeInteger(offset) && offset >= 0)
        binaries.add(normalize(path))
    }
    if (event.type === "begin") {
      file = event.data.path?.text ?? ""
      pending = []
      last = undefined
    }
    if (!file) continue
    const line = event.data.line_number ?? 0
    const text = clip(
      event.data.lines?.text === undefined
        ? Buffer.from(event.data.lines?.bytes ?? "", "base64")
        : Buffer.from(event.data.lines.text, "utf8"),
      event.data.submatches?.[0],
    )
    if (event.type === "context") {
      if (last && line <= last.line + context) (last.after ??= []).push(text)
      else pending.push({ line, text })
    }
    if (event.type === "match") {
      const before = pending.slice(-context).map((item) => item.text)
      last = { path: normalize(file), line, text, ...(before.length ? { before } : {}) }
      matches.push(last)
      pending = []
    }
  }
  return { matches, searched, binaries }
}

const normalize = (file: string) => file.replace(/^(?:\.[\\/])+/u, "").replaceAll("\\", "/")

function clip(line: Buffer, match?: { start: number; end: number }) {
  const text = line.toString("utf8").replace(/\r?\n$/u, "")
  if (text.length <= MAX_TEXT) return text
  // rg offsets are UTF-8 bytes, including when the line is base64 encoded. Keep the first match in the window;
  // a match longer than the window contributes its beginning, with an ellipsis marking the omitted remainder.
  const from = match ? line.subarray(0, match.start).toString("utf8").length : 0
  const to = match ? line.subarray(0, match.end).toString("utf8").length : from
  const padding = Math.floor((MAX_TEXT - Math.min(MAX_TEXT, to - from)) / 2)
  const offset = Math.max(0, Math.min(text.length - MAX_TEXT, from - padding))
  // Backtracking over a split pair would push a match at EOF beyond the window's end.
  const start = /[\uDC00-\uDFFF]/u.test(text[offset] ?? "") ? offset + 1 : offset
  const snippet = text.slice(start, start + MAX_TEXT).replace(/[\uD800-\uDBFF]$/u, "")
  return `${start > 0 ? "…" : ""}${snippet}${start + snippet.length < text.length ? "…" : ""}`
}
