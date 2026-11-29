import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { GitCli } from "@orchestra/core/git-cli"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { WorkflowGitAuthority } from "../src/v2/workflow/git-authority"
import { repo } from "./fixture/lucy-pr-entry"
import { worktree } from "./fixture/v2-governance"

test("strict hosted Git authority requires the literal order file and the independently pinned guard", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(
    Effect.scoped(Effect.gen(function* () {
      const directory = yield* worktree
      const git = yield* GitCli.Service
      const refs = yield* repo(directory)
      const command = (...args: string[]) =>
        git.run(["-c", "user.name=Fixture", "-c", "user.email=fixture@example.com", "-c", "commit.gpgsign=false", ...args],
          { cwd: directory }).pipe(Effect.map((result) => {
            if (result.exitCode || result.truncated) throw new Error(result.stderr.toString())
            return result.text().trim()
          }))
      yield* command("commit", "--allow-empty", "-qm", "Plan head")
      const headSHA = yield* command("rev-parse", "HEAD")
      const orderFile = path.join(directory, "empty-order")
      yield* Effect.promise(() => writeFile(orderFile, ""))
      const listing = yield* command("diff", "--name-status", refs.base, headSHA)
      yield* command("config", "--local", "diff.orderFile", orderFile)
      expect(yield* command("diff", "--name-status", refs.base, headSHA)).toBe(listing)

      const env = {
        ORCHESTRA_REVIEW_CI_REQUIRED: "1",
        ORCHESTRA_REVIEW_CI_WORKTREE: directory,
        ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE: orderFile,
        ORCHESTRA_REVIEW_CI_GUARD_BASE: refs.base,
      }
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const previous = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]))
          Object.assign(process.env, env)
          return previous
        }),
        (previous) => Effect.sync(() => {
          for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[name]
            if (value !== undefined) process.env[name] = value
          }
        }),
      )
      const check = (guardBase: string) => WorkflowGitAuthority.check(git, { worktree: directory, headSHA, guardBase })
      expect(yield* Effect.flip(check(refs.base))).toMatchObject({ reason: "WORKFLOW_GIT_ORDER_CHANGED" })
      process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE = "/dev/null"
      expect(yield* Effect.flip(check(refs.base))).toMatchObject({ reason: "WORKFLOW_GIT_ORDER_CHANGED" })
      yield* command("config", "--local", "diff.orderFile", "/dev/null")

      yield* command("merge-base", "--is-ancestor", refs.head, headSHA)
      expect(yield* Effect.flip(check(refs.head))).toMatchObject({ reason: "WORKFLOW_GUARD_BASE_UNAVAILABLE" })
      delete process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE
      expect(yield* Effect.flip(check(refs.head))).toMatchObject({ reason: "WORKFLOW_GUARD_BASE_UNAVAILABLE" })
      process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE = refs.base
      yield* check(refs.base)

      delete process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE
      process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE = orderFile
      yield* command("config", "--local", "diff.orderFile", orderFile)
      yield* WorkflowGitAuthority.check(git, { worktree: directory, headSHA })
    })).pipe(Effect.provide(AppNodeBuilder.build(GitCli.node))),
  )
})
