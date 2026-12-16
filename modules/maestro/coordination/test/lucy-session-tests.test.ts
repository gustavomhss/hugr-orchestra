import { expect, test } from "bun:test"
import { DateTime, Effect, Exit, Schema } from "effect"
import { Database } from "@orchestra/core/database/database"
import { GitCli } from "@orchestra/core/git-cli"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import type { SessionSchema } from "@orchestra/core/session"
import { SessionRecovery } from "@orchestra/core/session/recovery"
import { SessionMessageTable } from "@orchestra/core/session/sql"
import { SessionMessage } from "@orchestra/schema/session-message"
import { ReviewResultV2 } from "../src/v2/governance/review-result"
import { authoredSkills, run, type Ctx } from "./fixture/lucy-pr-entry"
import { session } from "./fixture/v2-governance"

const skills = await authoredSkills()
const model = { id: ModelV2.ID.make("model"), providerID: ProviderV2.ID.make("provider") }
const encode = Schema.encodeSync(SessionMessage.Message)
const command = "python3 -m unittest discover -s tests -v"
const review = (ctx: Ctx) => ctx.invoke("maestro", { kind: "pr", tier: "quick", baseRef: ctx.base, headRef: ctx.head })
const local = (text: string) => ReviewResultV2.parse(text)?.checks.filter((row) => row.pack === "session-test")
const tree = (ctx: Ctx) => Effect.gen(function* () {
  const git = yield* GitCli.Service
  return (yield* git.run(["rev-parse", ctx.head + "^{tree}"], { cwd: ctx.directory })).text().trim()
})

const record = Effect.fnUntraced(function* (ctx: Ctx, seq: number, hash: string, opts: {
  child?: SessionSchema.ID; task?: SessionSchema.ID; end?: string; workdir?: string; exit?: number
  command?: string; timeout?: boolean; truncated?: boolean; unpublished?: boolean; provider?: boolean
} = {}) {
  const { db } = yield* Database.Service
  const sid = opts.child ?? ctx.parent
  const id = SessionMessage.ID.create()
  const name = opts.task ? "task" : "bash"
  const time = { created: DateTime.makeUnsafe(1700000000000 + seq), completed: DateTime.makeUnsafe(1700000000001 + seq) }
  const callID = "call_" + seq
  const { type, id: messageID, ...data } = encode(SessionMessage.Assistant.make({
    id, type: "assistant", model, agent: opts.child ? "backend" : "maestro", time, finish: "tool-calls",
    snapshot: { start: hash, end: opts.end ?? hash, files: [] },
    content: [
      { type: "text", id: "text", text: "PRIVATE NARRATIVE" },
      { type: "tool", id: callID, name, time, provider: { executed: !!opts.provider },
        state: { status: "completed",
          input: opts.task ? { subagent_type: "backend" } : { command: opts.command ?? command, workdir: opts.workdir ?? ctx.directory },
          structured: opts.task ? { sessionID: opts.task, sessionId: opts.task, agent: "backend", agentId: "backend", parentSessionId: sid }
            : { exit: opts.exit ?? 0, timeout: !!opts.timeout, truncated: !!opts.truncated },
          content: [{ type: "text", text: "PRIVATE LOG\nRan 6 tests in 0.01s\n\nOK\n" }],
        } },
    ],
  }))
  yield* db.insert(SessionMessageTable).values({ id: SessionMessage.ID.make(messageID), session_id: sid, type, seq, data }).run().pipe(Effect.orDie)
  if (opts.unpublished) return
  const attempt = yield* SessionRecovery.begin(db, sid, seq)
  yield* SessionRecovery.dispatch(db, attempt)
  yield* SessionRecovery.tool(db, attempt, { callID, assistantMessageID: id, name, executor: opts.provider ? "provider" : "orchestra" })
  yield* SessionRecovery.settleTool(db, attempt, callID, "succeeded")
  yield* SessionRecovery.finish(db, attempt, Exit.succeed({ type: "provider-turn" as const, step: seq, needsContinuation: false }))
})

