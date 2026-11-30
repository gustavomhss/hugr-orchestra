import { expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import path from "node:path"
import { Effect, Exit, Tracer } from "effect"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { WorkflowReceiptCustody } from "../src/v2/workflow/receipt-custody"
import { withHostedApproval } from "./fixture/v2-hosted-approval"
import { worktree } from "./fixture/v2-governance"

const trace = (onSuccess: (name: string, value: unknown) => void) =>
  Tracer.make({ span: (options) => new class extends Tracer.NativeSpan {
    override end(time: bigint, exit: Exit.Exit<unknown, unknown>) {
      super.end(time, exit)
      if (Exit.isSuccess(exit)) onSuccess(this.name, exit.value)
    }
  }(options) })

test.skipIf(process.platform !== "linux")("registered native approval reserves publication and receipt custody through first presentation and exact replay", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const nativeDatabase = path.join(yield* worktree, "approval.sqlite")
    yield* withHostedApproval((fixture) => Effect.gen(function* () {
      const publication = fixture.publication
      if (!publication) return yield* Effect.die("Registered approval has no real publication")
      using writer = new Database(path.join(publication.authoringDirectory, "authoring.sqlite3"), { strict: true })
      writer.run("PRAGMA busy_timeout=0")
      const withdraw = writer.query(
        "update documents set body = json_set(body, '$.active', json('false'), '$.activeVersionId', NULL) where workspace = ? and id = ?",
      )
      const write = () => withdraw.run(publication.acquired.definition.publication.projectID, publication.documentID)
      using reader = new Database(nativeDatabase, { readonly: true, strict: true })
      const durableCount = () => reader.query<{ count: number }, [string]>(
        "select count(*) as count from event where aggregate_id = ? and type = 'maestro.approval.presented.1'",
      ).get(fixture.sessionID)?.count

      const rejectWithdrawal = (expectedCount: number) => Effect.gen(function* () {
        const before = yield* fixture.records
        expect(before).toHaveLength(expectedCount)
        const withdrawals: number[] = []
        const afterEarlyRead = trace((name) => {
          if (name === "WorkflowAdmissionV2.upstream" && withdrawals.length === 0)
            withdrawals.push(write().changes)
        })
        expect((yield* Effect.flip(fixture.present.pipe(Effect.withTracer(afterEarlyRead)))).message)
          .toContain("WORKFLOW_PUBLICATION_UNPUBLISHED")
        expect(withdrawals).toEqual([1])
        expect(yield* publication.authoring.get(publication.documentID)).toMatchObject({ active: false })
        expect(yield* fixture.records).toEqual(before)
        yield* publication.authoring.publish(publication.documentID, publication.acquired.definition.publication.activeVersionID)
      })

      const protectedPresentation = (before: number) => Effect.gen(function* () {
        const lookups: unknown[] = []
        const stages: string[] = []
        const observed = trace((name, value) => {
          if (name === "MaestroReviewRecords.findReview") {
            lookups.push(value)
            if (lookups.length === 3) {
              expect(durableCount()).toBe(before)
              expect(write).toThrow(/database is locked/)
              stages.push("final transaction")
            }
          }
          if (name === "MaestroApprovalTools.renderPresentation") {
            expect(value).toEqual(expect.stringContaining("Maestro plan approval"))
            expect(durableCount()).toBe(1)
            expect(write).toThrow(/database is locked/)
            // The authorized operator's first acquisition primitive is mkdir on this exact lock directory.
            // Observe its real EEXIST at the production render span, without claiming a typed hold() result.
            expect(() => mkdirSync(path.join(fixture.receipts, ".workflow-custody.lock"), { mode: 0o700 })).toThrow(/EEXIST/)
            stages.push("rendered after commit; publication locked and receipt custody EEXIST")
          }
        })
        const output = yield* fixture.present.pipe(Effect.withTracer(observed))
        expect(lookups).toHaveLength(3)
        expect(stages).toEqual(["final transaction", "rendered after commit; publication locked and receipt custody EEXIST"])
        expect(output.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
        // On both first presentation and replay, the actual API acquires the same custody after tool return.
        expect(yield* WorkflowReceiptCustody.hold(fixture.directory, Effect.succeed("custody acquired after return")))
          .toBe("custody acquired after return")
        return output
      })

      yield* rejectWithdrawal(0)
      const first = yield* protectedPresentation(0)
      const records = yield* fixture.records
      expect(records).toHaveLength(1)
      yield* rejectWithdrawal(1)
      expect(yield* protectedPresentation(1)).toEqual(first)
      expect(yield* fixture.records).toEqual(records)

      yield* publication.authoring.unpublish(publication.documentID)
      expect((yield* Effect.flip(fixture.present)).message).toContain("WORKFLOW_PUBLICATION_UNPUBLISHED")
      expect(yield* fixture.records).toEqual(records)
    }), { registeredTools: true, nativeDatabase })
  })))
})
