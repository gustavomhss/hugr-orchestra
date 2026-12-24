export * as BashTool from "./bash"

import path from "path"
import { ToolFailure } from "@orchestra/llm"
import { Duration, Effect, Layer, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AgentV2 } from "../agent"
import { Config } from "../config"
import { makeLocationNode } from "../effect/app-node"
import { FSUtil } from "../fs-util"
import { LocationMutation } from "../location-mutation"
import { Location } from "../location"
import { AppProcess } from "../process"
import { Project } from "../project"
import { Shell } from "../shell"
import { SessionProcess } from "../session-process"
import { PermissionV2 } from "../permission"
import { PositiveInt } from "../schema"
import { ToolRegistry } from "./registry"
import { Tool } from "./tool"
import { BashOutput } from "./bash-output"
import { Option } from "effect"
import { Tools } from "./tools"
import { ToolSafety } from "../tool-safety"
import { ToolSafetySandbox } from "../tool-safety-sandbox"
import { ToolSafetyCommands } from "../tool-safety-commands"
import { ToolSafetyGit } from "../tool-safety-git"
import { OutputInspector } from "../output-inspector"
import { Pty } from "../pty"
import { AgentTerminal } from "./agent-terminal"
import * as VerificationD1 from "./verification-d1"
import { OutputWindow } from "./output-window"
import { ToolPermissionFailure } from "./permission-failure"

export const name = "bash"
export const DEFAULT_TIMEOUT_MS = 2 * 60 * 1_000
export const MAX_TIMEOUT_MS = SessionProcess.MAX_EXECUTION_TIMEOUT_MS
export const MAX_CAPTURE_BYTES = 1024 * 1024

export const Input = Schema.Struct({
  command: Schema.String.annotate({ description: "The command to execute" }),
  workdir: Schema.String.pipe(Schema.optional).annotate({
    description: "The directory to run the command in, relative to the working directory, which is the default",
  }),
  background: Schema.Boolean.pipe(Schema.optional).annotate({
    description: "Run the command in the background and return a process ID",
  }),
  timeout: PositiveInt.check(Schema.isLessThanOrEqualTo(MAX_TIMEOUT_MS))
    .pipe(Schema.optional)
    .annotate({
      description: `Execution timeout in milliseconds, at most ${MAX_TIMEOUT_MS}. Defaults to ${DEFAULT_TIMEOUT_MS} for foreground; background jobs have no deadline unless supplied.`,
    }),
})

const shellSetting = (entries: ReadonlyArray<Config.Entry>): string | undefined =>
  Object.assign({}, ...entries.flatMap((entry) => (entry.type === "document" ? [entry.info] : []))).shell

const systemShell = () => process.platform === "win32" ? (process.env.COMSPEC ?? "cmd.exe") : "/bin/sh"

/** The configured shell or fixed system default for `!` commands and templates. */
export const configuredShell = (entries: ReadonlyArray<Config.Entry>): string => shellSetting(entries) ?? systemShell()
// cmd.exe, the default shell on Windows, does not treat single quotes as quoting.
const commitExample =
  process.platform === "win32" ? `git commit -m "subject" -m "body"` : "git commit -m 'subject' -m 'body'"

type TimedOut = { readonly timedOut: true; readonly output: string; readonly truncated: boolean }

const isTimeout = (error: AppProcess.AppProcessError) =>
  error.cause instanceof Error && error.cause.message === "Timed out"

/**
 * Minimal V2 core shell boundary. Keep parity debt visible without pulling the
 * legacy shell runtime into core.
 */
// TODO: Port tree-sitter bash / PowerShell parser-based approval reduction.
// TODO: Port BashArity reusable command-prefix approvals.
// TODO: Replace token-based command-argument external-directory advisories with parser-based detection.
// TODO: Restore PowerShell and cmd-specific invocation/path handling on Windows.
// TODO: Add plugin shell.env environment augmentation once V2 plugin hooks exist.
// TODO: Add durable/live progress metadata streaming for long-running commands once V2 tool invocation progress context is wired.
// TODO: Persist background job status and define restart recovery before exposing remote observation.
// TODO: Revisit process-group cleanup and platform coverage with shell-specific tests if current AppProcess semantics do not fully cover it.
// TODO: Revisit binary output handling if stdout/stderr decoding is text-only.
// TODO: Stream full shell output into managed storage while retaining only a bounded in-memory preview.

