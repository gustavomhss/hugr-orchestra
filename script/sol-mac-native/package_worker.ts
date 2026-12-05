import { createHash } from "node:crypto"
import { appendFile, mkdir, readFile, realpath, writeFile } from "node:fs/promises"
import path from "node:path"
import process from "node:process"
import { Effect, Layer } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { FSUtil } from "@orchestra/core/fs-util"
import { WorkflowSettlementV2 } from "../../modules/maestro/coordination/src/v2/workflow/settlement"

const repo = "gustavomhss/hugr-orchestra"
const workflow = ".github/workflows/sol-native-package-mac.yml"
const sourceRef = "sol-mac-native"
const caseBaseHead = "3c199f8ba92a808da542b387ef869dacf73cf9a2"
const scopePaths = ["packages/tui/src/util/error.ts", "packages/tui/test/util/error.test.ts"]
const reportLimit = 512 * 1024
const holdSeconds = 1200
const services = Layer.mergeAll(AppNodeBuilder.build(FSUtil.node), AppNodeBuilder.build(AppProcess.node))
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const compact = (value: unknown) => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
    : item,
)
const need = (ok: unknown, reason: string): asserts ok => {
  if (!ok) throw new Error(`SOL_PACKAGE_WORKER:${reason}`)
}
type Request = {
  schema: "sol-native-package-request-v1"
  requestID: string
  repository: string
  repositoryID: number
  workflowSource: string
  workflowRef: string
  workflowPath: string
  snapshotCommit: string
  candidateTree: string
  baseHead: string
  sourceBlobs: Record<string, string>
  writePaths: string[]
  expectedCases: { file: string; name: string }[]
  identity: Record<string, unknown>
}

async function command(executable: string, args: string[], cwd: string, env?: Record<string, string>) {
  const result = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    return yield* processes.run(ChildProcess.make(executable, args, { cwd, env, extendEnv: true }),
      { timeout: "5 minutes", maxOutputBytes: 8 * 1024 * 1024, maxErrorBytes: 1024 * 1024 })
  }).pipe(Effect.provide(services))))
  need(result.exitCode === 0 && !result.stdoutTruncated && !result.stderrTruncated, "approved_process_failed")
  return result.stdout.toString("utf8").trim()
}

function git(args: string[], cwd: string, index?: string) {
  return command("git", ["-C", cwd, ...args], cwd, index ? { GIT_INDEX_FILE: index } : undefined)
}

function trackedAt(commit: string, file: string, cwd: string) {
  return command("git", ["-C", cwd, "cat-file", "-e", `${commit}:${file}`], cwd)
    .then(() => true, () => false)
}

async function input() {
  const eventPath = process.env.GITHUB_EVENT_PATH
  need(eventPath && path.isAbsolute(eventPath), "missing_dispatch_event")
  const event = JSON.parse(await readFile(eventPath, "utf8"))
  const dispatch = event.inputs
  need(dispatch && dispatch.request_id && dispatch.request_b64 && dispatch.snapshot_commit, "missing_dispatch_inputs")
  need(dispatch.request_b64.length <= 60000, "request_input_too_large")
  const raw = Buffer.from(dispatch.request_b64, "base64")
  need(raw.length > 0 && raw.length <= 45000 && raw.toString("base64") === dispatch.request_b64, "invalid_request_encoding")
  const request = JSON.parse(raw.toString("utf8")) as Request
  const unsigned = { ...request } as Record<string, unknown>
  delete unsigned.requestID
  need(hash(Buffer.from(compact(unsigned))) === request.requestID && dispatch.request_id === request.requestID,
    "request_digest_mismatch")
  need(request.schema === "sol-native-package-request-v1" && request.repository === repo
    && request.workflowPath === workflow && request.workflowRef === sourceRef
    && request.workflowSource === process.env.GITHUB_SHA && process.env.GITHUB_REF === `refs/heads/${sourceRef}`
    && request.repositoryID === Number(process.env.GITHUB_REPOSITORY_ID), "request_source_mismatch")
  need(request.baseHead === caseBaseHead && dispatch.snapshot_commit === request.snapshotCommit
    && /^[a-f0-9]{40}$/.test(request.snapshotCommit)
    && /^[a-f0-9]{40}$/.test(request.candidateTree), "snapshot_identity_mismatch")
  need(JSON.stringify(request.writePaths) === JSON.stringify(scopePaths), "ordered_scope_mismatch")
  need(request.expectedCases.length > 0 && new Set(request.expectedCases.map((row) => `${row.file}\0${row.name}`)).size
    === request.expectedCases.length && request.expectedCases.every((row) => row.file === scopePaths[1] && row.name.length > 0),
    "expected_case_set_mismatch")
  need(Object.keys(request.sourceBlobs).sort().join("\0") === [...scopePaths].sort().join("\0")
    && Object.values(request.sourceBlobs).every((blob) => /^[a-f0-9]{40}$/.test(blob)), "source_blob_map_mismatch")
  return { request, raw }
}

