import { createHash } from "node:crypto"

import { stat } from "node:fs/promises"

import path from "node:path"

import { isDeepStrictEqual } from "node:util"

import { Effect, Option, Schema } from "effect"

import type { GitCli } from "@orchestra/core/git-cli"

import { WorkflowReviewV2 } from "../workflow/review"

import { reviewRejected } from "./review-records-primitives"

import type { TaskReviewArtifact, ReviewInput } from "./review-records-primitives"



export const REVIEW_ARTIFACT_MAX_BYTES = 256 * 1024

const pathIdentity = Effect.fn("MaestroReviewRecords.pathIdentity")(function* (value: string) {
  return yield* Effect.tryPromise(() =>
    stat(value, { bigint: true }).then((info) => (info.ino === 0n ? undefined : `${info.dev}:${info.ino}`)),
  ).pipe(Effect.catch(() => Effect.succeed(undefined)))
})

export const samePath = Effect.fn("MaestroReviewRecords.samePath")(function* (left: string, right: string) {
  const identity = yield* pathIdentity(left)
  return identity !== undefined && identity === (yield* pathIdentity(right))
})

export const containsPath = Effect.fn("MaestroReviewRecords.containsPath")(function* (root: string, target: string) {
  const identity = yield* pathIdentity(root)
  if (!identity) return false
  const identities = yield* Effect.forEach(ancestors(target), pathIdentity)
  return identities.includes(identity)
})

function ancestors(value: string): string[] {
  const resolved = path.resolve(value)
  const parent = path.dirname(resolved)
  if (parent === resolved) return [resolved]
  return [resolved, ...ancestors(parent)]
}

export const requireTaskArtifact=Effect.fn('MaestroReviewRecords.requireTaskArtifact')(function*(git:GitCli.Interface,task:TaskReviewArtifact,cardHash:string){
 const strict=WorkflowReviewV2.literalGit(git),cwd=task.worktree
 const direct=yield* strict.run(['symbolic-ref','-q',task.artifactRef],{cwd})
 const ref=yield* strict.run(['rev-parse','--verify',task.artifactRef],{cwd}),tree=yield* strict.run(['cat-file','-t',task.headSHA],{cwd}),base=yield* strict.run(['cat-file','-t',task.baseSHA],{cwd})
 if(direct.exitCode!==1||direct.truncated||ref.exitCode||ref.truncated||ref.text().trim()!==task.headSHA||tree.exitCode||tree.truncated||tree.text().trim()!=='tree'||base.exitCode||base.truncated||base.text().trim()!=='commit')return yield* reviewRejected('task-review-ref-mismatch')
 const reviewed=yield* diffArtifact(strict,cwd,task.baseSHA,task.headSHA)
 if(reviewed.names.exitCode||reviewed.names.truncated||!reviewed.names.stdout.length||!Buffer.from(reviewed.names.text(),'utf8').equals(reviewed.names.stdout)||!reviewed.names.text().endsWith('\0')||reviewed.diff.exitCode||reviewed.diff.truncated||!reviewed.diff.stdout.length||reviewed.sha256!==task.sha256||!isDeepStrictEqual(reviewed.changedPaths.slice().sort(),task.changedPaths)||task.changedPaths.some(file=>path.isAbsolute(file)||path.win32.isAbsolute(file)||file.includes('\0')||path.posix.normalize(file)!==file||file.split(/[\\/]/).some(part=>part==='.'||part==='..')||!task.writePaths.some(root=>{const rel=path.relative(path.resolve(cwd,root),path.resolve(cwd,file));return rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel)})))return yield* reviewRejected('task-review-artifact-mismatch')
 return {artifact:{workCardHash:cardHash,baseSHA:task.baseSHA,headSHA:task.headSHA,worktree:task.worktree,changedPaths:task.changedPaths,sha256:task.sha256},diff:reviewed.diff.text()}
})

