export * as ToolSafetyContract from "./tool-safety-contract"

import { Context, Effect, Schema } from "effect"
import type { RelayHook } from "@orchestra/schema/relay-hook"

/** Host-bound preferences, never decoded from tool arguments or inherited environment waivers. */
export type Profile = {
  readonly writeRoots?: ReadonlyArray<string>
  readonly protectedWrites?: ReadonlyArray<string>
  readonly allowedConfigEdits?: ReadonlyArray<string>
  readonly corpusFiles?: ReadonlyArray<string>
  readonly transcriptFiles?: ReadonlyArray<string>
  readonly maxTranscriptBytes?: number
  readonly requireSandbox?: boolean
  readonly neverTouch?: ReadonlyArray<string>
  readonly askBefore?: ReadonlyArray<string>
  readonly managedPaths?: ReadonlyArray<string>
  /** Exact inherited variable names, granted by the native host for this tool/project. Never tool arguments. */
  readonly environment?: { readonly inherit: ReadonlyArray<string> }
  readonly sandbox?: {
    readonly enabled: boolean
    readonly allowedDomains?: ReadonlyArray<string>
    /** Exact existing local sockets, granted only by the programmatic host and bound to native placement. */
    readonly allowedUnixSockets?: readonly { readonly directory: string; readonly path: string }[]
    /** Owned route-adapted clients only: Darwin Unix broker, Linux srt strict-allowlist CONNECT proxy; raw TCP denied; Windows HOLD. */
    readonly allowedLoopbackEndpoints?: readonly { readonly directory: string; readonly host: "127.0.0.1"; readonly port: number }[]
    readonly denyPaths?: ReadonlyArray<string>
    /** Give each sandboxed command a fresh writable directory as TMPDIR, removed when the command ends. */
    readonly scratch?: boolean
    /** Where no sandbox can run, run the command without the write jail and report it instead of holding it. */
    readonly unconfinedFallback?: boolean
    /** Host-only: require an already-ready verified OS sandbox, never acquire or trust a PATH launcher. */
    readonly readyPinned?: boolean
    /**
     * Confine reads too: the command reads only these paths, its write roots, its scratch directory and the host's
     * toolchain (ToolSafetySandbox.toolchain); every other path is denied. A host without a sandbox refuses the command,
     * whatever `unconfinedFallback` says. Host-bound only (native seats' shells); macOS and Linux.
     */
    readonly readRoots?: ReadonlyArray<string>
  }
  /** Installed Relay hooks (`hooks.json`), pinned per install. Only ToolSafety.run enforces them; they grant nothing. */
  readonly hooks?: ReadonlyArray<RelayHook.Install>
}

/** Host fact about the write jail of sandbox-bound shell commands. */
export type ShellFact = {
  readonly shellWrites: "enforced" | "unenforced"
  readonly shellSandbox: { readonly kind: "seatbelt" | "srt" | "appcontainer" | "none"; readonly reason?: string }
}

/** Per-invocation cell that ToolSafetySandbox.wrap fills and ToolSafety.run attaches to its observation. */
export const ShellReport = Context.Reference<{ fact?: ShellFact } | undefined>("@orchestra/ToolSafety/ShellReport", {
  defaultValue: () => undefined,
})

/** Record a shell command's fact; an unenforced command is never hidden by a later enforced one. */
export const reportShell = (fact: ShellFact) =>
  Effect.gen(function* () {
    const cell = yield* ShellReport
    if (cell) cell.fact = worse(cell.fact, fact)
  })

export const worse = (current: ShellFact | undefined, next: ShellFact) =>
  current?.shellWrites === "unenforced" ? current : next

export const RuntimeProfile = Context.Reference<Profile | undefined>("@orchestra/ToolSafety/Profile", {
  defaultValue: () => undefined,
})

/** Captured native placement. Command cwd and model arguments cannot move policy roots. */
export const NativeContext = Context.Reference<
  | {
      readonly directory: string
      readonly projectID?: string
    }
  | undefined
>("@orchestra/ToolSafety/NativeContext", { defaultValue: () => undefined })

