import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs"
import path from "node:path"
import { Cause, Effect, Exit, Result } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { FSUtil } from "../src/fs-util"
import { AppProcess, AppProcessError } from "../src/process"
import { ToolSafetySandbox } from "../src/tool-safety-sandbox"
import { ToolSafetySandboxRuntime } from "../src/tool-safety-sandbox-runtime"
import { VerificationReadPort } from "../src/session/runner/verification-read-port"
import { VerificationContinuation } from "../src/session/runner/verification-continuation"
import { testEffect } from "./lib/effect"
import { expectSpawn } from "./fixture/omni-expect"

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node])))
const sha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex")
const statusArgs = ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--ignore-submodules=none", "--"] as const
const common = ["--no-pager", "--no-optional-locks", "--literal-pathspecs",
  "-c", "core.fsmonitor=false", "-c", "core.quotepath=true", "-c", "core.untrackedCache=false",
  "-c", "status.renames=false", "-c", "diff.renames=false", "-c", "submodule.recurse=false"]
const receiptLimits = { maxOutputBytes: 4 * 1024 * 1024, maxErrorBytes: 256 * 1024, timeout: "15 seconds" as const }
const current = Effect.succeed(true)
type Kind = "regular" | "unstaged" | "symlink" | "gitlink"
type Fingerprint = VerificationContinuation.WorkspaceFingerprint
type Binding = VerificationContinuation.PlanBinding
type Step = VerificationContinuation.ReadStep
type BlobProof = VerificationReadPort.BlobProof
type ProofFault = "missing-pre" | "drift-post" | "wrong-unstaged-object"
const gitBlobOID = (bytes: Buffer, oidLength: number) => createHash(oidLength === 40 ? "sha1" : "sha256")
  .update("blob " + bytes.length + "\0").update(bytes).digest("hex")

