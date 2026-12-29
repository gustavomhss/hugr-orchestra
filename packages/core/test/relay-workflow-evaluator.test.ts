import { afterAll, describe, expect, test } from "bun:test"
import path from "node:path"
import { mkdirSync, rmSync } from "node:fs"
import { Effect, Redacted, Schema } from "effect"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { ArmEvaluate } from "@orchestra/relay/arm/evaluate"
import { ArmState } from "@orchestra/relay/arm/state"
import { LedgerChain } from "@orchestra/relay/ledger/chain"
import { RelayWorkflowBinding } from "../src/relay-workflow-binding"
import { RelayWorkflowCurrentStep } from "../src/relay-workflow-currentstep"
import { RelayWorkflowTransition } from "../src/relay-workflow-transition"
import { RelayWorkflowEvaluator } from "../src/relay-workflow-evaluator"
import { cleanup, entries, read, repo, run, scratch, write, type Env, type Requirements } from "@orchestra/relay/test/arm-harness"

// Prepared for the combined validation batch. Actual shell/git ports, HMAC ledger, filesystem faults; no mock grader.
afterAll(cleanup)
const key = "workflow-adapter-test-key"

async function fixture(fail = false, second = false, cmd?: string, human = false) {
  const env = await scratch()
  await repo(env, [{ "tracked.txt": "initial" }])
  const sprint = JSON.stringify({ gen: 1, retry_budget: 3, macros: [{ id: "next", instructions: "Next macro" }],
    work_packages: [
      { id: "first", ...(human ? { kind: "human" } : {}), checklist: [{ id: "real-check", cmd: `printf 'grade\\n' >> grades; ${cmd ?? (fail ? "false" : "true")}` }] },
      ...(second ? [{ id: "second", macro: "next", instructions: "Next work", checklist: [] }] : []),
    ] })
  const binding = Schema.decodeUnknownSync(RelayArm.WorkflowBinding)({
    definition: {
      publication: { projectID: "project", documentID: "doc", activeVersionID: "version",
        immutableVersionBodyChecksum: "1".repeat(64), livePublicationChecksum: "2".repeat(64) },
      materialization: { schemaIdentifier: "RelaySprint.Sprint", digest: RelayWorkflowBinding.digest(Buffer.from(sprint)),
        byteLength: Buffer.byteLength(sprint) }, resolvedSkills: [], parameters: {}, writePaths: [env.work],
    }, planRevisionID: "evt_revision", executionSessionID: "ses_worker", authoritySessionID: "ses_owner", logicalTaskID: "task",
  })
  const settlement = Schema.decodeUnknownSync(RelayArm.WorkflowSettlement)({ assistantMessageID: "msg_first",
    expected: { position: "first", attempt: 0, ledgerSeq: -1 } })
  await write(env.arm, { "sprint.json": sprint, "meta.json": JSON.stringify({ workdir: env.work, workflow: binding,
    project_id: binding.definition.publication.projectID, session_id: binding.executionSessionID }),
    position: "first", counter: "0\n", state: "active" })
  return { env, input: { token: "tok", binding, settlement, revalidate: () => Effect.void } satisfies RelayWorkflowTransition.Input }
}

// Mirrors the host's existing armed/ports provider, plus the required forwarding of durable settlement identity.
function transition(env: Env, input: RelayWorkflowTransition.Input) {
  return run(env, Effect.gen(function* () {
    const ports = yield* Effect.context<Requirements>()
    const evaluator: RelayWorkflowTransition.Evaluator = {
      evaluate: (plain, boundary) => RelayWorkflowEvaluator.native.evaluate({ ...plain,
        binding: input.binding, settlement: input.settlement }, boundary).pipe(Effect.provide(ports)),
      reconcile: (pending, checkpoint) => RelayWorkflowEvaluator.native.reconcile(pending, checkpoint).pipe(Effect.provide(ports)),
    }
    return yield* RelayWorkflowTransition.transition(input).pipe(
      Effect.provideService(RelayWorkflowTransition.NativeEvaluator, evaluator), Effect.result,
    )
  }), { key })
}

