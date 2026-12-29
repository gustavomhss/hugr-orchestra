import { expect } from "bun:test"
import path from "node:path"
import { Effect, Redacted, Schema } from "effect"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { RelayWorkflowBinding } from "../src/relay-workflow-binding"
import { RelayWorkflowTransition } from "../src/relay-workflow-transition"
import { RelayWorkflowEvaluator } from "../src/relay-workflow-evaluator"
import { LedgerVerify } from "@orchestra/relay/ledger/verify"
import { entries, git, repo, run, scratch, write, type Env, type Requirements } from "@orchestra/relay/test/arm-harness"

export const key = "g1-fixture-key"
export const readGit = async (env: Env, ...args: string[]) => {
  const r = await git(env.work, env.home, ...args)
  if (r.exitCode !== 0) throw Error(`fixture git ${args[0]} failed`)
  return new TextDecoder().decode(r.stdout).trim()
}
export const candidate = async (content: string) => {
  const env = await scratch()
  const [head] = await repo(env, [{ "delivery.txt": content + "\n" }])
  const tree = await readGit(env, "rev-parse", "HEAD^{tree}")
  expect(await readGit(env, "status", "--porcelain")).toBe("")
  return { env, head, tree, ref: `${head}:${tree}` }
}
type Candidate = Awaited<ReturnType<typeof candidate>>
export const unchanged = async (c: Candidate) =>
  (await readGit(c.env, "rev-parse", "HEAD")) === c.head &&
  (await readGit(c.env, "rev-parse", "HEAD^{tree}")) === c.tree &&
  (await readGit(c.env, "status", "--porcelain")) === ""
export const gate = async (
  c: Candidate,
  inputIDs: {
    project: string
    authority: string
    worker: string
    message: string
    planEvent: string
    card: string
    boardEvent: string
  },
) => {
  const { env } = c
  const sprint = JSON.stringify({
    gen: 1,
    retry_budget: 3,
    work_packages: [
      {
        id: "first",
        checklist: [
          { id: "delivery", cmd: "grep -q '^correct' delivery.txt" },
          { id: "candidate", host_check: "candidate-binding" },
        ],
      },
    ],
  })
  const binding = Schema.decodeUnknownSync(RelayArm.WorkflowBinding)({
    definition: {
      publication: {
        projectID: inputIDs.project,
        documentID: "doc",
        activeVersionID: "version",
        immutableVersionBodyChecksum: "1".repeat(64),
        livePublicationChecksum: "2".repeat(64),
      },
      materialization: {
        schemaIdentifier: "RelaySprint.Sprint",
        digest: RelayWorkflowBinding.digest(Buffer.from(sprint)),
        byteLength: Buffer.byteLength(sprint),
      },
      resolvedSkills: [],
      parameters: {},
      writePaths: [env.work],
    },
    planRevisionID: inputIDs.planEvent,
    executionSessionID: inputIDs.worker,
    authoritySessionID: inputIDs.authority,
    logicalTaskID: inputIDs.card,
  })
  const settlement = Schema.decodeUnknownSync(RelayArm.WorkflowSettlement)({
    assistantMessageID: inputIDs.message,
    expected: { position: "first", attempt: 0, ledgerSeq: -1 },
  })
  await write(env.arm, {
    "sprint.json": sprint,
    "meta.json": JSON.stringify({
      workdir: env.work,
      workflow: binding,
      project_id: binding.definition.publication.projectID,
      session_id: binding.executionSessionID,
    }),
    position: "first",
    counter: "0\n",
    state: "active",
  })
  const hostChecks = new Map<string, RelayArm.HostCheck>([
    [
      "candidate-binding",
      (request) =>
        Effect.promise(async () => ({
          name: "candidate-binding",
          status:
            request.sessionID === inputIDs.worker && request.revision === c.head && (await unchanged(c))
              ? ("pass" as const)
              : ("fail" as const),
          provenance: {
            source: "host-check" as const,
            projectID: inputIDs.project,
            sessionID: inputIDs.worker,
            eventID: inputIDs.boardEvent,
            revision: c.head,
            revisionKind: "git" as const,
          },
        })),
    ],
  ])
  const input: RelayWorkflowTransition.Input = {
    token: "tok",
    binding,
    settlement,
    hostChecks,
    revalidate: () =>
      Effect.gen(function* () {
        if (!(yield* Effect.promise(() => unchanged(c))))
          return yield* new RelayWorkflowBinding.Held({ reason: "G1_CANDIDATE_CHANGED" })
      }),
  }
  const transition = () =>
    run(
      env,
      Effect.gen(function* () {
        const ports = yield* Effect.context<Requirements>()
        const evaluator: RelayWorkflowTransition.Evaluator = {
          evaluate: (plain, boundary) =>
            RelayWorkflowEvaluator.native
              .evaluate({ ...plain, binding: input.binding, settlement: input.settlement }, boundary)
              .pipe(Effect.provide(ports)),
          reconcile: (pending, checkpoint) =>
            RelayWorkflowEvaluator.native.reconcile(pending, checkpoint).pipe(Effect.provide(ports)),
        }
        return yield* RelayWorkflowTransition.transition(input).pipe(
          Effect.provideService(RelayWorkflowTransition.NativeEvaluator, evaluator),
          Effect.result,
        )
      }),
      { key },
    )
  const result = await transition()
  expect(result._tag).toBe("Success")
  if (result._tag !== "Success") throw Error(JSON.stringify(result))
  expect(result.success.outcome).toBe("complete")
  expect(result.success.capture?.complete).toBe(true)
  expect(await transition()).toEqual(result)
  const ledger = path.join(env.arm, "ledger.jsonl")
  expect((await Effect.runPromise(LedgerVerify.verify(ledger, Redacted.make(key)))).exit).toBe(0)
  const dispositions = (await entries(env)).filter((e) => e.event === "workflow-disposition")
  expect(dispositions).toHaveLength(1)
  const disposition = dispositions[0]!
  expect(typeof disposition.h).toBe("string")
  const checkpoint = Schema.decodeUnknownSync(RelayArm.WorkflowCheckpoint)(disposition.checkpoint)
  expect(checkpoint.binding).toEqual(binding)
  expect(checkpoint.settlement).toEqual(settlement)
  expect(await unchanged(c)).toBe(true)
  return {
    candidate: c,
    ledger,
    hash: String(disposition.h),
    binding,
    settlement,
    ref: `relay:${String(disposition.h)}`,
  }
}

export type Gate = Awaited<ReturnType<typeof gate>>
