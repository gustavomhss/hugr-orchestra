export * as ActivityCustodyProvision from "./activity-custody-provision"

import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { lstat, open, opendir, realpath } from "node:fs/promises"
import path from "node:path"
import { and, eq } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { Project } from "@orchestra/schema/project"
import { ActivityActionLedger } from "./activity-action-ledger"
import { ActivityCustodyCheckout } from "./activity-custody-checkout"
import { ActivityActionLedgerTable } from "./activity-action-ledger.sql"
import { ActivityApplyTable } from "./activity-apply.sql"
import { ActivityArmTable } from "./activity-arm.sql"
import { Database } from "./database/database"
import type { AppProcess } from "./process"
import { ProjectDirectoryTable, ProjectTable } from "./project/sql"
import { AbsolutePath } from "./schema"

const component = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/))
const Manifest = Schema.Array(Schema.Struct({
  projectID: Project.ID.check(Schema.isPattern(/^[^\u0000-\u001f\u007f]{1,128}$/)),
  repository: component,
  worktree: component,
  copyPairID: Schema.optional(component),
}))
const decodeManifest = Schema.decodeUnknownSync(Schema.fromJsonString(Manifest), { onExcessProperty: "error" })
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
const readOnly = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const gitPath = "/usr/bin/git"
const gitEnv = {
  PATH: "/usr/bin:/bin",
  LC_ALL: "C",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_ATTR_NOSYSTEM: "1",
  GIT_ALLOW_PROTOCOL: "",
  GIT_NO_LAZY_FETCH: "1",
  GIT_NO_REPLACE_OBJECTS: "1",
  GIT_TERMINAL_PROMPT: "0",
}