function held(result: Awaited<ReturnType<typeof transition>>, reason: string) {
  expect(result._tag).toBe("Failure")
  if (result._tag === "Failure") expect(result.failure.reason).toBe(reason)
}

describe("native workflow settlement", () => {
  test("neither an assistant nor an arbitrary permission ID can satisfy a human step", async () => {
    const item = await fixture(false, true, undefined, true)
    held(await transition(item.env, item.input), "WORKFLOW_APPROVAL_REQUIRED")
    const settlement = Schema.decodeUnknownSync(RelayArm.WorkflowApproval)({
      permissionRequestID: "per_forged", expected: item.input.settlement.expected,
    })
    held(await transition(item.env, { ...item.input, settlement }), "WORKFLOW_APPROVAL_REQUIRED")
    expect(await read(path.join(item.env.arm, "position"))).toBe("first")
    expect(await Bun.file(path.join(item.env.arm, "workflow_pending.json")).exists()).toBe(false)
    expect(await Bun.file(path.join(item.env.work, "grades")).exists()).toBe(false)
  })

  test("duplicate assistant/position replays full result without grading or retry charge", async () => {
    const item = await fixture(true)
    const first = await transition(item.env, item.input)
    expect(first._tag).toBe("Success")
    if (first._tag === "Success") expect(first.success.outcome).toBe("gate-fail")
    const ledger = await read(path.join(item.env.arm, "ledger.jsonl"))
    const entered = await read(path.join(item.env.arm, "entered_at"))
    expect(await transition(item.env, item.input)).toEqual(first)
    expect(await read(path.join(item.env.work, "grades"))).toBe("grade\n")
    expect(await read(path.join(item.env.arm, "retry_first"))).toBe("1\n")
    expect(await read(path.join(item.env.arm, "entered_at"))).toBe(entered)
    expect(await read(path.join(item.env.arm, "ledger.jsonl"))).toBe(ledger)
    expect((await entries(item.env)).filter((entry) => entry.event === "workflow-disposition")).toHaveLength(1)
  })

  test("unavailable host preflight never spends a grade or writes pending; exact retry prepares once",async()=>{
    const item=await fixture()
    let calls=0
    held(await transition(item.env,{...item.input,prepare:()=>Effect.gen(function*(){calls++;return yield* new RelayWorkflowBinding.Held({reason:"PACKAGE_EVIDENCE_UNAVAILABLE"})})}),"PACKAGE_EVIDENCE_UNAVAILABLE")
    expect(calls).toBe(1)
    expect(await Bun.file(path.join(item.env.arm,"workflow_pending.json")).exists()).toBe(false)
    expect(await Bun.file(path.join(item.env.work,"grades")).exists()).toBe(false)
    expect(await read(path.join(item.env.arm,"counter"))).toBe("0\n")
    const ready={...item.input,prepare:()=>Effect.sync(()=>{calls++})}
    const first=await transition(item.env,ready)
    expect(first._tag).toBe("Success")
    expect(calls).toBe(2)
    expect(await transition(item.env,ready)).toEqual(first)
    expect(calls).toBe(2)
    expect(await read(path.join(item.env.work,"grades"))).toBe("grade\n")
  })
  test("wrong expected position/attempt/sequence holds before all evaluator mutations", async () => {
    for (const expected of [{ position: "other", attempt: 0, ledgerSeq: -1 },
      { position: "first", attempt: 1, ledgerSeq: -1 }, { position: "first", attempt: 0, ledgerSeq: 0 }]) {
      const item = await fixture()
      held(await transition(item.env, { ...item.input, settlement: { ...item.input.settlement, expected } }),
        "WORKFLOW_SETTLEMENT_POSITION_MISMATCH")
      expect(await Bun.file(path.join(item.env.work, "grades")).exists()).toBe(false)
      expect(await Bun.file(path.join(item.env.arm, "agent_id")).exists()).toBe(false)
      expect(await Bun.file(path.join(item.env.arm, "entered_at")).exists()).toBe(false)
      expect(await read(path.join(item.env.arm, "counter"))).toBe("0\n")
    }
  })

  test("partial advance repairs cursor/base/macro from signed receipt without grading", async () => {
    const item = await fixture(false, true)
    // The next base isn't read until disposition writes; force failure after cursor writes reached disk.
    mkdirSync(path.join(item.env.arm, "base_second"))
    held(await transition(item.env, item.input), "WORKFLOW_SETTLEMENT_ACQUISITION")
    expect(await read(path.join(item.env.arm, "position"))).toBe("next.second")
    const ledger = await read(path.join(item.env.arm, "ledger.jsonl"))
    rmSync(path.join(item.env.arm, "base_second"), { recursive: true })
    const resumed = await transition(item.env, item.input)
    expect(resumed._tag).toBe("Success")
    if (resumed._tag === "Success") expect(resumed.success.outcome).toBe("advance")
    expect(await read(path.join(item.env.arm, "counter"))).toBe("1\n")
    expect(await read(path.join(item.env.arm, "base_second"))).toMatch(/^[0-9a-f]{40}$/)
    expect(await Bun.file(path.join(item.env.arm, "macro_next")).exists()).toBe(true)
    expect(await read(path.join(item.env.work, "grades"))).toBe("grade\n")
    expect(await read(path.join(item.env.arm, "ledger.jsonl"))).toBe(ledger)
  })

  test("partial failed round repairs retry once", async () => {
    const item = await fixture(true)
    // Fresh rounds do not read repeat_first; its write fails after the signed workflow-disposition receipt.
    const input = { ...item.input, observe: () => Effect.sync(() => { mkdirSync(path.join(item.env.arm, "repeat_first")) }) }
    held(await transition(item.env, input), "WORKFLOW_SETTLEMENT_ACQUISITION")
    expect((await entries(item.env)).filter((entry) => entry.event === "workflow-disposition")).toMatchObject([{
      checkpoint: { binding: item.input.binding, settlement: item.input.settlement },
      evaluation: { outcome: "gate-fail", wp: "first" },
      writes: expect.arrayContaining([{ name: "repeat_first", value: "0" }, { name: "retry_first", value: "1" }]),
    }])
    const ledger = await read(path.join(item.env.arm, "ledger.jsonl"))
    rmSync(path.join(item.env.arm, "repeat_first"), { recursive: true })
    const repaired = await transition(item.env, input)
    expect(repaired._tag).toBe("Success")
    expect(await read(path.join(item.env.arm, "retry_first"))).toBe("1\n")
    expect(await read(path.join(item.env.arm, "round_first"))).toMatch(/^[0-9a-f]{64}$/)
    expect(await read(path.join(item.env.work, "grades"))).toBe("grade\n")
    expect(await read(path.join(item.env.arm, "ledger.jsonl"))).toBe(ledger)
  })

  test("missing disposition holds even when ordinary old PASS exists", async () => {
    const item = await fixture()
    await run(item.env, LedgerChain.append({ ledger: path.join(item.env.arm, "ledger.jsonl"), gen: 1,
      key: Redacted.make(key), body: JSON.stringify({ event: "checklist-item", wp: "first", verdict: "pass" }) }))
    const input = { ...item.input, settlement: { ...item.input.settlement,
      expected: { ...item.input.settlement.expected, ledgerSeq: 0 } } }
    const fault = { ...input, observe: () => Effect.die("observer failed") }
    held(await transition(item.env, fault), "WORKFLOW_SETTLEMENT_ACQUISITION")
    held(await transition(item.env, input), "WORKFLOW_SETTLEMENT_EVIDENCE_MISSING")
    expect(await read(path.join(item.env.arm, "counter"))).toBe("0\n")
    expect(await read(path.join(item.env.work, "grades"))).toBe("grade\n")
  })

  test("invalid HMAC chain holds on replay", async () => {
    const item = await fixture(true)
    expect((await transition(item.env, item.input))._tag).toBe("Success")
    const ledger = await read(path.join(item.env.arm, "ledger.jsonl"))
    await write(item.env.arm, { "ledger.jsonl": ledger.replace('"retry":1', '"retry":9') })
    held(await transition(item.env, item.input), "WORKFLOW_LEDGER_INVALID")
    expect(await read(path.join(item.env.work, "grades"))).toBe("grade\n")
    expect(await read(path.join(item.env.arm, "retry_first"))).toBe("1\n")
  })

  test("complete saves full durable evaluation before release and replays it", async () => {
    const item = await fixture()
    const result = await transition(item.env, item.input)
    expect(result._tag).toBe("Success")
    if (result._tag === "Success") {
      expect(result.success.outcome).toBe("complete")
      expect(result.success.ledgerSeq).toBe(2)
    }
    expect(await read(path.join(item.env.arm, "state"))).toBe("complete")
    expect(await transition(item.env, item.input)).toEqual(result)
    expect(await read(path.join(item.env.work, "grades"))).toBe("grade\n")
    expect(await Bun.file(path.join(item.env.arm, "workflow_pending.json")).exists()).toBe(false)
    expect(ArmState.held(item.env.arm)).toBe(false)
  })

  test("revalidation error cannot bind, grade or advance", async () => {
    const item = await fixture()
    held(await transition(item.env, { ...item.input, agentID: "worker", revalidate: () =>
      Effect.fail(new RelayWorkflowBinding.Held({ reason: "WORKFLOW_PUBLICATION_DRIFT" })) }), "WORKFLOW_PUBLICATION_DRIFT")
    expect(await Bun.file(path.join(item.env.arm, "agent_id")).exists()).toBe(false)
    expect(await Bun.file(path.join(item.env.work, "grades")).exists()).toBe(false)
    expect(await read(path.join(item.env.arm, "counter"))).toBe("0\n")
  })

  test("unsigned settled JSON cannot impersonate a different assistant's receipt", async () => {
    const item = await fixture(true)
    const first = await transition(item.env, item.input)
    expect(first._tag).toBe("Success")
    if (first._tag !== "Success") throw new Error("fixture did not settle")
    const settlement = Schema.decodeUnknownSync(RelayArm.WorkflowSettlement)({ ...item.input.settlement, assistantMessageID: "msg_forged" })
    await write(item.env.arm, { [`workflow_${RelayWorkflowBinding.digest(Buffer.from(settlement.assistantMessageID))}.json`]:
      JSON.stringify({ binding: item.input.binding, settlement, phase: "settled", evaluation: first.success }) })
    held(await transition(item.env, { ...item.input, settlement }), "WORKFLOW_SETTLEMENT_EVIDENCE_MISSING")
    expect(await read(path.join(item.env.work, "grades"))).toBe("grade\n")
  })

  test("reconciliation cannot acquire a second lock or repair outside ownership", async () => {
    const item = await fixture()
    const result = await run(item.env, RelayWorkflowEvaluator.native.reconcile(item.input,
      { binding: item.input.binding, settlement: item.input.settlement, phase: "pending" }).pipe(Effect.result), { key })
    expect(result._tag).toBe("Failure")
    if (result._tag === "Failure") expect(result.failure.reason).toBe("WORKFLOW_SETTLEMENT_LOCK_REQUIRED")
  })

  test("legacy unbound evaluation keeps ordinary ledger and catch-to-defect behavior", async () => {
    const item = await fixture(true)
    const evaluation = await run(item.env, ArmEvaluate.evaluate({ token: "tok", blockCap: 0 }), { key })
    expect(evaluation.outcome).toBe("gate-fail")
    expect(evaluation.ledgerSeq).toBe(1)
    expect((await entries(item.env)).map((entry) => entry.event)).toEqual(["checklist-item", "gate-fail"])
    expect(await read(path.join(item.env.arm, "retry_first"))).toBe("1\n")
    const broken = await fixture()
    expect((await run(broken.env, ArmEvaluate.evaluate({ token: "tok", observe: () => Effect.die("broken") }), { key })).outcome).toBe("defect")
    expect(await read(path.join(broken.env.arm, "counter"))).toBe("0\n")
    expect(ArmState.held(broken.env.arm)).toBe(false)
  })
})

