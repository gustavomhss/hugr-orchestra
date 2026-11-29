export * as ReviewOrtEval from "./ort-eval"

import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { lstat, mkdtemp, mkdir, open, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { ResearchProcess } from "../research-toolkit/process"
import { ToolSafetySandbox } from "../tool-safety-sandbox"
import { ToolSafetySandboxRuntime } from "../tool-safety-sandbox-runtime"
import { ReviewOrtJava } from "./ort-java"
import { ReviewOrtPayload } from "./ort-payload"
import { ReviewOrtProjection } from "./ort-projection"

// This is an evidence check, not a determination of licence compliance.
export const RULE = `val rules = ruleSet(ortResult) {
    packageRule("MISSING_LICENSE") {
        if (pkg.metadata.concludedLicense == null && pkg.metadata.declaredLicenses.isEmpty()) {
            error("Missing license", "Dependency has no concluded or declared license.")
        }
    }
}
ruleViolations += rules.violations
`
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
export const POLICY_SHA256 = hash(Buffer.from(RULE))
export const RUNTIME = { version: "99.3.0", target: "linux-x64",
  integrity: `sha256-${hash(Buffer.from(`ort:${ReviewOrtPayload.SHA256};java:${ReviewOrtJava.SHA256}`))}` } as const
let ready: { root: string; java: string; javaFiles: readonly ReviewOrtJava.Entry[];
  jars: readonly { name: string; sha256: string; bytes: number }[]; identity: { ortSha256: string; javaSha256: string; closureSha256: string } } | undefined

/** Host-only acquisition. No project input, downloads or project configuration enter a review execution. */
export const prepare = Effect.fn("ReviewOrtEval.prepare")(function* () {
  if (process.platform !== "linux" || process.arch !== "x64") return unavailable("ort-platform-unsupported")
  const root = yield* Effect.promise(() => mkdtemp(path.join(tmpdir(), "orchestra-ort-host-")).then((made) => realpath(made)).catch(() => undefined))
  if (!root) return unavailable("ort-preparation-directory-unavailable")
  const previous = ready
  ready = undefined
  if (previous) yield* Effect.promise(() => rm(previous.root, { recursive: true, force: true }))
  const jdk = yield* ReviewOrtJava.prepare(path.join(root, "jdk"))
  if (!jdk.ok) {
    yield* Effect.promise(() => rm(root, { recursive: true, force: true }))
    return unavailable(jdk.reason)
  }
  const payload = yield* Effect.tryPromise({ try: async () => {
    await mkdir(path.join(root, "ort"))
    return ReviewOrtPayload.stage(await ReviewOrtPayload.download(), path.join(root, "ort"))
  }, catch: () => "ort-payload-preparation-failed" }).pipe(Effect.catch(() => Effect.succeed(undefined)))
  if (!payload) {
    yield* Effect.promise(() => rm(root, { recursive: true, force: true }))
    return unavailable("ort-payload-preparation-failed")
  }
  const identity = { ortSha256: payload.archiveSha256, javaSha256: jdk.archiveSha256,
    closureSha256: hash(Buffer.from(JSON.stringify({ java: jdk.files, jars: payload.inventory }))) }
  ready = { root, java: jdk.executable, javaFiles: jdk.files, jars: payload.inventory, identity }
  return { status: "ready" as const, identity }
})

/** Input is an OrtResult; only a bounded subset of its package identity and license facts is projected. */
export const run = Effect.fn("ReviewOrtEval.run")(function* (request: { readonly document: Uint8Array }) {
  if (process.platform !== "linux" || process.arch !== "x64") return unavailable("ort-platform-unsupported")
  const document = Buffer.from(request.document)
  const projection = ReviewOrtProjection.project(document)
  if (!projection) return unavailable("ort-document-unqualified")
  const runtime = ready
  if (!runtime) return unavailable("ort-runtime-unprepared")
  if (!(yield* Effect.promise(() => matches(runtime)))) return unavailable("ort-runtime-changed")
  const root = yield* Effect.acquireRelease(
    Effect.promise(() => mkdtemp(path.join(tmpdir(), "orchestra-ort-input-")).then((made) => realpath(made)).catch(() => undefined)),
    (directory) => directory ? Effect.promise(() => rm(directory, { recursive: true, force: true })) : Effect.void,
  )
  if (!root) return unavailable("ort-projection-unavailable")
  const written = yield* Effect.promise(() => Promise.all([
    writeFile(path.join(root, "input.json"), projection, { flag: "wx", mode: 0o400 }),
    writeFile(path.join(root, "policy.rules.kts"), RULE, { flag: "wx", mode: 0o400 }),
  ]).then(() => true, () => false))
  if (!written) return unavailable("ort-projection-unavailable")
  const sandbox = yield* ToolSafetySandboxRuntime.resolve(false)
  if (sandbox.reason !== undefined) return unavailable(`ort-sandbox: ${sandbox.reason}`)
  if (!(yield* ToolSafetySandboxRuntime.seccomp(sandbox.directory))) return unavailable("ort-sandbox-seccomp-unavailable")
  const execution = yield* Effect.scoped(Effect.gen(function* () {
    const launch = yield* ToolSafetySandbox.confine({ command: runtime.java,
      args: ["-Xmx1024m", "--add-opens=java.base/java.io=ALL-UNNAMED", "--add-opens=java.base/sun.nio.ch=ALL-UNNAMED",
        "-XX:-UseBASE64Intrinsics", "-cp", path.join(runtime.root, "ort/lib/*"), "org.ossreviewtoolkit.cli.OrtMainKt",
        "evaluate", "--ort-file", path.join(root, "input.json"), "--rules-file", path.join(root, "policy.rules.kts")],
      cwd: root, env: { PATH: "/usr/bin:/bin", HOME: root, USERPROFILE: root, LANG: "C.UTF-8" },
      commandEnvironment: { ORT_CONFIG_DIR: root }, write: [], acquire: false })
    // confine prefixes Bun flags itself, and its pinned launcher also carries the same flags.
    const prefix = process.versions.bun ? ["--no-env-file", "--config=/dev/null", "--no-env-file", "--config=/dev/null",
      ToolSafetySandboxRuntime.cli(sandbox.directory)] : [ToolSafetySandboxRuntime.cli(sandbox.directory)]
    if (launch.command !== process.execPath || prefix.some((arg, index) => launch.args[index] !== arg))
      return { kind: "denied", reason: "ort-sandbox-unverified-launcher" } as const
    const scratch = launch.env.TMPDIR
    if (!scratch) return { kind: "denied", reason: "ort-sandbox-scratch-unavailable" } as const
    const env = Object.fromEntries(Object.entries(launch.env).filter((entry): entry is [string, string] => entry[1] !== undefined))
    const outcome = yield* ResearchProcess.run({ command: launch.command, args: launch.args, cwd: root,
      env: { ...env, ORT_DATA_DIR: scratch, JDK_JAVA_OPTIONS: `"-Djava.io.tmpdir=${scratch}" "-Duser.home=${scratch}"` },
      timeoutMs: 180_000, maxBytes: 1024 * 1024, maxRssBytes: 2 * 1024 * 1024 * 1024 })
    return { kind: "completed", outcome } as const
  })).pipe(Effect.catch((error) => Effect.succeed({ kind: "denied", reason: `ort-sandbox: ${error.reason}` } as const)))
  if (execution.kind === "denied") return unavailable(execution.reason)
  const raw = execution.outcome
  if (!(yield* Effect.promise(() => matches(runtime)))) return { status: "acquisition-error" as const, reason: "ort-runtime-changed", raw }
  const unchanged = yield* Effect.promise(() => Promise.all([readFile(path.join(root, "input.json")),
    readFile(path.join(root, "policy.rules.kts"))]).then(([data, policy]) => data.equals(projection) && policy.equals(Buffer.from(RULE)), () => false))
  if (!unchanged) return { status: "acquisition-error" as const, reason: "ort-projection-changed", raw }
  return replay(document, raw)
}, Effect.scoped)

/** Reinterpret the retained native outcome against the same immutable projection and policy. */
export function replay(document: Uint8Array, raw: ResearchProcess.Outcome) {
  const projection = ReviewOrtProjection.project(document)
  if (!projection) return unavailable("ort-document-unqualified")
  if (raw.failure || raw.timedOut || raw.memoryExceeded || raw.overflow || raw.stdout.truncated || raw.stderr.truncated ||
    raw.stdout.bytes !== raw.stdout.data.byteLength || raw.stderr.bytes !== raw.stderr.data.byteLength)
    return { status: "acquisition-error" as const, reason: "ort-evaluation-incomplete", raw }
  const stdout = raw.stdout.data.toString("utf8")
  const missing = ReviewOrtProjection.missing(projection)
  const reported = stdout.match(/The following (\d+) rule violations have been found:/)
  const status = missing === 0 && raw.exitCode === 0 && stdout.includes("No rule violations have been found.") &&
    !stdout.includes("MISSING_LICENSE") ? "pass" :
    missing !== undefined && missing > 0 && raw.exitCode === 2 && stdout.includes("MISSING_LICENSE") &&
    reported !== null && Number(reported[1]) === missing ? "fail" : undefined
  if (!status) return { status: "acquisition-error" as const, reason: "ort-output-invalid", raw }
  return { status, messages: status === "fail" ? ["Dependency has no concluded or declared license."] : [], raw,
    input: { documentSha256: hash(document), policySha256: POLICY_SHA256, projectionSha256: hash(projection) }, runtime: RUNTIME } as const
}

function unavailable(reason: string) { return { status: "not-run" as const, reason } }

async function matches(runtime: NonNullable<typeof ready>) {
  return Promise.all([
    ReviewOrtJava.inventory(path.join(runtime.root, "jdk")).then((files) => JSON.stringify(files) === JSON.stringify(runtime.javaFiles)),
    (async () => {
      const directory = path.join(runtime.root, "ort/lib")
      const names = (await readdir(directory)).sort()
      if (JSON.stringify(names) !== JSON.stringify(runtime.jars.map((entry) => entry.name))) return false
      return (await Promise.all(runtime.jars.map(async (entry) => {
        const file = path.join(directory, entry.name)
        const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
        try {
          const before = await handle.stat()
          const data = await handle.readFile()
          const after = await handle.stat()
          const named = await lstat(file)
          return before.isFile() && named.isFile() && !named.isSymbolicLink() && before.nlink === 1 &&
            before.dev === after.dev && before.ino === after.ino && before.ctimeMs === after.ctimeMs &&
            before.dev === named.dev && before.ino === named.ino && before.ctimeMs === named.ctimeMs &&
            data.byteLength === entry.bytes && hash(data) === entry.sha256
        } finally { await handle.close() }
      }))).every(Boolean)
    })(),
  ]).then((values) => values.every(Boolean), () => false)
}