const shellTokens = (command: string) => command.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) ?? []
const unquote = (value: string) => value.replace(/^(['"])(.*)\1$/, "$2")
const externalCommandDirectories = Effect.fn("BashTool.externalCommandDirectories")(function* (
  fs: FSUtil.Interface,
  command: string,
  cwd: string,
) {
  const directories = new Set<string>()
  for (const token of shellTokens(command)) {
    const value = unquote(token).replace(/[;,|&]+$/, "")
    if (!path.isAbsolute(value)) continue
    const resolved = yield* fs.resolve(value)
    if (FSUtil.contains(cwd, resolved)) continue
    directories.add(yield* fs.resolve(path.dirname(resolved)))
  }
  return [...directories]
})

/** Agents whose shell may read but never write: their commands are confined by the sandbox with no write root. */
export const READ_ONLY_SHELL: ReadonlySet<string> = new Set(["explore"])

const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const mutation = yield* LocationMutation.Service
    const fs = yield* FSUtil.Service
    const appProcess = yield* AppProcess.Service
    const sessionProcess = yield* Effect.serviceOption(SessionProcess.Service)
    const pty = yield* Pty.Service
    const config = yield* Config.Service
    const agents = yield* AgentV2.Service
    const permission = yield* PermissionV2.Service
    const location = yield* Location.Service

    yield* tools
      .register({
        [name]: VerificationD1.nativeBash(Tool.make({
          description: `Run a command in a fresh, non-interactive process with the configured shell. On Unix, ordinary foreground calls use \`sh\` from the host PATH when safe and fall back to \`/bin/sh\`. The Windows default is \`cmd.exe\`.

- \`cd\`, variables and other shell state do not carry over between calls. Commands run in the working directory; to run one elsewhere, set \`workdir\` rather than starting with \`cd\`. A \`workdir\` outside the working directory asks the owner first.
- ${AgentTerminal.stdinNote()} Credential-like variables such as \`GH_TOKEN\` and the SSH agent are removed.
- Read files and edit their contents with the file tools rather than shell commands.
- \`timeout\` is in milliseconds: ${DEFAULT_TIMEOUT_MS} by default in foreground, ${MAX_TIMEOUT_MS} at most. Background jobs have no deadline unless explicitly supplied.

# Results
- The result is the combined stdout and stderr, then the exit code, or a note that the command timed out; a timed-out command still returns the output it printed, its start and its end.
- Of more than ${MAX_CAPTURE_BYTES / 1024 / 1024} MB of output only the start and the end are kept. A result too long for the context keeps its start and end, and the full output is saved to a file the result names, so there is no need to cut it yourself.

# Git and GitHub
- Commit, push or open a pull request only when asked. Before committing, check \`git status\` and \`git diff\`, and stage the files you changed by path.
- Give each paragraph of a commit message its own \`-m\`: \`${commitExample}\`. A safety guard refuses \`git add\` and \`git commit\` commands that contain \`$\`, backticks, heredocs or redirects, or options such as \`-am\`, \`--no-edit\`, \`-F\` and \`--author\`. It also refuses skipping hooks, force-pushing without \`--force-with-lease\` and \`git reset --hard\`.
- If a hook rejects a commit, fix the cause and commit again rather than amending the previous commit, and leave git config unchanged.
- Use \`gh\` for pull requests, issues, checks and releases. Before opening a pull request, review every commit it includes against the base branch, and return its URL.`,
          input: Input,
          output: BashOutput.Output,
          structured: BashOutput.StructuredOutput,
          toStructuredOutput: ({ output }) => BashOutput.structured(output),
          toModelOutput: ({ output }) => BashOutput.content(output),
          modelCapture: ({ input, output }) => ({
            textIndex: 0,
            observation: {
              source: "shell",
              command: input.command,
              output: output.output,
              termination: output.timeout ? { kind: "timed_out" }
                : typeof output.exit === "number" ? { kind: "exited", code: output.exit } : { kind: "unknown" },
              completeness: output.timeout ? "unknown" : output.truncated ? "truncated" : "complete",
              presentation: "unknown",
            },
          }),
          execute: (input, context) =>
            Effect.gen(function* () {
              const reserved = yield* VerificationD1.Current
              if (reserved && (input.background || reserved.sessionID !== context.sessionID || reserved.callID !== context.toolCallID ||
                reserved.messageID !== context.assistantMessageID)) return yield* new ToolFailure({ message: "Reserved verification D1 refused" })
              const source = {
                type: "tool" as const,
                messageID: context.assistantMessageID,
                callID: context.toolCallID,
              }
              const target = yield* mutation.resolve({ path: input.workdir ?? ".", kind: "directory" })
              const external = target.externalDirectory
              if (external)
                yield* permission.assert({
                  ...LocationMutation.externalDirectoryPermission(external),
                  sessionID: context.sessionID,
                  agent: context.agent,
                  source,
                })
              const warnings = (yield* externalCommandDirectories(fs, input.command, target.canonical)).map(
                (directory) =>
                  `Command argument references external directory ${path.join(directory, "*").replaceAll("\\", "/")}. Bash runs with host-user filesystem, process, and network authority; this scan is advisory only.`,
              )
              const policyCommand = ToolSafetyCommands.commandForPolicy(input.command)
              yield* permission.assert({
                action: name,
                resources: [policyCommand],
                save: [`literal:${policyCommand}`],
                sessionID: context.sessionID,
                agent: context.agent,
                source,
              })

              if ((yield* fs.stat(target.canonical)).type !== "Directory")
                return yield* new ToolFailure({ message: `Working directory is not a directory: ${target.canonical}` })

              const project = yield* ToolSafety.RuntimeProfile
              // A read-only agent's shell runs inside the OS sandbox with no write root; a host without one refuses the command.
              const profile = context.agent && READ_ONLY_SHELL.has(context.agent)
                ? {
                    ...project,
                    writeRoots: [],
                    requireSandbox: true,
                    sandbox: { ...project?.sandbox, enabled: true, scratch: true, unconfinedFallback: false },
                  } satisfies ToolSafety.Profile
                : project
              // A background process outlives the call, so a profile that confines shells refuses it.
              if (input.background && (profile?.requireSandbox || profile?.sandbox?.enabled || profile?.sandbox?.readRoots))
                return yield* new ToolSafety.Denied({ reason: "background-process-sandbox-unbound" })
              if (input.background && Option.isNone(sessionProcess))
                return yield* new ToolFailure({ message: "Session process registry is unavailable" })
              const projectDirectory = Project.isRoot(location.project.directory) ? location.directory : location.project.directory
              const environment = ToolSafetySandbox.environment()
              const useHostShell = process.platform !== "win32" && !input.background && !profile?.requireSandbox && !profile?.sandbox
              const shell = shellSetting(yield* config.entries()) ?? (useHostShell
                ? yield* Effect.promise(() => Shell.hostSh(environment.PATH, [projectDirectory, target.canonical]))
                : systemShell())
              const command = ChildProcess.make(input.command, [], {
                cwd: target.canonical,
                shell,
                stdin: "ignore",
                detached: process.platform !== "win32",
                forceKillAfter: Duration.seconds(3),
              })
              const timeout = input.timeout ?? DEFAULT_TIMEOUT_MS
              yield* ToolSafetyGit.before({ command: policyCommand, directory: location.directory,
                projectDirectory,
                cwd: target.canonical, env: environment, managedPaths: profile?.managedPaths,
                neverTouch: profile?.neverTouch,
              }).pipe(Effect.provideService(FSUtil.Service, fs), Effect.provideService(AppProcess.Service, appProcess))

              const toolkit = (yield* agents.get(context.agent))?.toolkit === "backend"
                ? yield* Effect.gen(function* () {
                    const { BackendToolkit } = yield* Effect.promise(() => import("../backend-toolkit"))
                    return yield* BackendToolkit.prepare(input.command, environment)
                  })
                : undefined
              if (toolkit?.blocked) return yield* new ToolFailure({ message: toolkit.blocked })

              if (reserved) {
                // Keep permission, native ToolSafety, git guard and toolkit refusal above. The dedicated custodian
                // owns the only launch authority for this invocation; no ordinary shell or PTY fallback.
                if (warnings.length || AgentTerminal.enabled(command) || toolkit || input.background)
                  return yield* new ToolFailure({ message: "Reserved verification D1 requires the confined noninteractive profile" })
                const output = yield* reserved.run(input, target.canonical)
                if (!output) return yield* new ToolFailure({ message: "Reserved verification D1 unavailable; manual review required" })
                return output
              }
              if (input.background && Option.isSome(sessionProcess)) {
                // The same confinement and environment scrub as a foreground call, kept open for the process's life.
                const launched = yield* sessionProcess.value.launch({
                  sessionID: context.sessionID,
                  command,
                  title: input.command,
                  timeoutMs: input.timeout,
                  prepare: (command) =>
                    ToolSafetySandbox.wrap(command, { prepareParents: true, commandEnvironment: toolkit?.env }).pipe(
                      Effect.provideService(FSUtil.Service, fs),
                      Effect.provideService(ToolSafety.RuntimeProfile, profile),
                    ),
                })
                return {
                  output: `Started background process ${launched.processID}.`,
                  truncated: false,
                  processID: launched.processID,
                  ...(warnings.length ? { warnings } : {}),
                }
              }

              // Kept outside the scope so a timeout can still hand back what the command printed.
              const window = OutputWindow.make(MAX_CAPTURE_BYTES)
              const decoder = new TextDecoder()
              const inspector = OutputInspector.make()
              const result = yield* Effect.scoped(Effect.gen(function* () {
                const wrapped = yield* ToolSafetySandbox.wrap(command, { prepareParents: true, commandEnvironment: toolkit?.env }).pipe(
                  Effect.provideService(FSUtil.Service, fs),
                  Effect.provideService(ToolSafety.RuntimeProfile, profile),
                )
                // Same confinement and inspection, but the command runs in a terminal tab the owner can see and answer.
                if (wrapped._tag === "StandardCommand" && AgentTerminal.enabled(wrapped)) {
                  const ran = yield* AgentTerminal.run(pty, {
                    command: wrapped,
                    title: input.command,
                    timeout,
                    maxChars: MAX_CAPTURE_BYTES,
                  })
                  if (ran.timedOut === true) return { timedOut: true as const, output: ran.output, truncated: ran.truncated } satisfies TimedOut
                  const output = Buffer.from(ran.output)
                  return {
                    command: input.command,
                    exitCode: ran.exitCode,
                    output,
                    stdout: output,
                    stderr: Buffer.alloc(0),
                    outputTruncated: ran.truncated,
                    stdoutTruncated: ran.truncated,
                    stderrTruncated: false,
                  } satisfies AppProcess.RunResult
                }
                const captured = yield* appProcess.run(wrapped, {
                  combineOutput: true,
                  reportSignalExitCode: true,
                  timeout: Duration.millis(timeout),
                  maxOutputBytes: MAX_CAPTURE_BYTES,
                  inspect: (chunk) => {
                    window.push(decoder.decode(chunk, { stream: true }))
                    const reason = inspector.push(chunk)
                    if (reason) throw new ToolSafety.Denied({ reason })
                  },
                })
                const reason = inspector.finish()
                if (reason) return yield* new ToolSafety.Denied({ reason })
                return captured
              })).pipe(
                  Effect.catchTag("AppProcessError", (error): Effect.Effect<AppProcess.RunResult | TimedOut, AppProcess.AppProcessError | ToolSafety.Denied> =>
                    Effect.suspend((): Effect.Effect<TimedOut, AppProcess.AppProcessError | ToolSafety.Denied> => {
                      if (error.cause instanceof ToolSafety.Denied) return Effect.fail(error.cause)
                      if (!isTimeout(error)) return Effect.fail(error)
                      const reason = inspector.finish()
                      if (reason) return Effect.fail(new ToolSafety.Denied({ reason }))
                      window.push(decoder.decode())
                      return Effect.succeed({ timedOut: true, output: window.text(), truncated: window.dropped > 0 ||
                        (error.cause instanceof AppProcess.TimedOut && error.cause.truncation.outputTruncated === true) })
                    }),
                  ),
                )
              if ("timedOut" in result) {
                const notice = `Command exceeded timeout of ${timeout} ms. Retry with a larger timeout if the command is expected to take longer.`
                return {
                  output: result.output ? `${result.output}\n\n${notice}` : notice,
                  truncated: result.truncated,
                  timeout: true,
                  ...(warnings.length ? { warnings } : {}),
                }
              }

              // Past the capture limit the pipe keeps only the start; the window also kept the end. A terminal run
              // never feeds the window: its own result already holds both ends.
              const output =
                (result.outputTruncated && window.size > 0 ? window.text() : result.output?.toString("utf8")) || "(no output)"
              const notice = result.outputTruncated
                ? "[output capture truncated at the in-memory safety limit]"
                : undefined
              return {
                exit: result.exitCode,
                output: notice ? `${output}\n\n${notice}` : output,
                truncated: result.outputTruncated === true,
                ...(warnings.length ? { warnings } : {}),
              }
               }).pipe(Effect.provideService(ToolSafety.NativeContext, { directory: location.directory, projectID: location.project.id }),
                 Effect.mapError((error) => error instanceof ToolFailure ? error
                   : ToolPermissionFailure.of(error) ?? new ToolFailure({ message: `Unable to execute command: ${input.command}` }))),
        })),
      })
      .pipe(Effect.orDie)
  }),
)

export const node = makeLocationNode({
  name: "tool/bash",
  layer,
  deps: [ToolRegistry.node, LocationMutation.node, Location.node, FSUtil.node, AppProcess.node, Config.node, AgentV2.node, PermissionV2.node, Pty.node],
})
