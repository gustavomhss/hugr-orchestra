export * as WorkflowRemotePackage from "./remote-package"

import { Effect } from "effect"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import path from "node:path"
import { lstat, readFile, realpath } from "node:fs/promises"
import { ChildProcess } from "effect/unstable/process"
import { AppProcess } from "@orchestra/core/process"
import { ReviewRepoCI } from "@orchestra/core/review-toolkit/repo-ci"
import { WorkflowSettlementV2 } from "./settlement"
import { RelayArm } from "@orchestra/schema/relay-arm"

export type Request = {
  readonly schema: "sol-native-package-request-v1"
  readonly requestID: string
  readonly repository: string
  readonly repositoryID: number
  readonly workflowSource: string
  readonly workflowRef: string
  readonly workflowPath: ".github/workflows/sol-native-package-mac.yml"
  readonly snapshotCommit: string
  readonly candidateTree: string
  readonly baseHead: string
  readonly sourceBlobs: Readonly<Record<string, string>>
  readonly writePaths: readonly string[]
  readonly expectedCases: readonly RelayArm.WorkflowTestCase[]
  readonly identity: {
    readonly executionSessionID: string
    readonly assistantMessageID: string
    readonly tokenSHA256: string
    readonly expected: RelayArm.WorkflowPosition
    readonly reviewID: string
    readonly hostedChecksDigest: string
    readonly holdChallenge: string
  }
}

export function validatePacket(request: Request, packet: unknown) {
  const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)
  const need = (condition: unknown) => { if (!condition) throw new Error("REMOTE_PACKAGE_INVALID") }
  need(object(packet))
  if (!object(packet)) throw new Error("REMOTE_PACKAGE_INVALID")
  const keys = ["schema", "requestID", "actionsRunID", "actionsJobID", "actionsRunAttempt", "job", "run", "artifact", "proof", "reportB64", "reportSHA256"]
  need(isDeepStrictEqual(Object.keys(packet).toSorted(), keys.toSorted()))
  const { job, run, artifact, proof } = packet
  need(object(job) && object(run) && object(artifact) && object(proof))
  if (!object(job) || !object(run) || !object(artifact) || !object(proof)) throw new Error("REMOTE_PACKAGE_INVALID")
  const proofKeys = ["schema", "requestID", "repository", "repositoryID", "workflowSource", "snapshotCommit", "snapshotTree", "candidateTree", "baseHead", "sourceBlobs", "writePaths", "runnerWorktree", "runnerCwd", "testFiles", "platform", "githubActions", "ci", "runnerOS", "runnerName", "runID", "runAttempt", "leaseExpiresAt", "reportSHA256", "testCases", "outcome", "omniEnabled", "authorizedCommand"]
  need(isDeepStrictEqual(Object.keys(proof).toSorted(), proofKeys.toSorted()))
  need(packet.schema === "sol-native-package-result-v1" && packet.requestID === request.requestID && proof.schema === "sol-native-package-worker-v1")
  for (const key of ["requestID", "repository", "repositoryID", "workflowSource", "snapshotCommit", "candidateTree", "baseHead", "sourceBlobs", "writePaths"] as const) need(isDeepStrictEqual(proof[key], request[key]))
  const decimal = (value: unknown) => typeof value === "string" && /^[1-9][0-9]*$/.test(value) && Number.isSafeInteger(Number(value))
  need(decimal(packet.actionsRunID) && decimal(packet.actionsJobID) && decimal(packet.actionsRunAttempt))
  need(job.id === Number(packet.actionsJobID) && job.run_id === Number(packet.actionsRunID) && job.run_attempt === Number(packet.actionsRunAttempt) && job.status === "in_progress" && job.runner_group_name === "GitHub Actions" && typeof job.runner_name === "string" && job.runner_name.length > 0 && job.runner_name === proof.runnerName && Array.isArray(job.labels) && job.labels.some((label: unknown) => typeof label === "string" && /^ubuntu-(?:latest|[0-9]+\.[0-9]+)$/.test(label)))
  need(object(run.repository) && run.repository.id === request.repositoryID && run.repository.full_name === request.repository && run.id === Number(packet.actionsRunID) && run.run_attempt === Number(packet.actionsRunAttempt) && run.head_sha === request.workflowSource && run.head_branch === request.workflowRef && run.event === "workflow_dispatch" && (run.path === request.workflowPath || run.path === `${request.workflowPath}@${request.workflowRef}`) && run.status === "in_progress")
  need(object(artifact.workflow_run) && artifact.workflow_run.id === Number(packet.actionsRunID) && artifact.workflow_run.head_sha === request.workflowSource && typeof artifact.id === "number" && Number.isSafeInteger(artifact.id) && artifact.id > 0 && artifact.name === `native-package-${request.requestID}` && artifact.expired === false && typeof artifact.archiveSHA256 === "string" && /^[a-f0-9]{64}$/.test(artifact.archiveSHA256) && artifact.digest === `sha256:${artifact.archiveSHA256}`)
  need(isDeepStrictEqual(proof.testFiles, [...new Set(request.expectedCases.map((item) => item.file))].toSorted()) && Array.isArray(proof.testCases) && WorkflowSettlementV2.samePackageCases(request.expectedCases, proof.testCases as readonly RelayArm.WorkflowTestCase[]))
  need(proof.platform === "linux" && proof.githubActions === true && proof.ci === true && proof.runnerOS === "Linux" && proof.omniEnabled === true && proof.runID === packet.actionsRunID && proof.runAttempt === packet.actionsRunAttempt && typeof proof.leaseExpiresAt === "number" && proof.leaseExpiresAt >= Date.now() + 90000 && typeof proof.authorizedCommand === "string" && proof.authorizedCommand.length > 0 && isDeepStrictEqual(proof.outcome, { status: "pass", exitCode: 0 }))
  need(typeof proof.snapshotTree === "string" && /^[a-f0-9]{40}$/.test(proof.snapshotTree) && typeof proof.runnerWorktree === "string" && proof.runnerWorktree.startsWith("/") && typeof proof.runnerCwd === "string" && proof.runnerCwd.startsWith(proof.runnerWorktree + "/"))
  need(typeof packet.reportB64 === "string" && typeof packet.reportSHA256 === "string" && /^[a-f0-9]{64}$/.test(packet.reportSHA256) && packet.reportSHA256 === proof.reportSHA256)
  if (typeof packet.reportB64 !== "string" || typeof packet.reportSHA256 !== "string") throw new Error("REMOTE_PACKAGE_INVALID")
  const report = Buffer.from(packet.reportB64, "base64")
  need(report.length > 0 && report.length <= 524288 && report.toString("base64") === packet.reportB64 && createHash("sha256").update(report).digest("hex") === packet.reportSHA256)
  return { packet, proof, report, reportSHA256: packet.reportSHA256 }
}