export const read = Effect.fn("ActivityCustodyProvision.read")(function* (root: string, processService: AppProcess.Interface) {
  const manifest = yield* Effect.tryPromise(async () => {
    await requireDirectory(path.join(root, "repositories"))
    await requireDirectory(path.join(root, "worktrees"))
    return decodeManifest(await readProtectedFile(path.join(root, "registrations.json"), 16 * 1024))
  })
  if (manifest.length > 8 || new Set(manifest.map((item) => item.worktree)).size !== manifest.length)
    return yield* Effect.fail(new Error("Activity custody registrations require at most eight distinct worktrees"))
  const copyPairs = new Map<string, (typeof manifest)[number][]>()
  for (const item of manifest) {
    if (!item.copyPairID) continue
    const pair = copyPairs.get(item.copyPairID) ?? []
    pair.push(item)
    copyPairs.set(item.copyPairID, pair)
  }
  if ([...copyPairs.values()].some((pair) => pair.length !== 2 ||
    new Set(pair.map((item) => item.projectID)).size !== 2 ||
    new Set(pair.map((item) => item.repository)).size !== 2 ||
    new Set(pair.map((item) => item.worktree)).size !== 2))
    return yield* Effect.fail(new Error("Explicit checkout copy pairs require exactly two distinct project registrations"))

  const repositories = new Map<string, string>()
  const authorized = new Map<string, { gitDir: string; common: string }>()
  const registrations = yield* Effect.forEach(manifest, (item) => Effect.gen(function* () {
    const repository = AbsolutePath.make(path.join(root, "repositories", item.repository))
    const worktree = AbsolutePath.make(path.join(root, "worktrees", item.worktree))
    const common = path.join(repository, ".git")
    const previous = repositories.get(item.projectID)
    if ((previous && previous !== repository) || [...repositories].some(([id, dir]) => id !== item.projectID && dir === repository))
      return yield* Effect.fail(new Error("Activity custody project identifiers must identify one repository each"))
    if (path.join(worktree, "node_modules").length > 384)
      return yield* Effect.fail(new Error("Activity custody worktree path exceeds the supported target length"))

    if (!previous) {
      yield* Effect.tryPromise(async () => {
        const info = await requireDirectory(repository)
        await verifyMetadata(common, info.dev)
        await readProtectedFile(path.join(common, "config"), 64 * 1024)
      })
      // Parse Git's own config syntax with includes disabled before Git opens the repository.
      const config = yield* processService.run(ChildProcess.make(gitPath, [
        "config", "--no-includes", "--file", path.join(common, "config"), "--null", "--name-only", "--list",
      ], { cwd: root, env: gitEnv, extendEnv: false, stdin: "ignore" }), {
        timeout: "2 seconds", maxOutputBytes: 64 * 1024, maxErrorBytes: 4 * 1024,
      })
      const keys = config.stdout.toString("utf8")
      if (config.exitCode !== 0 || config.stdoutTruncated || config.stderr.length || config.stderrTruncated ||
        (keys && !keys.endsWith("\0")) || keys.split("\0").slice(0, -1).some((key) => !safeGitConfig(key)))
        return yield* Effect.fail(new Error("Activity custody repository configuration contains unsupported settings"))
      repositories.set(item.projectID, repository)
    }

    const admin = yield* Effect.tryPromise(async () => {
      await requireDirectory(worktree)
      const dotGit = path.join(worktree, ".git")
      const link = /^gitdir: ([^\r\n]+)\n?$/.exec(await readProtectedFile(dotGit, 4096))?.[1]
      const admin = link && path.resolve(worktree, link)
      const adminRoot = path.join(common, "worktrees")
      if (!admin || path.dirname(admin) !== adminRoot || (link !== admin && link !== path.relative(worktree, admin)))
        throw new Error("Activity custody worktree metadata must be in its registered repository")
      const commonDir = (await readProtectedFile(path.join(admin, "commondir"), 4096)).replace(/\n$/, "")
      const gitDir = (await readProtectedFile(path.join(admin, "gitdir"), 4096)).replace(/\n$/, "")
      if ((commonDir !== common && commonDir !== path.relative(admin, common)) ||
        (gitDir !== dotGit && gitDir !== path.relative(admin, dotGit)))
        throw new Error("Activity custody Git metadata links do not match the registered worktree")
      return admin
    })
    authorized.set(repository, { gitDir: common, common })
    authorized.set(worktree, { gitDir: admin, common })
    return {
      projectID: item.projectID, repository, worktree,
      ...(item.copyPairID ? { copyPairID: item.copyPairID } : {}),
      registrationID: createHash("sha256").update(JSON.stringify(item.copyPairID
        ? [item.projectID, item.repository, item.worktree, item.copyPairID]
        : [item.projectID, item.repository, item.worktree])).digest("hex"),
    }
  }))

  // Bind inspection commands to the provisioned worktree and Git metadata before executing them as root.
  const git: AppProcess.Interface = {
    ...processService,
    run(command, options) {
      if (command._tag !== "StandardCommand" || command.command !== "git" || typeof command.options.cwd !== "string")
        return Effect.die(new Error("Unregistered activity custody Git operation"))
      const cwd = command.options.cwd
      const binding = authorized.get(cwd)
      if (!binding) return Effect.die(new Error("Unregistered activity custody Git operation"))
      return processService.run(ChildProcess.make(gitPath, [
        `--git-dir=${binding.gitDir}`, `--work-tree=${cwd}`,
        "-c", "core.hooksPath=/dev/null", "-c", "core.attributesFile=/dev/null", "-c", "core.excludesFile=/dev/null", ...command.args,
      ], { cwd, env: { ...gitEnv, GIT_COMMON_DIR: binding.common }, extendEnv: false, stdin: "ignore" }), options)
    },
  }
  return { registrations, git }
})

