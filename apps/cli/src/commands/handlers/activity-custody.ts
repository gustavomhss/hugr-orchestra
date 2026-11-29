import { constants, type Stats } from "node:fs"
import { createHash, randomUUID } from "node:crypto"
import { chmod, lstat, mkdir, open, readFile, statfs, unlink } from "node:fs/promises"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import Net, { type Socket } from "node:net"
import path from "node:path"
import { Readable } from "node:stream"
import type { ActivityAttestationPreview } from "@orchestra/core/activity-attestation-preview"
import type { ActivityLandedEvidence } from "@orchestra/core/activity-landed-evidence"

const usage = "orchestra-activity-custody --root <absolute path> --socket </run/.../custody.sock>"
const diskFilesystems = new Set([0xef53, 0x58465342, 0x9123683e]) // ext, XFS, Btrfs

export async function launch(args: readonly string[]) {
  if (args.length === 1 && args[0] === "--help") {
    console.log(usage)
    return
  }
  if (process.platform !== "linux" || process.geteuid?.() !== 0)
    throw new Error("Activity custody requires an administrator-managed Linux service")
  if (args.length !== 4 || !["--root", "--socket"].every((flag) => args[0] === flag || args[2] === flag))
    throw new Error(usage)
  const root = args[args.indexOf("--root") + 1]!
  const socket = args[args.indexOf("--socket") + 1]!
  if (!isCanonical(root) || !isCanonical(socket) || !socket.startsWith("/run/") ||
    path.dirname(socket) === "/run" || Buffer.byteLength(socket) > 107)
    throw new Error(usage)

  await protectedParents(root)
  await protectedParents(path.dirname(socket), true)
  if (((await lstat(root)).mode & 0o077) !== 0)
    throw new Error("Activity custody root must be restricted to its owner")
  if (!diskFilesystems.has((await statfs(root)).type))
    throw new Error("Activity custody requires a supported disk-backed filesystem")
  if (await missingOrStat(socket)) throw new Error("Activity custody socket already exists. The service owner handles stale sockets.")

  // The privileged entry point does not load the ordinary CLI or its installation paths.
  process.umask(0o077)
  process.chdir(root)
  for (const name of Object.keys(process.env)) {
    if (/^ORCHESTRA_/i.test(name)) delete process.env[name]
  }
  const runtime = path.join(root, "runtime")
  for (const dir of ["", "config", "config/orchestra", "state", "state/orchestra", "data", "data/orchestra",
    "data/orchestra/log", "data/orchestra/repos", "cache", "cache/orchestra", "cache/orchestra/bin", "tmp", "tmp/orchestra"]) {
    const file = path.join(runtime, dir)
    await mkdir(file, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error
    })
    const info = await lstat(file)
    if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o077) !== 0)
      throw new Error("Unprotected activity custody runtime directory")
  }
  process.env.XDG_CONFIG_HOME = path.join(runtime, "config")
  process.env.XDG_STATE_HOME = path.join(runtime, "state")
  process.env.XDG_DATA_HOME = path.join(runtime, "data")
  process.env.XDG_CACHE_HOME = path.join(runtime, "cache")
  process.env.TMPDIR = path.join(runtime, "tmp")
  process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER = "strict"

  const { runMain } = await import("@effect/platform-node/NodeRuntime")
  const { Context, Effect, Layer, Option } = await import("effect")
  const { Omni } = await import("@orchestra/core/omni")
  const { ActivityStopPeer } = await import("@orchestra/core/activity-stop-peer")
  const native = Omni.locate()
  for (const file of [path.resolve(native.addon), path.resolve(native.supervisor)]) {
    await protectedParents(path.dirname(file))
    const info = await lstat(file)
    if (!info.isFile() || info.uid !== 0 || (info.mode & 0o022) !== 0)
      throw new Error("Activity custody requires a protected Omni installation")
  }
  Omni.configure({ addon: path.resolve(native.addon), supervisor: path.resolve(native.supervisor) })

  const { ActivityApplyLinux } = await import("@orchestra/core/activity-apply-linux")
  const { ActivityApplyService } = await import("@orchestra/core/activity-apply")
  const { ActivityRestoreService } = await import("@orchestra/core/activity-restore")
  const { ActivityEmptyLedger } = await import("@orchestra/core/activity-empty-ledger")
  const { ActivityEmptyLinux } = await import("@orchestra/core/activity-empty-linux")
  const { ActivityArmLedger } = await import("@orchestra/core/activity-arm")
  const { ActivityArmObjects } = await import("@orchestra/core/activity-arm-objects")
  const { ActivityCustodyProvision } = await import("@orchestra/core/activity-custody-provision")
  const { ActivityActionLedger } = await import("@orchestra/core/activity-action-ledger")
  const { ActivityArmProof } = await import("@orchestra/core/activity-arm-proof")
  const { ActivityAttestationLedger } = await import("@orchestra/core/activity-attestation-ledger")
  const attestationPreview = await import("@orchestra/core/activity-attestation-preview")
  const landedEvidence = await import("@orchestra/core/activity-landed-evidence")
  const { ActivityStopCredential } = await import("@orchestra/core/activity-stop-credential")
  const { ActivityStopBootstrap } = await import("@orchestra/core/activity-stop-bootstrap")
  const { ActivityPrivateChannelServer } = await import("@orchestra/server/activity-private-channel")
  const { ActivityPrivateChannel } = await import("@orchestra/schema/activity-private-channel")
  const { ArtifactCustodyChannel } = await import("@orchestra/core/capability/artifact/custody-channel")
  const { ArtifactProtectedWorktree } = await import("@orchestra/core/capability/artifact/protected-worktree")
  const { ActivityArtifactMove } = await import("@orchestra/core/activity-artifact-move")
  const { ActivityArtifactMoveLinux } = await import("@orchestra/core/activity-artifact-move-linux")
  const { LayerNode } = await import("@orchestra/core/effect/layer-node")
  const { AppProcess } = await import("@orchestra/core/process")
  const { Database } = await import("@orchestra/core/database/database")

  Effect.gen(function* () {
    yield* Effect.acquireRelease(Effect.tryPromise(() => lockCustodyRoot(root)), (lease) => Effect.sync(() => lease.close()))
    const protection = yield* Effect.promise(() => ActivityApplyLinux.open(root))
    if (!protection) return yield* Effect.fail(new Error("Activity custody protected root is unavailable"))

    const processContext = yield* Layer.build(LayerNode.compile(AppProcess.node))
    const config = yield* ActivityCustodyProvision.read(root, Context.get(processContext, AppProcess.Service))
    const filename = yield* Effect.tryPromise(() => databaseFile(root))
    const context = yield* Layer.build(Database.layerFromPath(filename))
    const database = Context.get(context, Database.Service)
    yield* database.db.run("PRAGMA synchronous = FULL")
    yield* ActivityCustodyProvision.install(database, config.registrations)

    const objects = ActivityArmObjects.make(database, config.git, { inspectProtectedSource: protection.inspectProtectedSource })
    const arm = ActivityArmLedger.make(database, { ...objects, maxSelection: 1 })
    const apply = ActivityApplyService.make(database, { authority: protection.authority(objects) })
    const registeredWorktrees = new Set(config.registrations.map((item) => item.worktree))
    const restoreAuthority = protection.restoreAuthority(registeredWorktrees)
    const restore = restoreAuthority ? ActivityRestoreService.make(database, { authority: restoreAuthority }) : undefined
    const emptyAuthority = yield* Effect.promise(() => ActivityEmptyLinux.open(root, registeredWorktrees))
    const empty = emptyAuthority ? ActivityEmptyLedger.make(database, { empty: emptyAuthority }) : undefined
    const actions = yield* ActivityActionLedger.make.pipe(Effect.provideService(Database.Service, database))
    const pairs = config.registrations.reduce((groups, registration) => {
      if (!registration.copyPairID) return groups
      const pair = groups.get(registration.copyPairID) ?? []
      pair.push(registration)
      groups.set(registration.copyPairID, pair)
      return groups
    }, new Map<string, (typeof config.registrations)[number][]>())
    const sources = new Map<string, ActivityLandedEvidence.Source>([...pairs].flatMap(([copyPairID, pair]) => {
      if (pair.length !== 2) return []
      const [primary, second] = pair.toSorted((left, right) => left.registrationID.localeCompare(right.registrationID))
      if (!primary || !second) return []
      return [[`landed-checkout-pair:${copyPairID}`, landedEvidence.ActivityLandedEvidence.registeredCheckoutSource({
        root,
        copyPairID,
        primaryRegistrationID: primary.registrationID,
        secondRegistrationID: second.registrationID,
        database,
        processService: Context.get(processContext, AppProcess.Service),
        actions,
        inspectUse: ActivityArmProof.inspectRegisteredCheckout,
      })] as const]
    }))
    const checkoutPairs = {
      list: () => Effect.gen(function* () {
        const current = yield* ActivityCustodyProvision.read(root, Context.get(processContext, AppProcess.Service))
        const groups = current.registrations.reduce((result, registration) => {
          if (!registration.copyPairID) return result
          const pair = result.get(registration.copyPairID) ?? []
          pair.push(registration)
          result.set(registration.copyPairID, pair)
          return result
        }, new Map<string, (typeof current.registrations)[number][]>())
        const pairs = [...groups].flatMap(([pairID, pair]) => {
          if (pair.length !== 2) return []
          const sorted = pair.toSorted((left, right) => left.registrationID.localeCompare(right.registrationID))
          return [{ pairID, primary: path.relative(root, sorted[0]!.worktree), second: path.relative(root, sorted[1]!.worktree) }]
        })
        return { pairs: pairs.slice(0, 24), partial: pairs.length > 24 }
      }),
      bind: (claim: import("@orchestra/schema/activity-attestation").ActivityAttestation.CheckoutClaim) => Effect.gen(function* () {
        const current = yield* ActivityCustodyProvision.read(root, Context.get(processContext, AppProcess.Service))
        const pair = current.registrations.filter((item) => item.copyPairID === claim.pairID)
          .toSorted((left, right) => left.registrationID.localeCompare(right.registrationID))
        if (pair.length !== 2) return undefined
        const checkout = yield* ActivityCustodyProvision.observeCheckoutPair({
          root, copyPairID: claim.pairID, primaryRegistrationID: pair[0]!.registrationID,
          secondRegistrationID: pair[1]!.registrationID, commitSHAs: claim.commitSHAs,
        }, database, Context.get(processContext, AppProcess.Service))
        if (!checkout?.observation.identity) return undefined
        return {
          targetID: checkout.observation.targetID,
          objectIdentity: checkout.observation.identity,
          directory: checkout.directory,
          commitSHAs: claim.commitSHAs,
          phrase: `I confirm commits ${claim.commitSHAs.join(", ")} have landed in ${checkout.directory}.`,
        }
      }),
    }
    const source: ActivityLandedEvidence.Source = {
      observe(request) {
        return sources.get(request.target.targetID)?.observe(request) ?? Effect.succeed(undefined)
      },
    }
    const landed = landedEvidence.ActivityLandedEvidence.make({ actions, source, refreshBeforeCapture: true })
    const attestation: NonNullable<Parameters<typeof ActivityPrivateChannelServer.acquire>[11]> | undefined = sources.size
      ? (verifyBootstrapApproval) => {
      const accepted = new Map<string, { preview: ActivityAttestationPreview.Preview; authorization: ActivityAttestationPreview.ApprovalRequest }>()
      const attestations = ActivityAttestationLedger.make(database, {
        verifyCurrent: ({ request }) => Effect.map(landed.readCurrent(request), (current) => current?.proof),
        verifyApproval: ({ request, authorization, target }) => Effect.gen(function* () {
          const decoded = attestationPreview.ActivityAttestationPreview.decodeApprovalRequest(authorization)
          if (Option.isNone(decoded)) return undefined
          const pending = accepted.get(decoded.value.previewID)
          if (!pending || JSON.stringify(pending.authorization) !== JSON.stringify(decoded.value) ||
            !attestationPreview.ActivityAttestationPreview.sameAttestationRequest(pending.preview.request, request) ||
            pending.preview.target.targetID !== target.targetID || pending.preview.target.generation !== target.generation ||
            pending.preview.objectIdentity !== target.identity) return undefined
          accepted.delete(decoded.value.previewID)
          return {
            actorID: "desktop-native-human",
            actorKind: "human" as const,
            approvalID: randomUUID(),
            approvedAt: Date.now(),
            authorizationDigest: createHash("sha256").update(JSON.stringify(decoded.value)).digest("hex"),
          }
        }),
      })
      return attestationPreview.ActivityAttestationPreview.make(attestations, {
        readCurrent: landed.readCurrent,
        verifyApproval: ({ preview, authorization }) => Effect.gen(function* () {
          for (const [previewID, pending] of accepted) {
            if (pending.preview.expiresAt <= Date.now()) accepted.delete(previewID)
          }
          const decoded = attestationPreview.ActivityAttestationPreview.decodeApprovalRequest(authorization)
          if (Option.isNone(decoded) || decoded.value.previewID !== preview.previewID || accepted.size >= 64 ||
            !(yield* verifyBootstrapApproval(preview, authorization))) return false
          accepted.set(preview.previewID, { preview: structuredClone(preview), authorization: decoded.value })
          return true
        }),
      })
      }
      : undefined
    const nativeBlob = yield* Effect.promise(() => Omni.protectedBlobLinux(root))
    const artifactMove: { current?: ReturnType<typeof ActivityArtifactMoveLinux.open> } = {}
    const artifact = nativeBlob ? yield* Effect.tryPromise(() => ArtifactProtectedWorktree.openProvisioned(root, nativeBlob,
      config.registrations.map((item) => ({ registrationID: item.registrationID, worktreeComponent: path.basename(item.worktree),
        projectID: item.projectID, directory: item.worktree, repository: item.repository })), (pins) => {
        artifactMove.current = ActivityArtifactMoveLinux.open(root, nativeBlob, pins,
          (authority) => ActivityArtifactMove.make(database, authority))
        return artifactMove.current?.store ?? nativeBlob
      })) : undefined
    const frame = yield* Effect.tryPromise((signal) => readCredential(process.stdin, signal, ActivityPrivateChannel.frameBytes))
    const secret = ActivityPrivateChannel.keyFromFrame(frame)
    if (!secret) return yield* Effect.fail(new Error("Invalid activity custody credential"))
    const artifactKey = ArtifactCustodyChannel.deriveKey(secret)
    const artifactHandler = ArtifactCustodyChannel.handler(artifactKey, artifact ?? {
      authorize: async () => false,
      publish: async () => { throw new Error("Artifact custody is not provisioned") },
      read: async () => { throw new Error("Artifact custody is not provisioned") },
    })
    artifactKey.fill(0)
    secret.fill(0)
    const input = Readable.from([Buffer.from(frame)])
    frame.fill(0)
    // Limit the signed response to operations provided by this custody process.
    const stopPath = ActivityStopBootstrap.consumeSocketPath(socket)
    const readPeer = Buffer.byteLength(stopPath) <= 107 && !(yield* Effect.tryPromise(() => missingOrStat(stopPath)))
      ? yield* Effect.promise(() => ActivityStopPeer.reader())
      : undefined
    const stopCredential = ActivityStopCredential.make()
    const extension = yield* Effect.tryPromise((signal) => ActivityPrivateChannelServer.acquire(
      input, signal, arm, undefined, empty, undefined, {
        ...apply,
        state: () => Effect.gen(function* () {
          const state = yield* apply.state()
          return { ...state, custodyPlan: yield* ActivityArmLedger.plan(database) }
        }),
      },
      (fingerprint) => claimCredential(root, fingerprint),
      restore,
      undefined,
      readPeer ? stopCredential : undefined,
      attestation,
      artifactMove.current,
      checkoutPairs,
    ))
    let artifactQueue = Promise.resolve()
    let artifactPending = 0
    if (readPeer) {
      const stopConnections = new Set<Socket>()
      const stopTasks = new Set<Promise<void>>()
      const stopServer = Net.createServer((connection) => {
        connection.on("error", () => connection.destroy())
        if (stopConnections.size >= 32) { connection.destroy(); return }
        // Bun exposes the descriptor on the raw net socket handle before HTTP wraps it.
        const handle: unknown = Reflect.get(connection, "_handle")
        const fd: unknown = (handle && typeof handle === "object" ? Reflect.get(handle, "fd") : undefined)
          ?? Reflect.get(connection, "fd")
        const peer = typeof fd === "number" && Number.isInteger(fd) && fd >= 0 ? readPeer(fd) : undefined
        if (!peer) { connection.destroy(); return }
        const frame = Buffer.alloc(ActivityStopBootstrap.maxConsumeBytes + 2)
        let size = 0
        const timer = setTimeout(() => connection.destroy(), 5_000)
        stopConnections.add(connection)
        connection.once("close", () => {
          frame.fill(0)
          clearTimeout(timer)
          stopConnections.delete(connection)
        })
        const receive = (bytes: Buffer) => {
          size += bytes.copy(frame, size, 0, Math.min(bytes.length, frame.length - size))
          if (size < 2) return
          const length = frame.readUInt16BE(0)
          if (length === 0 || length > ActivityStopBootstrap.maxConsumeBytes) { connection.destroy(); return }
          if (size < 2 + length) return
          // One length-prefixed request per connection. Close after its decision without reading another frame.
          connection.off("data", receive)
          connection.pause()
          const task = (async () => {
            try {
              const text = new TextDecoder("utf-8", { fatal: true }).decode(frame.subarray(2, 2 + length))
              const request = ActivityStopCredential.decodeConsume(JSON.parse(text))
              const accepted = request && await stopCredential.consume(request, peer)
              connection.end(accepted ? "1" : "0")
            } catch {
              connection.end("0")
            } finally {
              frame.fill(0)
            }
          })().finally(() => stopTasks.delete(task))
          stopTasks.add(task)
        }
        connection.on("data", receive)
      })
      const stopIdentity: { value?: Stats } = {}
      yield* Effect.addFinalizer(() => Effect.promise(async () => {
        const closing = new Promise<void>((resolve) => { stopServer.close(() => resolve()) })
        stopConnections.forEach((connection) => connection.destroy())
        await closing
        await Promise.allSettled(stopTasks)
        const current = await missingOrStat(stopPath)
        if (current && stopIdentity.value && current.dev === stopIdentity.value.dev && current.ino === stopIdentity.value.ino && current.isSocket())
          await unlink(stopPath)
      }))
      yield* Effect.tryPromise(async () => {
        await new Promise<void>((resolve, reject) => {
          stopServer.once("error", reject)
          stopServer.listen(stopPath, () => {
            stopServer.off("error", reject)
            resolve()
          })
        })
        stopIdentity.value = await lstat(stopPath)
        await chmod(stopPath, 0o666)
      }).pipe(Effect.uninterruptible)
    }
    const connections = new Set<Socket>()
    const requests = new Set<Promise<void>>()
    const server = createServer({
      headersTimeout: 5_000,
      requestTimeout: 8_000,
      connectionsCheckingInterval: 1_000,
      maxHeaderSize: 8_192,
    }, (input, output) => {
      const isArtifact = input.url === "/_orchestra-artifact-custody/v1"
      const admitted = isArtifact && input.method === "POST"
        ? artifactHandler.admit(new Request("http://localhost" + input.url, { method: "POST", headers: requestHeaders(input) }))
        : undefined
      if (isArtifact && !admitted) {
        output.writeHead(403, { connection: "close", "cache-control": "no-store" }).end()
        return
      }
      if (isArtifact && artifactPending >= 32) {
        output.writeHead(503, { connection: "close", "cache-control": "no-store" }).end()
        return
      }
      if (isArtifact) artifactPending++
      const run = () => respond(input, output, admitted || extension.handler,
        admitted ? 16 * 1024 * 1024 : ActivityPrivateChannelServer.maxBodyBytes)
      const task = (isArtifact ? artifactQueue.then(run) : run()).finally(() => {
        if (isArtifact) artifactPending--
        requests.delete(task)
      })
      if (isArtifact) artifactQueue = task.catch(() => undefined)
      requests.add(task)
    })
    server.maxConnections = 32
    server.maxRequestsPerSocket = 1
    server.on("connection", (connection) => {
      connections.add(connection)
      connection.once("close", () => connections.delete(connection))
    })
    server.on("checkContinue", (_input, output) => { output.writeHead(417).end() })

    yield* Effect.addFinalizer(() => Effect.promise(async () => {
      const closing = new Promise<void>((resolve) => { server.close(() => resolve()) })
      connections.forEach((connection) => connection.destroy())
      await closing
      // A disconnected client cannot interrupt an admitted durable Apply.
      await Promise.allSettled(requests)
    }))
    yield* Effect.tryPromise(() => new Promise<void>((resolve, reject) => {
      server.once("error", reject)
      server.listen(socket, () => {
        server.off("error", reject)
        chmod(socket, 0o666).then(resolve, reject)
      })
    })).pipe(Effect.uninterruptible)
    return yield* Effect.never
  }).pipe(Effect.scoped, runMain)
}

