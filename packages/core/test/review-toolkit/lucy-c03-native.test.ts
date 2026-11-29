import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import path from "node:path"
import { mkdir, realpath, writeFile } from "node:fs/promises"
import { Effect } from "effect"
import opaPin from "../../src/backend-toolkit/packs/opa"
import { LayerNode } from "../../src/effect/layer-node"
import { FSUtil } from "../../src/fs-util"
import { AppProcess } from "../../src/process"
import { PinnedArtifact } from "../../src/pinned-artifact"
import { ResearchProcess } from "../../src/research-toolkit/process"
import { ReviewLocalReadProcess } from "../../src/review-toolkit/local-read-process"
import { ReviewLocalTools } from "../../src/review-toolkit/local-tools"
import { ReviewOpaEval } from "../../src/review-toolkit/opa-eval"
import { ToolSafetySandboxRuntime } from "../../src/tool-safety-sandbox-runtime"
import { expectSpawn } from "../fixture/omni-expect"
import { tmpdir } from "../fixture/tmpdir"
import { testEffect } from "../lib/effect"

const qualify = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node]))).live.skipIf(
  process.env.ORCHESTRA_TEST_C03_NATIVE !== "true",
)
// Asset digests from the tagged Kyverno release (https://github.com/kyverno/kyverno/blob/v1.20.0/LICENSE).
const targets = {
  "linux-x64": ["kyverno-cli_v1.20.0_linux_x86_64.tar.gz", "06b8f3ca7b5626473be8fb4d343ad54ab84e317142766f72420e7d44b80942e2"],
  "darwin-arm64": ["kyverno-cli_v1.20.0_darwin_arm64.tar.gz", "9f7e537bdf39ff4f1819d978aec791a4dafa1cfd382f75f53baf422702452149"],
  "win32-x64": ["kyverno-cli_v1.20.0_windows_x86_64.zip", "8f90ecd540b87252eb6d43702bdf2543f7fd026043b4b28de4540338cf247725"],
} as const
const rego = Buffer.from(ReviewOpaEval.HOST_POLICY)
const pass = Buffer.from('{"owner":"platform"}\n')
const deny = Buffer.from('{"owner":""}\n')
const malformed = Buffer.from('{invalid\n')
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const policy = `apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: require-label
spec:
  validationActions: [Deny]
  matchConstraints:
    resourceRules:
    - apiGroups: [""]
      apiVersions: ["v1"]
      operations: ["CREATE", "UPDATE"]
      resources: ["configmaps"]
  validations:
  - expression: "'team' in object.metadata.?labels.orValue({})"
    message: team label required
`
const configMap = (labels: string) => `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: demo\n${labels}data:\n  note: fixture\n`