// Read bytes and modes, never follow a symlink; also record directory entries, .git objects, refs and index.
// Atime is deliberately not an identity claim. The independent index byte hash makes read-lock/index refresh
// side effects observable even if the logical Git tree is unchanged.
function treeDigest(root: string, skipGit = false) {
  const records: unknown[] = []
  const walk = (relative: string) => {
    const absolute = path.join(root, relative)
    const info = lstatSync(absolute)
    const mode = info.mode & 0o7777
    if (info.isSymbolicLink()) records.push([relative, mode, "link", readlinkSync(absolute)])
    else if (info.isDirectory()) {
      records.push([relative, mode, "directory"])
      for (const child of readdirSync(absolute).sort()) {
        if (skipGit && !relative && child === ".git") continue
        walk(relative ? relative + "/" + child : child)
      }
    } else if (info.isFile()) records.push([relative, mode, "file", sha256(readFileSync(absolute))])
    else throw new Error("Unexpected special entry in trusted disposable fixture")
  }
  walk("")
  return sha256(JSON.stringify(records))
}
const snapshot = (root: string) => ({
  headBytes: sha256(readFileSync(path.join(root, ".git", "HEAD"))),
  indexBytes: sha256(readFileSync(path.join(root, ".git", "index"))),
  git: treeDigest(path.join(root, ".git")),
  worktree: treeDigest(root, true),
})
type Snapshot = ReturnType<typeof snapshot>
const sameSnapshot = (a: Snapshot, b: Snapshot) => JSON.stringify(a) === JSON.stringify(b)
function verifiedFileRecords(root: string, changed: readonly string[], indexListing: string, headListing: string) {
  // The fixed Git ls-tree HEAD observation supplies old modes/OIDs, never the tested diff output.
  const originals = new Map<string, { mode: string; oid: string }>()
  for (const record of headListing.split("\0").filter(Boolean)) {
    const match = record.match(/^([0-7]{6}) blob ([a-f0-9]{40}|[a-f0-9]{64})\t(.+)$/)
    if (!match) return undefined
    originals.set(match[3]!, { mode: match[1]!, oid: match[2]! })
  }
  const entries = new Map<string, { mode: string; oid: string }>()
  for (const record of indexListing.split("\0").filter(Boolean)) {
    const match = record.match(/^([0-7]{6}) ([a-f0-9]{40}|[a-f0-9]{64}) 0\t(.+)$/)
    if (!match) return undefined
    entries.set(match[3]!, { mode: match[1]!, oid: match[2]! })
  }
  const records: unknown[] = []
  const changes: BlobProof[] = []
  for (const name of changed) {
    if (!/^[A-Za-z0-9._ /-]+$/.test(name) || name.split("/").some((p) => !p || p === ".." || p === "." || p.toLowerCase() === ".git")) return undefined
    const index = entries.get(name)
    const old = originals.get(name)
    // This fixture proves modified regular files only. Unsupported/missing old or new entries HOLD.
    if (!index || !old || (index.mode !== "100644" && index.mode !== "100755") ||
        (old.mode !== "100644" && old.mode !== "100755") || old.oid.length !== index.oid.length) return undefined
    let entry = root
    const pieces = name.split("/")
    for (const [i, piece] of pieces.entries()) {
      entry = path.join(entry, piece)
      if (!existsSync(entry)) return undefined
      const info = lstatSync(entry)
      if (info.isSymbolicLink() || (i < pieces.length - 1 ? !info.isDirectory() : !info.isFile())) return undefined
    }
    const info = lstatSync(entry)
    const mode = info.mode & 0o111 ? "100755" : "100644"
    const bytes = readFileSync(entry)
    const blob = gitBlobOID(bytes, index.oid.length)
    if (mode !== index.mode || blob !== index.oid) return undefined
    records.push([name, mode, sha256(bytes)])
    changes.push({ path: name, oldMode: old.mode, newMode: mode, oldObject: old.oid, newObject: blob })
  }
  return { pathsSha256: sha256(JSON.stringify(records)), changes }
}
const makeIntent = (binding: Binding, before: Fingerprint, step: Step, paths = before.changedPaths): VerificationContinuation.ReadIntent => {
  const data = { binding, step, paths, before }
  return { ...data, protocol: "candidate-verification/v1", provenance: "host-continuation",
    authorityRef: "fixture-only-authority", attemptID: "fixture-attempt-" + step, callID: "fixture-call-" + step,
    inputDigest: VerificationContinuation.readInputDigest(data) }
}
const assertRefused = (output: VerificationReadPort.ReadExecution) => {
  expect(output.observation.outcome).toBe("refused")
  expect(output.observation.evidence).toBeUndefined()
  expect(output.stdout).toBeUndefined()
  expect(output.stderr).toBeUndefined()
  expect(Object.hasOwn(output.observation, "receiptRef")).toBe(false)
}
const bindingFor = (root: string): Binding => ({
  planID: "fixture-only-plan", ownerSession: "fixture-only-session", inputID: "fixture-only-input",
  seatID: "fixture-only-seat", workspaceID: "fixture-only-workspace", canonicalWorktree: root,
  canonicalRepo: root, policyRevision: "fixture-only-policy", authorizationRef: "fixture-only-grant",
  childReceiptRef: "fixture-only-child", cardBinding: "fixture-only-card", leaseID: "fixture-only-exclusive-lease",
})

/** Test-only authority. Private, fresh Git repo: no existing repository/config/hooks, network, or user credentials.
 * Setup and independent oracle are fixed trusted host commands in this disposal directory. Actual VerificationReadPort
 * operations AND capture commands are AppProcess children under ToolSafetySandbox.confine (pinned jail on Linux,
 * seatbelt on macOS). No writable worktree roots. Never replace an unavailable jail with raw AppProcess.run.
 */