// Windows refuses native PR admission before the session evidence path.
if (process.platform !== "win32") {
  test("native PR passes both tree-matched executions to Lucy, retains them on replay and isolates new results", () =>
    Effect.runPromise(run(skills, {}, (ctx) => Effect.gen(function* () {
      const hash = yield* tree(ctx)
      const child = yield* session({ directory: ctx.directory, agent: "backend", parentID: ctx.parent })
      yield* record(ctx, 1, hash, { child })
      yield* record(ctx, 1, hash, { task: child })
      yield* record(ctx, 2, hash)
      const first = yield* review(ctx)
      const rows = local(first.text)
      expect(rows?.map((row) => row.lane).sort()).toEqual(["backend", "maestro"])
      for (const row of rows ?? []) {
        expect(row.status).toBe("pass")
        expect(row.reason).toContain("6 tests")
        expect(row.reason).toContain(hash)
        expect(ctx.touches.prompts.at(-1)).toContain(row.id)
      }
      expect(ctx.touches.prompts.join(" ")).not.toContain("PRIVATE")
      expect(ctx.touches.prompts[0]).toContain('data name="session tests"')
      expect(first.text).not.toContain("PRIVATE")
      const turns = ctx.touches.resumes
      expect((yield* review(ctx)).text).toBe(first.text)
      expect(ctx.touches.resumes).toBe(turns)
      yield* record(ctx, 3, hash, { exit: 1 })
      const changed = yield* review(ctx)
      expect(changed.text).not.toBe(first.text)
      expect(ctx.touches.resumes).toBeGreaterThan(turns)
      expect(ctx.touches.prompts.at(-1)).toContain('"status":"fail"')
    }))))

  test("stale, mixed, unbound, forged, indirect and foreign work cannot supply a passing test", () =>
    Effect.runPromise(run(skills, {}, (ctx) => Effect.gen(function* () {
      const hash = yield* tree(ctx)
      const foreign = yield* session({ directory: ctx.directory, agent: "backend" })
      yield* record(ctx, 1, hash, { child: foreign })
      yield* record(ctx, 1, hash, { task: foreign })
      yield* record(ctx, 2, ctx.base)
      yield* record(ctx, 3, hash, { end: ctx.base })
      yield* record(ctx, 4, hash, { workdir: "/elsewhere" })
      yield* record(ctx, 5, hash, { command: "echo 'Ran 6 tests in 0.01s'" })
      yield* record(ctx, 6, hash, { command: command + " || true" })
      yield* record(ctx, 7, hash, { unpublished: true })
      yield* record(ctx, 8, hash, { provider: true })
      expect(local((yield* review(ctx)).text)).toEqual([])
    }))))

  test("a timeout or a truncated result cannot be promoted to a successful check", () =>
    Effect.runPromise(run(skills, {}, (ctx) => Effect.gen(function* () {
      const hash = yield* tree(ctx)
      yield* record(ctx, 1, hash, { timeout: true })
      yield* record(ctx, 2, hash, { truncated: true })
      const rows = local((yield* review(ctx)).text)
      expect(rows?.map((row) => row.status)).toEqual(["check-unavailable", "check-unavailable"])
    }))))

  test("the compact coverage example distinguishes local observations from an unverified CI run", () =>
    Effect.runPromise(run(skills, {}, (ctx) => Effect.gen(function* () {
      yield* record(ctx, 1, yield* tree(ctx))
      const response = yield* review(ctx)
      const card = ReviewResultV2.parse(response.text)
      const prefix = "PR draft shape: "
      const shape = ctx.touches.prompts.at(-1)?.split("\n").find((line) => line.startsWith(prefix))
      if (!card || !shape) throw new Error("missing review or compact template")
      const example = JSON.parse(shape.slice(prefix.length))
      expect(example.coverage.examined).toEqual([expect.any(String)])
      expect(example.coverage.notExamined).toEqual([{ item: expect.any(String), reason: expect.any(String) }])
      const facts = { ...card, candidate: "a".repeat(64) }
      const draft = (gap: unknown) => ["```review-result", JSON.stringify({
        ...example, outcome: "done", verdict: "APPROVE",
        coverage: { examined: ["Maestro local execution"], notExamined: [gap] },
      }), "```"].join("\n")
      const gap = { item: "Independent CI", reason: "Only local results supplied" }
      expect(ReviewResultV2.parsePRDraft(draft(gap), facts)?.coverage.notExamined).toEqual([gap])
      expect(ReviewResultV2.parsePRDraft(draft("Independent CI was not run"), facts)).toBeUndefined()
    }))))
}