export const verify = Effect.fn("WorkflowRemotePackage.verify")(function* (input: {
  readonly request: Request
  readonly authorize: (command: string) => Effect.Effect<void, unknown>
  readonly observeOnly?: boolean
}) {
  const fail = () => new Error("REMOTE_PACKAGE_UNAVAILABLE")
  const driver = process.env.ORCHESTRA_SOL_PACKAGE_DRIVER
  const pin = process.env.ORCHESTRA_SOL_PACKAGE_DRIVER_SHA256
  const state = process.env.ORCHESTRA_SOL_PACKAGE_STATE
  if (!driver || !path.isAbsolute(driver) || !pin || !/^[a-f0-9]{64}$/.test(pin) || !state || !path.isAbsolute(state) || !process.env.ORCHESTRA_REVIEW_CI_WORKTREE || !path.isAbsolute(process.env.ORCHESTRA_REVIEW_CI_WORKTREE)) return yield* Effect.fail(fail())
  const checked = yield* Effect.tryPromise({
    try: async () => {
      const actual = await realpath(driver)
      const info = await lstat(driver)
      const statePath = await realpath(state)
      const stateInfo = await lstat(state)
      if (!stateInfo.isDirectory() || stateInfo.isSymbolicLink() || stateInfo.uid !== process.getuid?.() || (stateInfo.mode & 0o077) !== 0) return false
      for (let directory = path.dirname(driver); directory !== "/"; directory = path.dirname(directory)) {
        const parent = await lstat(directory)
        if (!parent.isDirectory() || parent.isSymbolicLink() || (parent.uid !== 0 && parent.uid !== process.getuid?.()) || (parent.mode & 0o022) !== 0) return false
      }
      const casePath = await realpath(process.env.ORCHESTRA_REVIEW_CI_WORKTREE!)
      const relative = path.relative(casePath, driver)
      const stateRelative = path.relative(casePath, state)
      if (actual !== driver || !info.isFile() || info.isSymbolicLink() || (info.mode & 0o022) !== 0 || info.uid !== process.getuid?.() || statePath !== state || relative === "" || (!relative.startsWith(".." + path.sep) && !path.isAbsolute(relative)) || stateRelative === "" || (!stateRelative.startsWith(".." + path.sep) && !path.isAbsolute(stateRelative))) return false
      return createHash("sha256").update(await readFile(driver)).digest("hex") === pin
    }, catch: fail,
  })
  if (!checked) return yield* Effect.fail(fail())
  const env = Object.fromEntries(["PATH", "HOME", "GH_CONFIG_DIR", "ORCHESTRA_SOL_MAC_BINDING", "ORCHESTRA_SOL_MAC_BINDING_SHA256", "ORCHESTRA_SOL_PACKAGE_DRIVER", "ORCHESTRA_SOL_PACKAGE_DRIVER_SHA256", "ORCHESTRA_SOL_PACKAGE_STATE", "ORCHESTRA_SOL_PACKAGE_REPOSITORY_ID", "ORCHESTRA_SOL_PACKAGE_SOURCE", "ORCHESTRA_SOL_PACKAGE_REF"].flatMap((key) => process.env[key] === undefined ? [] : [[key, process.env[key]!]]))
  env.ORCHESTRA_SOL_PACKAGE_REPOSITORY = input.request.repository
  if (input.observeOnly) env.ORCHESTRA_SOL_PACKAGE_OBSERVE_ONLY = "1"
  if (!input.observeOnly) yield* input.authorize(`remote package verification ${input.request.requestID} via ${driver}`)
  const processes = yield* AppProcess.Service
  const result = yield* processes.run(ChildProcess.make("/usr/bin/python3", [driver], { env, extendEnv: false }), {
    stdin: JSON.stringify(input.request), timeout: "20 minutes", maxOutputBytes: 2 * 1024 * 1024, maxErrorBytes: 4096,
  })
  if (result.exitCode !== 0 || result.stdoutTruncated || result.stderrTruncated) return yield* Effect.fail(fail())
  const validated = yield* Effect.try({ try: () => validatePacket(input.request, JSON.parse(result.stdout.toString("utf8"))), catch: fail })
  const parsed = yield* WorkflowSettlementV2.readPackageReport(validated.report.toString("utf8"))
  if (parsed.status !== "ready") return yield* Effect.fail(fail())
  const proof = validated.proof
  if (typeof proof.runnerWorktree !== "string" || typeof proof.runnerCwd !== "string") return yield* Effect.fail(fail())
  const root = path.posix.normalize(proof.runnerWorktree)
  const cwd = path.posix.normalize(proof.runnerCwd)
  if (root !== proof.runnerWorktree || cwd !== proof.runnerCwd || !cwd.startsWith(root + "/")) return yield* Effect.fail(fail())
  const expectedFiles = new Set(input.request.expectedCases.map((item) => item.file))
  if (parsed.suites.some((suite) => !suite || suite.files.some((file) => !expectedFiles.has(path.posix.relative(root, path.posix.resolve(cwd, file)))))) return yield* Effect.fail(fail())
  const testCases = parsed.cases.map((item) => ({ file: path.posix.relative(root, path.posix.resolve(cwd, item["@file"])), name: item["@name"] }))
  if (parsed.cases.some((item) => "failure" in item || "error" in item || "skipped" in item) || testCases.some((item) => item.file.startsWith("../") || path.posix.isAbsolute(item.file)) || !WorkflowSettlementV2.samePackageCases(input.request.expectedCases, testCases) || (!Array.isArray(proof.testCases) || !WorkflowSettlementV2.samePackageCases(testCases, proof.testCases as readonly RelayArm.WorkflowTestCase[])) || !isDeepStrictEqual(proof.testFiles, [...new Set(testCases.map((item) => item.file))].toSorted())) return yield* Effect.fail(fail())
  const reportSHA256 = input.observeOnly
    ? validated.reportSHA256
    : yield* Effect.promise(() => ReviewRepoCI.retainPackageReport(process.env.ORCHESTRA_REVIEW_CI_WORKTREE ?? "", validated.report))
  if (!reportSHA256 || reportSHA256 !== validated.reportSHA256) return yield* Effect.fail(fail())
  return { outcome: { status: "pass" as const, exitCode: 0 }, proof: { testCases, reportSHA256 }, actionsRunID: String(validated.packet.actionsRunID), actionsJobID: String(validated.packet.actionsJobID), actionsRunAttempt: String(validated.packet.actionsRunAttempt) }
})