/** Persists checkout/object admission evidence only; unavailable copy witnessing keeps it ineligible for action. */
export const admitCheckout = Effect.fn("ActivityCustodyProvision.admitCheckout")(function* (
  input: { readonly root: string; readonly registrationID: string; readonly commitSHAs: readonly string[] },
  database: Database.Interface,
  processService: AppProcess.Interface,
) {
  const commitSHAs = [...input.commitSHAs]
  if (!input.registrationID || !commitSHAs.length || commitSHAs.length > 8 ||
    new Set(commitSHAs).size !== commitSHAs.length ||
    commitSHAs.some((sha) => !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha))) return undefined

  const config = yield* read(input.root, processService).pipe(Effect.option)
  if (config._tag === "None") return undefined
  const registration = config.value.registrations.find((item) => item.registrationID === input.registrationID)
  if (!registration) return undefined
  const directory = path.relative(input.root, registration.worktree).split(path.sep).join("/")
  if (!directory || path.posix.isAbsolute(directory) || path.win32.isAbsolute(directory) ||
    directory.includes("\\") || /[\u0000-\u001f\u007f]/.test(directory) ||
    directory.split("/").some((part) => !part || part === "." || part === "..")) return undefined
  const saved = yield* database.db.select({
    registrationID: ProjectDirectoryTable.registration_id,
    directory: ProjectDirectoryTable.directory,
    projectID: ProjectDirectoryTable.project_id,
    root: ProjectTable.worktree,
  }).from(ProjectDirectoryTable).innerJoin(ProjectTable, eq(ProjectTable.id, ProjectDirectoryTable.project_id))
    .where(and(
      eq(ProjectDirectoryTable.registration_id, registration.registrationID),
      eq(ProjectDirectoryTable.directory, registration.worktree),
      eq(ProjectDirectoryTable.project_id, registration.projectID),
      eq(ProjectDirectoryTable.strategy, "git_worktree"),
      eq(ProjectTable.vcs, "git"),
      eq(ProjectTable.worktree, registration.repository),
    )).get()
  if (!saved || saved.registrationID !== registration.registrationID) return undefined

  const run = (args: readonly string[]) => config.value.git.run(ChildProcess.make("git", args, {
    cwd: registration.worktree,
    stdin: "ignore",
  }), { timeout: "2 seconds", maxOutputBytes: 1024, maxErrorBytes: 1024 })
  const headResult = yield* run(["rev-parse", "--verify", "HEAD"]).pipe(Effect.option)
  const head = headResult._tag === "Some" && headResult.value.exitCode === 0 &&
    !headResult.value.stdoutTruncated && !headResult.value.stderrTruncated && !headResult.value.stderr.length
    ? decoder.decode(headResult.value.stdout).match(/^([a-f0-9]{40}|[a-f0-9]{64})\n$/)?.[1]
    : undefined
  if (!head) return undefined

  if (commitSHAs.some((sha) => sha.length !== head.length)) return undefined
  const commits = yield* Effect.forEach(commitSHAs, (sha) => Effect.gen(function* () {
    const result = yield* run(["--no-replace-objects", "cat-file", "-t", sha]).pipe(Effect.option)
    if (result._tag === "None" || result.value.exitCode !== 0 || result.value.stdoutTruncated ||
      result.value.stderrTruncated || result.value.stderr.length || decoder.decode(result.value.stdout) !== "commit\n")
      return undefined
    return sha
  }))
  if (commits.some((sha) => !sha)) return undefined

  const current = yield* read(input.root, processService).pipe(Effect.option)
  if (current._tag === "None" || !current.value.registrations.some((item) =>
    item.registrationID === registration.registrationID && item.projectID === registration.projectID &&
    item.repository === registration.repository && item.worktree === registration.worktree)) return undefined
  const currentHead = yield* current.value.git.run(ChildProcess.make("git", ["rev-parse", "--verify", "HEAD"], {
    cwd: registration.worktree,
    stdin: "ignore",
  }), { timeout: "2 seconds", maxOutputBytes: 1024, maxErrorBytes: 1024 }).pipe(Effect.option)
  if (currentHead._tag === "None" || currentHead.value.exitCode !== 0 || currentHead.value.stdoutTruncated ||
    currentHead.value.stderrTruncated || currentHead.value.stderr.length ||
    decoder.decode(currentHead.value.stdout) !== `${head}\n`) return undefined
  const currentCommits = yield* Effect.forEach(commitSHAs, (sha) => current.value.git.run(ChildProcess.make("git", [
    "--no-replace-objects", "cat-file", "-t", sha,
  ], { cwd: registration.worktree, stdin: "ignore" }), {
    timeout: "2 seconds", maxOutputBytes: 1024, maxErrorBytes: 1024,
  }).pipe(Effect.option))
  if (currentCommits.some((result) => result._tag === "None" || result.value.exitCode !== 0 ||
    result.value.stdoutTruncated || result.value.stderrTruncated || result.value.stderr.length ||
    decoder.decode(result.value.stdout) !== "commit\n")) return undefined

  const observation: ActivityActionLedger.Observation = {
    targetID: `landed-checkout:${registration.registrationID}`,
    kind: "object",
    label: directory,
    owner: registration.projectID,
    identity: createHash("sha256").update(JSON.stringify([
      registration.projectID, registration.registrationID, registration.repository, registration.worktree, head,
      commitSHAs.toSorted(),
    ])).digest("hex"),
    members: [registration.registrationID],
    // The custody manifest and Git worktree prove registration and exact object types, not copy multiplicity.
    dirty: null,
    // This is durable admission evidence, not authorization for a current action.
    eligible: [],
  }
  const actions = yield* ActivityActionLedger.make.pipe(Effect.provideService(Database.Service, database))
  const target = yield* actions.record(observation)
  return {
    target,
    directory,
    head,
    commitSHAs,
    copyWitness: { state: "unavailable" as const, reason: "independent-copy-witness-not-provisioned" as const },
    approvalEligible: false as const,
  }
})