export type Approval = {
  readonly action: string
  readonly resources: readonly string[]
  readonly invocation: Invocation
  /** A hook's own words for the approval card; askBefore approvals have none. */
  readonly message?: string
  /** A Session event's hook asks with no tool call to bind: its event, such as `prompt.before`. */
  readonly trigger?: string
  /** Final prompt identity captured by the Session host, never hook parameters. */
  readonly messageID?: string
}
export const NativeHost = Context.Reference<
  | {
      /** Must await actual native permission decision; preferences never grant authority. */
      readonly ask: (request: Approval) => Effect.Effect<void, Denied>
    }
  | undefined
>("@orchestra/ToolSafety/NativeHost", { defaultValue: () => undefined })

export const ProfileInvocation = Context.Reference<string | undefined>("@orchestra/ToolSafety/ProfileInvocation", { defaultValue: () => undefined })

export const RuntimeProfileLoader = Context.Reference<(() => Effect.Effect<Profile | undefined, Denied>) | undefined>(
  "@orchestra/ToolSafety/ProfileLoader",
  { defaultValue: () => undefined },
)

export class Denied extends Schema.TaggedErrorClass<Denied>()("ToolSafety.Denied", {
  reason: Schema.String,
  /** Words for the model after the reason, such as the message of the hook that denied the call. */
  detail: Schema.optional(Schema.String),
  /** The Relay hook that refused, with its own words, so a person can be told which hook said no and why. */
  hook: Schema.optional(Schema.Struct({ name: Schema.String, message: Schema.String })),
}) {
  /** Keep the first line exactly `Tool safety HOLD: <reason>`; tests match it. */
  override get message() {
    const first =
      this.detail === undefined
        ? `Tool safety HOLD: ${this.reason}`
        : `Tool safety HOLD: ${this.reason}. ${this.detail}`
    const remediation = remediations.find((entry) => entry[0].test(this.reason))?.[1]
    return remediation ? `${first}\n${remediation}` : first
  }
}

/**
 * The call whose hooks another ToolSafety.run of it enforces, so this run does not repeat them: an outer run, or for the earlier runtime,
 * the session tools boundary inside the native host's wrapper, which a Promise boundary hides from it.
 */
export const HookedCall = Context.Reference<string | undefined>("@orchestra/ToolSafety/HookedCall", {
  defaultValue: () => undefined,
})

export type HostedOutcome = { readonly succeeded: true; readonly response: unknown } | { readonly succeeded: false }

export interface HostedCallHooks {
  readonly approve?: (approval: Approval) => Effect.Effect<void, Denied>
  after?: (outcome: HostedOutcome) => Effect.Effect<ReadonlyArray<string>, Denied>
}

/** Per-call binding for a host that prepares work here and executes it in its engine. */
export const HostedHooks = Context.Reference<HostedCallHooks | undefined>("@orchestra/ToolSafety/HostedHooks", {
  defaultValue: () => undefined,
})

