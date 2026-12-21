export * as PinnedArtifact from "./pinned-artifact"

import path from "path"
import { createHash } from "crypto"
import { access, chmod, mkdir, mkdtemp, rename, rm, writeFile } from "fs/promises"
import which from "which"
import { Effect, Schedule, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "./effect/layer-node"
import { AppProcess } from "./process"
import { ActivityQuarantineArchive } from "./activity-quarantine-archive"

// The host (never the model) installs pinned upstream artifacts. A download is checked against its pinned digest before
// any byte of it is written to disk, and the install directory only appears through one rename of a complete staging
// directory, so a reader sees either nothing or a finished install carrying `.complete`.

/** One pinned upstream download and the files it contributes to the install. */
export type Artifact = {
  readonly url: string
  /** Subresource-integrity digest of the download. */
  readonly integrity: `sha256-${string}` | `sha512-${string}`
  /** A `raw` download is the file itself, named by the last segment of the URL path. */
  readonly format: "tar.gz" | "zip" | "raw"
  /** Archive-relative sources moved to install-relative destinations. */
  readonly entries: ReadonlyArray<{ readonly from: string; readonly to: string; readonly executable?: boolean }>
}

/**
 * `cause` is one of `download:<status>` (`download:network` when no response arrived), `integrity-mismatch`,
 * `integrity-unsupported`, `extract`, `extractor-missing:<bin>`, `layout` or `filesystem`.
 */
export class Failed extends Schema.TaggedErrorClass<Failed>()("PinnedArtifactFailed", {
  cause: Schema.String,
}) {
  override get message() {
    return `Pinned artifact install failed: ${this.cause}`
  }
}

const DOWNLOAD_MS = 10 * 60_000
const EXTRACT_MS = 10 * 60_000

type PendingArchive = {
  captured: NonNullable<Awaited<ReturnType<typeof ActivityQuarantineArchive.capture>>>
  directory: string
  label: string
  preserve: boolean
}

/**
 * Download, verify and lay out every artifact in a staging dir, run `populate` over it, then move it into `directory`
 * in one rename.
 */
export const install = Effect.fn("PinnedArtifact.install")(function* (
  directory: string,
  artifacts: ReadonlyArray<Artifact>,
  populate?: (staging: string) => Effect.Effect<void, Failed>,
  notices: ReadonlyArray<Artifact> = [],
) {
  if (yield* installed(directory)) return directory
  const parent = path.dirname(directory)
  yield* step("filesystem", () => mkdir(parent, { recursive: true }))
  const staging = yield* step("filesystem", () => mkdtemp(path.join(parent, ".staging-")))
  const archives: PendingArchive[] = []
  yield* Effect.gen(function* () {
    for (const artifact of artifacts) {
      const verified = yield* download(artifact)
      yield* unpack(staging, verified, archives)
    }
    // Cargo's license inventory spans over a hundred downloads. Bound buffered files and keep extraction serial.
    const batch = 4
    for (let index = 0; index < notices.length; index += batch) {
      const verified = yield* Effect.forEach(notices.slice(index, index + batch), download, { concurrency: batch })
      for (const notice of verified) yield* unpack(staging, notice, archives)
    }
    if (populate) yield* populate(staging)
    yield* step("filesystem", () => writeFile(path.join(staging, ".complete"), ""))
    // A concurrent install may have renamed its staging dir first; its complete install wins.
    const published = yield* step("filesystem", () => rename(staging, directory)).pipe(
      Effect.as(true),
      Effect.catch((error) =>
        installed(directory).pipe(Effect.flatMap((done) => (done ? Effect.succeed(false) : Effect.fail(error)))),
      ),
    )
    if (!published) return
    yield* Effect.forEach(archives, (archive) => Effect.uninterruptible(Effect.promise(async () => {
      // Handoff reports any uncertainty once it calls custody. Earlier failures leave the archive disposable.
      const outcome = await ActivityQuarantineArchive.handoff(archive.captured, parent, archive.label).catch(() => "Refused")
      archive.preserve = outcome === "Unknown"
    })), { discard: true })
  }).pipe(Effect.ensuring(Effect.promise(async () => {
    await Promise.all([staging, ...archives.flatMap((archive) => archive.preserve ? [] : [archive.directory])]
      .map((directory) => rm(directory, { recursive: true, force: true })))
  })))
  return directory
})

export const installed = (directory: string) =>
  Effect.promise(() =>
    access(path.join(directory, ".complete")).then(
      () => true,
      () => false,
    ),
  )

const download = Effect.fnUntraced(function* (artifact: Artifact) {
  const separator = artifact.integrity.indexOf("-")
  const algorithm = artifact.integrity.slice(0, separator)
  if (algorithm !== "sha256" && algorithm !== "sha512") return yield* new Failed({ cause: "integrity-unsupported" })
  if (!artifact.entries.every((entry) => contained(entry.from) && contained(entry.to)))
    return yield* new Failed({ cause: "layout" })
  const extractor = artifact.format === "raw" ? undefined : command(artifact.format)
  if (extractor && !(yield* Effect.promise(() => which(extractor[0], { nothrow: true }))))
    return yield* new Failed({ cause: `extractor-missing:${extractor[0]}` })

  // A dropped connection can interrupt one of many notice downloads. Only repeat the read, within its original deadline.
  const deadline = AbortSignal.timeout(DOWNLOAD_MS)
  const bytes = yield* Effect.tryPromise({
    try: async (signal) => {
      const response = await fetch(artifact.url, { redirect: "follow", signal: AbortSignal.any([deadline, signal]) })
      if (!response.ok) throw new Failed({ cause: `download:${response.status}` })
      return new Uint8Array(await response.arrayBuffer())
    },
    catch: (error) => error instanceof Failed ? error : new Failed({ cause: "download:network" }),
  }).pipe(Effect.retry({
    times: 1,
    schedule: Schedule.spaced("500 millis"),
    while: (error) => error.cause === "download:network" && !deadline.aborted,
  }))
  // Nothing from the download reaches the disk before its digest matches the pin.
  if (createHash(algorithm).update(bytes).digest("base64") !== artifact.integrity.slice(separator + 1))
    return yield* new Failed({ cause: "integrity-mismatch" })

  return { artifact, extractor, bytes }
})

const unpack = Effect.fnUntraced(function* (
  staging: string,
  verified: Effect.Success<ReturnType<typeof download>>,
  archives: PendingArchive[],
) {
  const { artifact, extractor, bytes } = verified
  const allowCustody = !!extractor && ActivityQuarantineArchive.eligible(bytes.length)
  const directory = yield* step("filesystem", () => mkdtemp(path.join(allowCustody ? path.dirname(staging) : staging, ".unpack-")))
  let handoffPending = false
  yield* Effect.gen(function* () {
    const out = path.join(directory, "out")
    yield* step("filesystem", () => mkdir(out))
    yield* step("filesystem", () =>
      writeFile(
        extractor
          ? path.join(directory, `archive.${artifact.format}`)
          : path.join(out, path.posix.basename(new URL(artifact.url).pathname)),
        bytes,
        { flag: "wx" },
      ),
    )
    const archive = allowCustody
      ? yield* Effect.promise(() => ActivityQuarantineArchive.capture(path.join(directory, `archive.${artifact.format}`)).catch(() => undefined))
      : undefined
    if (extractor)
      yield* Effect.gen(function* () {
        const processService = yield* AppProcess.Service
        const result = yield* processService
          .run(
            ChildProcess.make(extractor[0], extractor.slice(1), {
              cwd: directory,
              env: process.env,
              forceKillAfter: "5 seconds",
            }),
            { timeout: EXTRACT_MS, maxOutputBytes: 64 * 1024 * 1024, maxErrorBytes: 64 * 1024 * 1024 },
          )
          .pipe(Effect.flatMap(AppProcess.requireSuccess))
        if (result.stdoutTruncated || result.stderrTruncated) return yield* new Failed({ cause: "extract" })
      }).pipe(
        Effect.provide(LayerNode.compile(AppProcess.node)),
        Effect.mapError(() => new Failed({ cause: "extract" })),
      )
    yield* Effect.forEach(
      artifact.entries,
      (entry) =>
        Effect.gen(function* () {
          const target = path.join(staging, entry.to)
          yield* step("filesystem", () => mkdir(path.dirname(target), { recursive: true }))
          yield* step("layout", () => rename(path.join(out, entry.from), target))
          if (entry.executable) yield* step("filesystem", () => chmod(target, 0o755))
        }),
      { discard: true },
    )
    if (archive) {
      yield* step("filesystem", () => rm(out, { recursive: true, force: true }))
      archives.push({ captured: archive, directory, label: path.posix.basename(new URL(artifact.url).pathname), preserve: false })
      handoffPending = true
    }
  }).pipe(Effect.ensuring(Effect.promise(() => handoffPending ? Promise.resolve() : rm(directory, { recursive: true, force: true }))))
})

/** The extractor argv, run in the unpack dir with the download saved as `archive.<format>`, writing into `out`. */
function command(format: "tar.gz" | "zip") {
  if (format === "tar.gz") return ["tar", "-xzf", "archive.tar.gz", "-C", "out"]
  if (process.platform !== "win32") return ["unzip", "-q", "-o", "archive.zip", "-d", "out"]
  // Windows ships bsdtar, which reads zip without PowerShell's startup; Expand-Archive measured 5-10x slower and
  // outlasted test timeouts on loaded runners. The absolute path skips Git for Windows' GNU tar, which cannot read zip.
  return [path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), "-xf", "archive.zip", "-C", "out"]
}

/** A relative path that stays inside the directory it is resolved against. */
function contained(relative: string) {
  const normal = path.normalize(relative)
  return normal !== "." && path.parse(normal).root === "" && !normal.split(path.sep).includes("..")
}

const step = <A>(cause: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: () => new Failed({ cause }) })