async function respond(
  input: IncomingMessage,
  output: ServerResponse,
  handler: (request: Request) => Promise<Response | undefined> | Response | undefined,
  maxBodyBytes: number,
) {
  if (output.destroyed || input.socket.destroyed) return
  const abort = new AbortController()
  output.once("close", () => abort.abort())
  try {
    const size = input.headers["content-length"]
    if (input.method !== "POST" || !input.url?.startsWith("/") || input.headers["transfer-encoding"] ||
      (size !== undefined && (!/^\d+$/.test(size) || Number(size) > maxBodyBytes))) {
      output.writeHead(403, { connection: "close", "cache-control": "no-store" }).end()
      return
    }
    const headers = requestHeaders(input)
    const options: RequestInit = { method: "POST", headers, signal: abort.signal }
    if (Number(size) > 0) {
      const data = new Uint8Array(Number(size))
      let offset = 0
      for await (const value of input) {
        const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value)
        if (offset + bytes.length > data.length) throw new Error("Invalid activity custody request size")
        data.set(bytes, offset)
        offset += bytes.length
      }
      if (offset !== data.length) throw new Error("Incomplete activity custody request")
      options.body = data
    }
    const response = await handler(new Request("http://localhost" + input.url, options))
    if (abort.signal.aborted) return
    if (!response) {
      output.writeHead(404, { connection: "close", "cache-control": "no-store" }).end()
      return
    }
    output.writeHead(response.status, { ...Object.fromEntries(response.headers), connection: "close" })
    output.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    if (abort.signal.aborted) return
    if (!output.headersSent) output.writeHead(500, { connection: "close", "cache-control": "no-store" })
    output.end()
  }
}

