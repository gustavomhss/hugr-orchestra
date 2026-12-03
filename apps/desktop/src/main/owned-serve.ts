import { randomUUID } from "node:crypto"
import { createServer } from "node:net"
import { request } from "node:http"
import { Option } from "effect"
import { ActivityStopBootstrap } from "@orchestra/core/activity-stop-bootstrap"
import { ActivityStopLocalTrust } from "@orchestra/core/activity-stop-local-trust"
import type { ActivityStopQueryAuthority } from "@orchestra/core/activity-stop-query-authority"
import { ActivityArm } from "@orchestra/schema/activity-arm"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { ActivityStop } from "@orchestra/schema/activity-stop"
import { ActivityStopQuery } from "@orchestra/schema/activity-stop-query"
import { ActivityEmpty } from "@orchestra/schema/activity-empty"
import { ActivityFreeze } from "@orchestra/schema/activity-freeze"
import { ActivityApply } from "@orchestra/schema/activity-apply"
import { ActivityMove } from "@orchestra/schema/activity-move"
import { ActivityRestore } from "@orchestra/schema/activity-restore"
import type { ActivityApplyClient, ActivityArmClient, ActivityEmptyClient, ActivityFreezeClient, ActivityRestoreClient, ActivityMoveClient, ActivityStopClient } from "./activity-arm-ipc"
import type { ActivityAttestationClient } from "./activity-attestation-ipc"
import type { ActivityStopQueryConfirmationSession } from "./activity-stop-query-confirmation"
import type { Readable } from "node:stream"
import { ArtifactBootstrap } from "@orchestra/core/capability/artifact/bootstrap"
import { DesktopExpectedCLIVersionEnv, DesktopOwnedListenerHint } from "@orchestra/core/installation/version"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { clearActivityCustodyEnvironment, type ActivityCustody } from "./activity-custody"
import { DesktopOmni } from "./omni-process"

// The desktop-owned V2 server: the bundled CLI as `orchestra serve`, a child of this app and its default server. It is
// not the shared background daemon.
// No electron import: index.ts resolves the CLI and the launch env, so this module runs under bun test.

type Logger = {
  log(message: string, meta?: Record<string, unknown>): void
  error(message: string, meta?: Record<string, unknown>): void
}

const HOSTNAME = "127.0.0.1"
// A server that exits fails the wait at once; this cap only ends a child that stays alive without ever answering. It is
// long because macOS scans a new unsigned executable on its first run, and that scan alone has taken about 30s.
const READY_TIMEOUT = 120_000
const STOP_TIMEOUT = 6_000
// When the desktop dies, omni stops the server tree with this much grace: the server needs it to stop the shells and
// MCP servers it started, through its own supervisor, before the forced step ends that supervisor too.
const TREE_GRACE = 5_000
const BACKOFF = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000]
// A child that served this long resets the backoff; a crash loop gives up after BACKOFF runs out.
const STABLE_AFTER = 60_000
// How many of the server's last output lines a startup failure quotes.
const FAILURE_TAIL = 15
// UTF-16 units: even four-byte code points fit within a 16 KiB emitted segment.
const OUTPUT_SEGMENT = 4096