qualify("C03 OPA bound evaluator distinguishes pass, denial, error and unsupported host", () => Effect.gen(function* () {
  const temp = yield* Effect.acquireRelease(Effect.promise(tmpdir), (value) => Effect.promise(() => value[Symbol.asyncDispose]()))
  const request = { policy: { data: rego, sha256: sha256(rego) }, document: pass }
  const hosted = <A, E, R>(work: Effect.Effect<A, E, R>) => work.pipe(Effect.provideService(ReviewLocalTools.Root, temp.path))
  const absent = yield* hosted(ReviewOpaEval.run(request))
  if (process.platform !== "linux" || process.arch !== "x64") {
    expect(yield* hosted(ReviewLocalTools.prepare("opa"))).toEqual({ ok: false, reason: "host-runtime-unqualified" })
    expect(absent).toEqual({ status: "not-run", reason: "host-runtime-unqualified" })
    console.log(`C03 OPA bounded evaluator ${process.platform}-${process.arch}: host-runtime-unqualified`)
    return
  }
  expectSpawn(import.meta.path)
  expect(absent).toEqual({ status: "not-run", reason: "host-tool-unavailable" })
  const sandbox = yield* ToolSafetySandboxRuntime.ready()
  if ("reason" in sandbox) throw new Error(`C03 read sandbox unavailable: ${sandbox.reason}`)
  const prepared = yield* hosted(ReviewLocalTools.prepare("opa"))
  if (!prepared.ok) throw new Error(`C03 OPA preparation failed: ${prepared.reason}`)
  const positive = yield* hosted(ReviewOpaEval.run(request))
  expect(positive).toMatchObject({ status: "pass", messages: [], runtime: prepared.identity,
    input: { policySha256: sha256(rego), documentSha256: sha256(pass) } })
  const negative = yield* hosted(ReviewOpaEval.run({ ...request, document: deny }))
  expect(negative).toMatchObject({ status: "fail", messages: ["owner is missing or empty"], runtime: prepared.identity,
    input: { policySha256: sha256(rego), documentSha256: sha256(deny) } })
  for (const document of [Buffer.from('{}'), Buffer.from('{"owner":"   "}'), Buffer.from('{"owner":7}')]) {
    const missing = yield* hosted(ReviewOpaEval.run({ ...request, document }))
    expect(missing).toMatchObject({ status: "fail", messages: ["owner is missing or empty"],
      input: { policySha256: sha256(rego), documentSha256: sha256(document) } })
  }
  expect(yield* hosted(ReviewOpaEval.run({ ...request, document: malformed }))).toEqual({ status: "not-run", reason: "opa-document-invalid" })
  expect(yield* hosted(ReviewOpaEval.run({ ...request, policy: { ...request.policy, data: malformed } })))
    .toEqual({ status: "not-run", reason: "opa-policy-unapproved" })
  const undefinedDecision = Buffer.from("package lucy.review\nallow := true\n")
  expect(yield* hosted(ReviewOpaEval.run({ ...request, policy: { data: undefinedDecision, sha256: sha256(undefinedDecision) } })))
    .toEqual({ status: "not-run", reason: "opa-policy-unapproved" })
  const invalid = yield* hosted(ReviewOpaEval.run({ ...request, policy: { data: malformed, sha256: sha256(malformed) } }))
  expect(invalid).toEqual({ status: "not-run", reason: "opa-policy-unapproved" })
  console.log(`C03 OPA bounded evaluator linux-x64: ${positive.status}/${negative.status}/${invalid.status}; ${prepared.identity.integrity}`)
}), 600_000)