const fixture = Effect.fnUntraced(function* (kind: Kind, proofFault?: ProofFault) {
  const fs = yield* FSUtil.Service
  const proc = yield* AppProcess.Service
  const temp = yield* fs.makeTempDirectoryScoped({ prefix: "verification-readport-real-git-" })
  const physical = realpathSync(temp)
  const root = path.join(physical, "candidate")
  const home = path.join(physical, "home")
  const artifacts = path.join(physical, "retained")
  for (const dir of [root, home, artifacts]) mkdirSync(dir, { mode: 0o700 })
  const gitPath = "/usr/bin/git"
  if (!existsSync(gitPath)) throw new Error("BLOCKED: fixed system Git executable is unavailable")
  const git = realpathSync(gitPath)
  const env = { PATH: "/usr/bin:/bin", HOME: home, XDG_CONFIG_HOME: home,
    LANG: "C", LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1" }
  const host = (args: readonly string[], setupIndex?: string) => proc.run(ChildProcess.make(git, ["--no-pager", "--no-optional-locks", ...args],
    { cwd: root, env: setupIndex ? { ...env, GIT_INDEX_FILE: setupIndex } : env, extendEnv: false }), receiptLimits)
  const trusted = (args: readonly string[], setupIndex?: string) => host(args, setupIndex).pipe(Effect.flatMap(AppProcess.requireSuccess))
  const contained = (args: readonly string[], commandEnv: Readonly<Record<string, string>> = {}) =>
    ToolSafetySandbox.confine({ command: git, args, cwd: root, env,
      commandEnvironment: { ...env, ...commandEnv }, write: [], acquire: false }).pipe(
      Effect.map((spec) => ChildProcess.make(spec.command, spec.args, { cwd: root, env: spec.env, extendEnv: false })))
  const jailed = (args: readonly string[], commandEnv: Readonly<Record<string, string>> = {},
    limits = receiptLimits) => contained(args, commandEnv).pipe(
    Effect.mapError((cause) => new AppProcessError({ command: "fixture-confined-git", cause })),
    Effect.flatMap((command) => proc.run(command, limits)), Effect.scoped)
  const fileA = path.join(root, "alpha.txt")
  const fileB = path.join(root, "beta.txt")
  const sentinel = path.join(physical, "outside.txt")
  writeFileSync(sentinel, "outside candidate unchanged\n")
  const sentinelSha = sha256(readFileSync(sentinel))
  yield* trusted(["init", "-q", "--template="])
  yield* trusted(["config", "--local", "core.autocrlf", "false"])
  yield* trusted(["config", "--local", "core.filemode", "true"])
  yield* trusted(["config", "--local", "core.hooksPath", "/dev/null"])
  writeFileSync(fileA, "old alpha\n", { mode: 0o644 })
  writeFileSync(fileB, "old beta\n", { mode: 0o644 })
  yield* trusted(["add", "--", "alpha.txt", "beta.txt"])
  yield* trusted(["-c", "user.name=Read Port Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "commit.gpgsign=false", "commit", "-q", "-m", "fixture base"])
  const head = (yield* trusted(["rev-parse", "HEAD"])).stdout.toString().trim()
  if (kind === "regular" || kind === "unstaged") {
    writeFileSync(fileA, "new alpha λ\nextra evidence\n")
    writeFileSync(fileB, "new beta\n")
    if (kind === "regular") yield* trusted(["add", "--", "alpha.txt", "beta.txt"])
  } else if (kind === "symlink") {
    unlinkSync(fileA)
    symlinkSync("../outside.txt", fileA)
    yield* trusted(["add", "--", "alpha.txt"])
  } else {
    mkdirSync(path.join(root, "subproject"))
    // A real staged Git link entry, no clone, remote, submodule init or shell command.
    yield* trusted(["update-index", "--add", "--cacheinfo", "160000," + head + ",subproject"])
  }
  const indexTree = (yield* trusted(["write-tree"])).stdout.toString().trim()
  // Build the unstaged candidate using a separate temporary index during trusted setup. The actual
  // index must remain byte-identical. This produces a real candidate tree/OIDs, not a guessed SHA.
  let candidateTree = indexTree
  let alternate: string | undefined
  if (kind === "unstaged") {
    const realIndexBefore = sha256(readFileSync(path.join(root, ".git", "index")))
    alternate = path.join(physical, "oracle-candidate-index")
    yield* trusted(["read-tree", head], alternate)
    yield* trusted(["add", "--", "alpha.txt", "beta.txt"], alternate)
    candidateTree = (yield* trusted(["write-tree"], alternate)).stdout.toString().trim()
    expect(candidateTree).not.toBe(indexTree)
    expect(sha256(readFileSync(path.join(root, ".git", "index")))).toBe(realIndexBefore)
  }
  const regular = kind === "regular" || kind === "unstaged"
  const oracleScope = regular ? [] : ["--cached"]
  const changed = (yield* trusted(["diff", ...oracleScope, "--name-only", "-z", "--no-renames", head, "--"]))
    .stdout.toString().split("\0").filter(Boolean).sort()
  const indexListing = (yield* trusted(["ls-files", "--stage", "-z"], alternate)).stdout.toString()
  const headListing = (yield* trusted(["ls-tree", "-r", "-z", head])).stdout.toString()
  const observedProof = verifiedFileRecords(root, changed, indexListing, headListing)
  const pathsSha256 = observedProof?.pathsSha256
  if (regular) {
    if (!observedProof) throw new Error("Missing independently resolved per-path proof")
    expect(observedProof.changes.map((entry) => entry.path)).toEqual(changed)
    for (const proof of observedProof.changes) {
      // Independently retrieve the HEAD blob under the trusted setup and recompute its Git OID.
      // The complete .git snapshot below binds that same immutable HEAD/tree/object store through every read.
      const oldBytes = (yield* trusted(["cat-file", "blob", proof.oldObject])).stdout
      expect(gitBlobOID(oldBytes, proof.oldObject.length)).toBe(proof.oldObject)
      expect(proof.oldObject).not.toBe(proof.newObject)
    }
    expect(pathsSha256).toBeDefined()
    expect(changed).toEqual(["alpha.txt", "beta.txt"])
    expect((yield* host(["diff", "--quiet", "--exit-code", "--"])).exitCode).toBe(kind === "unstaged" ? 1 : 0)
  } else expect(pathsSha256).toBeUndefined()
  const oracleStatus = (yield* trusted(statusArgs)).stdout
  // Independent Git invocations for the exact raw header and full patch, rather than trusting the tested parser.
  const oracleRaw = (yield* trusted(["diff", ...oracleScope, "--raw", "-z", "--no-abbrev", "--no-renames", head, "--"])).stdout
  const oraclePatch = (yield* trusted(["diff", ...oracleScope, "--patch", "--binary", "--full-index",
    "--no-renames", "--no-ext-diff", "--no-textconv", head, "--"])).stdout
  if (observedProof) {
    // Explicit independent path -> HEAD/new blob correspondence in the oracle patch.
    // Crucial for unstaged raw new=0: the new patch OID must be the actual candidate Git blob hash.
    const sections = oraclePatch.toString().split(/\n(?=diff --git )/)
    expect(sections.length).toBe(observedProof.changes.length)
    for (const proof of observedProof.changes) {
      const section = sections.find((text) => text.startsWith("diff --git a/" + proof.path + " b/" + proof.path + "\n"))
      if (!section) throw new Error("Independent Git oracle missing candidate path")
      expect(section.split("\n")).toContain("index " + proof.oldObject + ".." + proof.newObject + " " + proof.newMode)
    }
  }
  if (kind === "unstaged") {
    // Worktree raw format uses all-zero new OID while the full patch contains the actual blob hash.
    const rawHeaders = oracleRaw.toString().split("\0").filter((line) => line.startsWith(":"))
    expect(rawHeaders.length).toBe(changed.length)
    expect(rawHeaders.every((line) => / [a-f0-9]{40,64} 0{40,64} M$/.test(line))).toBe(true)
  }
  const baseline = snapshot(root)
  const alternateBytes = alternate ? sha256(readFileSync(alternate)) : undefined
  const fingerprint: Fingerprint = {
    head, indexTree, candidateTree, changedPaths: changed,
    // Invalid-type tests intentionally submit an untrusted claimed fingerprint; the lease must not confirm it.
    pathsSha256: pathsSha256 ?? baseline.worktree,
  }
  const binding = bindingFor(root)
  const unchanged = () => {
    expect(snapshot(root)).toEqual(baseline)
    if (alternate) {
      if (!alternateBytes) throw new Error("Missing fixture-bound alternate index digest")
      expect(sha256(readFileSync(alternate))).toBe(alternateBytes)
    }
    expect(sha256(readFileSync(sentinel))).toBe(sentinelSha)
    expect(existsSync(path.join(root, ".git", "index.lock"))).toBe(false)
  }
  const diffMatches = (stdout: Buffer) => {
    const patchOffset = stdout.indexOf(Buffer.from("diff --git "))
    if (patchOffset < 0) return false
    const prefix = stdout.subarray(0, patchOffset)
    return stdout.subarray(patchOffset).equals(oraclePatch) &&
      (prefix.equals(oracleRaw) || prefix.equals(Buffer.concat([oracleRaw, Buffer.from([0])])))
  }
  const resultMatches = (step: Step, stdout: string, stderr: string) =>
    stderr === "" && (step === "status" ? Buffer.from(stdout).equals(oracleStatus) : diffMatches(Buffer.from(stdout)))
  // Probe actual jail creation without starting acquisition or falling back to ordinary execution.
  // If a ready pinned backend exists it must really execute the probe; a launch failure fails the test.
  const linuxCI = process.platform === "linux" && Boolean(process.env.CI)
  // Hosted Linux explicitly requires a ready, real pinned sandbox, just like sandbox-host.ts.
  // Never allow that gate to turn into an all-HOLD green result. Outside CI do not acquire a runtime.
  if (linuxCI) yield* ToolSafetySandboxRuntime.ready()
  const probe = yield* contained(["--version"]).pipe(Effect.result)
  let jail = false
  if (Result.isSuccess(probe)) {
    const launch = yield* proc.run(probe.success, receiptLimits)
    expect(launch.exitCode).toBe(0)
    expect(launch.stdout.toString()).toMatch(/^git version /)
    jail = true
  } else {
    // Named HOLD, not a passed live confinement assertion. No child is launched by this denied probe.
    expect(probe.failure.reason).toMatch(/sandbox-/)
    if (linuxCI) throw new Error("BLOCKED: Linux CI must exercise real pinned Git jail: " + probe.failure.reason)
    console.info("VerificationReadPort real jail unavailable; asserting HOLD only:", probe.failure.reason)
  }
  unchanged()
  const counts = { captures: 0, commands: [] as VerificationReadPort.Command[], inspected: 0, retained: 0 }
  let holding = false
  const lease: VerificationReadPort.Lease = {
    binding, authorityRef: "fixture-only-authority",
    capture: () => Effect.gen(function* () {
      expect(holding).toBe(true)
      counts.captures++
      // Fresh host observation: exact index bytes and all repo metadata still bind setup's independently resolved
      // HEAD/index tree. Recompute each actual candidate blob/mode; also bind the unstaged oracle index, if any.
      if (!sameSnapshot(snapshot(root), baseline) || (alternate && sha256(readFileSync(alternate)) !== alternateBytes) || !observedProof) return undefined
      const verified = verifiedFileRecords(root, changed, indexListing, headListing)
      if (!verified || verified.pathsSha256 !== observedProof.pathsSha256 ||
          JSON.stringify(verified.changes) !== JSON.stringify(observedProof.changes)) return undefined
      const status = yield* jailed(["--no-pager", "--no-optional-locks", ...statusArgs]).pipe(
        Effect.catch(() => Effect.succeed(undefined)))
      if (!status || !sameSnapshot(snapshot(root), baseline) ||
          (alternate && sha256(readFileSync(alternate)) !== alternateBytes)) return undefined
      const afterStatus = verifiedFileRecords(root, changed, indexListing, headListing)
      if (!afterStatus || JSON.stringify(afterStatus) !== JSON.stringify(verified)) return undefined
      // Fault injection is confined to this test's explicit untrusted proof claim, not the real Git command or bytes.
      // Missing coverage must fail pre-dispatch; a well-formed false new OID can be disproved by actual Git output;
      // a pre/post mismatch must not become an evidence receipt.
      let changes: readonly BlobProof[] = verified.changes
      if (proofFault === "missing-pre") changes = changes.slice(1)
      else if (proofFault === "wrong-unstaged-object" || (proofFault === "drift-post" && counts.captures === 2)) {
        const first = changes[0]!
        const wrongOID = gitBlobOID(Buffer.from("fixture false candidate blob\n"), first.newObject.length)
        expect(wrongOID).not.toBe(first.newObject)
        expect(wrongOID).not.toBe(first.oldObject)
        changes = [{ ...first, newObject: wrongOID }, ...changes.slice(1)]
      }
      return { fingerprint, status, changes }
    }),
    run: (command) => Effect.gen(function* () {
      expect(holding).toBe(true)
      expect(jail).toBe(true)
      counts.commands.push(command)
      expect(command.cwd).toBe(root)
      expect(command.limits).toEqual(receiptLimits)
      const expected = command.argv.includes("status")
        ? [...common, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none", "--no-renames", "--"]
        : [...common, "diff", "--raw", "-z", "--patch", "--binary", "--full-index", "--no-abbrev", "--no-renames",
          "--no-ext-diff", "--no-textconv", "--ignore-submodules=none", head, "--"]
      expect(command.argv).toEqual(expected)
      expect(command.env).toEqual({ GIT_OPTIONAL_LOCKS: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0",
        GIT_NO_REPLACE_OBJECTS: "1", LC_ALL: "C" })
      return yield* jailed(command.argv, command.env, command.limits)
    }),
    inspectOutput: ({ intent, stdout, stderr, outcome, complete, failureReason, changes }) => Effect.sync(() => {
      expect(holding).toBe(true)
      if (!observedProof) throw new Error("Unexpected retention without independent candidate proof")
      expect(changes).toEqual(observedProof.changes)
      expect(outcome).toBe("succeeded")
      expect(complete).toBe(true)
      expect(failureReason).toBeUndefined()
      counts.inspected++
      return resultMatches(intent.step, stdout, stderr)
    }),
    retainVerified: ({ intent, stdout, stderr, outcome, complete, failureReason, changes }) => Effect.sync(() => {
      expect(holding).toBe(true)
      if (!observedProof) throw new Error("Unexpected retention without independent candidate proof")
      expect(changes).toEqual(observedProof.changes)
      expect(outcome).toBe("succeeded")
      expect(complete).toBe(true)
      expect(failureReason).toBeUndefined()
      const step = intent.step
      counts.retained++
      // Retain real bytes in a fixture-only directory outside the candidate. No receiptRef is invented.
      const outFile = path.join(artifacts, step + ".stdout")
      const errFile = path.join(artifacts, step + ".stderr")
      writeFileSync(outFile, Buffer.from(stdout), { flag: "wx", mode: 0o600 })
      writeFileSync(errFile, Buffer.from(stderr), { flag: "wx", mode: 0o600 })
      const out = readFileSync(outFile)
      const err = readFileSync(errFile)
      if (!out.equals(Buffer.from(stdout)) || !err.equals(Buffer.from(stderr))) return undefined
      return { ref: "fixture-retained:" + step, stdout: out.toString(), stderr: err.toString() }
    }),
  }
  const port = VerificationReadPort.make({
    withLease: (_intent, use) => Effect.suspend(() => {
      if (!jail || holding) return Effect.succeed(undefined)
      holding = true
      return use(lease).pipe(Effect.ensuring(Effect.sync(() => { holding = false })))
    }),
  })
  return { port, jail, counts, fingerprint, binding, intent: (step: Step) => makeIntent(binding, fingerprint, step),
    oracleStatus, oracleRaw, oraclePatch, diffMatches, resultMatches, artifacts, unchanged, head }
})

test("VerificationReadPort production default remains disabled without an installed authority", async () => {
  const binding = bindingFor(path.resolve("fixture-never-created"))
  const fingerprint = { head: "a".repeat(40), indexTree: "b".repeat(40), candidateTree: "b".repeat(40),
    changedPaths: ["alpha.txt"], pathsSha256: "c".repeat(64) }
  assertRefused(await Effect.runPromise(VerificationReadPort.disabled.status(makeIntent(binding, fingerprint, "status"), current)))
})

for (const kind of ["regular", "unstaged"] as const) {
it.live.skipIf(process.platform === "win32")("real Git " + kind + ": fixed status then full diff, independent bytes, verified artifacts and unchanged Git/index/worktree", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* fixture(kind)
    if (!f.jail) {
      assertRefused(yield* f.port.status(f.intent("status"), current))
      expect(f.counts.commands).toHaveLength(0)
      expect(f.counts.retained).toBe(0)
      f.unchanged()
      return
    }
    for (const step of ["status", "diff"] as const) {
      const intent = f.intent(step)
      const result = yield* f.port[step](intent, current)
      expect(result.observation.outcome).toBe("succeeded")
      expect(result.observation.before).toEqual(f.fingerprint)
      expect(result.observation.after).toEqual(f.fingerprint)
      expect(result.observation.exit).toBe(0)
      expect(result.observation.observedChangedPaths).toEqual(f.fingerprint.changedPaths)
      expect(result.observation.truncated).toBe(false)
      expect(result.observation.timeout).toBe(false)
      expect(result.stderr).toBe("")
      expect(result.stdout).toBeDefined()
      const out = readFileSync(path.join(f.artifacts, step + ".stdout"))
      const err = readFileSync(path.join(f.artifacts, step + ".stderr"))
      expect(out.equals(Buffer.from(result.stdout!))).toBe(true)
      expect(err.length).toBe(0)
      expect(f.resultMatches(step, out.toString(), err.toString())).toBe(true)
      expect(result.observation.evidence).toEqual({ ref: "fixture-retained:" + step, channel: "separate",
        stdoutSha256: sha256(out), stderrSha256: sha256(err), stdoutBytes: out.length, stderrBytes: err.length,
        complete: true, verified: true, available: true })
      expect(Object.hasOwn(result.observation, "receiptRef")).toBe(false)
      if (step === "diff") {
        expect(result.observation.candidateTree).toBe(f.fingerprint.candidateTree)
        expect(result.observation.fullDiffSha256).toBe(sha256(out))
        expect(f.diffMatches(out)).toBe(true)
      } else expect(out.equals(f.oracleStatus)).toBe(true)
      f.unchanged()
    }
    expect(f.counts.captures).toBe(4)
    expect(f.counts.commands).toHaveLength(2)
    expect(f.counts.inspected).toBe(2)
    expect(f.counts.retained).toBe(2)
  }), 60_000)
}

it.live.skipIf(process.platform === "win32")("real Git: malformed and foreign paths are refused before a port-command dispatch", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* fixture("regular")
    // Malformed path shapes have no canonical digest and therefore no safe receipt identity.
    // Exercise refusal at both digest and port ingress without asking makeIntent to assert an impossible digest.
    for (const paths of [["../outside.txt"], ["bad\tname"], ["/foreign.txt"]]) {
      const before = { ...f.fingerprint, changedPaths: paths }
      const tampered = { ...f.intent("diff"), before, paths }
      expect(VerificationContinuation.tryReadInputDigest(tampered)).toBeUndefined()
      const outcome = yield* f.port.diff(tampered, current).pipe(Effect.exit)
      expect(Exit.isFailure(outcome)).toBe(true)
      if (Exit.isFailure(outcome)) expect(outcome.cause.reasons.some((reason) =>
        Cause.isDieReason(reason) && reason.defect instanceof VerificationReadPort.InvalidReadIntent)).toBe(true)
      f.unchanged()
    }
    expect(f.counts.captures).toBe(0)
    // The syntactically valid foreign claim has a real self-digest, but cannot match the captured workspace.
    const paths = ["foreign.txt"]
    const changed = { ...f.fingerprint, changedPaths: paths }
    assertRefused(yield* f.port.diff(makeIntent(f.binding, changed, "diff", paths), current))
    f.unchanged()
    expect(f.counts.commands).toHaveLength(0)
    expect(f.counts.retained).toBe(0)
    expect(f.counts.inspected).toBe(0)
  }), 60_000)