export async function startOwnedServe(options: {
  logger: Logger
  privateActivityApproval?: boolean
  privateActivityHumanID?: string
  privateActivityOwnerID?: string
  /** Internal fixture adapter; never enabled by the packaged Desktop. */
  activityStopQueryHarness?: boolean
  custody?: ActivityCustody
  custodyRequired?: boolean
  /** The CLI executable, then any arguments before `serve`. */
  command: [string, ...string[]]
  expectedCliVersion?: string
  env: Record<string, string | undefined>
  /** The server's working directory, which is the Location of every request that names no directory. */
  cwd: string
  write: (stream: "stdout" | "stderr", message: string) => void
  /** Lifecycle witnesses for the packaged omni smoke: the server child's pid, then its exit and how it stopped. */
  onSpawn?: (pid: number | undefined) => void
  onEvent?: (name: string, data: Record<string, unknown>) => void
}) {
  const port = await freePort()
  const password = randomUUID()
  const url = `http://${HOSTNAME}:${port}`
  const env: Record<string, string | undefined> = {
    ...options.env,
    ORCHESTRA_CLIENT: "desktop",
    ORCHESTRA_SERVER_USERNAME: "orchestra",
    ORCHESTRA_SERVER_PASSWORD: password,
  }
  clearActivityCustodyEnvironment(env)
  delete env.ORCHESTRA_ACTIVITY_STOP_QUERY
  delete env[DesktopExpectedCLIVersionEnv]
  if (options.expectedCliVersion !== undefined) env[DesktopExpectedCLIVersionEnv] = options.expectedCliVersion
  const state = {
    child: undefined as DesktopOmni.Spawned | undefined,
    generation: undefined as AbortController | undefined,
    activityTasks: new Set<Promise<void>>(),
    activity: undefined as Promise<ActivityCustody["signer"] | undefined> | undefined,
    activitySession: undefined as { readonly id: string } | undefined,
    stopCredential: undefined as Promise<{ pid: number; startTicks: string; socketIdentity: string } | undefined> | undefined,
    stopReady: false,
    stopping: false,
    killed: false,
    failures: 0,
    closed: undefined as Promise<void> | undefined,
    restart: undefined as ReturnType<typeof setTimeout> | undefined,
  }
  const recent: string[] = []
  const write = (stream: "stdout" | "stderr", line: string) => {
    recent.push(line)
    if (recent.length > FAILURE_TAIL) recent.shift()
    options.write(stream, line)
  }

  const issueStopCredential = async (input: { sidecarSessionID: string; pid: number; startTicks: string; previewDigest: string; expiresAt: number }, socketIdentity: string, current: () => boolean, signal: AbortSignal) => {
    const custody = options.custody
    if (!custody || !current() || await ActivityStopLocalTrust.socketIdentity(custody.socketPath) !== socketIdentity ||
      await ActivityStopLocalTrust.processBirth(input.pid) !== input.startTicks || !current()) return undefined
    const body = JSON.stringify(input)
    const endpoint = ActivityPrivateChannel.stopCredentialIssuePath
    const nonce = ActivityPrivateChannel.applyNonce()
    const mac = await custody.signer.signArm("arm-request", endpoint, nonce, body)
    if (!current()) return undefined
    return (async () => {
      const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
        const req = request({ socketPath: custody.socketPath, path: endpoint, method: "POST", agent: false,
          signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]), headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac } }, (response) => {
          if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
          const chunks: Buffer[] = []
          let size = 0
          response.on("data", (chunk: Buffer) => {
            size += chunk.length
            if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
            chunks.push(chunk)
          })
          response.on("error", reject)
          response.on("end", () => {
            try { resolve({ body: new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
              mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined }) } catch (error) { reject(error) }
          })
        })
        req.on("error", reject)
        req.end(body)
      })
      if (!current() || !await custody.signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) ||
        await ActivityStopLocalTrust.socketIdentity(custody.socketPath) !== socketIdentity ||
        await ActivityStopLocalTrust.processBirth(input.pid) !== input.startTicks || !current() || input.expiresAt <= Date.now()) return undefined
      const value: unknown = JSON.parse(reply.body)
      return value && typeof value === "object" && "token" in value && typeof value.token === "string" && value.token.length > 0 ? value.token : undefined
    })().catch(() => undefined)
  }

  const launch = () => {
    state.generation?.abort()
    const generation = new AbortController()
    state.generation = generation
    const startedAt = Date.now()
    const args = [...options.command.slice(1), "serve", "--hostname", HOSTNAME, "--port", String(port)]
    if (options.privateActivityApproval) args.push(`--${ActivityPrivateChannel.option}`)
    const protectedStop = Boolean(options.privateActivityApproval && options.privateActivityHumanID && options.privateActivityOwnerID &&
      options.custody && process.platform === "linux" && process.getuid?.() && process.geteuid?.() && env.ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES?.trim())
    const child = DesktopOmni.spawn(options.command[0], args, {
      env, cwd: options.cwd, stdin: options.privateActivityApproval ? "pipe" : "closed", graceMs: TREE_GRACE,
    })
    state.child = child
    state.activitySession = { id: randomUUID() }
    state.activity = undefined
    state.stopCredential = undefined
    state.stopReady = false
    if (options.privateActivityApproval) {
      const secret = crypto.getRandomValues(new Uint8Array(32))
      const frame = options.privateActivityHumanID
        ? ActivityPrivateChannel.frame(secret, state.activitySession.id, options.privateActivityHumanID)
        : ActivityPrivateChannel.frame(secret)
      state.activity = ActivityPrivateChannel.signer(secret).catch(() => undefined).finally(() => {
        secret.fill(0)
      })
      if (!protectedStop) {
        const bootstrap = options.custody ? ArtifactBootstrap.encode(frame, options.custody.artifactKey, options.custody.socketPath) : frame
        child.stdin.end(bootstrap, () => { bootstrap.fill(0); frame.fill(0) })
      }
      else {
        const session = state.activitySession
        const custody = options.custody!
        const humanID = options.privateActivityHumanID!
        const current = () => state.child === child && state.activitySession === session && !state.stopping && !generation.signal.aborted
        state.stopCredential = new Promise((resolve) => {
          generation.signal.addEventListener("abort", () => { frame.fill(0); resolve(undefined) }, { once: true })
          child.once("spawn", () => {
            const task = (async () => {
              const pid = child.pid
              if (!pid || !current()) return undefined
              const [socketIdentity, startTicks] = await Promise.all([
                ActivityStopLocalTrust.socketIdentity(custody.socketPath), ActivityStopLocalTrust.processBirth(pid),
              ])
              if (!socketIdentity || !startTicks || !current()) return undefined
              const token = await issueStopCredential({ sidecarSessionID: session.id, pid, startTicks,
                previewDigest: ActivityStopBootstrap.bootstrapDigest({ sidecarSessionID: session.id, humanID }), expiresAt: Date.now() + 60_000 }, socketIdentity, current, generation.signal)
              if (!token || !current()) return undefined
              const wrapped = ActivityStopBootstrap.encode({ frame, socketPath: custody.socketPath, token })
              const bootstrap = ArtifactBootstrap.encode(wrapped, custody.artifactKey, custody.socketPath)
              child.stdin.end(bootstrap, () => { bootstrap.fill(0); wrapped.fill(0) })
              return { pid, startTicks, socketIdentity }
            })().catch(() => undefined).then(async (result) => {
              if (!result && current()) {
                const bootstrap = ArtifactBootstrap.encode(frame, custody.artifactKey, custody.socketPath)
                child.stdin.end(bootstrap, () => { bootstrap.fill(0); frame.fill(0) })
              }
              else frame.fill(0)
              resolve(result)
              if (!result || !current()) return
              // Reuse this generation's readiness. A second health poll used to outlive stop and startup failure.
              await readiness
              if (current() && await probeActivityApproval(generation.signal) && current() &&
                await ActivityStopLocalTrust.socketIdentity(custody.socketPath) === result.socketIdentity &&
                await ActivityStopLocalTrust.processBirth(result.pid) === result.startTicks && current()) state.stopReady = true
            }).catch(() => undefined).finally(() => { frame.fill(0); state.activityTasks.delete(task) })
            state.activityTasks.add(task)
          })
          child.once("error", () => { frame.fill(0); resolve(undefined) })
        })
      }
    }
    // Created at launch so a stop that lands between "exit" and "close" still waits for the drain.
    state.closed = new Promise<void>((resolve) => child.once("close", () => resolve()))
    // An omni child learns its pid asynchronously, so the witness waits for the spawn event.
    child.once("spawn", () => options.onSpawn?.(child.pid))
    // Keep a bounded witness, independent of the diagnostic tail, even across output segments.
    const listenerHint = new AbortController()
    const refusal = { newerDatabase: false, versionMismatch: false, stdout: "", stderr: "" }
    const newerDatabase = "newer Orchestra version"
    const versionMismatch = "Owned CLI executable version differs from its manifest"
    const record = (stream: "stdout" | "stderr", line: string) => {
      if (stream === "stdout" && line === DesktopOwnedListenerHint && process.platform === "darwin" &&
        options.expectedCliVersion !== undefined && state.child === child && !state.stopping && !generation.signal.aborted) {
        listenerHint.abort()
        return
      }
      const text = line.replaceAll(password, "[redacted]")
      const witness = refusal[stream] + line
      refusal.newerDatabase ||= witness.includes(newerDatabase)
      refusal.versionMismatch ||= witness.includes(versionMismatch)
      refusal[stream] = witness.slice(-(versionMismatch.length - 1))
      write(stream, text)
    }
    forward(child.stdout, (line) => record("stdout", line), password)
    forward(child.stderr, (line) => record("stderr", line), password)
    // A failed spawn emits error and never exit. Without this, health waits out the two-minute timeout
    // and the renderer never sees why the process did not start.
    const failed = new Promise<never>((_, reject) => {
      child.once("error", (error) => {
        if (state.child === child) {
          state.activity = undefined
          state.activitySession = undefined
        }
        options.logger.error("owned serve error", { message: error.message })
        reject(error instanceof Error ? error : new Error(String(error)))
        generation.abort()
      })
    })
    void failed.catch(() => undefined)
    const exited = new Promise<void>((resolve) =>
      child.once("exit", (code, signal) => {
        resolve()
        generation.abort(new Error("Owned serve exited before its health check passed"))
        if (state.child === child) {
          state.child = undefined
          state.activity = undefined
          state.activitySession = undefined
        }
        // The server answers the SIGTERM it was asked to stop on with the signal's exit status (143); that is an orderly
        // stop. A server that had to be killed, or that failed on its own, keeps its real status.
        const requested = state.stopping && !state.killed && (code === 143 || signal === "SIGTERM" || process.platform === "win32")
        options.onEvent?.("utility-exit", { utilityPID: child.pid, code: requested ? 0 : code })
        options.logger.log("owned serve exited", { code, signal, stopping: state.stopping })
      }),
    )
    // `close` is emitted before stdout/stderr emit "end", and forward flushes a partial line only on end.
    // Decide once both have ended, against this child's bounded refusal witness.
    const drained = { stdout: false, stderr: false, closed: false, decided: false }
    const decide = () => {
      if (drained.decided || !drained.closed || !drained.stdout || !drained.stderr) return
      drained.decided = true
      if (state.stopping) return
      // A database this build does not know will fail the same way on every start. Restarting only
      // hides that behind a health timeout.
      if (refusal.newerDatabase) {
        options.logger.error("owned serve will not restart: the database is newer than this build", { url })
        return
      }
      if (refusal.versionMismatch) {
        options.logger.error("owned serve will not restart: the CLI version differs from its manifest", { url })
        return
      }
      state.failures = Date.now() - startedAt > STABLE_AFTER ? 1 : state.failures + 1
      const wait = BACKOFF[state.failures - 1]
      if (wait === undefined) return options.logger.error("owned serve crash loop; not restarting", { url })
      options.logger.log("owned serve restarting", { attempt: state.failures, wait })
      state.restart = setTimeout(() => {
        if (!state.stopping) launch()
      }, wait).unref()
    }
    child.stdout.once("end", () => {
      drained.stdout = true
      decide()
    })
    child.stderr.once("end", () => {
      drained.stderr = true
      decide()
    })
    child.once("close", () => {
      drained.closed = true
      decide()
    })
    const startup = new AbortController()
    const signal = AbortSignal.any([generation.signal, startup.signal])
    const deadline = setTimeout(() => startup.abort(new Error(`Owned serve not healthy within ${READY_TIMEOUT}ms`)), READY_TIMEOUT)
    const expectedVersion = options.expectedCliVersion
    const trace = process.env.ORCHESTRA_DESKTOP_STARTUP_TRACE === "1" ? options.logger : undefined
    const readiness = Promise.race([
      process.platform === "darwin" && expectedVersion !== undefined
        ? pollOwnedServeHealth((attempt) => probeOwnedServeHealth(port, password, attempt, expectedVersion, trace), signal, listenerHint.signal)
        : poll(() => healthy(url, password, signal, expectedVersion), signal),
      exited.then(() => Promise.reject(new Error("Owned serve exited before its health check passed"))),
      failed,
    ]).finally(() => {
      clearTimeout(deadline)
      startup.abort()
    }).catch((error: unknown) => {
      generation.abort()
      throw error
    })
    // Restarted generations have no renderer waiter, but their protected bootstrap owns the same readiness.
    void readiness.catch(() => undefined)
    return { child, readiness }
  }

  options.logger.log("owned serve starting", { command: options.command, url })
  const first = launch()
  const health = first.readiness.catch((error: unknown) => {
    // The renderer shows this message, so it carries what the server last said about why it did not come up.
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(recent.length ? `${reason}\n\nLast server output:\n${recent.join("\n")}` : reason)
  })

  const stop = async () => {
    state.stopping = true
    state.activity = undefined
    state.activitySession = undefined
    state.generation?.abort()
    clearTimeout(state.restart)
    try {
      const child = state.child
      // Wait for "close", not "exit": the omni child still drains its output and reaps its tree after the exit, and the app
      // must not quit under that native work (on Windows it ends the process with a nonzero status). `state.child` is
      // cleared on "exit", so the close promise is kept apart from it.
      const closed = state.closed
      if (!closed) return
      if (!child) return void (await Promise.race([closed, delay(STOP_TIMEOUT)]))
      const exited = closed.then(() => "exited" as const)
      // SIGTERM goes to the server alone. Stopping its whole omni tree would also end the supervisor the server relies on
      // to reap the shells and MCP servers its tools started, and they would outlive it. Windows has no SIGTERM, and its
      // job object ends the tree.
      if (child.pid === undefined || process.platform === "win32") child.kill("SIGTERM")
      else process.kill(child.pid, "SIGTERM")
      const outcome = await Promise.race([exited, delay(STOP_TIMEOUT).then(() => "timeout" as const)])
      if (outcome === "exited") return options.onEvent?.("utility-stopped", {})
      options.onEvent?.("utility-watchdog", {})
      state.killed = true
      child.kill("SIGKILL")
    } finally {
      await Promise.all(state.activityTasks)
    }
  }

  const probeActivityApproval = async (signal?: AbortSignal) => {
    const child = state.child
    const activity = state.activity
    if (!child || !activity || state.stopping) return false
    const deadline = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(3000)])
    const current = () => state.child === child && state.activity === activity && !state.stopping && !deadline.aborted
    return (async () => {
      const signer = await activity
      if (!signer || !current()) return false
      const nonce = ActivityPrivateChannel.nonce()
      const mac = await signer.sign("probe-request", nonce)
      if (!current()) return false
      const response = await fetch(new URL(ActivityPrivateChannel.path, url), {
        method: "POST",
        headers: {
          [ActivityPrivateChannel.nonceHeader]: nonce,
          [ActivityPrivateChannel.macHeader]: mac,
        },
        redirect: "error",
        signal: deadline,
      })
      if (!current() || response.status !== 204) return false
      const valid = await signer.verify("probe-response", nonce, response.headers.get(ActivityPrivateChannel.macHeader))
      return current() && valid
    })().catch(() => false)
  }

  const openCustodyActivity = (kind: "arm" | "apply" | "restore" | "empty" | "move") => {
    const session = state.activitySession
    const activity = state.activity
    const custody = options.custody
    if ((kind === "restore" || kind === "empty" || kind === "move") && !custody) return undefined
    if (!session || state.stopping || (!custody && (options.custodyRequired || !activity))) return undefined
    const current = () => state.activitySession === session && !state.stopping
    const address = custody ? { socketPath: custody.socketPath } : { hostname: HOSTNAME, port }
    const post = (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      const deadline = AbortSignal.any([
        ...(signal ? [signal] : []),
        AbortSignal.timeout(endpoint === ActivityPrivateChannel.inspectArmPath ? 25_000 : 12_000),
      ])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = custody ? custody.signer : await activity
        const length = Buffer.byteLength(body)
        if (!signer || !valid() || length > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = kind === "arm" ? ActivityPrivateChannel.nonce() : ActivityPrivateChannel.applyNonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        const reply = await new Promise<{ body: string; mac: string | string[] | undefined }>((resolve, reject) => {
          const req = request({
            ...address,
            path: endpoint,
            method: "POST",
            agent: false,
            signal: deadline,
            headers: {
              "content-type": "application/json",
              "content-length": length,
              [ActivityPrivateChannel.nonceHeader]: nonce,
              [ActivityPrivateChannel.macHeader]: mac,
            },
          }, (response) => {
            if (response.statusCode !== 200) {
              response.destroy()
              reject(new Error("Invalid response"))
              return
            }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) {
                response.destroy(new Error("Response too large"))
                return
              }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({
                  body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)),
                  mac: response.headers[ActivityPrivateChannel.macHeader],
                })
              } catch (error) {
                reject(error)
              }
            })
          })
          req.on("error", reject)
          req.end(body)
        })
        if (!valid() || typeof reply.mac !== "string" ||
          !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac, reply.body) || !valid()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return { current, post }
  }

  const openActivityArm = (): ActivityArmClient | undefined => {
    const client = openCustodyActivity("arm")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async inspect(signal) {
        const result = ActivityArm.decodePlanSnapshot(await client.post(ActivityPrivateChannel.inspectArmPath, "{}", signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityArm.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityArm.decodePreview(await client.post(ActivityPrivateChannel.previewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityArm.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityArm.decodeReceipt(await client.post(ActivityPrivateChannel.confirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityApply = (): ActivityApplyClient | undefined => {
    const client = openCustodyActivity("apply")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async read(signal) {
        const result = ActivityApply.decodeState(await client.post(ActivityPrivateChannel.applyStatePath, "{}", signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityApply.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityApply.decodePreview(await client.post(ActivityPrivateChannel.applyPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityApply.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityApply.decodeReceipt(await client.post(ActivityPrivateChannel.applyConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityMove = (): ActivityMoveClient | undefined => {
    const client = openCustodyActivity("move")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async read(request, signal) {
        const result = ActivityMove.decodeSnapshot(await client.post(ActivityPrivateChannel.moveStatePath, JSON.stringify(request), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityMove.decodePreviewRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityMove.decodePreview(await client.post(ActivityPrivateChannel.movePreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityMove.decodeConfirmRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityMove.decodeReceipt(await client.post(ActivityPrivateChannel.moveConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityRestore = (): ActivityRestoreClient | undefined => {
    const client = openCustodyActivity("restore")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async read(request, signal) {
        const result = ActivityRestore.decodeState(await client.post(ActivityPrivateChannel.restoreStatePath, JSON.stringify(request ?? {}), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityRestore.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityRestore.decodePreview(await client.post(ActivityPrivateChannel.restorePreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityRestore.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityRestore.decodeReceipt(await client.post(ActivityPrivateChannel.restoreConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityAttestation = (): ActivityAttestationClient | undefined => {
    const custody = options.custody
    if (!custody) return undefined
    const client = openCustodyActivity("arm")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async pairs(signal) {
        const result = ActivityAttestation.decodeCheckoutPairs(await client.post(ActivityPrivateChannel.attestPairsPath, "{}", signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async bind(claim, signal) {
        const decoded = ActivityAttestation.decodeCheckoutClaim(claim)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityAttestation.decodeCheckoutBinding(await client.post(ActivityPrivateChannel.attestBindPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() && result.value.targetID === `landed-checkout-pair:${claim.pairID}` &&
          JSON.stringify(result.value.commitSHAs) === JSON.stringify(claim.commitSHAs) ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityAttestation.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityAttestation.decodePreview(await client.post(ActivityPrivateChannel.attestPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async authorize(preview) {
        if (!client.current()) return undefined
        return { previewID: preview.previewID, signature: await custody.signer.signAttestation(preview) }
      },
      async approve(previewID, authorization, signal) {
        const decoded = ActivityAttestation.decodeApprovalRequest(authorization)
        if (Option.isNone(decoded) || decoded.value.previewID !== previewID) return undefined
        return client.post(ActivityPrivateChannel.attestApprovePath, JSON.stringify(decoded.value), signal)
      },
      async confirm(confirmation, signal) {
        const decoded = ActivityAttestation.decodeApprovalRequest(confirmation)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityAttestation.decodeReceipt(await client.post(ActivityPrivateChannel.attestConfirmPath,
          JSON.stringify({ previewID: decoded.value.previewID }), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityStop = (): ActivityStopClient | undefined => {
    if (process.platform !== "win32" &&
      !(process.platform === "linux" && Boolean(env.ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES?.trim()))) return undefined
    const child = state.child
    const activity = state.activity
    if (!child || !activity || state.stopping) return undefined
    const current = () => state.child === child && state.activity === activity && !state.stopping
    const post = async (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      const deadline = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(3000)])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = await activity
        if (!signer || !valid() || Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = ActivityPrivateChannel.nonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
          const req = request({ hostname: HOSTNAME, port, path: endpoint, method: "POST", agent: false, signal: deadline, headers: {
            "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac,
          } }, (response) => {
            if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({ body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)), mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined })
              } catch (error) { reject(error) }
            })
          })
          req.on("error", reject)
          req.end(body)
        })
        if (!valid() || !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) || !valid()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return {
      async preview(input, signal) {
        const decoded = ActivityStop.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityStop.decodePreview(await post(ActivityPrivateChannel.stopPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityStop.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityStop.decodeReceipt(await post(ActivityPrivateChannel.stopConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
    }
  }

  // Main-only seam. Keep it out of IPC/preload until a sidecar adapter can authenticate this proof domain.
  const openActivityStopQueryConfirmation = (): ActivityStopQueryConfirmationSession | undefined => {
    const child = state.child
    const generation = state.generation
    const activity = state.activity
    const session = state.activitySession
    const credential = state.stopCredential
    const harness = options.activityStopQueryHarness === true && !options.custody && !options.custodyRequired
    if (!child || !generation || !activity || !session || (!harness && (!credential || !state.stopReady)) || !options.privateActivityHumanID || !options.privateActivityOwnerID || state.stopping) return undefined
    const current = () => state.child === child && state.generation === generation && !generation.signal.aborted &&
      state.activity === activity && state.activitySession === session && (harness || state.stopReady) && !state.stopping
    const trusted = async () => {
      if (harness) return current()
      const binding = await credential
      return Boolean(binding && options.custody && current() &&
        await ActivityStopLocalTrust.socketIdentity(options.custody.socketPath) === binding.socketIdentity &&
        await ActivityStopLocalTrust.processBirth(binding.pid) === binding.startTicks && current())
    }
    const post = async (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      const deadline = AbortSignal.any([generation.signal, ...(signal ? [signal] : []), AbortSignal.timeout(3000)])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = await activity
        if (!signer || !valid() || !await trusted() || Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = ActivityPrivateChannel.applyNonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
          const req = request({ hostname: HOSTNAME, port, path: endpoint, method: "POST", agent: false, signal: deadline, headers: {
            "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac,
          } }, (response) => {
            if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({ body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)),
                  mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined })
              } catch (error) { reject(error) }
            })
          })
          req.on("error", reject)
          req.end(body)
        })
        if (!valid() || !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) || !valid() || !await trusted()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return {
      isCurrent: current,
      isAvailable: trusted,
      humanID: options.privateActivityHumanID,
      ownerID: options.privateActivityOwnerID,
      sidecarSessionID: session.id,
      async preview(input, signal) {
        const decoded = ActivityStopQuery.decodePreviewRequest({ ownerID: input.ownerID, instanceID: session.id, query: input.query })
        if (Option.isNone(decoded)) return undefined
        const result = ActivityStopQuery.decodePreview(await post(ActivityPrivateChannel.stopQueryPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityStopQuery.decodeConfirmation(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityStopQuery.decodeResult(await post(ActivityPrivateChannel.stopQueryConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async verifyProof(input, endpoint) {
        if (!current()) return false
        const signer = await activity
        if (!signer || !current()) return false
        return signer.verifyArm("arm-request", endpoint, input.nonce, input.mac, input.body)
      },
      async affirm(input: { readonly preview: ActivityStopQueryAuthority.Preview; readonly humanID: string }) {
        if (!current() || input.humanID !== options.privateActivityHumanID || !validHumanID(input.humanID) || !Number.isSafeInteger(input.preview.expiresAt) ||
          input.preview.expiresAt <= Date.now() || input.preview.expiresAt > Date.now() + 60_000) return undefined
        const signer = await activity
        const binding = await credential
        if (!signer || (!harness && !binding) || !current() || input.preview.expiresAt <= Date.now()) return undefined
        const token = binding ? await issueStopCredential({ sidecarSessionID: session.id, pid: binding.pid, startTicks: binding.startTicks,
          previewDigest: ActivityStopBootstrap.approvalDigest({ sidecarSessionID: session.id, humanID: input.humanID, preview: input.preview }),
          expiresAt: input.preview.expiresAt }, binding.socketIdentity, current, generation.signal) : undefined
        if ((!harness && !token) || !current() || input.preview.expiresAt <= Date.now()) return undefined
        const nonce = ActivityPrivateChannel.nonce()
        const body = JSON.stringify({
          version: "orchestra.activity.stop-query-human.v1",
          sidecarSessionID: session.id,
          decision: "affirmative",
          humanID: input.humanID,
          preview: structuredClone(input.preview),
        })
        if (Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const mac = await signer.signArm("arm-request", ActivityPrivateChannel.stopQueryHumanPath, nonce, body)
        if (!current() || input.preview.expiresAt <= Date.now()) return undefined
        return {
          token: input.preview.token,
          humanID: input.humanID,
          proof: { version: "orchestra.activity.stop-query-human.v1", sidecarSessionID: session.id, nonce, body, mac, ...(token ? { credential: token } : {}) },
          selected: structuredClone(input.preview.selected),
          kept: structuredClone(input.preview.kept),
        }
      },
    }
  }

  const openActivityEmpty = (): ActivityEmptyClient | undefined => {
    if (process.platform === "linux") {
      const client = openCustodyActivity("empty")
      if (!client) return undefined
      return {
        isCurrent: client.current,
        async read(input, signal) {
          const decoded = ActivityEmpty.decodeRequest(input)
          if (Option.isNone(decoded)) return undefined
          const result = ActivityEmpty.decodeSnapshot(await client.post(ActivityPrivateChannel.emptyStatePath, JSON.stringify(decoded.value), signal))
          return Option.isSome(result) && client.current() ? result.value : undefined
        },
        async preview(input, signal) {
          const decoded = ActivityEmpty.decodeRequest(input)
          if (Option.isNone(decoded)) return undefined
          const result = ActivityEmpty.decodePreview(await client.post(ActivityPrivateChannel.emptyPreviewPath, JSON.stringify(decoded.value), signal))
          return Option.isSome(result) && client.current() ? result.value : undefined
        },
        async confirm(input, signal) {
          const decoded = ActivityEmpty.decodeConfirm(input)
          if (Option.isNone(decoded)) return undefined
          const result = ActivityEmpty.decodeReceipt(await client.post(ActivityPrivateChannel.emptyConfirmPath, JSON.stringify(decoded.value), signal))
          return Option.isSome(result) && client.current() ? result.value : undefined
        },
      }
    }
    if (process.platform !== "win32") return undefined
    const child = state.child
    const activity = state.activity
    if (!child || !activity || state.stopping) return undefined
    const current = () => state.child === child && state.activity === activity && !state.stopping
    const post = async (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      const deadline = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(3000)])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = await activity
        if (!signer || !valid() || Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = ActivityPrivateChannel.nonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
          const req = request({ hostname: HOSTNAME, port, path: endpoint, method: "POST", agent: false, signal: deadline, headers: {
            "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac,
          } }, (response) => {
            if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({ body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)), mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined })
              } catch (error) { reject(error) }
            })
          })
          req.on("error", reject)
          req.end(body)
        })
        if (!valid() || !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) || !valid()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return {
      isCurrent: current,
      async read(input, signal) {
        const decoded = ActivityEmpty.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const reply = await post(ActivityPrivateChannel.emptyStatePath, JSON.stringify(decoded.value), signal)
        const result = ActivityEmpty.decodeSnapshot(reply)
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityEmpty.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityEmpty.decodePreview(await post(ActivityPrivateChannel.emptyPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityEmpty.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityEmpty.decodeReceipt(await post(ActivityPrivateChannel.emptyConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
    }
  }

  const openActivityFreeze = (): ActivityFreezeClient | undefined => {
    if (process.platform !== "linux") return undefined
    const child = state.child
    const activity = state.activity
    if (!child || !activity || state.stopping) return undefined
    const current = () => state.child === child && state.activity === activity && !state.stopping
    const post = async (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      // Confirmation can make three Omni requests, each with a 10-second reply deadline.
      const timeout = endpoint === ActivityPrivateChannel.freezeConfirmPath ? 35_000 : 12_000
      const deadline = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(timeout)])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = await activity
        if (!signer || !valid() || Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = ActivityPrivateChannel.nonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
          const req = request({ hostname: HOSTNAME, port, path: endpoint, method: "POST", agent: false, signal: deadline, headers: {
            "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac,
          } }, (response) => {
            if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({ body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)), mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined })
              } catch (error) { reject(error) }
            })
          })
          req.on("error", reject)
          req.end(body)
        })
        if (!valid() || !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) || !valid()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return {
      isCurrent: current,
      async read(input, signal) {
        const decoded = ActivityFreeze.decodeRead(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityFreeze.decodeState(await post(ActivityPrivateChannel.freezeStatePath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityFreeze.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityFreeze.decodePreview(await post(ActivityPrivateChannel.freezePreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityFreeze.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityFreeze.decodeReceipt(await post(ActivityPrivateChannel.freezeConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
    }
  }

  const initialChildCurrent = () => state.child === first.child && state.activitySession !== undefined && !state.stopping
  return { url, username: "orchestra", password, listener: { stop }, health: { wait: health, initialChildCurrent }, probeActivityApproval, openActivityArm,
    openActivityStop, openActivityStopQueryConfirmation, openActivityEmpty, openActivityFreeze, openActivityApply, openActivityRestore, openActivityMove, openActivityAttestation }
}

function validHumanID(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && value.trim() === value
}

/** The server a launch uses, from `ORCHESTRA_SIDECAR`: the desktop-owned child unless "shared" asks for the shared daemon. */
export function sidecarMode(value: string | undefined) {
  if (value === "shared") return "shared" as const
  return "owned" as const
}

async function healthy(url: string, password: string, signal: AbortSignal, expectedVersion?: string) {
  return fetch(new URL("/api/health", url), {
    headers: { authorization: `Basic ${Buffer.from(`orchestra:${password}`).toString("base64")}` },
    signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
  }).then(
    async (response) => {
      if (!response.ok || expectedVersion === undefined) return response.ok
      return matchesHealthVersion(await response.json().catch(() => undefined), expectedVersion)
    },
    () => false,
  )
}

export function probeOwnedServeHealth(port: number, password: string, signal: AbortSignal, expectedVersion: string, trace?: Logger) {
  const started = trace ? performance.now() : 0
  let connectMs: number | undefined
  let headersMs: number | undefined
  let status: number | undefined
  const elapsed = () => Math.round(performance.now() - started)
  const attempt = AbortSignal.any([signal, AbortSignal.timeout(3000)])
  return new Promise<string | undefined>((resolve) => {
    const state = { responseStarted: false }
    const failed = () => { if (!attempt.aborted) resolve(undefined) }
    const req = request({
      hostname: HOSTNAME,
      port,
      path: "/api/health",
      method: "GET",
      agent: false,
      auth: `orchestra:${password}`,
      signal: attempt,
    }, (response) => {
      state.responseStarted = true
      status = response.statusCode
      if (trace) headersMs = elapsed()
      response.once("error", failed)
      // An incomplete response's close ends that response even when its request closed before its body.
      response.once("close", () => { if (!response.complete) resolve(undefined) })
      if (status === undefined || status < 200 || status >= 300) {
        response.destroy()
        return failed()
      }
      const chunks: Buffer[] = []
      let bytes = 0
      response.on("data", (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > 16_384) {
          response.destroy()
          return failed()
        }
        chunks.push(chunk)
      })
      response.once("end", () => {
        if (!response.complete) return failed()
        resolve(Buffer.concat(chunks).toString("utf8"))
      })
    })
    if (trace) req.once("socket", (socket) => socket.once("connect", () => { connectMs = elapsed() }))
    req.once("error", failed)
    // Bun can close the request before the response body ends. Once a response starts, its end or close owns settlement.
    req.once("close", () => { if (!state.responseStarted) resolve(undefined) })
    req.end()
  })
    .then((body): unknown => body === undefined ? undefined : JSON.parse(body))
    .catch(() => undefined)
    .then((body) => matchesHealthVersion(body, expectedVersion))
    .finally(() => trace?.log("owned serve health probe", { connectMs, headersMs, elapsedMs: elapsed(), status }))
}

function matchesHealthVersion(health: unknown, expectedVersion: string) {
  if (!health || typeof health !== "object" || !("healthy" in health) || health.healthy !== true || !("version" in health)) return false
  if (health.version !== expectedVersion) throw new Error("Owned CLI reported a different health version than its manifest")
  return true
}

/** The one-shot hint only interrupts the old attempt; a fresh authenticated probe still decides readiness. */
export async function pollOwnedServeHealth(check: (signal: AbortSignal) => Promise<boolean>, signal: AbortSignal, hint: AbortSignal) {
  const beforeHint = AbortSignal.any([signal, hint])
  while (!beforeHint.aborted) {
    if (await check(beforeHint)) return
    if (beforeHint.aborted) break
    await delay(100, beforeHint).catch((error: unknown) => {
      if (!hint.aborted || signal.aborted) throw error
    })
  }
  signal.throwIfAborted()
  return poll(() => check(signal), signal)
}

async function poll(check: () => Promise<boolean>, signal: AbortSignal) {
  while (!signal.aborted) {
    if (await check()) return
    await delay(100, signal)
  }
  signal.throwIfAborted()
}

function forward(stream: Readable, write: (line: string) => void, password: string) {
  const buffer = { text: "" }
  stream.setEncoding("utf8")
  stream.on("data", (chunk: string) => {
    buffer.text += chunk
    for (;;) {
      const newline = buffer.text.indexOf("\n")
      // Hold a secret-length suffix until the next chunk, so redaction cannot straddle an emitted segment.
      if (newline < 0 && buffer.text.length < OUTPUT_SEGMENT + password.length) return
      let end = newline >= 0 && newline <= OUTPUT_SEGMENT ? newline : OUTPUT_SEGMENT
      const secret = buffer.text.lastIndexOf(password, end)
      if (secret >= 0 && secret < end && secret + password.length > end) end = secret
      const line = buffer.text.slice(0, end).replace(/\r$/, "")
      buffer.text = buffer.text.slice(end + (end === newline ? 1 : 0))
      if (line.trim()) write(line)
    }
  })
  stream.on("end", () => {
    while (buffer.text.length) {
      let end = Math.min(OUTPUT_SEGMENT, buffer.text.length)
      const secret = buffer.text.lastIndexOf(password, end)
      if (secret >= 0 && secret < end && secret + password.length > end) end = secret
      const line = buffer.text.slice(0, end)
      buffer.text = buffer.text.slice(end)
      if (line.trim()) write(line)
    }
  })
}

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const socket = createServer()
    socket.on("error", reject)
    socket.listen(0, HOSTNAME, () => {
      const address = socket.address()
      socket.close(() =>
        typeof address === "object" && address ? resolve(address.port) : reject(new Error("Failed to get port")),
      )
    })
  })
}

function delay(ms: number, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.reject(signal.reason)
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort)
      resolve()
    }, ms)
    signal?.addEventListener("abort", abort, { once: true })
  })
}
