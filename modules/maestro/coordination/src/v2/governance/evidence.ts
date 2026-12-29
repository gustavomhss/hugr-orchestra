export * as GovernanceEvidenceV2 from "./evidence"

import { createHash } from "node:crypto"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { Effect, Schema } from "effect"
import { ConfigMarkdown } from "@orchestra/core/config/markdown"
import type { Database } from "@orchestra/core/database/database"
import type { GitCli } from "@orchestra/core/git-cli"
import { SessionSchema, type SessionStore } from "@orchestra/core/session"
import { MaestroAtlasSourceV2 } from "../atlas-source"
import { GovernanceRecordsV2 } from "./records"

// Worktree evidence and context currency. The identity hash is computed exactly as the earlier runtime records it, so a legacy context stays current on V2
// only while HEAD, the diff, the untracked files and (for a grounded context) the Atlas source are unchanged.

// The append-only Atlas Memory logs (union-merged in .gitattributes): the legacy single files and the per-seat memory tree.
const MEMORY_LOGS = [".atlas/memory.jsonl", ".atlas/orientation.jsonl", ".atlas/project/orientation.jsonl"]
const MEMORY_TREE = /^\.atlas\/members\/[^/]+\/memory\//
const MEMORY = [...MEMORY_LOGS.map((file) => `:(exclude)${file}`), ":(exclude,glob).atlas/members/*/memory/**"]

export type Services = {
  readonly db: Database.Interface["db"]
  readonly store: SessionStore.Interface
  readonly atlas: MaestroAtlasSourceV2.Services
}

export const current = Effect.fn("GovernanceEvidenceV2.current")(function* (git: GitCli.Interface, directory: string) {
  // One observation is equivalent only when the requested cwd is already the literal Git root.
  const paired=yield* git.run(['rev-parse','--show-toplevel','--verify','HEAD'],{cwd:directory})
  const raw=paired.stdout.toString('utf8')
  const match=(!paired.exitCode&&!paired.truncated&&Buffer.from(raw,'utf8').equals(paired.stdout))?/^([^\r\n\0]+)\r?\n([0-9a-f]{40}|[0-9a-f]{64})\r?\n(?![\s\S])/.exec(raw):null
  const sameRoot=(a:string,b:string)=>path.isAbsolute(a)&&path.isAbsolute(b)&&(process.platform==='win32'?a.replaceAll('\\','/')===b.replaceAll('\\','/'):a===b)
  let worktree:string,headSHA:string
  if(match&&sameRoot(directory,match[1]!)){
    worktree=match[1]!;headSHA=match[2]!
  }else{
    const root=yield* git.run(['rev-parse','--show-toplevel'],{cwd:directory})
    worktree=root.text().replace(/\r?\n$/,'')
    if(root.exitCode!==0||!worktree)return undefined
    const head=yield* git.run(['rev-parse','HEAD'],{cwd:worktree})
    if(head.exitCode!==0)return undefined
    headSHA=head.text().trim()
  }
  // Atlas Memory logs are versioned with the code but are not task output: a Memory write never makes a context stale.
  const diff = yield* git.run(["diff", "--binary", "--no-ext-diff", "HEAD", "--", ".", ...MEMORY], { cwd: worktree })
  const untracked = yield* git.run(["ls-files", "--others", "--exclude-standard", "-z", "--", ".", ...MEMORY], {
    cwd: worktree,
  })
  if (diff.exitCode !== 0 || diff.truncated || untracked.exitCode !== 0 || untracked.truncated) return undefined
  const untrackedFiles = yield* Effect.forEach(untracked.text().split("\0").filter(Boolean).sort(), (file) =>
    Effect.promise(() => Bun.file(path.join(worktree, file)).arrayBuffer()).pipe(
      Effect.map((bytes) => ({ file, sha256: createHash("sha256").update(Buffer.from(bytes)).digest("hex") })),
    ),
  )
  return {
    directory,
    branch: (yield* git.branch(worktree)) ?? "DETACHED",
    headSHA,
    changedPaths: (yield* git.status(worktree))
      .map((item) => item.file)
      .filter((file) => !MEMORY_LOGS.includes(file) && !MEMORY_TREE.test(file))
      .sort(),
    diffSHA256: createHash("sha256").update(diff.stdout).digest("hex"),
    untrackedFiles,
  }
})

/** Whether a recorded context still describes the repository; any unreadable step is not current. */
export const contextIsCurrent = Effect.fn("GovernanceEvidenceV2.contextIsCurrent")(
  function* (services: Services, context: GovernanceRecordsV2.Context) {
    const evidence = yield* current(services.atlas.git, context.directory)
    if (!evidence || context.currentEvidenceIdentityHash !== GovernanceRecordsV2.hash(evidence)) return false
    if (context.mode !== "GROUNDED") return true
    if (!Schema.is(SessionSchema.ID)(context.sessionID)) return false
    const session = yield* services.store.get(context.sessionID)
    if (session?.projectID !== context.projectID || session.location.directory !== context.directory) return false
    const plan = yield* GovernanceRecordsV2.readPlanRevision(services.db, context.planRevisionID)
    if (!plan || plan.revisionHash !== context.planRevisionHash) return false
    const grounding =
      plan.revision === "v2" || plan.revision === "v3" || plan.revision === "v4" ? plan.grounding : undefined
    if (grounding === undefined) return false
    const source = yield* MaestroAtlasSourceV2.read(services.atlas, {
      projectID: session.projectID,
      directory: session.location.directory,
    })
    if (source.identityHash !== context.sourceIdentityHash || source.identityHash !== grounding.sourceIdentityHash)
      return false
    // The compiler reads the roster, which loads lazily.
    const { compileContextToolPlan } = yield* Effect.tryPromise(() => import("../../context-tool-plan"))
    const compiled = compileContextToolPlan({
      actor: { projectId: session.projectID, sessionId: session.id, memberId: "maestro" },
      revision: { id: plan.id, hash: plan.revisionHash, projectId: session.projectID, sessionId: session.id },
      territories: plan.scope.map((field) => field.value),
      units: grounding.units,
      context: source.context,
    })
    if (
      compiled.status !== "READY" ||
      !isDeepStrictEqual(compiled.plan, context.toolPlan) ||
      context.skills.length !== compiled.plan.actions.length
    )
      return false
    const matches = yield* Effect.forEach(compiled.plan.actions, (action, index) =>
      Effect.gen(function* () {
        const loaded = context.skills[index]
        if (
          !loaded ||
          loaded.unit !== action.unit ||
          loaded.name !== action.skillName ||
          loaded.contentHash !== action.contentHash ||
          loaded.receiptHash !== action.receiptHash
        )
          return false
        const content = yield* services.atlas.fs.readFileStringSafe(path.join(source.directory, action.path))
        if (content === undefined) return false
        const markdown = ConfigMarkdown.parse(content)
        return markdown.data.name === loaded.name && markdown.content === loaded.content
      }),
    )
    const after = yield* current(services.atlas.git, context.directory)
    return matches.every(Boolean) && !!after && context.currentEvidenceIdentityHash === GovernanceRecordsV2.hash(after)
  },
  Effect.catch(() => Effect.succeed(false)),
)