describe("feedback to the seat on a failing check", () => {
  const feedback = async (item: Awaited<ReturnType<typeof fixture>>) =>
    JSON.parse(await read(path.join(item.env.arm, "feedback_first"))) as {
      attempt: number
      controls: Array<{ id: string; command: string; exitCode?: number; output?: string }>
    }

  test("a failing command check leaves its id, command, exit code and output for the next turn", async () => {
    const item = await fixture(false, false, "echo build-broke >&2; exit 3")
    const result = await transition(item.env, item.input)
    expect(result._tag === "Success" && result.success.outcome).toBe("gate-fail")
    const note = await feedback(item)
    expect(note.attempt).toBe(1)
    expect(note.controls).toMatchObject([{ id: "real-check", exitCode: 3 }])
    expect(note.controls[0]?.command).toContain("exit 3")
    expect(note.controls[0]?.output).toContain("build-broke")
    const view = await run(item.env, RelayWorkflowCurrentStep.read("tok", item.input.binding), { key })
    expect(view.instructions).toContain("Relay gate checks failed (retry 1 of 3)")
    expect(view.instructions).toContain("- real-check: `")
    expect(view.instructions).toContain("exited 3")
    expect(view.instructions).toContain("    build-broke")
  })

  test("the output is bounded and keeps the end", async () => {
    const item = await fixture(false, false, "head -c 20000 /dev/zero | tr '\\0' a; echo THE-END; false")
    await transition(item.env, item.input)
    const output = (await feedback(item)).controls[0]?.output ?? ""
    expect(output.length).toBeLessThanOrEqual(4096)
    expect(output.trimEnd().endsWith("THE-END")).toBe(true)
    expect(Buffer.byteLength(await read(path.join(item.env.arm, "feedback_first")))).toBeLessThanOrEqual(8192)
  })

  test("the same assistant replayed records one gate-fail and keeps one feedback", async () => {
    const item = await fixture(true)
    await transition(item.env, item.input)
    const stored = await read(path.join(item.env.arm, "feedback_first"))
    await transition(item.env, item.input)
    expect((await entries(item.env)).filter((entry) => entry.event === "gate-fail")).toHaveLength(1)
    expect(await read(path.join(item.env.arm, "feedback_first"))).toBe(stored)
  })

  test("the view omits feedback from an attempt that is no longer the current one", async () => {
    const item = await fixture(true)
    await transition(item.env, item.input)
    await write(item.env.arm, { retry_first: "2\n" })
    const view = await run(item.env, RelayWorkflowCurrentStep.read("tok", item.input.binding), { key })
    expect(view.instructions).not.toContain("Relay gate checks failed")
  })

  test("a spent budget escalates to the human and stops showing feedback", async () => {
    const item = await fixture(true)
    const outcomes: string[] = []
    for (let attempt = 0; attempt < 6 && outcomes.at(-1) !== "escalate"; attempt++)
      outcomes.push((await run(item.env, ArmEvaluate.evaluate({ token: "tok", blockCap: 0 }), { key })).outcome)
    expect(outcomes.at(-1)).toBe("escalate")
    expect(await read(path.join(item.env.arm, "state"))).toContain("awaiting-human")
    const view = await run(item.env, RelayWorkflowCurrentStep.read("tok", item.input.binding), { key })
    expect(view.state).toBe("awaiting-human")
    expect(view.instructions).not.toContain("Relay gate checks failed")
  })

  test("a pass after a failure removes the feedback", async () => {
    const item = await fixture(false, true, "test -f ok")
    await transition(item.env, item.input)
    expect(await Bun.file(path.join(item.env.arm, "feedback_first")).exists()).toBe(true)
    await Bun.write(path.join(item.env.work, "ok"), "")
    const evaluation = await run(item.env, ArmEvaluate.evaluate({ token: "tok", blockCap: 0 }), { key })
    expect(evaluation.outcome).toBe("advance")
    expect(await Bun.file(path.join(item.env.arm, "feedback_first")).exists()).toBe(false)
  })
})

