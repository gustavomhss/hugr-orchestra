import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Effect } from "effect"
import { LayerNode } from "../../src/effect/layer-node"
import { FSUtil } from "../../src/fs-util"
import { AppProcess } from "../../src/process"
import { ReviewKyvernoEval } from "../../src/review-toolkit/kyverno-eval"
import { ReviewKyvernoPrepare } from "../../src/review-toolkit/kyverno-prepare"
import { ReviewLocalTools } from "../../src/review-toolkit/local-tools"
import { ToolSafetySandboxRuntime } from "../../src/tool-safety-sandbox-runtime"
import { expectSpawn } from "../fixture/omni-expect"
import { tmpdir } from "../fixture/tmpdir"
import { testEffect } from "../lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node])))
const policy = Buffer.from(ReviewKyvernoEval.POLICY)
const sha256 = createHash("sha256").update(policy).digest("hex")
const resource = (labels: string) => Buffer.from(`apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: demo\n${labels}data:\n  note: fixture\n`)

it.live("Kyverno refuses absent, unsupported, unapproved and malformed inputs without acquiring", () => Effect.gen(function* () {
  const temp = yield* Effect.acquireRelease(Effect.promise(tmpdir), (value) => Effect.promise(() => value[Symbol.asyncDispose]()))
  const scoped = <A, E, R>(work: Effect.Effect<A, E, R>) => work.pipe(Effect.provideService(ReviewLocalTools.Root, temp.path))
  const request = { policy: { data: policy, sha256 }, document: resource("  labels:\n    team: platform\n") }
  const absent = yield* scoped(ReviewKyvernoEval.run(request))
  expect(absent.status).toBe("not-run")
  expect(yield* scoped(ReviewKyvernoEval.run({ ...request, policy: { data: policy, sha256: "0".repeat(64) } })))
    .toEqual({ status: "not-run", reason: "kyverno-policy-unapproved" })
  expect(yield* scoped(ReviewKyvernoEval.run({ ...request, document: Buffer.from("apiVersion: [invalid\n") })))
    .toEqual({ status: "not-run", reason: "kyverno-document-invalid" })
  if (process.platform !== "linux" || process.arch !== "x64")
    expect(yield* scoped(ReviewKyvernoPrepare.prepare())).toEqual({ ok: false, reason: "host-runtime-unqualified" })
}))

it.live.skipIf(process.env.ORCHESTRA_TEST_C03_NATIVE !== "true" || process.platform !== "linux" || process.arch !== "x64")("Kyverno real product sandbox distinguishes pass and denial with bound policy and resource", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const temp = yield* Effect.acquireRelease(Effect.promise(tmpdir), (value) => Effect.promise(() => value[Symbol.asyncDispose]()))
  const scoped = <A, E, R>(work: Effect.Effect<A, E, R>) => work.pipe(Effect.provideService(ReviewLocalTools.Root, temp.path))
  yield* ToolSafetySandboxRuntime.ready()
  const prepared = yield* scoped(ReviewKyvernoPrepare.prepare())
  if (!prepared.ok) throw new Error(`Kyverno preparation refused: ${prepared.reason}`)
  const pass = yield* scoped(ReviewKyvernoEval.run({ policy: { data: policy, sha256 }, document: resource("  labels:\n    team: platform\n") }))
  const fail = yield* scoped(ReviewKyvernoEval.run({ policy: { data: policy, sha256 }, document: resource("") }))
  const diagnostic = (result: typeof pass) => "raw" in result
    ? `${result.status}: ${"reason" in result ? result.reason : ""}; stdout=${result.raw.stdout.data.toString("utf8").slice(0, 4096)}; stderr=${result.raw.stderr.data.toString("utf8").slice(0, 4096)}`
    : JSON.stringify(result)
  expect(pass.status, diagnostic(pass)).toBe("pass")
  expect(fail.status, diagnostic(fail)).toEqual("fail")
  if (pass.status !== "pass" || fail.status !== "fail") return
  expect(pass.input.policySha256).toBe(sha256)
  expect(fail.input.policySha256).toBe(sha256)
  expect(fail.messages.join(" ")).toContain("team label required")
  expect(prepared.identity.integrity).toBe(pass.runtime.integrity)
}), 600_000)

// OpenReports v0.2.1 serializes its Subjects field as "resources".
test("Kyverno retained report settlement binds exactly one policy and resource", () => {
  const raw = (result: "pass" | "fail", name = "demo", skip = 0) => {
    const stdout = Buffer.from(JSON.stringify({ kind: "ClusterReport", results: [{ source: "KyvernoValidatingPolicy",
      policy: "require-label", result, message: result === "fail" ? "team label required" : "",
      resources: [{ apiVersion: "v1", kind: "ConfigMap", name, namespace: "default" }] }],
      summary: { pass: result === "pass" ? 1 : 0, fail: result === "fail" ? 1 : 0, warn: 0, error: 0, skip } }))
    return { exitCode: result === "pass" ? 0 : 1, durationMs: 1, timedOut: false, overflow: false, memoryExceeded: false,
      stdout: { data: stdout, bytes: stdout.length, truncated: false }, stderr: { data: Buffer.alloc(0), bytes: 0, truncated: false } }
  }
  const binding = { name: "demo", namespace: "default" }
  expect(ReviewKyvernoEval.settle(raw("pass"), binding).status).toBe("pass")
  expect(ReviewKyvernoEval.settle(raw("fail"), binding).status).toBe("fail")
  expect(ReviewKyvernoEval.settle(raw("pass", "other"), binding).status).toBe("acquisition-error")
  expect(ReviewKyvernoEval.settle(raw("pass", "demo", 1), binding).status).toBe("acquisition-error")
  const present = resource("  labels:\n    team: platform\n")
  const missing = resource("")
  expect(ReviewKyvernoEval.replay(present, raw("pass")).status).toBe("pass")
  expect(ReviewKyvernoEval.replay(missing, raw("fail")).status).toBe("fail")
  expect(ReviewKyvernoEval.replay(missing, raw("pass")).status).toBe("acquisition-error")
  expect(ReviewKyvernoEval.replay(present, raw("fail")).status).toBe("acquisition-error")
  expect(ReviewKyvernoEval.replay(resource("  labels:\n    team: [invalid]\n"), raw("pass")).status).toBe("not-run")
})