type CheckoutPairInput = {
  readonly root: string
  readonly copyPairID: string
  readonly primaryRegistrationID: string
  readonly secondRegistrationID: string
  readonly commitSHAs: readonly string[]
}

/**
 * Reads two explicitly paired Git object stores and witnesses their bounded working checkouts without writing the
 * action ledger. read() refuses alternates and hardlinks.
 */
export const observeCheckoutPair = Effect.fn("ActivityCustodyProvision.observeCheckoutPair")(function* (
  input: CheckoutPairInput,
  database: Database.Interface,
  processService: AppProcess.Interface,
) {
  const commitSHAs = [...input.commitSHAs]
  if (!input.copyPairID || !input.primaryRegistrationID || !input.secondRegistrationID ||
    input.primaryRegistrationID === input.secondRegistrationID || !commitSHAs.length || commitSHAs.length > 8 ||
    new Set(commitSHAs).size !== commitSHAs.length ||
    commitSHAs.some((sha) => !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha))) return undefined

  const initial = yield* read(input.root, processService).pipe(Effect.option)
  if (initial._tag === "None") return undefined
  const primary = initial.value.registrations.find((item) => item.registrationID === input.primaryRegistrationID)
  const second = initial.value.registrations.find((item) => item.registrationID === input.secondRegistrationID)
  if (!primary || !second || primary.copyPairID !== input.copyPairID || second.copyPairID !== input.copyPairID ||
    primary.projectID === second.projectID || primary.repository === second.repository || primary.worktree === second.worktree)
    return undefined

  const saved = yield* Effect.forEach([primary, second], (registration) => database.db.select({
    registrationID: ProjectDirectoryTable.registration_id,
    directory: ProjectDirectoryTable.directory,
    projectID: ProjectDirectoryTable.project_id,
    root: ProjectTable.worktree,
  }).from(ProjectDirectoryTable).innerJoin(ProjectTable, eq(ProjectTable.id, ProjectDirectoryTable.project_id))
    .where(and(
      eq(ProjectDirectoryTable.registration_id, registration.registrationID),
      eq(ProjectDirectoryTable.directory, registration.worktree),
      eq(ProjectDirectoryTable.project_id, registration.projectID),
      eq(ProjectDirectoryTable.strategy, "git_worktree"),
      eq(ProjectTable.vcs, "git"),
      eq(ProjectTable.worktree, registration.repository),
    )).get())
  if (saved.some((row, index) => !row || row.registrationID !== [primary, second][index]?.registrationID)) return undefined

  const physical = yield* Effect.forEach([primary, second], physicalCheckout).pipe(Effect.option)
  if (physical._tag === "None") return undefined
  const [primaryPhysical, secondPhysical] = physical.value
  if (!primaryPhysical || !secondPhysical ||
    [primaryPhysical.repositoryID, primaryPhysical.worktreeID, primaryPhysical.commonID, primaryPhysical.adminID,
      primaryPhysical.objectsID].some((id) => [secondPhysical.repositoryID, secondPhysical.worktreeID,
      secondPhysical.commonID, secondPhysical.adminID, secondPhysical.objectsID].includes(id)))
    return undefined

  const observeGit = (config: NonNullable<typeof initial.value>, registration: typeof primary) => Effect.gen(function* () {
    const run = (args: readonly string[]) => config.git.run(ChildProcess.make("git", args, {
      cwd: registration.worktree,
      stdin: "ignore",
    }), { timeout: "2 seconds", maxOutputBytes: 1024, maxErrorBytes: 1024 })
    const headResult = yield* run(["rev-parse", "--verify", "HEAD"]).pipe(Effect.option)
    const head = headResult._tag === "Some" && headResult.value.exitCode === 0 &&
      !headResult.value.stdoutTruncated && !headResult.value.stderrTruncated && !headResult.value.stderr.length
      ? decoder.decode(headResult.value.stdout).match(/^([a-f0-9]{40}|[a-f0-9]{64})\n$/)?.[1]
      : undefined
    if (!head || commitSHAs.some((sha) => sha.length !== head.length)) return undefined
    const commits = yield* Effect.forEach(commitSHAs, (sha) => run(["--no-replace-objects", "cat-file", "-t", sha])
      .pipe(Effect.option, Effect.map((result) => result._tag === "Some" && result.value.exitCode === 0 &&
        !result.value.stdoutTruncated && !result.value.stderrTruncated && !result.value.stderr.length &&
        decoder.decode(result.value.stdout) === "commit\n" ? sha : undefined)))
    return commits.some((sha) => !sha) ? undefined : { head, commits }
  })
  const objects = yield* Effect.all([
    observeGit(initial.value, primary), observeGit(initial.value, second),
  ])
  if (!objects[0] || !objects[1] || objects[0].head !== objects[1].head ||
    objects[0].commits.some((sha, index) => sha !== objects[1]?.commits[index])) return undefined

  const witness = (config: NonNullable<typeof initial.value>, registration: typeof primary, head: string) => Effect.gen(function* () {
    const tree = yield* config.git.run(ChildProcess.make("git", ["--no-replace-objects", "ls-tree", "-rz", head], {
      cwd: registration.worktree, stdin: "ignore",
    }), { timeout: "2 seconds", maxOutputBytes: 1024 * 1024, maxErrorBytes: 1024 }).pipe(Effect.option)
    if (tree._tag === "None" || tree.value.exitCode !== 0 || tree.value.stdoutTruncated ||
      tree.value.stderrTruncated || tree.value.stderr.length) return undefined
    return yield* Effect.tryPromise((signal) => ActivityCustodyCheckout.inspect(registration.worktree, tree.value.stdout, head, signal))
      .pipe(Effect.orElseSucceed(() => undefined))
  })
  const checkouts = yield* Effect.all([witness(initial.value, primary, objects[0].head), witness(initial.value, second, objects[1].head)])
  if (!checkouts[0] || !checkouts[1] || checkouts[0].contentDigest !== checkouts[1].contentDigest ||
    [...checkouts[0].inodes].some((inode) => checkouts[1]!.inodes.has(inode))) return undefined

  const current = yield* read(input.root, processService).pipe(Effect.option)
  if (current._tag === "None") return undefined
  const currentPair = current.value.registrations.filter((item) => item.copyPairID === input.copyPairID)
  if (currentPair.length !== 2 ||
    !currentPair.some((item) => item.registrationID === primary.registrationID && item.worktree === primary.worktree) ||
    !currentPair.some((item) => item.registrationID === second.registrationID && item.worktree === second.worktree))
    return undefined
  const currentObjects = yield* Effect.all([
    observeGit(current.value, primary), observeGit(current.value, second),
  ])
  if (currentObjects.length !== objects.length || !currentObjects[0] || !currentObjects[1] ||
    currentObjects[0].head !== objects[0].head || currentObjects[1].head !== objects[1].head ||
    currentObjects.some((observed, index) => observed?.commits.some((sha, commitIndex) =>
      sha !== objects[index]?.commits[commitIndex]))) return undefined
  const currentCheckouts = yield* Effect.all([witness(current.value, primary, objects[0].head), witness(current.value, second, objects[1].head)])
  if (currentCheckouts.length !== checkouts.length || !currentCheckouts[0] || !currentCheckouts[1] || currentCheckouts.some((checkout, index) =>
    checkout?.fingerprint !== checkouts[index]?.fingerprint || checkout?.contentDigest !== checkouts[index]?.contentDigest)) return undefined
  const stillCurrent = yield* Effect.tryPromise(async (signal) =>
    (await checkouts[0]!.isCurrent(signal)) && (await checkouts[1]!.isCurrent(signal)))
    .pipe(Effect.orElseSucceed(() => false))
  if (!stillCurrent) return undefined
  const currentPhysical = yield* Effect.forEach([primary, second], physicalCheckout).pipe(Effect.option)
  if (currentPhysical._tag === "None" || currentPhysical.value.length !== physical.value.length || currentPhysical.value.some((observed, index) =>
    observed?.signature !== physical.value[index]?.signature)) return undefined

  const directory = path.relative(input.root, primary.worktree).split(path.sep).join("/")
  if (!directory || path.posix.isAbsolute(directory) || path.win32.isAbsolute(directory) ||
    directory.includes("\\") || /[\u0000-\u001f\u007f]/.test(directory) ||
    directory.split("/").some((part) => !part || part === "." || part === "..")) return undefined
  const observation: ActivityActionLedger.Observation = {
    targetID: `landed-checkout-pair:${input.copyPairID}`,
    kind: "object",
    label: directory,
    owner: primary.projectID,
    identity: createHash("sha256").update(JSON.stringify([
      input.copyPairID, primary.registrationID, second.registrationID,
      primaryPhysical.signature, secondPhysical.signature,
      objects[0].head, objects[1].head, checkouts[0].fingerprint, checkouts[1].fingerprint,
      checkouts[0].contentDigest, commitSHAs.toSorted(),
    ])).digest("hex"),
    members: [primary.registrationID, second.registrationID],
    dirty: null,
    eligible: [],
  }
  return {
    observation,
    primary: { projectID: primary.projectID, registrationID: primary.registrationID, worktree: primary.worktree,
      identity: primaryPhysical.worktreeID, signature: primaryPhysical.signature },
    second: { projectID: second.projectID, registrationID: second.registrationID, worktree: second.worktree,
      identity: secondPhysical.worktreeID, signature: secondPhysical.signature },
    directory,
    copyPairID: input.copyPairID,
    commitSHAs,
    head: objects[0].head,
    checkoutFingerprints: [checkouts[0].fingerprint, checkouts[1].fingerprint],
    contentDigest: checkouts[0].contentDigest,
    objectStores: [
      createHash("sha256").update(primaryPhysical.objectsID).digest("hex"),
      createHash("sha256").update(secondPhysical.objectsID).digest("hex"),
    ],
    copyWitness: { state: "verified" as const, head: objects[0].head },
  }
})