async function lockCustodyRoot(root: string) {
  const { Database } = await import("bun:sqlite")
  const filename = await databaseFile(root, "activity-custody-lock.sqlite")
  const lock = new Database(filename)
  try {
    lock.exec("BEGIN EXCLUSIVE")
    return lock
  } catch (error) {
    lock.close()
    throw new Error("Another Activity custody process controls this root", { cause: error })
  }
}

async function databaseFile(root: string, name = "activity-custody.sqlite") {
  const file = path.join(root, name)
  const directory = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
  try {
    const rootInfo = await directory.stat()
    const files = new Set([file, file + "-wal", file + "-shm", file + "-journal"])
    // A bind mount can report the same device as its parent. Check mountpoints as well as st_dev.
    const mountInfo = await readFile("/proc/self/mountinfo", "utf8")
    if (!mountInfo) throw new Error("Activity custody database mount information unavailable")
    for (const line of mountInfo.trimEnd().split("\n")) {
      const mountpoint = line.split(" ")[4]?.replace(/\\([0-7]{3})/g, (_match, octal: string) =>
        String.fromCharCode(Number.parseInt(octal, 8)))
      if (!mountpoint || files.has(mountpoint)) throw new Error("Activity custody database requires the custody root mount")
    }
    const requireProtected = (info: Stats) => {
      if (!info.isFile() || info.uid !== 0 || (info.mode & 0o077) !== 0 || info.nlink !== 1 || info.dev !== rootInfo.dev)
        throw new Error("Unprotected activity custody database file")
    }
    for (const candidate of files) {
      const info = await missingOrStat(candidate)
      if (info) requireProtected(info)
    }
    const handle = await open(file, constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600)
    try {
      requireProtected(await handle.stat())
    } finally {
      await handle.close()
    }
    const current = await lstat(root)
    if (current.dev !== rootInfo.dev || current.ino !== rootInfo.ino)
      throw new Error("Activity custody root changed during database setup")
    await directory.sync()
  } finally {
    await directory.close()
  }
  return file
}