qualify("C03 pinned upstream policy CLIs distinguish clean, denial and invalid input", () => Effect.gen(function* () {
  const key = `${process.platform}-${process.arch}`
  if (!(key in targets)) {
    console.log(`C03 policy CLI ${key}: unsupported target`)
    return
  }
  expectSpawn(import.meta.path)
  const target = key as keyof typeof targets
  const kyvernoPin = targets[target]
  const opaArtifact = opaPin.targets[target]
  const temp = yield* Effect.acquireRelease(Effect.promise(tmpdir), (value) => Effect.promise(() => value[Symbol.asyncDispose]()))
  const root = path.join(temp.path, "projection")
  yield* Effect.promise(() => mkdir(root))
  const physical = yield* Effect.promise(() => realpath(root))
  const kyvernoName = process.platform === "win32" ? "kyverno.exe" : "kyverno"
  const sri = (hex: string): `sha256-${string}` => `sha256-${Buffer.from(hex, "hex").toString("base64")}`
  if (process.platform !== "linux") yield* PinnedArtifact.install(path.join(temp.path, "opa"), [opaArtifact.artifact])
  yield* PinnedArtifact.install(path.join(temp.path, "kyverno"), [{
    url: `https://github.com/kyverno/kyverno/releases/download/v1.20.0/${kyvernoPin[0]}`,
    integrity: sri(kyvernoPin[1]), format: process.platform === "win32" ? "zip" : "tar.gz",
    entries: [{ from: kyvernoName, to: kyvernoName, executable: true }],
  }])
  const kyverno = yield* Effect.promise(() => realpath(path.join(temp.path, "kyverno", kyvernoName)))
  yield* Effect.promise(() => Promise.all([
    writeFile(path.join(physical, "policy.rego"), rego),
    writeFile(path.join(physical, "pass.json"), pass),
    writeFile(path.join(physical, "deny.json"), deny),
    writeFile(path.join(physical, "invalid.json"), malformed),
    writeFile(path.join(physical, "policy.yaml"), policy),
    writeFile(path.join(physical, "pass.yaml"), configMap("  labels:\n    team: platform\n")),
    writeFile(path.join(physical, "deny.yaml"), configMap("")),
    writeFile(path.join(physical, "invalid.yaml"), "apiVersion: [invalid\n"),
  ]))
  if (process.platform === "linux") yield* ToolSafetySandboxRuntime.ready()
  const run = (executable: string, args: string[]) => Effect.gen(function* () {
    // Linux exercises the product read sandbox; other hosts are CLI observations only.
    if (process.platform === "linux") {
      const result = yield* ReviewLocalReadProcess.run({ executable, args, root: physical })
      if ("denied" in result) throw new Error(`C03 sandbox denied: ${result.denied}`)
      return result.outcome
    }
    return yield* ResearchProcess.run({ command: executable, args, cwd: physical,
      env: { ...ResearchProcess.environment(), HOME: temp.path, USERPROFILE: temp.path, XDG_CONFIG_HOME: temp.path },
      timeoutMs: 30_000, maxBytes: 256 * 1024, maxRssBytes: 512 * 1024 * 1024 })
  })
  const invokeKyverno = (input: string) => run(kyverno, [
    "apply", "policy.yaml", "--resource", input, "--continue-on-error=false", "--warn-no-pass", "--warn-exit-code=3", "--remove-color",
  ])
  const checks = [{ name: "kyverno", invoke: invokeKyverno, extension: "yaml" }]
  if (process.platform !== "linux") {
    const opa = yield* Effect.promise(() => realpath(path.join(temp.path, "opa", opaArtifact.executable)))
    checks.push({ name: "opa", invoke: (input) => run(opa, ["eval", "--format=json", "--fail-defined", "--data", "policy.rego", "--input", input, `${ReviewOpaEval.QUERY}[_]`]),
      extension: "json" })
  }
  for (const { name, invoke, extension } of checks) {
    const clean = yield* invoke(`pass.${extension}`)
    const denial = yield* invoke(`deny.${extension}`)
    const invalid = yield* invoke(`invalid.${extension}`)
    for (const result of [clean, denial, invalid]) {
      expect(result.failure).toBeUndefined()
      expect(result.timedOut || result.overflow || result.memoryExceeded || result.stdout.truncated || result.stderr.truncated).toBe(false)
    }
    expect(clean.exitCode, `${name} clean: ${clean.stdout.data.toString()} ${clean.stderr.data.toString()}`).toBe(0)
    expect(denial.exitCode).not.toBe(0)
    expect(invalid.exitCode).not.toBe(0)
    expect(denial.stdout.data.toString() + denial.stderr.data.toString()).toContain(name === "opa" ? "owner is missing or empty" : "team label required")
    expect(invalid.stdout.data.toString() + invalid.stderr.data.toString()).not.toContain("team label required")
    if (name === "kyverno") {
      expect(clean.stdout.data.toString()).toContain("pass: 1, fail: 0, warn: 0, error: 0, skip: 0")
      expect(denial.stdout.data.toString()).toContain("pass: 0, fail: 1, warn: 0, error: 0, skip: 0")
    }
    console.log(`C03 ${name} ${key}: ${process.platform === "linux" ? "product-read-sandbox" : "host-cli-only"}, clean=${clean.exitCode} denial=${denial.exitCode} invalid=${invalid.exitCode}`)
  }
}), 600_000)

test("OPA replay rejects swapped documents and follows Go Unicode whitespace semantics", () => {
  const raw = (messages: string[]) => {
    const stdout = Buffer.from(JSON.stringify({ result: [{ expressions: [{ text: ReviewOpaEval.QUERY, value: messages }] }] }))
    return { exitCode: 0, durationMs: 0, timedOut: false, overflow: false, memoryExceeded: false,
      stdout: { data: stdout, bytes: stdout.length, truncated: false }, stderr: { data: Buffer.alloc(0), bytes: 0, truncated: false } }
  }
  const clean = raw([])
  const denial = raw(["owner is missing or empty"])
  expect(ReviewOpaEval.replay(pass, clean).status).toBe("pass")
  expect(ReviewOpaEval.replay(deny, denial).status).toBe("fail")
  expect(ReviewOpaEval.replay(deny, clean).status).toBe("acquisition-error")
  expect(ReviewOpaEval.replay(pass, denial).status).toBe("acquisition-error")
  expect(ReviewOpaEval.replay(Buffer.from(JSON.stringify({ owner: "\u0085\u00a0" })), denial).status).toBe("fail")
  expect(ReviewOpaEval.replay(Buffer.from(JSON.stringify({ owner: "\ufeff" })), clean).status).toBe("pass")
  expect(ReviewOpaEval.replay(Buffer.from([0xff]), clean).status).toBe("not-run")
})