/** Records only the read-only, verified pair observation. Live-use proof must separately enable R17. */
export const admitCheckoutPair = Effect.fn("ActivityCustodyProvision.admitCheckoutPair")(function* (
  input: CheckoutPairInput,
  database: Database.Interface,
  processService: AppProcess.Interface,
) {
  const observed = yield* observeCheckoutPair(input, database, processService)
  if (!observed) return undefined
  const actions = yield* ActivityActionLedger.make.pipe(Effect.provideService(Database.Service, database))
  const target = yield* actions.record(observed.observation)
  return { ...observed, target, approvalEligible: false as const }
})

type Registration = Effect.Success<ReturnType<typeof read>>["registrations"][number]

function physicalCheckout(registration: Registration) {
  return Effect.tryPromise(async () => {
    const parents: string[] = []
    for (const start of [registration.repository, registration.worktree]) {
      for (let directory: string = start;; directory = path.dirname(directory)) {
        if (await realpath(directory) !== directory) throw new Error("Checkout parent is not canonical")
        const info = await lstat(directory, { bigint: true })
        if (!info.isDirectory() || info.uid !== 0n || (info.mode & 0o022n) !== 0n)
          throw new Error("Checkout parent is not protected")
        // Ancestor timestamps are mutable while the custody broker starts (runtime, DB, and lease files are created
        // beneath the root). Bind containment to stable identity and protection metadata; checkout metadata below
        // retains its short-lived mtime/ctime fingerprints for replacement detection.
        parents.push([directory, info.dev, info.ino, info.mode].join(":"))
        if (directory === path.dirname(directory)) break
      }
    }
    const common = path.join(registration.repository, ".git")
    const dotGit = path.join(registration.worktree, ".git")
    const link = /^gitdir: ([^\r\n]+)\n?$/.exec(await readProtectedFile(dotGit, 4096))?.[1]
    const admin = link && path.resolve(registration.worktree, link)
    if (!admin || path.dirname(admin) !== path.join(common, "worktrees"))
      throw new Error("Registered worktree admin directory is unavailable")
    const directories = [registration.repository, registration.worktree, common, admin, path.join(common, "objects")]
    const facts = await Promise.all(directories.map(async (directory) => {
      if (await realpath(directory) !== directory) throw new Error("Registered checkout directory is not canonical")
      const info = await lstat(directory, { bigint: true })
      if (!info.isDirectory() || info.uid !== 0n || (info.mode & 0o022n) !== 0n)
        throw new Error("Registered checkout metadata directory is not protected")
      return { inode: `${info.dev}:${info.ino}`, signature: [info.mode, info.mtimeNs, info.ctimeNs].join(":") }
    }))
    return {
      repositoryID: facts[0]!.inode,
      worktreeID: facts[1]!.inode,
      commonID: facts[2]!.inode,
      adminID: facts[3]!.inode,
      objectsID: facts[4]!.inode,
      signature: JSON.stringify([parents, directories.map((directory, index) => [directory, facts[index]!.inode, facts[index]!.signature])]),
    }
  })
}