// Second HOLD line, written for the model: the cause, that nothing ran, and the next step.
// Only codes raised by the safety modules are listed; approval, completion and Maestro
// profile-snapshot codes belong to their owners and keep the bare first line.
const remediations: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /^backend-toolkit-not-ready$/,
    "The backend toolkit could not prepare this command, so it did not run. Respect the reported blocker: wait for an in-progress acquisition or inspect toolkit status before retrying. Do not install an engine through the shell or bypass the sandbox.",
  ],
  [
    /^known-(?:destructive-operation|catastrophic-delete|catastrophic-find-delete|unrecoverable-git-clean)$/,
    "This destructive command is blocked for every agent and no approval unlocks it, so it did not run. Do not retry it another way; if it is really needed, give the owner the exact command to run themselves (if the match is only words in a message, reword them).",
  ],
  [
    /^known-gate-bypass$/,
    "Hooks and verification gates cannot be skipped (`--no-verify`, `-n`, `HUSKY=0`, `--no-hooks`), so the command did not run. Fix what the hook reports and rerun without the bypass; words such as `-n` or `-json` in a `git commit` message also match, so reword them.",
  ],
  [
    /^git-hygiene-dynamic-command$/,
    "`git add` and `git commit` commands cannot contain `$`, backticks, parentheses, redirects or heredocs (or `\\` inside double quotes), so the command did not run. Do not work around it; write the message literally, as in `git commit -m 'subject' -m 'body'`.",
  ],
  [
    /^git-hygiene-unsupported-shell-operator$/,
    "A single `|` or `&` cannot appear in a command that runs `git add` or `git commit`, so it did not run. Chain steps with `&&` or `;`, or run the rest in a separate call.",
  ],
  [
    /^git-hygiene-incomplete-command$/,
    "The command has an unclosed quote or a trailing `\\`, so it did not run. Close the quote and retry.",
  ],
  [
    /^git-hygiene-preceding-command-unbound$/,
    "When a call runs `git add` or `git commit`, every command except the last must be `cd <dir>`, `git add`, `git commit` or a read-only git command (status, diff, log, show, ls-files, rev-parse), so it did not run. Run the other commands in a separate call.",
  ],
  [
    /^git-hygiene-placement-environment$/,
    "`GIT_*` overrides are not allowed with `git add` or `git commit`, so the command did not run. Remove `GIT_*=` assignments from the command; if it has none, the session environment sets `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` or `GIT_CONFIG_*`, so report that to the owner.",
  ],
  [
    /^git-hygiene-cwd-(?:unparsed|acquisition)$/,
    "The directory for this git command must be one existing path, given by `workdir`, `cd <dir>` or `git -C <dir>`, so the command did not run. Check the path and retry.",
  ],
  [
    /^git-hygiene-global-option-unbound$/,
    "Only `-C <dir>` may come between `git` and `add` or `commit`, so the command did not run. Drop other global options such as `-c` or `--git-dir`, and run git commands that merely mention `add` or `commit` in a separate call.",
  ],
  [
    /^git-hygiene-message-unparsed$/,
    "`-m` needs a message after it, so the command did not run. Use `git commit -m 'subject'`.",
  ],
  [
    /^git-hygiene-stage-option-unbound$/,
    "The command used a `git add` or `git commit` option the guard does not accept, so it did not run. Use plain flags such as `git add <paths>` and `git commit -m '…'` (`-a`, `--amend`, `--allow-empty`, `-q` and `-s` also work); `-am`, `--no-edit`, `-F`, `--author`, `-p` and `commit -v` are refused.",
  ],
  [
    /^git-hygiene-managed-or-protected-data$/,
    "The command would stage or commit a managed or protected file (tool state such as `.techlead/` or audit and budget logs, caches, credentials, or a never-touch path), so it did not run. Stage explicit paths that leave it out and unstage it if it is already staged; only the owner may commit such files.",
  ],
  [
    /^git-hygiene-root-outside-project$/,
    "The repository this command would change is outside the current project, so it did not run. Run `git add` and `git commit` only inside this project; the owner can commit elsewhere.",
  ],
  [
    /^git-hygiene-(?:query-failed-or-overflow|path-acquisition)$/,
    "The guard could not list what this command would stage (not a git repository, a path outside it, or too many files), so it did not run. Check the directory and stage fewer, explicit paths.",
  ],
  [
    /^git-host-/,
    "On Windows a confined command cannot start git, so only one plain read-only git call (status, diff, log, show, rev-parse, rev-list, ls-files, grep, blame, branch or tag listing, remote -v, describe, cat-file, merge-base) runs on the host, with Orchestra's own flags, from a worktree whose git directory the command cannot write; this one did not run. Run such calls alone, without pipes, redirects, `;`, `&&`, `$`, `-c` or `-C` (git inside a compound command fails with `could not open '/dev/null'`). Orchestra has no git tool for writing commands (add, commit, checkout, fetch, push, ...): leave the changes in the worktree and report them.",
  ],
  [
    /^recognized-secret-output$/,
    "The tool ran, but its output contained a credential-shaped value (a private key, or an AWS, GitHub, Stripe or OpenAI key), so the output was discarded. Do not print secrets or try to reveal them another way; to check that one is set, test it without printing its value.",
  ],
  [
    /^output-inspection-budget$/,
    "The tool ran, but its output was too large or too deeply nested to scan for secrets, so it was discarded. Ask for a smaller result.",
  ],
  [
    /^project-never-touch$/,
    "The project's safety profile marks this path never-touch, so the call did not run. Leave it alone and do not reach it another way; only the owner can change the profile.",
  ],
  [
    /^protected-instruction-or-config-write$/,
    "The project's safety profile protects this instruction or config file, so nothing was written. Leave it, or ask the owner to make the change.",
  ],
  [
    /^write-outside-physical-roots$/,
    "Effective write roots respect project limits and any bound dispatch `writePaths`. This path is outside them, so nothing was written. A teammate must return a blocker naming the path and missing write scope; otherwise ask the owner. Do not widen an explicit packet's scope.",
  ],
  [
    /^defense-corpus-bulk-read$/,
    "The project's safety profile allows this file to be read only in slices, so nothing was read. Pass `limit` as a whole number from 1 to 400 and page with `offset`.",
  ],
  [
    /^transcript-context-budget$/,
    "This transcript file is larger than the project's transcript budget, so it was not read. Do not read it another way; ask the owner if you need it.",
  ],
  [
    /^invalid-patch-acquisition$/,
    "The patch could not be parsed, so nothing was applied. Fix the patch format and retry.",
  ],
  [
    /^missing-native-path$/,
    "The call names no file path the guard can check, so it did not run. Pass the file path argument.",
  ],
  [
    /^required-process-sandbox-unbound$/,
    "The project's safety profile requires commands to run in a process sandbox and this tool cannot, so it did not run. Run commands with the shell tool, or ask the owner.",
  ],
  [
    /^shell-read-sandbox-unavailable: /,
    "This agent's commands run only inside the OS sandbox that confines what they read, and this host could not start it, so the command did not run. Do not run it another way; report the reason to the owner.",
  ],
  [
    /^sandbox-environment-invalid-grants$/,
    "The host environment grant must name at most 64 exact variables and cannot enable runtime preload hooks. Ask the native host owner to correct the grant; tool arguments and project preferences cannot grant environment access.",
  ],
  [
    /^sandbox-environment-invalid-command$/,
    "The command environment contains an invalid name, value or runtime preload hook. Correct the command variables; they cannot change the host launcher before confinement.",
  ],
  [
    /^(?:required-process-sandbox-unavailable|sandbox-.+)$/,
    "The project's safety profile requires a process sandbox that could not be set up here, so the command did not run. Do not run it another way; report the reason to the owner.",
  ],
  [
    /^profile-(?:project-invalid|state-root-acquisition|project-root-acquisition|state-inside-project|stat-acquisition|not-file-or-overflow|path-acquisition|symlink-denied|changed-during-read|invalid|read-acquisition)$/,
    "The project's safety profile could not be loaded, so the call did not run. Do not work around it; report the reason to the owner, who can fix the profile.",
  ],
  [
    /^(?:filesystem-acquisition|binding-acquisition|path-acquisition(?:-.+)?|missing-native-binding|ask-before-native-binding-missing|write-root-(?:acquisition|stat|not-directory)|corpus-(?:stat-acquisition|not-file)|transcript-(?:stat-acquisition|not-file)|invalid-transcript-budget|output-inspection-acquisition|git-hygiene-(?:native-binding-missing|command-acquisition|project-acquisition|query-acquisition|root-acquisition))$/,
    "The safety guard hit an internal error and could not check this call, so it did not run. Do not retry it another way; report the reason to the owner.",
  ],
]

export type Invocation = {
  readonly tool: string
  readonly args: unknown
  readonly sessionID: string
  readonly callID: string
  /** Native host execution identity; optional for legacy callers. */
  readonly assistantMessageID?: string
  readonly agent?: string
  readonly directory?: string
  readonly projectID?: string
  readonly projectDirectory?: string
}

/**
 * A Session event installed hooks fire on: `session-start` once a new Session is stored and `session-idle` once a
 * drain settles, both after the event, and `prompt` before admission. The placement is the Session's Location.
 */
export type SessionEvent = {
  readonly operation: "session-start" | "prompt" | "session-idle"
  readonly sessionID: string
  readonly agent?: string
  readonly directory?: string
  readonly projectID?: string
  readonly projectDirectory?: string
  /** The prompt's text; hooks record only its sha256. */
  readonly text?: string
  /** Final prompt identity supplied by the host, never hook or model data. */
  readonly messageID?: string
}