export const requireArtifact = Effect.fn("MaestroReviewRecords.requireArtifact")(function* (
  git: GitCli.Interface,
  artifact: ReviewInput["artifact"],
  cardHash: string,
  directory: string,
  projectWorktree: string,
) {
  if (!isSHA(artifact.baseSHA) || !isSHA(artifact.headSHA)) return yield* reviewRejected("malformed-artifact-sha")
  if (artifact.changedPaths.some((item) => !validPath(item))) return yield* reviewRejected("malformed-artifact-path")
  if (!/^[0-9a-f]{64}$/.test(artifact.sha256)) return yield* reviewRejected("malformed-artifact-digest")
  const status = yield* git.run(["status", "--porcelain=v1", "--untracked-files=all"], { cwd: directory })
  if (status.exitCode !== 0 || status.truncated || status.text().trim())
    return yield* reviewRejected("artifact-context-mismatch")
  const root = yield* git.run(["rev-parse", "--show-toplevel"], { cwd: directory })
  const worktree = root.text().trim()
  if (root.exitCode !== 0 || !worktree) return yield* reviewRejected("git-root-unavailable")
  if (
    !(yield* samePath(artifact.worktree, worktree)) ||
    !(yield* samePath(projectWorktree, worktree)) ||
    !(yield* containsPath(worktree, directory))
  )
    return yield* reviewRejected("artifact-worktree-mismatch")
  const base = yield* git.run(["rev-parse", "--verify", `${artifact.baseSHA}^{commit}`], { cwd: worktree })
  const head = yield* git.run(["rev-parse", "--verify", `${artifact.headSHA}^{commit}`], { cwd: worktree })
  if (
    base.exitCode !== 0 ||
    base.text().trim() !== artifact.baseSHA ||
    head.exitCode !== 0 ||
    head.text().trim() !== artifact.headSHA
  )
    return yield* reviewRejected("artifact-sha-not-found")
  const parentage = yield* git.run(["merge-base", "--is-ancestor", artifact.baseSHA, artifact.headSHA], {
    cwd: worktree,
  })
  if (parentage.exitCode !== 0) return yield* reviewRejected("artifact-parentage-mismatch")
  const current = yield* git.run(["rev-parse", "HEAD"], { cwd: worktree })
  if (current.exitCode !== 0 || current.text().trim() !== artifact.headSHA)
    return yield* reviewRejected("artifact-context-mismatch")
  const reviewed = yield* diffArtifact(git, worktree, artifact.baseSHA, artifact.headSHA)
  if (reviewed.names.exitCode !== 0 || !isDeepStrictEqual(reviewed.changedPaths, artifact.changedPaths))
    return yield* reviewRejected("artifact-path-mismatch")
  if (reviewed.diff.truncated) return yield* reviewRejected("artifact-too-large")
  if (reviewed.diff.exitCode !== 0 || reviewed.diff.stdout.length === 0 || reviewed.sha256 !== artifact.sha256)
    return yield* reviewRejected("artifact-bytes-mismatch")
  return {
    artifact: {
      workCardHash: cardHash,
      sha256: reviewed.sha256,
      baseSHA: artifact.baseSHA,
      headSHA: artifact.headSHA,
      worktree,
      changedPaths: reviewed.changedPaths,
    },
    diff: reviewed.diff.text(),
  }
})

/** The committed branch delta a plan review judges, read exactly as the earlier runtime reads it. */
export const diffArtifact = Effect.fn("MaestroReviewRecords.diffArtifact")(function* (
  git: GitCli.Interface,
  worktree: string,
  baseSHA: string,
  headSHA: string,
) {
  const names = yield* git.run(
    ["diff", "--no-ext-diff", "--no-renames", "--name-only", "-z", baseSHA, headSHA, "--", "."],
    { cwd: worktree },
  )
  const diff = yield* git.run(
    [
      "diff",
      "--binary",
      "--full-index",
      "--no-ext-diff",
      "--no-renames",
      "--src-prefix=a/",
      "--dst-prefix=b/",
      baseSHA,
      headSHA,
      "--",
      ".",
    ],
    { cwd: worktree, maxOutputBytes: REVIEW_ARTIFACT_MAX_BYTES },
  )
  return {
    names,
    diff,
    changedPaths: names.text().split("\0").filter(Boolean),
    sha256: createHash("sha256").update(diff.stdout).digest("hex"),
  }
})

function isSHA(value: string) {
  return /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value)
}

export function validPath(value: string) {
  return value.length > 0 && !path.isAbsolute(value) && !value.split(/[\\/]/).includes("..")
}