type Registrations = Effect.Success<ReturnType<typeof read>>["registrations"]

export function install(database: Database.Interface, registrations: Registrations) {
  return database.db.transaction((tx) => Effect.gen(function* () {
    const projects = Array.from(new Map(registrations.map((item) => [item.projectID, {
      id: item.projectID, worktree: item.repository, vcs: "git", sandboxes: [],
    }])).values())
    const directories = registrations.map((item) => ({
      project_id: item.projectID, directory: item.worktree, registration_id: item.registrationID,
      strategy: "git_worktree", type: "git_worktree" as const,
    }))
    const savedProjects = yield* tx.select().from(ProjectTable).all()
    const savedDirectories = yield* tx.select().from(ProjectDirectoryTable).all()
    if (savedProjects.length === projects.length && savedDirectories.length === directories.length &&
      projects.every((item) => savedProjects.some((saved) => saved.id === item.id &&
        saved.worktree === item.worktree && saved.vcs === item.vcs)) &&
      directories.every((item) => savedDirectories.some((saved) => saved.project_id === item.project_id &&
        saved.directory === item.directory && saved.registration_id === item.registration_id &&
        saved.strategy === item.strategy && saved.type === item.type))) return

    if ((yield* tx.select().from(ActivityActionLedgerTable).limit(1).get()) ||
      (yield* tx.select().from(ActivityArmTable).limit(1).get()) ||
      (yield* tx.select().from(ActivityApplyTable).limit(1).get()))
      return yield* Effect.fail(new Error("Activity custody manifest differs from registrations with durable evidence"))
    yield* tx.delete(ProjectDirectoryTable).run()
    yield* tx.delete(ProjectTable).run()
    if (projects.length) yield* tx.insert(ProjectTable).values(projects).run()
    if (directories.length) yield* tx.insert(ProjectDirectoryTable).values(directories).run()
  }), { behavior: "immediate" })
}