for (const kind of ["symlink", "gitlink"] as const) {
  it.live.skipIf(process.platform === "win32")("real Git: refuses staged " + kind + " and preserves exact state", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const f = yield* fixture(kind)
      // Actual Git-generated bytes, not hand-authored bad output. Demonstrate the obstruction independently of port dispatch.
      expect(f.oracleRaw.toString()).toContain(kind === "gitlink" ? "160000" : "120000")
      if (kind === "symlink") {
        expect(f.oracleStatus.toString()).toContain("T  alpha.txt")
        expect(VerificationReadPort.statusPaths(f.oracleStatus)).toBeUndefined()
      }
      expect(VerificationReadPort.diffPaths(Buffer.concat([f.oracleRaw, Buffer.from([0]), f.oraclePatch]))).toBeUndefined()
      assertRefused(yield* f.port.status(f.intent("status"), current))
      assertRefused(yield* f.port.diff(f.intent("diff"), current))
      expect(f.counts.commands).toHaveLength(0)
      expect(f.counts.retained).toBe(0)
      expect(f.counts.inspected).toBe(0)
      f.unchanged()
    }), 60_000)
}

for (const fault of ["missing-pre", "drift-post", "wrong-unstaged-object"] as const) {
  it.live.skipIf(process.platform === "win32")("real Git unstaged: proof " + fault + " cannot promote evidence", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const f = yield* fixture("unstaged", fault)
      const result = yield* f.port.diff(f.intent("diff"), current)
      if (!f.jail || fault === "missing-pre") {
        assertRefused(result)
        expect(f.counts.commands).toHaveLength(0)
        expect(f.counts.captures).toBe(f.jail ? 1 : 0)
      } else {
        // A genuine Git diff ran, but its old/new OIDs are not corroborated by the claim, or the lease changed.
        // No successful receipt and no retained diagnostic is permitted for an unsupported/mismatched proof.
        expect(f.counts.commands).toHaveLength(1)
        expect(f.counts.captures).toBe(2)
        expect(result.observation.outcome).not.toBe("succeeded")
        if (fault === "drift-post") expect(result.observation.outcome).toBe("ambiguous")
        expect(result.observation.evidence).toBeUndefined()
        expect(result.observation.fullDiffSha256).toBeUndefined()
        expect(result.observation.candidateTree).toBeUndefined()
        expect(result.stdout).toBeUndefined()
        expect(result.stderr).toBeUndefined()
      }
      expect(f.counts.retained).toBe(0)
      expect(f.counts.inspected).toBe(0)
      f.unchanged()
    }), 60_000)
}