async function claimCredential(root: string, fingerprint: string) {
  const directoryPath = path.join(root, "activity-credentials")
  await mkdir(directoryPath, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error
  })
  const info = await lstat(directoryPath)
  if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o077) !== 0 || info.dev !== (await lstat(root)).dev)
    throw new Error("Unprotected activity custody credential directory")
  const claimed = await open(path.join(directoryPath, fingerprint), "wx", 0o600).catch(() => {
    throw new Error("Activity custody requires a fresh credential each time it starts")
  })
  try {
    await claimed.sync()
  } finally {
    await claimed.close()
  }
  for (const location of [directoryPath, root]) {
    const directory = await open(location, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
    try {
      await directory.sync()
    } finally {
      await directory.close()
    }
  }
}

function isCanonical(file: string) {
  return path.isAbsolute(file) && path.resolve(file) === file && file !== "/" && !/[\u0000-\u001f\u007f]/.test(file)
}

async function protectedParents(directory: string, publicSearch = false) {
  const parents = ["/"]
  for (const part of directory.split("/").filter(Boolean)) parents.push(path.join(parents.at(-1)!, part))
  for (const parent of parents) {
    const info = await lstat(parent)
    if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o022) !== 0 || (publicSearch && (info.mode & 0o001) === 0))
      throw new Error("Unprotected activity custody path: " + parent)
  }
}