async function prepareSnapshot(request: Request, worktree: string) {
  await git(["fetch", "--no-tags", "origin", request.snapshotCommit], worktree)
  const snapshotTree = await git(["rev-parse", `${request.snapshotCommit}^{tree}`], worktree)
  need(/^[a-f0-9]{40}$/.test(snapshotTree) && !(await trackedAt(request.baseHead, ".ci-run.json", worktree)),
    "snapshot_or_base_marker_mismatch")
  const marker = await git(["ls-tree", "-z", request.snapshotCommit, "--", ".ci-run.json"], worktree)
  need(marker.includes(".ci-run.json"), "snapshot_ci_run_marker_missing")
  const index = path.join(process.env.RUNNER_TEMP!, `sol-package-index-${request.requestID}`)
  await git(["read-tree", request.snapshotCommit], worktree, index)
  await git(["update-index", "--force-remove", "--", ".ci-run.json"], worktree, index)
  const projectedTree = await git(["write-tree"], worktree, index)
  need(projectedTree === request.candidateTree, "snapshot_projection_tree_mismatch")
  const projectedChanges = (await git(["diff", "--name-only", request.baseHead, projectedTree, "--"], worktree))
    .split("\n").filter(Boolean).sort()
  need(JSON.stringify(projectedChanges) === JSON.stringify([...scopePaths].sort()), "projected_tree_scope_mismatch")
  const files = (await git(["ls-tree", "-rz", projectedTree, ...scopePaths], worktree))
    .split("\0").filter(Boolean).map((line) => {
      const [meta, file] = line.split("\t")
      const [mode, kind, blob] = meta.split(" ")
      return { file, mode, kind, blob }
    })
  need(files.length === scopePaths.length && files.every((entry) => entry.kind === "blob"
    && ["100644", "100755"].includes(entry.mode) && request.sourceBlobs[entry.file] === entry.blob),
    "snapshot_blob_map_mismatch")
  const candidate = path.join(process.env.RUNNER_TEMP!, `sol-package-${request.requestID}`)
  await git(["worktree", "add", "--detach", candidate, request.baseHead], worktree)
  await git(["checkout-index", "--force", `--prefix=${candidate}/`, "--", ...scopePaths], worktree, index)
  need(await realpath(candidate) === candidate, "candidate_worktree_not_canonical")
  need(!await Bun.file(path.join(candidate, ".ci-run.json")).exists(), "projected_marker_still_present")
  await verifyCandidate(request, candidate)
  return { candidate, snapshotTree }
}

async function verifyCandidate(request: Request, candidate: string) {
  const changed = (await git(["diff", "--name-only", request.baseHead, "--"], candidate)).split("\n").filter(Boolean).sort()
  need(JSON.stringify(changed) === JSON.stringify([...scopePaths].sort()), "candidate_scope_changed")
  for (const file of scopePaths)
    need(await git(["hash-object", file], candidate) === request.sourceBlobs[file], "candidate_blob_changed")
}