async function requireDirectory(file: string) {
  const info = await lstat(file)
  if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o077) !== 0)
    throw new Error("Unprotected activity custody directory: " + file)
  return info
}

async function readProtectedFile(file: string, limit: number) {
  const handle = await open(file, readOnly)
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.uid !== 0 || (info.mode & 0o022) !== 0 || info.nlink !== 1 || info.size > limit)
      throw new Error("Unprotected activity custody file: " + file)
    const data = Buffer.alloc(info.size + 1)
    let offset = 0
    while (offset < data.length) {
      const { bytesRead } = await handle.read(data, offset, data.length - offset, null)
      if (!bytesRead) break
      offset += bytesRead
    }
    if (offset !== info.size) throw new Error("Activity custody file changed while reading: " + file)
    return decoder.decode(data.subarray(0, offset))
  } finally {
    await handle.close()
  }
}

async function verifyMetadata(common: string, device: number) {
  const root = await lstat(common)
  if (!root.isDirectory()) throw new Error("Activity custody repository must contain its Git metadata")
  const pending = [common]
  while (pending.length) {
    const file = pending.pop()!
    const info = await lstat(file)
    if (info.uid !== 0 || (info.mode & 0o022) !== 0 || info.dev !== device ||
      (!info.isDirectory() && (!info.isFile() || info.nlink !== 1)))
      throw new Error("Unprotected activity custody Git metadata: " + file)
    if (info.isDirectory()) {
      const entries = await opendir(file)
      for await (const entry of entries) {
        if (entry.name.includes("\uFFFD") || entry.name === "config.worktree" ||
          (file === common && entry.name === "commondir") ||
          (file === path.join(common, "objects", "info") && ["alternates", "http-alternates"].includes(entry.name)))
          throw new Error("Unsupported activity custody Git metadata")
        pending.push(path.join(file, entry.name))
      }
    }
  }
}

function safeGitConfig(key: string) {
  return /^(?:core\.(?:repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|symlinks|precomposeunicode)|extensions\.objectformat|remote\..+\.(?:url|fetch)|branch\..+\.(?:remote|merge))$/.test(key)
}