function missingOrStat(file: string) {
  return lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error
    return undefined
  })
}

async function readCredential(input: Readable, signal: AbortSignal, size: number) {
  const frame = new Uint8Array(size)
  return await new Promise<Uint8Array>((resolve, reject) => {
    let offset = 0
    let done = false
    const cleanup = () => {
      clearTimeout(timer)
      input.off("data", data)
      input.off("end", end)
      input.off("error", fail)
      input.off("close", close)
      signal.removeEventListener("abort", fail)
    }
    const fail = () => {
      if (done) return
      done = true
      cleanup()
      frame.fill(0)
      input.destroy()
      reject(new Error("Activity custody credential unavailable"))
    }
    const data = (chunk: Buffer | string) => {
      if (typeof chunk === "string" || offset + chunk.length > frame.length) return fail()
      frame.set(chunk, offset)
      offset += chunk.length
      chunk.fill(0)
    }
    const end = () => {
      if (offset !== frame.length) return fail()
      done = true
      cleanup()
      resolve(frame)
    }
    const close = () => { if (!input.readableEnded) fail() }
    const timer = setTimeout(fail, 5_000)
    input.on("data", data)
    input.once("end", end)
    input.once("error", fail)
    input.once("close", close)
    signal.addEventListener("abort", fail, { once: true })
    if (signal.aborted || input.destroyed) fail()
  })
}

function requestHeaders(input: IncomingMessage) {
  const headers = new Headers()
  for (const [name, value] of Object.entries(input.headers)) {
    if (value === undefined) continue
    for (const item of Array.isArray(value) ? value : [value]) headers.append(name, item)
  }
  return headers
}