async function main() {
  need(process.platform === "linux" && process.env.RUNNER_OS === "Linux"
    && process.env.GITHUB_RUN_ID && process.env.GITHUB_RUN_ATTEMPT, "real_linux_actions_required")
  const { request, raw } = await input()
  const workflowSource = await git(["rev-parse", "HEAD"], process.cwd())
  const workflowTree = await git(["rev-parse", "HEAD^{tree}"], process.cwd())
  need(workflowSource === request.workflowSource && workflowTree.length === 40, "workflow_checkout_source_mismatch")
  const workspace = process.cwd()
  const { candidate, snapshotTree } = await prepareSnapshot(request, workspace)
  await command("bun", ["install", "--frozen-lockfile"], candidate)
  const reportDirectory = path.join(process.env.RUNNER_TEMP!, `sol-package-report-${request.requestID}`)
  await mkdir(reportDirectory, { mode: 0o700 })
  process.env.ORCHESTRA_REVIEW_CI_REQUIRED = "1"
  process.env.ORCHESTRA_REVIEW_CI_WORKTREE = candidate
  process.env.ORCHESTRA_REVIEW_CI_DIRECTORY = reportDirectory
  let authorizedCommand = ""
  let omniEnabled = false
  const result = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const processes = yield* AppProcess.Service
    omniEnabled = processes.omniEnabled === true
    need(omniEnabled, "omni_process_spawner_required")
    return yield* WorkflowSettlementV2.verification(candidate, (command) => Effect.sync(() => {
      const packageCwd = path.join(candidate, "packages/tui")
      const authorizedPrefix = `cd ${JSON.stringify(packageCwd)} && ${[process.execPath, "test", "./test/util/error.test.ts", "--timeout", "30000", "--reporter=junit"].map((item) => JSON.stringify(item)).join(" ")} "--reporter-outfile=`
      need(command.startsWith(authorizedPrefix) && command.endsWith('"'), "verification_command_scope_mismatch")
      need(!authorizedCommand, "duplicate_authorized_verification")
      authorizedCommand = command
    }), { worktree: candidate, writePaths: request.writePaths,
      expectedCases: request.expectedCases, hosted: true }).pipe(
        Effect.provideService(FSUtil.Service, fs),
        Effect.provideService(AppProcess.Service, processes),
      )
  }).pipe(Effect.provide(services))))
  need(result.outcome.status === "pass" && result.proof?.testCases, "qualified_workflow_verification_failed")
  const reportPath = path.join(reportDirectory, `package-report-${result.proof.reportSHA256}.xml`)
  const report = await readFile(reportPath)
  need(report.length <= reportLimit && hash(report) === result.proof.reportSHA256, "retained_raw_junit_mismatch")
  const reportedCases = [...result.proof.testCases].sort((a, b) => `${a.file}\0${a.name}`.localeCompare(`${b.file}\0${b.name}`))
  const expectedCases = [...request.expectedCases].sort((a, b) => `${a.file}\0${a.name}`.localeCompare(`${b.file}\0${b.name}`))
  need(JSON.stringify(reportedCases) === JSON.stringify(expectedCases), "settlement_cases_mismatch")
  await verifyCandidate(request, candidate)
  const now = Date.now() / 1000
  const proof = { schema: "sol-native-package-worker-v1", requestID: request.requestID,
    repository: repo, repositoryID: request.repositoryID, workflowSource, snapshotCommit: request.snapshotCommit,
    snapshotTree, candidateTree: request.candidateTree, baseHead: request.baseHead, sourceBlobs: request.sourceBlobs,
    writePaths: request.writePaths, runnerWorktree: candidate,
    runnerCwd: path.join(candidate, "packages/tui"),
    testFiles: [...new Set(request.expectedCases.map((row) => row.file))].sort(),
    platform: "linux", githubActions: true, ci: true, runnerOS: "Linux",
    runnerName: process.env.RUNNER_NAME!, runID: process.env.GITHUB_RUN_ID!,
    runAttempt: process.env.GITHUB_RUN_ATTEMPT!, leaseExpiresAt: (now + holdSeconds) * 1000,
    reportSHA256: result.proof.reportSHA256,
    testCases: [...result.proof.testCases].sort((a, b) => `${a.file}\0${a.name}`.localeCompare(`${b.file}\0${b.name}`)),
    outcome: { status: "pass", exitCode: 0 }, omniEnabled, authorizedCommand }
  const out = path.join(process.env.RUNNER_TEMP!, `sol-package-artifact-${request.requestID}`)
  await mkdir(out, { mode: 0o700 })
  await writeFile(path.join(out, "request.json"), raw, { flag: "wx", mode: 0o600 })
  await writeFile(path.join(out, "proof.json"), JSON.stringify(proof, null, 2) + "\n", { flag: "wx", mode: 0o600 })
  await writeFile(path.join(out, "package-report.xml"), report, { flag: "wx", mode: 0o600 })
  const ready = { schema: "sol-native-package-worker-ready-v1",
    requestID: request.requestID, artifactDirectory: out, reportSHA256: proof.reportSHA256,
    proofSHA256: hash(Buffer.from(JSON.stringify(proof, null, 2) + "\n")),
    nativeTaskTokenIncluded: false }
  process.stdout.write(JSON.stringify(ready) + "\n")
  need(process.env.GITHUB_OUTPUT, "workflow_output_file_missing")
  await appendFile(process.env.GITHUB_OUTPUT, `artifact-directory=${out}\nrequest-id=${request.requestID}\n`)
}

main().catch(() => {
  process.stderr.write("SOL package worker failed closed; inspect the Actions job and artifact.\n")
  process.exitCode = 1
})