test("read-only completedReceipt accepts exact signed terminal binding and anchor, never regrades",async()=>{
  const item=await fixture(); const input={...item.input,agentID:item.input.binding.executionSessionID}
  await write(item.env.arm,{"agent_id":input.binding.executionSessionID})
  const done=await transition(item.env,input);expect(done._tag).toBe("Success");if(done._tag!=="Success")throw Error("native settlement did not complete")
  expect(done.success.outcome).toBe("complete")
  const tail=(await entries(item.env)).at(-1);expect(tail?.event).toBe("workflow-disposition");expect(typeof tail?.h).toBe("string")
  const original={token:input.token,binding:input.binding,settlement:input.settlement as RelayArm.WorkflowSettlement,anchor:String(tail!.h),worktree:item.env.work}
  const check=(x:typeof original)=>run(item.env,RelayWorkflowEvaluator.completedReceipt(x).pipe(Effect.result),{key})
  const ledger=await read(path.join(item.env.arm,"ledger.jsonl")),grades=await read(path.join(item.env.work,"grades"))
  const valid=await check(original);expect(valid._tag).toBe("Success");if(valid._tag==="Success")expect(valid.success.evaluation).toEqual(done.success)
  expect((await check({...original,anchor:"0".repeat(64)}))._tag).toBe("Failure")
  expect((await check({...original,worktree:item.env.home}))._tag).toBe("Failure")
  expect((await check({...original,settlement:Schema.decodeUnknownSync(RelayArm.WorkflowSettlement)({...original.settlement,assistantMessageID:"msg_wrong"})}))._tag).toBe("Failure")
  expect(await read(path.join(item.env.arm,"ledger.jsonl"))).toBe(ledger);expect(await read(path.join(item.env.work,"grades"))).toBe(grades)
  const signed=await run(item.env,RelayWorkflowEvaluator.settledReceipt(original).pipe(Effect.result),{key})
  expect(signed._tag).toBe("Success")
  if(signed._tag==="Success"){
    expect(signed.success.checklist).toMatchObject([{event:"checklist-item",item:"real-check",verdict:"pass",graded_by:"deterministic"}])
    const expected={token:original.token,binding:original.binding,settlement:original.settlement,worktree:original.worktree,proof:{anchor:signed.success.anchor,evaluation:signed.success.evaluation,checklist:signed.success.checklist.map(x=>({seq:x.seq,h:x.h,item:x.item,verdict:x.verdict,graded_by:x.graded_by,oracle:x.oracle}))}}
    expect(RelayWorkflowEvaluator.receiptMatches(signed.success,expected)).toBe(true)
    expect(RelayWorkflowEvaluator.receiptMatches({...signed.success},expected)).toBe(false)
    expect(RelayWorkflowEvaluator.receiptMatches(signed.success,{...expected,worktree:item.env.home})).toBe(false)
  }

  const red=await fixture(true);await write(red.env.arm,{"agent_id":red.input.binding.executionSessionID});const failed=await transition(red.env,{...red.input,agentID:red.input.binding.executionSessionID});expect(failed._tag).toBe("Success");if(failed._tag==="Success")expect(failed.success.outcome).toBe("gate-fail");const redTail=(await entries(red.env)).at(-1)!
  const redInput={token:red.input.token,binding:red.input.binding,settlement:red.input.settlement as RelayArm.WorkflowSettlement,anchor:String(redTail.h),worktree:red.env.work}
  const rejected=await run(red.env,RelayWorkflowEvaluator.completedReceipt(redInput).pipe(Effect.result),{key});expect(rejected._tag).toBe("Failure")
  const redLedger=await read(path.join(red.env.arm,"ledger.jsonl")),redGrades=await read(path.join(red.env.work,"grades"))
  const exactRed=await run(red.env,RelayWorkflowEvaluator.settledReceipt(redInput).pipe(Effect.result),{key})
  expect(exactRed._tag).toBe("Success")
  if(exactRed._tag==="Success"){expect(exactRed.success.evaluation.outcome).toBe("gate-fail");expect(exactRed.success.view.attempt).toBe(redInput.settlement.expected.attempt+1);expect(exactRed.success.checklist).toMatchObject([{event:"checklist-item",item:"real-check",verdict:"fail",graded_by:"deterministic"}])}
  expect((await run(red.env,RelayWorkflowEvaluator.settledReceipt({...redInput,anchor:"0".repeat(64)}).pipe(Effect.result),{key}))._tag).toBe("Failure")
  expect(await read(path.join(red.env.arm,"ledger.jsonl"))).toBe(redLedger);expect(await read(path.join(red.env.work,"grades"))).toBe(redGrades)
})
